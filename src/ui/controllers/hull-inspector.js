import { inspectionDetails, inspectionMarkup } from '../views/hull-inspection.js';
import { inspectionModel, inspectionSpan } from '../views/inspection-model.js';
import { createRasterizer } from '../views/fleet-raster.js';
import { hullFinish } from '../views/fleet-models.js';

const poses={
  default:{pitch:.77,yaw:-.66},overhead:{pitch:0,yaw:0},
  profile:{pitch:Math.PI/2,yaw:-Math.PI/2},aft:{pitch:Math.PI/2,yaw:0},
  below:{pitch:Math.PI,yaw:0},
};

/** Create geometry and buffers only while inspecting a single vessel. */
export function createHullInspector({document,window}) {
  let release=null;
  function open(button) {
    if(release)return;
    const info=inspectionDetails(button.dataset);
    const mesh=inspectionModel(info),span=inspectionSpan(mesh);
    const paint=hullFinish(info.color,info.hostile),render=createRasterizer();
    const dialog=document.createElement('dialog');
    dialog.className='hull-inspector';
    dialog.setAttribute('aria-labelledby','inspect-title');
    dialog.innerHTML=inspectionMarkup(info);
    document.body.append(dialog);
    const canvas=dialog.querySelector('canvas'),ctx=canvas.getContext('2d');
    let view={...poses.default},pointer=null,frame=0;
    function draw(){
      frame=0;
      const dragging=pointer!==null;
      const size=Math.max(160,Math.min(dragging?350:920,Math.ceil(canvas.clientWidth*(dragging?.85:1.8))));
      if(canvas.width!==size)canvas.width=canvas.height=size;
      const {pixels}=render(mesh,paint,view,size,span,!dragging);
      const bitmap=ctx.createImageData(size,size);
      bitmap.data.set(pixels);
      ctx.putImageData(bitmap,0,0);
    }
    function invalidate(){
      if(!frame)frame=window.requestAnimationFrame(draw);
    }
    canvas.onpointerdown=event=>{
      if(pointer||event.button!==0)return;
      pointer={id:event.pointerId,x:event.clientX,y:event.clientY};
      canvas.setPointerCapture(pointer.id);
      canvas.focus({preventScroll:true});
    };
    canvas.onpointermove=event=>{
      if(pointer?.id!==event.pointerId)return;
      const factor=2*Math.PI/canvas.clientWidth;
      view.yaw+=(event.clientX-pointer.x)*factor;
      view.pitch-=(event.clientY-pointer.y)*factor;
      pointer.x=event.clientX;pointer.y=event.clientY;
      invalidate();
    };
    canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=event=>{
      if(pointer?.id===event.pointerId){pointer=null;invalidate();}
    };
    dialog.onkeydown=event=>{
      event.stopPropagation();
      switch(event.key){
        case 'ArrowLeft':view.yaw-=.13;break;
        case 'ArrowRight':view.yaw+=.13;break;
        case 'ArrowUp':view.pitch+=.13;break;
        case 'ArrowDown':view.pitch-=.13;break;
        case 'Home':view={...poses.default};break;
        default:return;
      }
      event.preventDefault();invalidate();
    };
    dialog.onclick=event=>{
      if(event.target===dialog||event.target.closest('.inspect-close'))return dialog.close();
      const key=event.target.closest('[data-pose]')?.dataset.pose;
      if(poses[key]){view={...poses[key]};invalidate();}
    };
    function close(){
      if(frame)window.cancelAnimationFrame(frame);
      window.removeEventListener('resize',invalidate);
      dialog.onclose=null;
      if(dialog.open)dialog.close();
      dialog.remove();
      canvas.width=canvas.height=1;
      release=null;
    }
    release=dialog.onclose=close;
    window.addEventListener('resize',invalidate);
    dialog.showModal();
    draw();
  }
  return {open,destroy(){release?.();}};
}
