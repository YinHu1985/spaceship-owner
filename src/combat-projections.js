import { CATALOG } from './catalog.js';
import { COMBAT_HEIGHT as H, COMBAT_STEP as STEP } from './combat-world.js';
import { createGunQueue, inFiringArc } from './combat-ballistics.js';
import { isDrone } from './combat-drones.js';
import { isGuidedMissile, weaponProjectilesPerShot } from './combat-guidance.js';
import { createMissileSalvo } from './missile-salvo.js';
import { commitVolley } from './combat-volley.js';

const normalDelay=()=>1;

// Projections are firing positions, never damageable entities. Each has a
// frozen loadout and independent rail and gun queues, sharing the shot budget.
export function createPhaseProjector({counts,canFitShots,bullet,ray,telemetry,launchMissile,weaponSound}){
  let serial=0;
  const copies=[];
  function cast(player,weapons,tick,until,projectionScale=.5){
    const origin={x:player.x,y:player.y,energy:0};
    const guns=createGunQueue({player:origin,counts,canFitShots,bullet,ray,telemetry});
    const salvo=createMissileSalvo(counts,(...args)=>launchMissile(...args,origin));
    const mounted=weapons.filter(w=>w.mode!=='off'&&!isDrone(w)&&w.damage>0&&
      (!w.behavior||w.behavior==='projectile')).map(w=>({
        ...w,id:w.id+'/phase',type:'相位投影 · '+(CATALOG[w.type]?.name||w.type||'舰炮'),
        mode:'auto',damage:w.damage*projectionScale,energyCost:0,nextTick:tick,shots:0,
        nextSaving:0,linkedShot:undefined,linkTick:undefined,cadenceContinuous:false,
      }));
    mounted.forEach(telemetry.register);
    copies.push({id:'projection-'+(++serial),origin,until,guns,salvo,mounted});
  }
  function expire(tick){
    while(copies.length&&copies[0].until<=tick){
      const copy=copies.shift();
      copy.guns.cancel();
      copy.salvo.cancel();
    }
  }
  function fire(tick,time,targets){
    for(const {origin,guns,salvo,mounted} of copies){
      guns.advance(tick);
      salvo.advance(tick);
      for(const w of mounted){
        if(w.nextTick>tick||!inFiringArc(w,origin,null,time,targets))continue;
        if(isGuidedMissile(w)){
          if(tick<salvo.readyTick()||!canFitShots(weaponProjectilesPerShot(w)))continue;
          salvo.start(w,mounted,tick,time,normalDelay,0);
        }else if(!guns.start(w,tick,time,targets))continue;
        commitVolley(origin,w,mounted,tick);
        telemetry.recordVolley(w);
        weaponSound?.(w);
      }
    }
  }
  return {
    cast,fire,expire,
    latest:()=>copies.at(-1)?.origin,
    view:tick=>copies.map(({id,origin,until})=>({id,x:origin.x,y:origin.y,remaining:(until-tick)*STEP})),
    mirrored:r=>copies.map(({id,origin})=>({id,x:origin.x,y:H-origin.y,r,hp:1,modelId:'rival',projection:true})).reverse(),
  };
}
