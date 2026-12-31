// A powered test range. Trigger on cooldown and steer the muzzles at the targets
// in each lane. Cadence, bursts, velocities, guidance and collision use game code.
import { resolveItem } from '../src/equipment.js';
import { starterLayout, starterCargo } from '../src/starter-layout.js';
import { abilityProfile } from '../src/hull-abilities.js';
import { COMBAT_STEP as step, COMBAT_WIDTH as W, COMBAT_HEIGHT as H } from '../src/combat-world.js';
import { createGunQueue, moveShot, payload, resolveProjectile } from '../src/combat-ballistics.js';
import { commitVolley, shotVector } from '../src/combat-volley.js';
import { createMissileSalvo } from '../src/missile-salvo.js';
import { createLaunchDistance, guidanceStart, missileBody, selectMissileTarget,
  shapeMissileLaunch, updateMissileGuidance } from '../src/combat-guidance.js';
import { rng } from '../src/random.js';

function rack(type,offsets,affixes={},spare=false) {
  const {weapon,name}=resolveItem({type,affixes});
  return {...weapon,name,offsets,spare};
}
const starter=starterLayout('spinal').map(([type])=>type).filter(type=>resolveItem(type).weapon);
const spare=starterCargo('spinal').find(type=>resolveItem(type).weapon);
const rapid={rate:1,velocity:1,burst:.5};
export const loadouts={
  starter:[...starter.map((type,i)=>rack(type,[i?19:-19])),rack(spare,[0],{},true)],
  rapid:[rack('beam_uv',[-27,27,-10,10],rapid),rack('coil',[-36,36],rapid),rack('swarm',[-44,44],rapid)],
};
export function rateOfFire(racks) {
  return racks.reduce((n,w)=>n+(w.spare?0:w.offsets.length*(w.projectileCount||1)/w.interval),0);
}

export function createBattery(frame,effect,damage) {
  const {player,preset}=frame;
  const profile=abilityProfile('spinal',preset==='rapid'?5:0);
  const beam=frame.weapons[0];
  const counts={reserved:0}, random=rng('range flight'), distance=createLaunchDistance('range boost');
  let weapons, guns, missiles, trigger, fireAt;

  function release(shot) {
    const tint=shot.guided?'blue':shot.type==='beam'?'cyan':'gold';
    shot.tint=tint;
    shot.age=0;
    if(shot.guided)shot.trail=[];
    frame.bullets.push(shot);
    effect('muzzle',shot.x,shot.y,shot.guided?18:shot.type==='beam'?25:29,tint);
    return true;
  }
  function launch(w,index,angle,lane) {
    const tick=frame.simTick;
    const m={...payload(w),...missileBody(w),x:player.x+w.offset,y:player.y+4,
      ...shotVector(angle,w.projectileSpeed,true),speed:w.projectileSpeed,turnRate:w.turnRate,
      r:6,life:w.range/w.projectileSpeed+1,guided:true};
    const target=selectMissileTarget(m,frame.enemies,frame.bullets,W,H);
    m.targetId=target?.id;
    const run=shapeMissileLaunch(m,target,lane,(w.shots+index)%2?1:-1,distance(tick),random,W);
    m.guidanceTick=guidanceStart(tick,m,run);
    release(m);
  }
  function reset() {
    const {mode,simTick}=frame;
    const active=loadouts[preset].filter(w=>mode==='all'?!w.spare:mode===w.attackType);
    weapons=active.flatMap(w=>w.offsets.map((offset,i)=>({
      ...w,offset,id:w.model+i,shots:0,mode:'auto',servoAngle:Math.PI/2,
      // Scale damage to the demonstration targets so each wave lasts long
      // enough for comparisons. Stagger the banks within a single cycle.
      damage:w.attackType==='missile'?3:w.attackType==='beam'?2:2.5,
      intervalTicks:w.interval/step,nextTick:simTick+i*w.interval/step/w.offsets.length,
    })));
    counts.reserved=0;
    guns=createGunQueue({player,counts,canFitShots:()=>true,bullet:release,telemetry:{recordProjectile(){}}});
    missiles=createMissileSalvo(counts,launch);
    beam.width=profile.beamWidth;
    beam.activeUntil=0;
    frame.ability={charging:false};
    trigger=simTick+(mode==='all'?Math.round(5/step):0);
    fireAt=Infinity;
  }
  function fire(tick,live,core) {
    missiles.advance(tick);
    guns.advance(tick);
    for(const w of weapons) {
      if(w.nextTick>tick)continue;
      if(w.attackType==='missile') {
        if(tick<missiles.readyTick())continue;
        missiles.start(w,weapons,tick,frame.elapsed,()=>1,0);
      } else {
        const side=Math.sign(w.offset);
        const wing=live.find(e=>e.side===side&&!e.slot)??live.find(e=>e.side===side);
        const aimWing=w.attackType==='kinetic'?w.shots%3!==2:Math.abs(w.offset)>20;
        const target=(aimWing?wing:core)??core??wing??live[0];
        guns.start(w,tick,frame.elapsed,[target]);
      }
      commitVolley(player,w,weapons,tick);
    }
    if((frame.mode==='all'||frame.mode==='axial')&&core&&tick>=trigger) {
      fireAt=tick+Math.round(.45/step);
      beam.activeUntil=tick+Math.round(profile.duration/step)-1;
      // In the dedicated preview replay the ability without waiting 30–45 s.
      trigger=frame.mode==='axial'?beam.activeUntil+60:tick+Math.round(profile.cooldown/step);
    }
    frame.ability.charging=tick<fireAt&&tick<=beam.activeUntil;
    if(core&&tick>=fireAt&&tick<=beam.activeUntil&&(tick-fireAt)%9===0) {
      damage(core,frame.mode==='axial'?5:2);
      effect('hit',core.x+Math.cos(tick)*34,core.y+69,34,'violet');
    }
  }
  function update(b) {
    b.age+=step;
    if(b.guided) {
      b.trail.push(b.x,b.y);
      if(b.trail.length>46)b.trail.splice(0,2);
      updateMissileGuidance(b,frame.enemies,frame.bullets,W,H,frame.simTick,step);
    }
    const from={x:b.x,y:b.y};
    moveShot(b,step);
    resolveProjectile(b,from,frame.enemies,(e,hit)=>{
      damage(e,hit.damage);
      effect('hit',hit.x,hit.y,b.guided?37:19,b.tint);
    },()=>{});
    if(b.expired||b.life<=0)b.dead=true;
  }
  reset();
  return {reset,fire,update};
}
