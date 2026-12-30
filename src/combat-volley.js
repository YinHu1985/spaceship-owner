import { swingOffset, triggerLinkedFire } from './combat-attachments.js';

// Visit the outermost left/right lanes first, leaving the shortest path last.
export function outsideIn(index, count) {
  const pair = Math.floor(index / 2);
  return index % 2 ? count - 1 - pair : pair;
}

// The muzzle and the flight axis belong to the pilot. Equipment supplies the
// pattern. Both fleets use the same angular spacing and independent impacts.
export function volleyAngles(weapon, time, aim=0) {
  const count=weapon.projectileCount||1;
  const width=weapon.spreadAngle??(24*Math.PI/180);
  const centre=aim+swingOffset(weapon,time);
  return Array.from({length:count},(_,i)=>centre+(count===1?0:(i/(count-1)-.5)*width));
}

export function shotVector(angle,speed,friendly) {
  return {vx:Math.sin(angle)*speed,vy:(friendly?-1:1)*Math.cos(angle)*speed};
}

export function validAttachments(w) {
  const angle=value=>Number.isFinite(value)&&value>0&&value<=Math.PI;
  if(w.clusterCount!==undefined && (w.attackType!=='missile'||w.projectileCount>1||
    !Number.isInteger(w.clusterCount)||w.clusterCount<2||w.clusterCount>7||
    !angle(w.clusterAngle)||!Number.isFinite(w.splitRange)||w.splitRange<=0))return false;
  if(w.swingAngle!==undefined&&(!angle(w.swingAngle)||w.projectilePattern==='ripple'||w.attackType==='missile'))return false;
  if(w.servoAngle!==undefined&&(!angle(w.servoAngle)||w.swingAngle||w.projectilePattern==='ripple'||w.attackType==='missile'))return false;
  if(w.chargeTime!==undefined&&(!Number.isFinite(w.chargeTime)||w.chargeTime<0))return false;
  for(const key of ['range','projectileSpeed','armingDistance','sideDistance']){
    if(w[key]!==undefined&&(!Number.isFinite(w[key])||w[key]<0))return false;
  }
  for(const key of ['burstInterval','beamSpacing','triggerRadius','splashRadius','fragmentSpeed','fragmentRange',
    'turnRate','radius','droneSpeed','droneSeekRadius','convergeDistance','returnDelay','mineDuration','loiterTime','seekRadius']){
    if(w[key]!==undefined&&(!Number.isFinite(w[key])||w[key]<=0))return false;
  }
  if(w.attackType==='missile'&&w.projectileSpeed===0)return false;
  for(const key of ['pierce','pierceOverflow','pierceRetention','splashFactor','linkSaving','slow','afterSlow']){
    if(w[key]!==undefined&&(!Number.isFinite(w[key])||w[key]<0||w[key]>1))return false;
  }
  return w.linkId===undefined||(typeof w.linkId==='string'&&Number.isFinite(w.linkBoost)&&w.linkBoost>0&&w.linkBoost<1);
}
export function energyDue(weapon) {
  return weapon.energyCost * (1 - (weapon.nextSaving || 0));
}
// Commit only once the emitter has accepted the volley. Delayed triggers
// cannot accumulate catch-up shots. A reserve spends charge but never resets
// the regular cooldown or grants a second link benefit on the same cycle.
export function commitVolley(ship, weapon, weapons, tick, delayScale=1, reserve=false) {
  const cost=energyDue(weapon);
  ship.energy=Math.max(0,ship.energy-cost);
  weapon.nextSaving=0;
  if(!reserve){
    const base=weapon.cadenceContinuous&&tick-weapon.nextTick<1-1e-9?weapon.nextTick:tick;
    weapon.nextTick=Math.round((base+weapon.intervalTicks*delayScale)*1e8)/1e8;
    weapon.cadenceContinuous=true;
  }
  weapon.shots++;
  if(!reserve)triggerLinkedFire(weapon,weapons,tick);
  else if(weapon.linkedShot===weapon.shots-1)weapon.linkedShot=weapon.shots;
  return cost;
}
