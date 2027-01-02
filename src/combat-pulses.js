import { COMBAT_WIDTH as W, COMBAT_HEIGHT as H } from './combat-world.js';
import { interruptBoss } from './boss-parts.js';
import { getEnemyModel } from './enemy-types.js';

const visible=e=>!e.dead&&e.y+e.r>=0&&e.y-e.r<=H&&e.x+e.r>=0&&e.x-e.r<=W;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

// Suppression belongs to the ships present at the instant of the pulse.
// Never postpone spawns, freeze flight paths or discard in-flight ordnance.
function interrupt(e,time,duration,afterSlow){
  e.suppressed=true;
  if(e.boss)interruptBoss(e,time,duration);
  else {
    e.stunnedUntil=Math.max(e.stunnedUntil||0,time+duration);
    e.shotAt=Math.max(e.shotAt,e.age+duration);
    e.charge=0;e.aimAngle=null;
  }
  applyAfterSlow(e,time,afterSlow);
}

export function applyAfterSlow(e,time,afterSlow){
  if(!afterSlow)return;
  e.afterSlow=Math.max(time<e.slowUntil?e.afterSlow:0,afterSlow);
  e.slowUntil=e.stunnedUntil+2;
}

export function advanceSuppression(e,time,dt){
  if(!e.stunnedUntil)return;
  e.suppressed=time<e.stunnedUntil;
  if(!e.suppressed&&time<e.slowUntil){
    e.shotAt+=dt*e.afterSlow;
    if(e.phaseUntil>time)e.phaseUntil+=dt*e.afterSlow;
    if(e.survival)e.barrageDelay=(e.barrageDelay||0)+e.afterSlow;
  }
}

/** Fields live in their owner's upward-facing world. The arena reflects
 * coordinates only at the pilot boundary. No timers run outside a tick. */
export function createPulseController({player,enemies,damageEnemy,destroyEnemy,clearShots,opponent,recordWeaponHit,emit}){
  let active=[];
  const show=(kind,time,duration,data)=>active.push({kind,...data,start:time,until:time+duration});
  function blast(point,radius,time){show('blast',time,.23,{x:point.x,y:point.y,radius});}
  function trace(point,width,range,time){show('trace',time,.18,{x:point.x,y:point.y,width,range});}
  const hit=(e,w)=>damageEnemy(e,{type:'beam',damage:w.damage,pierce:w.pierce,x:e.x,y:e.y,weaponId:w.id});
  function fire(w,time,enemyTime=time,decoys=[]){
    const {model,radius,duration}=w;
    const {x,y}=player;
    if(model==='emp_local'||model==='emp_slow'){
      show(model,time,duration,{x,y,radius,slow:w.slow});
      if(model==='emp_local')clearShots(x,y,radius);
      return;
    }
    if(model==='emp_blast'){
      const lock=[...decoys,...enemies].filter(e=>visible(e)&&e.y<y&&distance(player,e)<=w.range)
        .sort((a,b)=>Number(!!b.projection)-Number(!!a.projection)||distance(a,player)-distance(b,player))[0];
      // Lock the location, not an entity reference. A moving target can escape.
      show('lock',time,w.chargeTime,{x:lock?.x??x,y:lock?.y??Math.max(0,y-w.range),radius,
        attack:{damage:w.damage,pierce:w.pierce,id:w.id}});
      return;
    }
    const rival=opponent();
    if(model==='emp_line'||model==='emp_lock'){
      const line=model==='emp_line';
      if(line)trace(player,w.width,w.range,time);
      else emit({type:'emp',x,y});
      for(const e of enemies){
        if(!visible(e))continue;
        if(line){
          if(e.y-e.r>y||y-e.y-e.r>w.range||Math.abs(e.x-x)>w.width/2+e.r)continue;
          hit(e,w);
        }
        if(e.dead)continue;
        if(rival)rival.suppress(duration,w.afterSlow);
        else interrupt(e,enemyTime,duration,w.afterSlow);
      }
      return;
    }
    clearShots(x,y,Infinity);
    for(const e of enemies){
      if(!visible(e))continue;
      if(rival||e.boss){
        hit(e,w);
        if(!w.model&&e.boss&&!e.dead)interrupt(e,enemyTime,2);
      }else{
        recordWeaponHit(w.id,'beam',{blocked:0,shieldDamage:e.shield,hullDamage:e.hp},!getEnemyModel(e.modelId).object);
        destroyEnemy(e,'emp');
      }
    }
    emit({type:'emp',x,y});
  }
  function advance(time){
    if(!active.length)return;
    const previous=active;
    active=[];
    for(const f of previous){
      if(time+1e-9>=f.until){
        if(f.kind==='lock'){
          blast(f,f.radius,time);
          for(const e of enemies)if(visible(e)&&distance(e,f)<=f.radius+e.r)hit(e,f.attack);
        }
        continue;
      }
      if(f.kind==='emp_local'||f.kind==='emp_slow'){
        f.x=player.x;f.y=player.y;
        if(f.kind==='emp_local')clearShots(f.x,f.y,f.radius);
      }
      active.push(f);
    }
  }
  function effectAt(shot){
    let slow=0;
    for(const f of active){
      if(f.kind!=='emp_local'&&f.kind!=='emp_slow')continue;
      if(distance(f,shot)>f.radius)continue;
      if(f.kind==='emp_local')return 1;
      slow=Math.max(slow,f.slow);
    }
    return slow;
  }
  return {fire,advance,blast,trace,effectAt,fields:()=>active.map(({attack,...field})=>field)};
}
