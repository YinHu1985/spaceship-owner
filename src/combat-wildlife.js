/** Organic attackers and crystalline emitters share the fleet clock. Store
 * only scalar motion anchors on entities so frame() stays detached. */
import { COMBAT_WIDTH as W, COMBAT_HEIGHT as H } from './combat-world.js';
import { WILD_MODELS } from './enemy-types.js';

const clamp = (v, low, high) => Math.max(low,Math.min(high,v));
const mix = (a,b,t) => a + (b-a)*t;
const smooth = t => t*t*(3-2*t);

function phase(e,name,duration) {
  e.attackPhase=name;
  e.phaseStart=e.age;
  e.phaseUntil=e.age+duration;
  e.fromX=e.x;
  e.fromY=e.y;
  e.charge=0;
}
export function spawnWild({id,modelId,rank,hp,defense,x,y,delay=0,angle=0}) {
  const model = WILD_MODELS[modelId];
  const e = {id,modelId,rank,hp,maxHp:hp,...defense,boss:model.boss,parts:[],family:model.family,
    type:model.attackType,defenseType:model.defenseType,name:model.name,x,y:-85,homeX:x,homeY:y,
    r:model.boss?55:21,age:0,phase:angle,shotAt:0,shots:0,volleyCount:0,contactAt:0,hitAt:-20,dead:false};
  phase(e,'emerge',1.65+delay);
  return e;
}

// The exact same line segments are used for damage, flight planning and
// rendering. Each branch starts at the bright refracting crystal.
export function wildHazards(e) {
  if (e.dead || e.suppressed) return [];
  const phase = e.attackPhase;
  const locked = phase==='pounceLock' || phase==='splitLock';
  const line = (kind,x,y,toX,toY,width) => ({
    kind,x,y,toX,toY,width,phase:locked?'locked':'firing',
    timeToFire:locked?Math.max(0,e.phaseUntil-e.age):0,
  });
  if (phase==='pounceLock' || phase==='pounce')
    return [line('pounce',e.x,e.y,e.goalX,e.goalY,e.r*2)];
  if (phase==='splitLock' || phase==='splitBeam') {
    const {bendX,bendY,splitX} = e;
    return [line('split',e.x,e.y,bendX,bendY,24),
      ...[-1,1].map(side=>line('split',bendX,bendY,bendX+side*splitX,H,24))];
  }
  return [];
}

export function distanceToLane(point, line) {
  const dx=line.toX-line.x, dy=line.toY-line.y;
  const t=clamp(((point.x-line.x)*dx+(point.y-line.y)*dy)/(dx*dx+dy*dy||1),0,1);
  return Math.hypot(point.x-line.x-t*dx,point.y-line.y-t*dy);
}

// Choose a short sidestep clear of all visible warnings. Prefer the nearest
// exit, even for overlapping pounces or at the fork in a split beam.
export function evadeWildHazards(player, hazards, width, height) {
  const relevant = hazards.find(h=>distanceToLane(player,h)<h.width/2+34);
  if (!relevant) return null;
  let best, score=-Infinity;
  for (const radius of [66,110,152]) for (let i=0;i<12;i++) {
    const angle=i*Math.PI/6;
    const p={x:clamp(player.x+radius*Math.cos(angle),35,width-35),
      y:clamp(player.y+radius*Math.sin(angle),80,height-52)};
    const margin=Math.min(...hazards.map(h=>distanceToLane(p,h)-h.width/2));
    const value=Math.min(50,margin)-radius*.11-Math.abs(p.y-player.y)*.035;
    if (value>score) { score=value; best=p; }
  }
  return {...best,evading:true,path:[best],decision:relevant.kind==='split'?'避开折射光束':'避开扑击路线'};
}

function lockPounce(e, mark) {
  const dx=mark.x-e.x, dy=mark.y-e.y;
  const distance=Math.max(1,Math.hypot(dx,dy));
  e.heading=Math.atan2(-dx,dy);
  // Small rays pass through the mark. A large predator stops at the mark
  // and then backs away, exposing its shell to forward-facing weapons.
  e.goalX=mark.x;
  e.goalY=mark.y;
  if (!e.boss) {
    e.goalX+=dx*120/distance;
    e.goalY+=dy*120/distance;
  }
  phase(e,'pounceLock',e.boss?1.25:.92);
}

function swim(e,t,mark) {
  if (e.attackPhase==='pounceLock') {
    e.charge=t;
    if (t===1) phase(e,'pounce',clamp(Math.hypot(e.goalX-e.x,e.goalY-e.y)/1050,.32,.95));
  } else if (e.attackPhase==='pounce') {
    e.x=mix(e.fromX,e.goalX,t); e.y=mix(e.fromY,e.goalY,t);
    if (t===1) {
      if (!e.boss) { phase(e,'depart',.8); return; }
      // Back out of the pilot's hit area before exposing the carapace.
      phase(e,'cooling',1.85);
    }
  } else if (e.attackPhase==='depart') {
    e.y=e.fromY+480*t;
    e.x=e.fromX+Math.sin(e.heading)*70*t;
    if (t===1 || e.y>H+75) e.dead=true;
  } else if (e.attackPhase==='cooling') {
    e.y=mix(e.fromY,Math.min(e.fromY,H*.62),smooth(Math.min(1,t*3.5)));
    if (t===1) phase(e,'return',1.4);
  } else if (e.attackPhase==='return') {
    e.x=mix(e.fromX,e.homeX,smooth(t));e.y=mix(e.fromY,e.homeY,smooth(t));
    if (t===1) lockPounce(e,mark);
  }
}

function lockSpikes(e,mark) {
  e.spikeHeading=Math.atan2(mark.x-e.x,mark.y-e.y);
  phase(e,'spikes',e.boss?.94:.77);
}
function refract(e,t,{mark,danger,difficulty,attackScale,bullet,burn}) {
  if (e.attackPhase==='spikes') {
    e.charge=t;
    if (t<1) return;
    const count=e.boss?2:1;
    const speed=235+difficulty*8;
    for (let i=-count;i<=count;i++) {
      const angle=e.spikeHeading+i*.25;
      if (bullet({x:e.x,y:e.y,vx:Math.sin(angle)*speed,vy:Math.cos(angle)*speed,life:7,r:6,
        type:'kinetic',friendly:false,crystalSpike:true,damage:(7+danger)*attackScale})) e.shots++;
    }
    e.volleyCount++;
    phase(e,'drift',e.boss?1.35:1.6);
  } else if (e.attackPhase==='drift') {
    e.x=mix(e.fromX,clamp(e.homeX+Math.sin(e.phase+e.volleyCount*2)*(e.boss?215:80),65,W-65),smooth(t));
    if (t<1) return;
    if (!e.boss) {
      if (e.volleyCount>=2) phase(e,'depart',1.25);
      else lockSpikes(e,mark);
      return;
    }
    e.bendX=clamp(mark.x+(mark.x>W/2?-112:112),115,W-115);
    e.bendY=clamp((mark.y+e.y)*.5,e.y+90,H*.55);
    e.splitX=clamp(Math.abs(mark.x-e.bendX)/Math.max(150,mark.y-e.bendY),.18,.7)*(H-e.bendY);
    phase(e,'splitLock',1.38);
  } else if (e.attackPhase==='splitLock') {
    e.charge=t;
    if (t===1) { phase(e,'splitBeam',.72); e.shots++; e.beamHitAt=e.age; }
  } else if (e.attackPhase==='splitBeam') {
    if (t===1) phase(e,'cooling',1.8);
    else if (e.age>=e.beamHitAt) {
      e.beamHitAt=e.age+.26;
      burn(wildHazards(e),(7+danger)*attackScale);
    }
  } else if (e.attackPhase==='cooling' && t===1) lockSpikes(e,mark);
  else if (e.attackPhase==='depart') {
    e.y=mix(e.fromY,-80,smooth(t));
    if (t===1) e.dead=true;
  }
}

export function updateWild(e,context) {
  if (e.suppressed) {
    // Interrupt attacks instead of letting a hidden lock fire after an EMP.
    if (e.attackPhase!=='emerge' && e.attackPhase!=='depart') phase(e,'cooling',1.45);
    if (!e.boss && e.attackPhase==='cooling') phase(e,'depart',1);
  }
  const t=clamp((e.age-e.phaseStart)/(e.phaseUntil-e.phaseStart),0,1);
  if (e.attackPhase==='emerge') {
    e.y=mix(e.fromY,e.homeY,smooth(t));
    e.x=e.homeX+Math.sin(e.age*2+e.phase)*48*Math.sin(t*Math.PI);
    if (t===1 && !e.suppressed) {
      if (e.family==='beasts') lockPounce(e,context.mark);
      else lockSpikes(e,context.mark);
    }
  } else if (e.family==='beasts') swim(e,t,context.mark);
  else refract(e,t,context);
}
