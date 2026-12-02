import { createBattleEnvironment, getSurfacePatches } from './battle-environment-data.js';
import { COMBAT_WIDTH as VIEW_WIDTH, COMBAT_HEIGHT as VIEW_HEIGHT } from './combat-world.js';
export { createBattleEnvironment, getSurfacePatch, getSurfacePatches } from './battle-environment-data.js';

const time=value=>Number.isFinite(value)?Math.max(0,value):0;

function polygon(ctx,points){ctx.beginPath();points.forEach(([x,y],index)=>index?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();}
function stationOutline(ctx,w,h){
  polygon(ctx,[[30,0],[w-54,0],[w-22,32],[w-22,76],[w,100],[w,h-72],[w-26,h-48],[w-26,h-22],[w-50,h],[64,h],[40,h-24],[40,h-62],[0,h-98],[0,62],[30,34]]);
}
function coastOutline(ctx,w,h){
  // Broad coves remain outside the central hardstand; all gameplay support bounds are unchanged.
  const curve=(...points)=>ctx.bezierCurveTo(...points.map((coordinate,index)=>coordinate*(index%2?h:w)));
  ctx.beginPath();ctx.moveTo(.15*w,.06*h);
  curve(.27,-.015,.34,.07,.46,.025);curve(.54,.005,.6,.09,.72,.075);
  curve(.82,.08,.8,.16,.91,.2);curve(.87,.29,1,.29,.98,.44);
  curve(1,.53,.91,.55,.94,.66);curve(.89,.7,.91,.82,.81,.86);
  curve(.72,.85,.69,.98,.56,.98);curve(.44,.91,.36,1,.27,.9);
  curve(.22,.82,.11,.83,.1,.74);curve(.02,.68,.09,.61,.015,.52);
  curve(.06,.42,.005,.32,.07,.25);curve(.045,.14,.16,.17,.15,.06);ctx.closePath();
}
function drawStation(ctx,patch,quality){
  const {width:w,height:h,variant}=patch;
  ctx.save();ctx.translate(patch.x,patch.y+10);stationOutline(ctx,w,h);ctx.fillStyle='#04080d';ctx.fill();ctx.restore();
  ctx.save();ctx.translate(patch.x,patch.y);
  stationOutline(ctx,w,h);ctx.fillStyle='#25313a';ctx.fill();ctx.strokeStyle='#50606a';ctx.lineWidth=2;ctx.stroke();
  ctx.save();stationOutline(ctx,w,h);ctx.clip();
  ctx.fillStyle='#1a252e';ctx.fillRect(13,14,w-26,h-28);
  // Cargo road is also the guaranteed vehicle movement area.
  const roadY=h*.48;
  ctx.fillStyle='#26343c';ctx.fillRect(0,roadY-43,w,86);
  ctx.strokeStyle='#71827a44';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(0,roadY-43);ctx.lineTo(w,roadY-43);ctx.moveTo(0,roadY+43);ctx.lineTo(w,roadY+43);ctx.stroke();
  ctx.fillStyle='#83938a4a';for(let x=25;x<w;x+=50)ctx.fillRect(x,roadY-1,20,2);
  // Panel joints and inset machinery are static and bounded, even at high speed.
  if(quality){
    ctx.strokeStyle='#43525c66';ctx.lineWidth=1;
    for(let x=32;x<w-20;x+=72)for(let y=28;y<h-22;y+=74){
      if(y<roadY-48||y>roadY+48){ctx.strokeRect(x,y,60,62);ctx.fillStyle='#60707a44';ctx.fillRect(x+5,y+5,3,3);ctx.fillRect(x+49,y+50,3,3);}
    }
    ctx.strokeStyle='#66706b66';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(14,90);ctx.lineTo(29,90);ctx.lineTo(29,h-42);ctx.lineTo(w-65,h-42);ctx.stroke();
    ctx.strokeStyle='#171e25';ctx.lineWidth=2;ctx.stroke();
    for(let i=0;i<3;i++){
      const x=w-92,y=28+i*17;ctx.fillStyle='#101923';ctx.fillRect(x,y,49,11);ctx.fillStyle='#354651';ctx.fillRect(x+4,y+2,41,2);
    }
    ctx.fillStyle='#62748230';ctx.fillRect(57,h-92,52,35);ctx.strokeStyle='#89917c50';ctx.strokeRect(61,h-88,44,27);
    ctx.fillStyle='#0e1822';ctx.fillRect(w-100,h-105,55,42);ctx.fillStyle='#374750';ctx.fillRect(w-94,h-100,43,31);
    ctx.fillStyle='#779bbd38';ctx.fillRect(w-89,h-94,33,5);
  }
  ctx.restore();
  ctx.strokeStyle='#87918c55';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(41,10);ctx.lineTo(w-64,10);ctx.moveTo(72,h-10);ctx.lineTo(w-66,h-10);ctx.stroke();
  ctx.fillStyle='#a0a07888';for(let i=0;i<4;i++){ctx.fillRect(40+i*12,18,5,3);ctx.fillRect(w-55,h-86-i*13,3,5);}
  ctx.fillStyle=variant%2?'#82a4a57a':'#bd9c6f72';ctx.fillRect(w-30,107,3,21);ctx.fillRect(3,h-130,3,21);
  ctx.restore();
}

function drawCoast(ctx,patch,quality){
  const {width:w,height:h,kind}=patch,ocean=kind==='ocean';
  ctx.save();ctx.translate(patch.x,patch.y);
  // Thin shelves and the coastline communicate an island without bright surf obscuring bullets.
  ctx.save();ctx.translate(-9,-9);coastOutline(ctx,w+18,h+18);ctx.fillStyle='#31515042';ctx.fill();ctx.restore();
  coastOutline(ctx,w,h);ctx.fillStyle=ocean?'#455044':'#454837';ctx.fill();
  ctx.save();ctx.translate(8,7);coastOutline(ctx,w-16,h-14);ctx.fillStyle=ocean?'#263b31':'#303c2c';ctx.fill();ctx.restore();
  ctx.save();coastOutline(ctx,w,h);ctx.clip();
  ctx.fillStyle=ocean?'#192f2750':'#1c2b2255';
  for(let i=0;i<5;i++){ctx.beginPath();ctx.ellipse(w*(.17+i*.17),h*(.18+(i%3)*.29),w*.2,h*.12,(i-2)*.4,0,Math.PI*2);ctx.fill();}
  const {x,y,width,height}=patch.localSupport;
  // A continuous military hardstand, inset far enough that every supported unit stays ashore.
  ctx.fillStyle='#27312e';ctx.fillRect(x-8,y-8,width+16,height+16);
  ctx.strokeStyle='#53605770';ctx.lineWidth=1;ctx.strokeRect(x-8,y-8,width+16,height+16);
  ctx.fillStyle='#343e37';ctx.fillRect(x,y,width,height);
  ctx.fillStyle='#67706352';for(let xx=x+12;xx<x+width-5;xx+=34)ctx.fillRect(xx,y+height*.5,13,2);
  if(quality){
    ctx.strokeStyle='#62675a50';for(let yy=y+40;yy<y+height;yy+=46){ctx.beginPath();ctx.moveTo(x,yy);ctx.lineTo(x+width,yy);ctx.stroke();}
    // Low, non-colliding service buildings frame the clear driveable yard.
    for(let i=0;i<3;i++){
      const bx=x+12+i*43,by=y-37;ctx.fillStyle='#182621';ctx.fillRect(bx+3,by+5,31,20);ctx.fillStyle='#435048';ctx.fillRect(bx,by,31,20);ctx.fillStyle='#67736670';ctx.fillRect(bx+4,by+4,23,2);
    }
    ctx.fillStyle='#71807633';ctx.fillRect(x-19,y+height*.2,5,height*.52);
    ctx.strokeStyle='#7883733d';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(w*.14,h*.26);ctx.lineTo(w*.1,h*.48);ctx.lineTo(w*.17,h*.65);ctx.stroke();
  }
  ctx.restore();ctx.restore();
}

export function drawBattleEnvironment(ctx,environment,elapsed=0,{width=VIEW_WIDTH,height=VIEW_HEIGHT,quality=true,stars=[]}={}){
  const env=environment??createBattleEnvironment(),t=time(elapsed),ocean=env.surface==='ocean',coast=env.surface==='land';
  ctx.save();ctx.scale(width/VIEW_WIDTH,height/VIEW_HEIGHT);
  ctx.fillStyle=ocean?'#091c25':coast?'#122222':env.palette.base;ctx.fillRect(0,0,VIEW_WIDTH,VIEW_HEIGHT);
  if(!ocean&&!coast){
    const gradient=ctx.createRadialGradient(VIEW_WIDTH*env.hazeX,VIEW_HEIGHT*env.hazeY,10,VIEW_WIDTH*env.hazeX,VIEW_HEIGHT*env.hazeY,VIEW_WIDTH*.95);
    // Canvas mocks and reduced contexts can omit gradients; the solid palette still distinguishes scenes.
    if(gradient?.addColorStop){gradient.addColorStop(0,env.palette.haze);gradient.addColorStop(1,env.palette.base);ctx.fillStyle=gradient;ctx.fillRect(0,0,VIEW_WIDTH,VIEW_HEIGHT);}
    for(const star of stars){
      const yy=(star.y+t*(18+star.z*42))%(VIEW_HEIGHT+10);
      ctx.fillStyle=`rgba(171,191,205,${star.z*.46})`;ctx.fillRect(star.x,yy,star.z>.75?1.5:1,star.z>.75?2.7:1);
    }
    if(quality){
      // Only four local, transparent gradients: no hard-edged cloud silhouettes or full-screen blur.
      for(let index=0;index<Math.min(4,env.clouds.length);index++){
        const cloud=env.clouds[index],yy=((cloud.y+t*9)%1400)-240;
        ctx.save();ctx.translate(cloud.x,yy);ctx.rotate(cloud.tilt);ctx.scale(cloud.rx,cloud.ry);
        const mist=ctx.createRadialGradient(0,0,0,0,0,1);
        if(mist?.addColorStop){mist.addColorStop(0,`${env.palette.dust}09`);mist.addColorStop(.4,`${env.palette.dust}04`);mist.addColorStop(1,`${env.palette.dust}00`);ctx.fillStyle=mist;ctx.fillRect(-1,-1,2,2);}
        ctx.restore();
      }
    }
    // Distant particles follow the local magnetic field; they never resemble enemy fire.
    if(['ion-wake','neutron-reach','gravity-well'].includes(env.palette.id)){
      ctx.strokeStyle=`${env.palette.dust}0d`;ctx.lineWidth=1;
      for(let i=0;i<3;i++){ctx.beginPath();ctx.ellipse(360+i*110,-80+(t*5)%180,400+i*85,220+i*70,-.28,0,Math.PI*2);ctx.stroke();}
    }
  }else if(quality){
    ctx.strokeStyle=ocean?'#79959010':'#8096850b';ctx.lineWidth=1;
    for(let row=0;row<19;row++){
      const yy=(row*61+t*env.scrollSpeed*.72)%1100-80;
      for(let col=0;col<4;col++){const xx=col*190+(row%3)*33;ctx.beginPath();ctx.moveTo(xx,yy);ctx.lineTo(xx+22,yy-2);ctx.lineTo(xx+52,yy+1);ctx.stroke();}
    }
  }
  for(const patch of getSurfacePatches(env,t))patch.kind==='station'?drawStation(ctx,patch,quality):drawCoast(ctx,patch,quality);
  ctx.restore();
}
