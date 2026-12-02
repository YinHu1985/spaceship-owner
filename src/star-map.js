/** Browser map animation and centering; markup remains independently renderable. */
import { travelerMarkup } from './ui/views/star-chart.js';
export { renderStarMap, renderMapLegend } from './ui/views/star-chart.js';

/** Center the rendered marker, including chart margins; keep small charts fully visible. */
export function centerStarMapNode(view,node) {
  if(!view||!node)return;
  const frame=view.getBoundingClientRect(),marker=node.getBoundingClientRect();
  const left=view.scrollLeft+marker.left+marker.width/2-frame.left-view.clientLeft-view.clientWidth/2;
  const top=view.scrollTop+marker.top+marker.height/2-frame.top-view.clientTop-view.clientHeight/2;
  view.scrollLeft=Math.max(0,Math.min(view.scrollWidth-view.clientWidth,left));
  view.scrollTop=Math.max(0,Math.min(view.scrollHeight-view.clientHeight,top));
}

/** Animate only the ship marker; the caller commits game state after resolution. */
export function animateMapHop(stage,map,fromId,toId,{duration=650,signal}={}) {
  const from=map?.nodes.find(n=>n.id===fromId),to=map?.nodes.find(n=>n.id===toId);
  if(!stage||stage.isConnected===false||!from||!to||signal?.aborted)return Promise.resolve(false);
  let ship=stage.querySelector('.starmap-traveler');
  if(!ship){stage.insertAdjacentHTML('beforeend',travelerMarkup(map,{fromId,toId}));ship=stage.querySelector('.starmap-traveler');}
  if(!ship)return Promise.resolve(false);
  stage.classList.add('is-traveling');
  const rect=stage.getBoundingClientRect(),angle=Math.atan2((to.y-from.y)*rect.height,(to.x-from.x)*rect.width)*180/Math.PI+90;
  ship.style.transform=`translate(-50%,-50%) rotate(${angle}deg)`;
  ship.style.left=`${from.x}%`;ship.style.top=`${from.y}%`;
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const length=reduced?Math.min(180,duration):Math.max(180,duration);
  return new Promise(resolve=>{
    let settled=false,animation=null,frame=null,start=null;
    const finish=arrived=>{
      if(settled)return;settled=true;
      signal?.removeEventListener('abort',abort);
      if(frame!==null)cancelAnimationFrame(frame);
      if(animation){animation.onfinish=null;animation.oncancel=null;animation.cancel();}
      if(arrived){ship.style.left=`${to.x}%`;ship.style.top=`${to.y}%`;}
      else {ship.remove();stage.classList.remove('is-traveling');}
      resolve(arrived);
    };
    const abort=()=>finish(false);signal?.addEventListener('abort',abort,{once:true});
    if(typeof ship.animate==='function'){
      animation=ship.animate([{left:`${from.x}%`,top:`${from.y}%`,opacity:.5},{left:`${to.x}%`,top:`${to.y}%`,opacity:1}],{duration:length,easing:'cubic-bezier(.35,0,.25,1)',fill:'forwards'});
      animation.onfinish=()=>finish(true);animation.oncancel=()=>finish(false);
    }else{
      const tick=time=>{
        if(stage.isConnected===false){finish(false);return;}
        start??=time;const p=Math.min(1,(time-start)/length),ease=p*p*(3-2*p);
        ship.style.left=`${from.x+(to.x-from.x)*ease}%`;ship.style.top=`${from.y+(to.y-from.y)*ease}%`;
        if(p>=1)finish(true);else frame=requestAnimationFrame(tick);
      };
      frame=requestAnimationFrame(tick);
    }
  });
}
