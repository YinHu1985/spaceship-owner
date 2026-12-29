import { COMBAT_STEP } from './combat-world.js';

const EPSILON=1e-9;
const positive=n=>Number.isFinite(n)&&n>0;

export function validPointDefenses(guns){
  if(!Array.isArray(guns))return false;
  const ids=new Set();
  for(const gun of guns){
    if(!gun||typeof gun.id!=='string'||!gun.id||ids.has(gun.id)||
      !positive(gun.antiAir)||!positive(gun.interceptPower)||!positive(gun.interceptRange)||
      !Number.isFinite(gun.interceptEnergyCost)||gun.interceptEnergyCost<0)return false;
    ids.add(gun.id);
  }
  return true;
}

// A cluster must be stopped before release. This moves its deadline forward
// without giving a short-range mount extra reach. Prefer torpedoes in a close
// race, but a light round about to hit can still draw fire first.
function threat(defender,target,radius,range){
  if(target.dead||target.type!=='missile'||!(target.hp>0))return;
  const warhead=target.modelId==='warhead';
  if(target.modelId&&!warhead&&!target.missileClass)return; // Missile-carrying ships.
  const dx=defender.x-target.x,dy=defender.y-target.y;
  const distance=Math.hypot(dx,dy);
  const gap=distance-radius;
  if(gap>range)return;
  const remaining=gap-(target.splitRange??target.r??0);
  // Campaign warheads store forward speed separately from lateral velocity.
  const vy=warhead?target.speed:target.vy;
  const closing=vy==null&&target.vx==null?target.speed:
    (dx*(target.vx||0)+dy*(vy||0))/distance;
  if(remaining>0&&closing<=0&&target.ballistic)return;
  const eta=remaining<=0?0:closing>0&&!target.orbit?remaining/closing:Infinity;
  const lead=target.missileClass==='torpedo'?.1:target.missileClass==='heavy'?.05:0;
  return {target,gap,priority:Math.max(eta/2,eta-lead)};
}

// Pick the weakest gun that can finish the target in one shot. If none
// can, hit with the strongest and reconsider the remainder immediately.
function selectGun(ready,gap,hp){
  let best=-1;
  for(let i=0;i<ready.length;i++){
    const gun=ready[i];
    if(gun.interceptRange<gap)continue;
    best=i;
    if(gun.interceptPower+EPSILON>=hp)break;
  }
  return best;
}

/** One controller per firing origin. No shared cooldown or launch budget. The caller
 * owns each live target and supplies only opposing fire in local coordinates. */
export function createPointDefense(){
  const readyAt=new Map();
  let guns=[];
  function equip(next){
    // Keep the ID clock even while its mount is switched off or absent.
    guns=next.filter(g=>g.mode!=='off').map(g=>({...g})).sort((a,b)=>
      a.interceptPower-b.interceptPower||a.interceptEnergyCost-b.interceptEnergyCost||a.interceptRange-b.interceptRange);
  }
  function fire({defender,targets,elapsed,pay,onHit,radius=defender.r||0}){
    if(defender.dead||defender.suppressed||!guns.length||!targets.length)return 0;
    const ready=guns.filter(g=>(readyAt.get(g.id)??0)<=elapsed+EPSILON);
    if(!ready.length)return 0;
    const range=Math.max(...ready.map(g=>g.interceptRange));
    const threats=[];
    for(const target of targets){
      const candidate=threat(defender,target,radius,range);
      if(candidate)threats.push(candidate);
    }
    threats.sort((a,b)=>a.priority-b.priority||a.target.hp-b.target.hp||a.gap-b.gap);
    let shots=0;
    for(const {target,gap} of threats){
      while(!target.dead&&ready.length){
        const index=selectGun(ready,gap,target.hp);
        if(index<0)break;
        const [gun]=ready.splice(index,1);
        if(!pay(gun))continue;
        // Preserve fractional tick cadence during continuous fire. Idle time
        // and failed payment can never accumulate a backlog of shots.
        const last=readyAt.get(gun.id);
        const start=elapsed-last<COMBAT_STEP-EPSILON?last:elapsed;
        readyAt.set(gun.id,start+Math.max(COMBAT_STEP,1/gun.antiAir));
        const before=target.hp,remaining=before-gun.interceptPower;
        target.hp=remaining<=EPSILON?0:remaining;
        if(!target.hp)target.dead=true;
        shots++;
        onHit(gun,target,before-target.hp,!target.hp);
      }
      if(!ready.length)break;
    }
    return shots;
  }
  return {equip,fire};
}
