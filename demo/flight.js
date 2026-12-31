import { createFlightStage } from '../src/ui/views/flight-stage.js';
import { drawEnemyHull } from '../src/enemy-art.js';
import { drawMissile } from '../src/combat-effects.js';
import { drawHitPoint } from '../src/ui/views/combat-signals.js';
import { rng } from '../src/random.js';
import { COMBAT_WIDTH as W, COMBAT_HEIGHT as H, COMBAT_STEP } from '../src/combat-world.js';
import { paint } from './range.js';
import { createDetonation } from '../src/ui/views/detonation.js';

import { createWeaponLight } from '../src/ui/views/weapon-light.js';

const tau=2*Math.PI;
export function createFlight(canvas) {
  const doc=canvas.ownerDocument, ctx=canvas.getContext('2d');
  const stage=createFlightStage(canvas), blast=createDetonation(doc);
  const {light,line,dot,spark,tracer}=createWeaponLight(ctx,doc);
  const random=rng('flight dust');
  const stars=Array.from({length:225},()=>({x:(random()*1.7-.35)*W,y:random()*H,r:.3+random()**3*1.7}));
  let scale=1;
  function starscape(t) {
    for(const p of stars) {
      const y=(p.y+t*(15+52*p.r))%H;
      ctx.globalAlpha=.18+.18*p.r;
      ctx.fillStyle='#bef0ff';
      ctx.fillRect(p.x,y,p.r,p.r*p.r*1.85);
    }
    ctx.globalAlpha=1;
  }
  function exhaust(t) {
    ctx.globalCompositeOperation='lighter';
    for(const s of [-1,0,1]){
      const x=s*32, y=s?33:57;
      const length=(s?79:115)*(1+.07*Math.sin(41*t+s));
      light('blue',x,y+18,33,length,.84);
      light('cyan',x,y+12,11,length*.63,.93);
      light('blue',x,y+13,7,length,.8);
      ctx.fillStyle='#cdffff';
      ctx.beginPath();ctx.moveTo(x-4,y-4);ctx.lineTo(x+4,y-4);ctx.lineTo(x,y+length*.35);ctx.fill();
      for(let i=0;i<7;i++){
        const a=(i*.147+t*2.3+s*.21)%1;
        const u=x+Math.cos(i*5+t*3)*a*14;
        line(u,y+length*a,u,y+length*a+5,'#5cbcff8c',1.4);
      }
    }
    ctx.globalCompositeOperation='source-over';
  }
  function pilot(frame) {
    const {player:p,elapsed:t,simTick:tick}=frame;
    ctx.save();ctx.translate(p.x,p.y);
    exhaust(t);
    ctx.scale(1.52,1.52);
    stage.pilot(ctx,p,paint,false,.97);
    ctx.restore();
    let impact;
    for(let i=frame.impacts.length-1;i>=0;i--){
      if(frame.impacts[i].kind==='shield'){impact=frame.impacts[i];break;}
    }
    if(!impact) return;
    const f=(tick-impact.tick)/30;
    const angle=Math.atan2(impact.y-p.y,impact.x-p.x);
    ctx.save();ctx.translate(p.x,p.y);ctx.rotate(angle);
    ctx.globalCompositeOperation='lighter';
    const r=70+f*14;
    light('cyan',r,0,53,60,(1-f)*.8);
    ctx.globalAlpha=1-f;
    ctx.strokeStyle='#5ceeff98';ctx.lineWidth=1.3;
    ctx.beginPath();ctx.arc(0,0,r,-1.35,1.35);ctx.clip();
    for(let j=-5;j<=5;j++) for(let i=0;i<4;i++) {
      const x=r-i*15,y=(j+i%2/2)*17;
      ctx.beginPath();
      for(let n=0;n<6;n++)ctx.lineTo(x+9*Math.cos(n*tau/6),y+9*Math.sin(n*tau/6));
      ctx.closePath();ctx.stroke();ctx.fillStyle='#00dfff1c';ctx.fill();
    }
    ctx.restore();
    ctx.save();ctx.translate(p.x,p.y);
    ctx.globalAlpha=1-f;ctx.strokeStyle='#9efcff';ctx.lineWidth=3;
    ctx.beginPath();ctx.arc(0,0,r,angle-1.35,angle+1.35);ctx.stroke();ctx.restore();
  }
  function hull(e,t) {
    ctx.save();ctx.translate(e.x,e.y);ctx.rotate(e.heading||0);
    const k=e.boss?1.26:1.42;
    ctx.scale(k,k);
    ctx.globalCompositeOperation='lighter';
    if(e.boss){
      for(const x of [-51,51])light('red',x,-62,34,64,.58);
    } else light('red',0,-20,17,34,.65);
    ctx.globalCompositeOperation='source-over';
    drawEnemyHull(ctx,e,{elapsed:t,quality:true,stage});
    ctx.globalCompositeOperation='lighter';
    if(e.boss){
      light('red',0,27,42,47,.52);
      for(const side of [-1,1]){
        light('red',side*61,23,32,24,.78);
        light('red',side*61,23,51,2,.9);
      }
    }
    if(t-e.hitAt<.1)light('gold',0,8,58,39,.42*(1-(t-e.hitAt)*10));
    ctx.restore();
  }

  function missileTrail(b) {
    const p=b.trail;
    if(p.length<4)return;
    ctx.save();ctx.lineCap='round';ctx.lineJoin='round';ctx.globalCompositeOperation='lighter';
    for(const [width,color] of [[16,'#255bed1c'],[7,'#38a3ff4d'],[2.3,'#d8ffffdf']]){
      ctx.strokeStyle=color;
      for(let i=0;i<p.length;i+=6) {
        const k=(i+2)/p.length;
        ctx.globalAlpha=k*k;
        ctx.lineWidth=width*(.4+.6*k);
        ctx.beginPath();ctx.moveTo(p[i],p[i+1]);
        for(let j=i+2;j<=Math.min(p.length,i+6);j+=2)ctx.lineTo(p[j]??b.x,p[j+1]??b.y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function round(b) {
    const {x,y,vx,vy}=b;
    const missile=b.type==='missile', laser=b.type==='beam';
    const tint=b.friendly?b.tint:laser?'rose':'red';
    ctx.save();ctx.translate(x,y);ctx.rotate(Math.atan2(vy,vx));
    ctx.lineCap='round';
    ctx.globalCompositeOperation='lighter';
    if(missile) {
      light('blue',-9,0,44,18);
      light('cyan',-10,0,22,8);
      ctx.restore();
      drawMissile(ctx,b,true,1.12,stage);
      return;
    }
    if(b.friendly){
      tracer(b,Math.hypot(vx,vy)*(b.age??b.life));
    }else{
      const l=laser?37:20;
      light(tint,-l*.48,0,2*l,20,.75);
      light(tint,0,0,28,25,.94);
      ctx.globalCompositeOperation='source-over';
      line(-l*.6,0,0,0,'#290b22',laser?10:13);
      line(-l*.6,0,0,0,laser?'#ff3d9a':'#ff431b',laser?7.2:10);
      line(-l*.46,0,0,0,laser?'#fff1ff':'#ffec96',laser?3:5);
      dot(0,0,2.7,'#fffad9');
    }
    ctx.restore();
  }

  function axial(frame) {
    const remain=frame.weapons[0].activeUntil-frame.simTick;
    if(remain<0||frame.boss.dead)return;
    const {player:p,boss:e,elapsed:t}=frame;
    const dx=e.x-p.x,dy=e.y+69-(p.y-52), l=Math.hypot(dx,dy);
    ctx.save();ctx.translate(p.x,p.y-52);ctx.rotate(Math.atan2(dy,dx));
    ctx.globalCompositeOperation='lighter';
    if(frame.ability?.charging) {
      const a=(remain-180)/27;
      light('violet',0,0,76-32*a);
      light('cyan',0,0,42-23*a);
      for(let i=0;i<13;i++) {
        const angle=i*tau/13+t*4,r=20+a*54;
        line(r*Math.cos(angle),r*Math.sin(angle),r*.6*Math.cos(angle),r*.6*Math.sin(angle),'#d7a0fc',2);
      }
      ctx.restore();return;
    }
    if(frame.ability)ctx.scale(1,frame.weapons[0].width/64);
    ctx.scale(1,Math.min(1,remain/10)*(.94+.07*Math.sin(47*t)));
    light('violet',l/2,0,l,88,.56);
    for(const [w,c] of [[65,'#5623ee26'],[36,'#7e31ff59'],[21,'#ab7affab'],[9,'#fffaff']])line(0,0,l,0,c,w);
    for(const s of [-1,1]) {
      ctx.beginPath();ctx.moveTo(0,0);
      for(let i=1;i<=39;i++) {
        const u=i/39;
        ctx.lineTo(l*u,s*(17+13*Math.sin(28*u+17*t)+5*Math.sin(i*83+t*50))*Math.sin(Math.PI*u));
      }
      ctx.lineWidth=2;ctx.strokeStyle='#ded0ff';ctx.stroke();
      for(let j=0;j<15;j++) {
        const z=(j*.53+t*1.6)%1,y=s*(15+j*1.9);
        line(z*l,y,z*l+15,y,'#d8beff8c',1.2);
      }
    }
    for(const x of [0,l]){
      light('violet',x,0,105);light('violet',x,0,14,178);
      light('cyan',x,0,47);dot(x,0,13,'#ffffff');
    }
    ctx.restore();
  }

  function draw(frame) {
    const {elapsed:t,simTick:tick,bullets,impacts,enemies,player}=frame;
    stage.begin(frame,true,scale);
    ctx.resetTransform();ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.setTransform(scale,0,0,scale,(canvas.width-scale*W)/2,(canvas.height-scale*H)/2);
    starscape(t);
    for(const b of bullets) if(b.trail?.length)missileTrail(b);
    for(const e of enemies)hull(e,t);
    for(const f of impacts)if(f.kind==='blast')blast(ctx,f.x,f.y,(tick-f.tick)*COMBAT_STEP,f.size,f.seed);
    for(const b of bullets) if(b.friendly)round(b);
    pilot(frame);
    axial(frame);
    ctx.globalCompositeOperation='lighter';
    for(const f of impacts)if(f.kind!=='blast')spark(f,(tick-f.tick)*COMBAT_STEP);
    ctx.globalCompositeOperation='source-over';
    // The player marker and hostile rounds always have the last word.
    drawHitPoint(ctx,player,tick);
    for(const b of bullets)if(!b.friendly)round(b);
  }
  return {
    draw,
    reset(){stage.dispose();},
    resize(width,height,pixelRatio) {
      canvas.width=Math.round(width*pixelRatio);
      canvas.height=Math.round(height*pixelRatio);
      scale=Math.min(canvas.width/W,canvas.height/H);
    },
  };
}
