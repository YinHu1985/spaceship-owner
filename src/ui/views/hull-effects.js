import { COMBAT_HEIGHT as H } from '../../combat-world.js';
import { drawPlayerShip, drawWingDrone } from '../../player-art.js';
import { HULLS } from './fleet-geometry.js';
import { paintCanvas } from './fleet-paint.js';
import { drawEnemyBeam } from './hostile-effects.js';
import { drawWarningArrows } from './combat-signals.js';

const TAU=Math.PI*2;
const sides=[-1,1];

// Unlike the mirrored pilot's position, the panel and dash coordinates in
// the remote ability snapshot are still in that pilot's own flight space.
function drawPanels(ctx,ability,hostile,quality) {
  const color=hostile?'#ffa78c':'#8efae7';
  for(const panel of ability.panels){
    const {x,r}=panel,y=hostile?H-panel.y:panel.y;
    if(!panel.hp){
      // Only a collapsed socket remains. Never show a live interception area.
      ctx.strokeStyle='#96a8b088';ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(x-4,y-4);ctx.lineTo(x+4,y+4);
      ctx.moveTo(x+4,y-4);ctx.lineTo(x-4,y+4);ctx.stroke();
      continue;
    }
    const health=Math.min(1,panel.hp/panel.max);
    ctx.fillStyle=hostile?'#ff754828':'#35dbe023';
    ctx.strokeStyle='#03131ebb';ctx.lineWidth=4;
    ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fill();ctx.stroke();
    ctx.strokeStyle=health<.25?'#ffbf60':color;ctx.lineWidth=2.5;
    ctx.beginPath();ctx.arc(x,y,r,-TAU/4,TAU*(health-.25));ctx.stroke();
    if(quality){
      ctx.strokeStyle=hostile?'#ffbaa17a':'#94fff799';ctx.lineWidth=1;
      ctx.beginPath();ctx.arc(x,y,r-4,0,TAU);ctx.stroke();
    }
    ctx.fillStyle='#0b1e2b';ctx.strokeStyle=color;ctx.lineWidth=1.8;
    ctx.beginPath();ctx.moveTo(x-6,y-5);ctx.lineTo(x,y-7);ctx.lineTo(x+6,y-5);
    ctx.lineTo(x+5,y+2);ctx.lineTo(x,y+7);ctx.lineTo(x-5,y+2);ctx.closePath();ctx.fill();ctx.stroke();
  }
}

function drawRush(ctx,ship,fromX,fromY,hostile,quality,scale=1) {
  const dx=ship.x-fromX,dy=ship.y-fromY;
  const length=Math.min(130,Math.hypot(dx,dy)/scale);
  if(length<2)return;
  ctx.save();ctx.translate(ship.x,ship.y);ctx.rotate(Math.atan2(dy,dx));
  if(scale!==1)ctx.scale(scale,scale);
  ctx.fillStyle=hostile?'#ff795943':'#65eee84a';
  ctx.beginPath();ctx.moveTo(15,-26);ctx.lineTo(-length,0);ctx.lineTo(15,26);ctx.closePath();ctx.fill();
  ctx.strokeStyle=hostile?'#ff9275':'#b6fff6';ctx.lineWidth=2.5;
  ctx.beginPath();ctx.arc(0,0,38,-1.05,1.05);ctx.stroke();
  if(quality){
    ctx.lineWidth=1.3;
    ctx.beginPath();
    for(const side of sides){
      ctx.moveTo(19,side*30);ctx.lineTo(-length*.64,side*21);
      ctx.moveTo(-6,side*15);ctx.lineTo(-length,side*10);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function reactorRing(ctx,elapsed,hostile,radius) {
  ctx.strokeStyle=hostile?'#ff8578':'#ffce72';ctx.lineWidth=3;
  const angle=elapsed*3.7;
  for(let n=0;n<6;n++){
    const start=angle+n*TAU/6;
    ctx.beginPath();ctx.arc(0,0,radius,start,start+.68);ctx.stroke();
  }
}

export function drawCommanderWake(ctx,ship,quality) {
  drawRush(ctx,ship,ship.startX,ship.startY,true,quality,2);
}

export function drawCommanderReactor(ctx,elapsed) {
  ctx.save();ctx.translate(0,-4);
  reactorRing(ctx,elapsed,true,19);
  ctx.restore();
}

// Local coordinates, nose up for either pilot. Cues sit outside the central
// hit marker, behind incoming fire. No trails or timers persist across frames.
function drawAura(ctx,ability,elapsed,hostile) {
  const {type}=ability;
  const tint=hostile?'#ff9680':'#9dfff3';
  if(type==='guardian'){
    ctx.fillStyle=hostile?'#ff8f4829':'#ffda7029';
    ctx.strokeStyle=hostile?'#ff9872':'#ffe590';ctx.lineWidth=3;
    ctx.beginPath();
    for(let i=0;i<6;i++){
      const a=i*TAU/6;
      ctx.lineTo(52*Math.cos(a),52*Math.sin(a));
    }
    ctx.closePath();ctx.stroke();ctx.fill();
    ctx.lineWidth=2;
    ctx.beginPath();ctx.arc(0,0,45,-TAU/4,TAU*(ability.remaining/ability.duration-.25));ctx.stroke();
    return;
  }
  if(type==='interceptor'){
    ctx.strokeStyle=hostile?'#ffa585':'#7ceaff';ctx.lineWidth=2;
    for(let n=0;n<12;n++){
      const a=n*TAU/12;
      const r=n%3?41:37;
      ctx.beginPath();ctx.moveTo(r*Math.cos(a),r*Math.sin(a));ctx.lineTo(44*Math.cos(a),44*Math.sin(a));ctx.stroke();
    }
    ctx.lineWidth=3;
    ctx.beginPath();ctx.arc(0,0,48,-TAU/4,TAU*(ability.remaining/ability.duration-.25));ctx.stroke();
    return;
  }
  if(type==='energy'){
    reactorRing(ctx,elapsed,hostile,40);
    return;
  }
  if(type==='arsenal'){
    // Segmented magazine indicators empty as the burst window closes.
    ctx.fillStyle=hostile?'#ff9872':'#ffc274';
    const bars=Math.min(3,Math.ceil(3*ability.remaining/ability.duration));
    for(const side of sides)for(let i=0;i<bars;i++){
      ctx.fillRect(side*25-4,-32-i*6,8,3);
    }
    return;
  }
  if(type==='carrier'){
    const phase=(elapsed*1.5)%1;
    ctx.strokeStyle=tint;ctx.lineWidth=2.4;
    ctx.beginPath();
    for(const side of sides){
      const x=side*25;
      for(let i=0;i<2;i++){
        const y=-24-i*8-phase*9;
        ctx.moveTo(x-5,y);ctx.lineTo(x,y-5);ctx.lineTo(x+5,y);
      }
    }
    ctx.stroke();
  }
}

/** Both hulls share a firing lane. Wind-up shows the muzzle and the projected
 * edges only; the continuous column starts on the first damaging tick. */
export function drawAxialBeam(ctx,ship,width,charging,hostile=false,light,time=0) {
  const nose=ship.y+(hostile?25:-25);
  const length=Math.max(0,hostile?H-nose:nose);
  ctx.save();
  if(charging){
    const x=ship.x, muzzle=nose+(hostile?14:-14);
    ctx.strokeStyle=hostile?'#ff986f':'#8cfff1ad';ctx.lineWidth=1.5;
    ctx.beginPath();ctx.arc(x,muzzle,10,0,TAU);ctx.stroke();
    ctx.fillStyle=hostile?'#ffd5ad':'#d0fffa';
    ctx.beginPath();ctx.arc(x,muzzle,4,0,TAU);ctx.fill();
    ctx.translate(x,nose);
    if(!hostile)ctx.scale(1,-1);
    drawWarningArrows(ctx,length,width,hostile?'#ff986f':'#8cfff1ad',time);
  }else if(hostile&&light){
    ctx.translate(ship.x,nose);ctx.rotate(Math.PI/2);
    drawEnemyBeam(ctx,length,width,time,light);
  }else{
    const y=hostile?nose:0;
    ctx.fillStyle=hostile?'#ff664d66':'#5ef1eb36';ctx.fillRect(ship.x-width/2,y,width,length);
    ctx.fillStyle=hostile?'#ff8c65bf':'#5adadea8';ctx.fillRect(ship.x-width*.23,y,width*.46,length);
    ctx.fillStyle=hostile?'#ffe9ca':'#eefffbe0';ctx.fillRect(ship.x-5,y,10,length);
  }
  ctx.restore();
}

export function drawPilot(ctx,ship,appearance,{ability,elapsed,quality,hostile=false,hit=false,maxShield=ship.maxShield,stage}) {
  const active=ability?.active;
  ctx.save();
  for(const copy of ability?.projections||[]){
    const body={...copy,y:hostile?H-copy.y:copy.y};
    ctx.save();ctx.translate(body.x,body.y);
    if(hostile)ctx.rotate(Math.PI);
    const fade=Math.min(1,copy.remaining*4);
    ctx.globalAlpha=.52*fade;
    if(stage)stage.pilot(ctx,body,{...appearance,id:(appearance.id??'leader')+'/'+copy.id},hostile,.35);
    else drawPlayerShip(ctx,appearance,{detail:quality,thrust:.35});
    ctx.globalAlpha=.9*fade;
    ctx.strokeStyle=hostile?'#ff91ba':'#c2abff';ctx.lineWidth=2.5;
    ctx.beginPath();ctx.arc(0,0,42,-TAU/4,TAU*(copy.remaining/ability.duration-.25));ctx.stroke();
    ctx.lineWidth=1.5;
    const sweep=60*((elapsed*1.4)%1)-30;
    ctx.beginPath();ctx.moveTo(-28,sweep);ctx.lineTo(28,sweep);ctx.stroke();
    ctx.restore();
  }
  if(ability?.dash){
    const {dash,returning}=ability;
    const fromY=returning?dash.toY:dash.y;
    drawRush(ctx,ship,returning?dash.toX:dash.x,hostile?H-fromY:fromY,hostile,quality);
  }
  if(ability?.panels?.length)drawPanels(ctx,ability,hostile,quality);
  ctx.translate(ship.x,ship.y);
  if(hostile)ctx.rotate(Math.PI);
  if(active)drawAura(ctx,ability,elapsed,hostile);
  if(ability?.grazeFlash){
    ctx.globalAlpha=ability.grazeFlash;
    ctx.strokeStyle=hostile?'#ffb687':'#83fff1';ctx.lineWidth=2;
    ctx.beginPath();ctx.arc(0,0,55-25*ability.grazeFlash,0,TAU);ctx.stroke();
  }
  ctx.globalAlpha=hit?.7:1;
  const thrust=ability?.dashing?1.5:.85+Math.sin(elapsed*38)*.15;
  if(stage)stage.pilot(ctx,ship,appearance,hostile,thrust);
  else drawPlayerShip(ctx,appearance,{detail:quality,thrust});
  if(ship.shield>0){
    ctx.globalAlpha=hostile?.56:.1+ship.shield/Math.max(1,maxShield)*.25;
    ctx.strokeStyle=hostile?'#88eaff':'#83f1eb';ctx.lineWidth=hostile?1.6:1.1;
    ctx.beginPath();ctx.ellipse(0,-5,42,54,0,0,TAU);ctx.stroke();
  }
  ctx.restore();
}

/** Brackets mark a vulnerable sortie. A single chevron marks independent pursuit. */
export function drawPilotDrone(ctx,drone,appearance,elapsed,quality,hostile=false,stage) {
  ctx.save();ctx.translate(drone.x,drone.y);
  if(hostile)ctx.rotate(Math.PI);
  // Speed is in the pilot's local frame, even for the mirrored arena rival.
  const thrust = .78 + .25*Math.abs(drone.bank) - (drone.vy||0)*.095;
  const plume=drone.deployed?1.2:Math.max(.32,thrust)+.065*Math.sin(elapsed*34+drone.x*.05);
  if(stage)stage.pilot(ctx,drone,appearance,hostile,plume,true);
  else drawWingDrone(ctx,appearance,{detail:quality,bank:hostile?-drone.bank:drone.bank,flash:drone.flash,thrust:plume});
  if(drone.deployed){
    ctx.strokeStyle=hostile?'#ff9881':'#93fff0';ctx.lineWidth=1.6;
    ctx.beginPath();
    for(const side of sides){
      ctx.moveTo(side*14,-4);ctx.lineTo(side*14,4);ctx.lineTo(side*10,8);
    }
    ctx.stroke();
  }else if(drone.targetId!=null){
    ctx.strokeStyle=hostile?'#ff9881':'#93fff0';ctx.lineWidth=1.7;
    ctx.beginPath();ctx.moveTo(-6,16);ctx.lineTo(0,20);ctx.lineTo(6,16);ctx.stroke();
  }
  ctx.restore();
}

// The simulation orders hardpoints from left to right. Cull overlaps on the
// same muzzle strip so many capacitors cannot produce a solid flash.
export function drawChargedGuns(ctx,player,weapons) {
  let previous=-Infinity;
  for(const gun of weapons){
    if(!gun.charge||gun.offset-previous<5)continue;
    previous=gun.offset;
    const x=player.x+gun.offset,y=player.y-29;
    ctx.fillStyle='#48cfff80';
    ctx.beginPath();ctx.arc(x,y,2+gun.charge*4,0,TAU);ctx.fill();
    ctx.fillStyle='#effffe';ctx.fillRect(x-1,y-gun.charge*6,2,gun.charge*7);
  }
}

const missile=HULLS.warhead.parts;
const simpleMissile=missile.filter(p=>!p.open);
const shell={ink:'#081525',metal:'#d3e5ee',hardware:'#637992',dark:'#28384c',flare:'#ffe3ba'};
const friendlyPaint={...shell,body:'#4bb8b1',edge:'#b9fcff',optic:'#ffc472'};
const hostilePaint={...shell,body:'#cf5b4a',edge:'#ffbf95',optic:'#ff6445'};

// Two lit side pods distinguish the fragment carrier even when its metal
// surface is in shadow. Both the campaign warhead and the smaller missile
// use the same local coordinates (nose down).
export function drawWarheadPods(ctx,friendly,flame) {
  for(const side of sides){
    const x=side*10;
    ctx.fillStyle=friendly?'#36c8ff':'#ff5930';
    ctx.beginPath();ctx.moveTo(x-2,-14);ctx.lineTo(x,-14-13*flame);ctx.lineTo(x+2,-14);ctx.fill();
    ctx.fillStyle=friendly?'#9dfaff':'#ffc24e';
    ctx.fillRect(x-2,-11,4,12);
    ctx.fillStyle='#fffce1';
    ctx.fillRect(x-2,-8,4,4);
  }
}

/** A scaled version of the destructible warhead, distinguishable before it splits. */
export function drawClusterMissile(ctx,b,quality,flame,stage,ink) {
  const heading=Math.atan2(b.vy,b.vx)-TAU/4;
  ctx.save();ctx.translate(b.x,b.y);ctx.rotate(heading);
  ctx.scale(.8*ink,.8*ink);
  if(stage)stage.missile(ctx,b.friendly,heading);
  else paintCanvas(ctx,quality?missile:simpleMissile,b.friendly?friendlyPaint:hostilePaint);
  drawWarheadPods(ctx,b.friendly,flame);
  ctx.restore();
}
