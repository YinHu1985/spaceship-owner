import { swingOffset } from './combat-attachments.js';
import { weaponProjectilesPerShot } from './combat-guidance.js';
import { isDrone, DRONE_MUZZLE_Y } from './combat-drones.js';
import { sweepRippleHits } from './combat-ripple.js';
import { volleyAngles, shotVector } from './combat-volley.js';
import { COMBAT_STEP as STEP, COMBAT_HEIGHT as H, COMBAT_WIDTH as W } from './combat-world.js';

const hullId = target => target.bossId ?? target.id;
const radius = target => target.coreRadius ?? target.r;
const ticks = duration => Math.round((duration || 0) / STEP);
const separation = (a,b) => Math.hypot(a.x-b.x, a.y-b.y);

/** Snapshot the useful mechanical fields, never the whole cockpit or timer. */
export function payload(w) {
  return {
    weaponId:w.id, model:w.model, type:w.attackType, friendly:true, damage:w.damage,
    range:w.range, travelled:0, pierce:w.pierce, splashFactor:w.splashFactor,
    ...(w.pierceOverflow?{pierceOverflow:w.pierceOverflow}:{}),
    splashRadius:w.splashRadius, triggerRadius:w.triggerRadius,
  };
}

const visible = e=>!e.dead&&!(e.hp<=0||e.y+e.r<0||e.x+e.r<0||e.x-e.r>W||e.y-e.r>H);

// Both beams stay parallel. Select the nearest real muzzle so a narrow
// target isn't permanently centred in the gap between the two beams.
function servoAim(w, muzzles, targets){
  let aim=0, nearest=Infinity, decoy=false, focused=false;
  const barrels=w.beamSpacing?muzzles.length:1;
  for(const e of targets){
    if(!visible(e)||decoy&&!e.projection||focused&&!e.focused&&!e.projection)continue;
    for(let i=0;i<barrels;i++){
      const m=muzzles[i], dx=e.x-m.x, dy=m.y-e.y;
      if(dy<=0)continue;
      const angle=Math.atan2(dx,dy);
      if(Math.abs(angle)>w.servoAngle+1e-9)continue;
      const distance=Math.hypot(dx,dy);
      if(distance>w.range+radius(e)+(w.triggerRadius||w.width/2||4))continue;
      if(distance>=nearest&&(decoy||!e.projection)&&(focused||!e.focused))continue;
      aim=angle;
      nearest=distance;
      decoy=!!e.projection;
      focused=!!e.focused;
    }
  }
  return aim;
}

function barrels(weapon, player, wing, time, targets=[]) {
  const centre=swingOffset(weapon,time);
  const fromDrone=isDrone(weapon);
  const drones=fromDrone?wing.ready(weapon.id,time):[];
  const spread=weapon.projectilePattern==='spread'?volleyAngles(weapon,time):null;
  const pair=weapon.droneCount>1;
  const count=pair?drones.length:weaponProjectilesPerShot(weapon);
  const muzzles=[];
  for(let i=0;i<count;i++){
    const drone=drones[pair?i:0];
    if(fromDrone&&!drone)continue;
    const side=i===0?-1:1, cross=weapon.model==='dual_heavy';
    const offset=side * (cross?48:(weapon.beamSpacing||0)/2);
    const angle=cross?-side*Math.atan2(48,weapon.convergeDistance):(spread?.[i]??centre);
    const x=drone?drone.x:player.x+weapon.offset+offset;
    const y=drone?drone.y+DRONE_MUZZLE_Y:player.y+(weapon.attackType==='missile'?4:-29);
    muzzles.push({x,y,angle,drone});
  }
  if(weapon.servoAngle&&muzzles.length){
    const aim=servoAim(weapon,muzzles,targets);
    for(const m of muzzles)m.angle+=aim;
  }
  return muzzles;
}

/** A real target must be inside the mount's working envelope before it can
 * reserve the battery. Manual fire and pre-positioned ordnance skip this. */
export function inFiringArc(w, player, wing, time, targets) {
  if(!w.range || w.mineDuration || w.loiterTime || w.behavior==='emp')return true;
  const muzzles=barrels(w,player,wing,time,targets);
  for(const target of targets){
    if(!visible(target))continue;
    for(const m of muzzles){
      const dx=target.x-m.x, dy=m.y-target.y, r=radius(target);
      if(dy< -r || dy>w.range+r)continue;
      if(w.attackType==='missile'){
        if(Math.hypot(dx,dy)<=w.range+r) return true;
        continue;
      }
      if(w.projectilePattern==='ripple'){
        const half=w.rippleMaxWidth*.5*Math.min(1,(dy+r)/w.rippleGrowthDistance);
        if(Math.abs(dx)<=half+r)return true;
        continue;
      }
      const along=dy*Math.cos(m.angle)+dx*Math.sin(m.angle);
      const across=dx*Math.cos(m.angle)-dy*Math.sin(m.angle);
      const tolerance=r+(w.triggerRadius||w.width/2||4);
      if(along+tolerance>=(w.armingDistance||0)&&along<=w.range+tolerance&&Math.abs(across)<=tolerance)return true;
    }
  }
  return false;
}

/** A volley is paid at the trigger. Keep its direction, shot parameters and
 * reservations through mode changes. Only the tachyon return locks the line
 * in world space. Subsequent shells leave the moving ship or fighter. */
export function createGunQueue({player,wing,counts,canFitShots,bullet,ray,telemetry}){
  let pending=[];
  function release({shot,id,trace,offset,drone}){
    if(trace)ray(shot);
    else {
      counts.reserved--;
      if(drone){
        if(drone.repairing)return;
        shot.x=drone.x;shot.y=drone.y+DRONE_MUZZLE_Y;
        drone.flash=1;
      }else{
        shot.x=player.x+offset;shot.y=player.y-29;
      }
      if(!bullet(shot))return;
    }
    telemetry.recordProjectile(id);
  }
  function start(w,tick,time,targets){
    const muzzles=barrels(w,player,wing,time,targets);
    const trace=w.model==='beam_red';
    if(!muzzles.length||(!trace&&!canFitShots(muzzles.length)))return false;
    for(const [i,m] of muzzles.entries()){
      const speed=w.projectileSpeed || (w.attackType==='beam'?740:640);
      const ripple=w.projectilePattern==='ripple';
      const shot={
        ...payload(w),x:m.x,y:m.y,...shotVector(m.angle,speed,true),
        life:w.range?w.range/speed+1:3, r:(w.width||8)/2,
        armingDistance:w.armingDistance, mineDuration:w.mineDuration,
        ...(m.drone?{fromDrone:true}:{}),
        ...(w.pierceRetention?{pierceRetention:w.pierceRetention,hitIds:[]}:{}),
        ...(ripple?{projectilePattern:'ripple',rippleMaxWidth:w.rippleMaxWidth,
          rippleGrowthDistance:w.rippleGrowthDistance,rippleDistance:0,rippleHitIds:[]}:{}),
      };
      const charge=ticks(w.chargeTime);
      const delay=charge+ticks(i*(w.returnDelay||w.burstInterval||0));
      const entry={shot,id:w.id,trace,due:tick+delay,started:tick,charge,offset:m.x-player.x,drone:m.drone};
      if(!trace)counts.reserved++;
      if(delay)pending.push(entry);
      else release(entry);
    }
    return true;
  }
  function advance(tick){
    if(!pending.length)return;
    pending=pending.filter(entry=>{
      if(tick<entry.due)return true;
      release(entry);
      return false;
    });
  }
  function charge(id,tick){
    const entry=pending.find(s=>s.id===id&&s.charge>0&&tick<s.started+s.charge);
    return entry?(tick-entry.started)/entry.charge:0;
  }
  function cancel(){
    for(const s of pending)if(!s.trace)counts.reserved--;
    pending=[];
  }
  return {start,advance,charge,cancel};
}

/** Move up to the exact end of a projectile's path. Leave it alive until
 * the final swept collision pass, including a contact exactly at range. */
export function moveShot(b,dt){
  if(b.orbit)return;
  if(b.mined){b.life-=dt;return;}
  // A side rail pays for its initial banking arc in time and exposure.
  // Its main range budget starts once it commits to forward guidance.
  const opening=b.banking&&b.sideDistance;
  let distance=Math.hypot(b.vx,b.vy)*dt;
  if(b.range&&!opening){
    const left=b.range-b.travelled;
    if(distance>=left){
      dt*=Math.max(0,left)/distance;
      distance=left;
      b.expired=true;
    }
    b.travelled+=distance;
  }
  b.x+=b.vx*dt;b.y+=b.vy*dt;
  if(!opening)b.life-=dt;
  if(b.projectilePattern==='ripple')b.rippleDistance+=distance;
  if(b.expired&&b.mineDuration){
    b.vx=b.vy=0;b.mined=true;b.expired=false;b.life=b.mineDuration;
  }
}

// First intersection along the swept segment. A fast rail slug or a whole
// instantaneous beam can traverse a small target between successive frames.
function contact(from,shot,target,extra){
  const x=target.x-from.x,y=target.y-from.y,dx=shot.x-from.x,dy=shot.y-from.y;
  const reach=radius(target)+extra;
  if(Math.abs(x)>Math.abs(dx)+reach||Math.abs(y)>Math.abs(dy)+reach)return null;
  const length2=dx*dx+dy*dy, dot=x*dx+y*dy, gap=x*x+y*y-reach*reach;
  if(gap<=0)return 0;
  if(!length2||dot<=0)return null;
  const discriminant=dot*dot-length2*gap;
  if(discriminant<0)return null;
  const entry=(dot-Math.sqrt(discriminant))/length2;
  return entry<=1?entry:null;
}

function rippleHits(b,from,targets,damage){
  const candidates=targets.filter(e=>!e.dead&&!b.rippleHitIds.includes(hullId(e)));
  const hits=sweepRippleHits({from,to:{x:b.x,y:b.y,distance:b.rippleDistance},
    maxWidth:b.rippleMaxWidth,growthDistance:b.rippleGrowthDistance,initialWidth:0},
    candidates.map(e=>({id:e.id,x:e.x,y:e.y,r:radius(e)})));
  for(const hit of hits){
    const e=candidates.find(e=>e.id===hit.id);
    if(e.dead||b.rippleHitIds.includes(hullId(e)))continue;
    b.rippleHitIds.push(hullId(e));
    damage(e,{...b,x:e.x,y:e.y});
  }
}

function splash(b,impact,primary,targets,damage,blast){
  if(!b.splashRadius)return;
  blast(impact,b.splashRadius);
  const hit=new Set([hullId(primary)]);
  for(const e of targets){
    if(e.dead||hit.has(hullId(e)))continue;
    const falloff=1-separation(impact,e)/b.splashRadius;
    if(falloff<=0)continue;
    hit.add(hullId(e));
    damage(e,{...b,...impact,damage:b.damage*(b.splashFactor??.6)*falloff});
  }
}

export function resolveProjectile(b,from,targets,damage,blast){
  if(b.projectilePattern==='ripple')return rippleHits(b,from,targets,damage);
  if((b.mineDuration&&!b.mined)||b.travelled<b.armingDistance)return;
  if(b.mined)from=b;
  if(b.armingDistance){
    // Clip the first live segment at the fuse. A target just behind that
    // boundary cannot be hit retroactively by a fast projectile.
    const length=separation(from,b);
    if(length>0&&b.travelled-length<b.armingDistance){
      const active=(b.travelled-b.armingDistance)/length;
      from={x:b.x+(from.x-b.x)*active,y:b.y+(from.y-b.y)*active};
    }
  }
  const hits=[];
  for(const e of targets){
    if(e.dead||b.hitIds?.includes(hullId(e)))continue;
    const entry=contact(from,b,e,b.triggerRadius||b.r);
    if(entry!==null)hits.push({e,entry});
  }
  hits.sort((a,c)=>a.entry-c.entry||separation(a.e,b)-separation(c.e,b));
  for(const {e,entry} of hits){
    if(e.dead||b.hitIds?.includes(hullId(e)))continue;
    const impact={x:from.x+(b.x-from.x)*entry,y:from.y+(b.y-from.y)*entry};
    damage(e,{...b,...impact});
    splash(b,impact,e,targets,damage,blast);
    if(!b.pierceRetention){b.dead=true;return;}
    b.hitIds.push(hullId(e));
    b.damage*=b.pierceRetention;
  }
}
