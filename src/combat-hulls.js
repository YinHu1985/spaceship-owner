import { HULL_TYPES } from './hull-types.js';
import { abilityProfile } from './hull-abilities.js';
import { COMBAT_WIDTH as W, COMBAT_HEIGHT as H, COMBAT_STEP as STEP } from './combat-world.js';
import { isDrone } from './combat-drones.js';
import { ARENA_HIT_RADIUS } from './arena-combat.js';

const ticks = seconds => Math.round(seconds / STEP);
const seconds = duration => Math.max(0, duration) * STEP;
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
const distance = (a, b) => Math.hypot(a.x-b.x, a.y-b.y);
const regular = w => w.mode !== 'off' && !isDrone(w) && (!w.behavior || w.behavior === 'projectile');
const panelStrength = stats => 32 + Math.sqrt(Math.max(0, stats.shield || 0)) * 3;
const impactDamage = stats => Math.round(85 + Math.sqrt(stats.armor || 0) * 6 + Math.sqrt(stats.speed || 0) * 16);

export function orbitOffset(age, side, radius) {
  const angle=age*.92 + side*Math.PI;
  return { dx:Math.cos(angle)*radius, dy:Math.sin(angle)*radius };
}

// One controller per ship, outside the inventory. Equipment toggles cannot
// replace it, refill its cooldown or repair a broken panel.
export function createHullController(stats, player, arena, damageScale, prefix, canPower, projector,
  ability=abilityProfile(stats.hullType, stats.abilityLevel)) {
  const type=stats.hullType, def=HULL_TYPES[type];
  let tick=0, next=0, until=0, trigger=-Infinity;
  const grazed=type==='interceptor'?new WeakSet():null;
  const grazeCredits=[];
  let grazes=0,lastGraze=-Infinity;
  let previousX=player.x,previousY=player.y;
  let reserveCursor=0;
  const barrage=type==='arsenal'?new Map():null;
  const { maxCharges }=ability;
  let charges=maxCharges;
  const cooldown=ticks(ability.cooldown);
  const panelMax=()=>panelStrength(stats)*ability.panelScale;
  const panels=type==='guardian'?[0,1].map(side=>({side,hp:panelMax(),readyAt:0})):[];
  const contacts=new Set();
  const dashLeg=ticks(ability.duration / 2);
  let dash=null;
  let dashFromX,dashFromY;
  const crossing=()=>type==='assault'&&trigger>=0&&tick<=until;
  const attack={id:prefix+'hull-'+type,type:def?.abilityName,energyCost:0,attackType:type==='assault'?'kinetic':'beam'};
  const beam={...attack,behavior:'sustained',mode:'manual',width:ability.beamWidth,damage:ability.beamDamage,activeUntil:-1,beamTickInterval:ticks(.15),beamTick:Infinity};
  const scout={id:prefix+'hull-carrier',hullScout:true,family:'drone',attackType:'beam',type:'舰载截击机',damage:10,interval:.55,mode:'auto',energyCost:0};
  const scouts=ability.extraScout?[scout,{...scout,id:scout.id+'-2'}]:[scout];
  const active = () => tick < until;
  const slowing = () => type==='interceptor' && active();
  const sortie = () => type==='carrier' && active();
  const boosted = () => type==='energy' && active();

  function updatePanels() {
    for(const panel of panels) {
      const max=panelMax();
      if(panel.hp<=0 && tick>=panel.readyAt)panel.hp=max;
      panel.hp=Math.min(max,panel.hp);
      const offset=orbitOffset(tick*STEP,panel.side,67);
      Object.assign(panel,{x:player.x+offset.dx,y:player.y+offset.dy,r:23,max});
    }
  }
  updatePanels();

  // Test both trajectories over the same tick. An arena dash can move more
  // than a ship diameter between samples, even on the last step back home.
  function dashDistance(body,from=body) {
    const x=from.x-dashFromX,y=from.y-dashFromY;
    const dx=body.x-player.x-x,dy=body.y-player.y-y;
    const t=clamp(-(x*dx+y*dy)/(dx*dx+dy*dy||1),0,1);
    return Math.hypot(x+t*dx,y+t*dy);
  }
  function absorb(b,from) {
    if(crossing()){
      const radius=arena?ARENA_HIT_RADIUS:b.barrage?5:12;
      return dashDistance(b,from)<=radius+b.r;
    }
    const panel=panels.find(p=>p.hp>0 && distance(p,b)<=p.r+b.r);
    if(!panel)return false;
    panel.hp=Math.max(0,panel.hp-b.damage*damageScale);
    if(!panel.hp)panel.readyAt=tick+ticks(ability.panelRepair);
    return true;
  }

  function update(time, weapons) {
    tick=time;
    previousX=player.x;previousY=player.y;
    projector?.expire(tick);
    if(tick>=next && charges<maxCharges){
      charges++;
      if(charges<maxCharges)next+=cooldown;
    }
    if(type==='arsenal')for(const w of weapons) {
      if(!regular(w))continue;
      // Keep the held-gun bonus. Snap every full round to the exact tick
      // so a floating-point remainder cannot postpone a salvo.
      const amount=(w.reserve??ability.initialReserve)+(w.nextTick<=tick?4:1)*STEP/ability.loadSeconds;
      const nearest=Math.round(amount);
      w.reserve=Math.min(ability.reserveMax,Math.abs(nearest-amount)<1e-9?nearest:amount);
    }
  }
  function block(weapons) {
    if(!def)return '未搭载舰型能力';
    if(type!=='phase'&&(active()||dash))return '能力生效中';
    if(!charges)return '舰型能力冷却中';
    if(type==='arsenal'){
      const racks=weapons.filter(w=>regular(w)&&w.reserve>=1);
      if(!racks.length)return '无可用储备';
      if(!racks.some(canPower))return '能量不足';
    }
    return '';
  }
  function activate({weapons, direction, telemetry, sound}) {
    const reason=block(weapons);
    if(reason)return {ok:false,message:reason};
    if(charges===maxCharges)next=tick+cooldown;
    charges--;
    trigger=tick;
    until=tick+ticks(ability.duration);
    if(type==='phase'){
      projector.cast(player,weapons,tick,until,ability.projectionScale);
    }else if(type==='arsenal'){
      // A held weapon can reload faster than a trained salvo lasts. Newly
      // loaded rounds stay in the magazine for the next activation.
      barrage.clear();
      for(const w of weapons)if(regular(w))barrage.set(w.id,Math.floor(w.reserve));
    }else if(type==='assault'){
      contacts.clear();
      dashFromX=player.x;dashFromY=player.y;
      const d=Math.hypot(direction.x,direction.y)||1;
      const len=arena?Math.max(270, (player.y-45)/Math.max(.45,-direction.y/d)):340;
      dash={x:player.x,y:player.y,toX:clamp(player.x+direction.x/d*len,32,W-32),
        toY:clamp(player.y+direction.y/d*len,55,H-45),damage:impactDamage(stats)*ability.impactScale};
      telemetry.recordVolley(attack);
    }else if(type==='spinal'){
      beam.beamTick=tick+ticks(.45);
      beam.activeUntil=until-1;
      beam.damage=ability.beamDamage*(1+(stats.aiDamageBonus||0));
      telemetry.recordVolley(beam);
    }else if(ability.restorePanels){
      for(const panel of panels){panel.hp=panel.max;panel.readyAt=0;}
    }else if(ability.restoreEnergy && stats.energy>0){
      player.energy=Math.min(stats.energy,player.energy+stats.energy*ability.restoreEnergy);
    }
    sound({type:'weapon',attackType:attack.attackType,weaponId:attack.id,behavior:type==='spinal'?'sustained':type,damage:beam.damage??30});
    return {ok:true};
  }

  // The CPU sees the same positions, telegraphs and cooldowns as the pilot.
  function plan({enemies, threats, hazards, weapons}) {
    if(block(weapons))return null;
    const ahead=enemies.filter(e=>!e.dead&&e.y>0&&e.y<player.y-25&&e.x>=0&&e.x<=W);
    const boss=ahead.find(e=>e.boss||arena);
    if(type==='interceptor'){
      const near=threats.filter(b=>!b.friendly&&!b.dead&&distance(b,player)<230);
      const danger=near.some(b=>b.type==='missile'||Math.hypot(b.x+.2*b.vx-player.x,b.y+.2*b.vy-player.y)<60);
      return danger||near.length>=3||hazards.some(h=>Math.abs(h.x-player.x)<h.width&&h.timeToFire<.7)?{}:null;
    }
    if(type==='phase'){
      if(!ahead.length||tick-trigger<ticks(1))return null;
      const aligned=ahead.some(e=>Math.abs(e.x-player.x)<e.r+38);
      const incoming=threats.some(b=>!b.dead&&!b.friendly&&b.type==='missile'&&distance(b,player)<320);
      return incoming||aligned&&(boss||ahead.length>=2)&&(!active()||boss)?{}:null;
    }
    if(type==='guardian'){
      const beam=hazards.some(h=>Math.abs(player.x-h.x)<h.width/2+16&&h.timeToFire<.32);
      const close=ahead.some(e=>distance(e,player)<e.r+180);
      const incoming=threats.some(b=>{
        if(b.friendly||b.dead)return false;
        const dx=player.x-b.x,dy=player.y-b.y;
        const t=clamp((dx*b.vx+dy*b.vy)/(b.vx*b.vx+b.vy*b.vy||1),0,.35);
        return Math.hypot(dx-t*b.vx,dy-t*b.vy)<(b.r||0)+30;
      });
      return beam||close||incoming?{}:null;
    }
    if(!ahead.length)return null;
    if(type==='spinal')return boss&&Math.abs(player.x-boss.x)<boss.r+24?{}:null;
    if(type==='assault'){
      if(tick-trigger<ticks(2))return null;
      const target=arena?boss:ahead.find(e=>!e.surface&&distance(e,player)<315&&(e.boss||charges===maxCharges));
      if(!target||Math.abs(target.x-player.x)>180)return null;
      return {x:target.x-player.x,y:target.y-player.y};
    }
    return boss||ahead.length>=3?{}:null;
  }

  function moveDash() {
    if(!dash)return false;
    dashFromX=player.x;dashFromY=player.y;
    if(tick>=until){
      player.x=dash.x;player.y=dash.y;
      dash=null;
      return true;
    }
    const progress=(tick-trigger)/dashLeg;
    const t=progress<1?progress:2-progress;
    player.x=dash.x+(dash.toX-dash.x)*t;
    player.y=dash.y+(dash.toY-dash.y)*t;
    return true;
  }
  function impact(enemies,damageEnemy) {
    if(!dash||tick>trigger+dashLeg)return;
    for(const e of enemies){
      if(e.dead||e.surface||contacts.has(e.id)||dashDistance(e)>e.r+25)continue;
      contacts.add(e.id);
      e.contactAt=tick*STEP+.55;
      damageEnemy(e,{weaponId:attack.id,type:'kinetic',damage:dash.damage,x:player.x,y:player.y});
    }
  }
  function volley(weapons,emitWeapon) {
    if(type!=='arsenal'||!active()||tick===trigger)return;
    // Resume after the last successful rack so every launcher gets a turn
    // before one spends multiple reserves, even if the barrage runs out of time.
    const start=reserveCursor;
    for(let i=0;i<weapons.length;i++){
      const index=(start+i)%weapons.length, w=weapons[index];
      const rounds=barrage.get(w.id);
      if(!rounds||!regular(w)||w.reserve<1||!canPower(w))continue;
      // Missile rails have their own cadence; polling them only on gun ticks
      // would miss free slots during the barrage.
      if(w.attackType!=='missile'&&(tick-trigger)%6!==1)continue;
      if(!emitWeapon(w,until-tick))continue;
      barrage.set(w.id,rounds-1);
      w.reserve--;
      if(w.attackType==='missile')reserveCursor=index+1;
    }
  }
  function speedScale() {
    if(type==='interceptor')return 1.25;
    if(type==='spinal'&&active())return ability.moveScale;
    if(type==='assault'&&trigger>=0&&tick>=until&&tick<until+ticks(arena ? .35 : .4))return ability.recoveryScale;
    return 1;
  }
  // Count a near miss only after the projectile passes its closest point.
  // Use the original projectile identity even when the arena mirrors its pose.
  function graze(b,from,mirrored=false){
    if(!grazed||grazed.has(b)||b.dead||b.mined||b.orbit||b.projectilePattern==='ripple')return;
    const x=b.x-player.x,y=(mirrored?H-b.y:b.y)-player.y;
    const dx=x-(from.x-previousX),dy=y-((mirrored?H-from.y:from.y)-previousY);
    const along=x*dx+y*dy, len=dx*dx+dy*dy;
    if(!len||along<0||along>len)return;
    const gap=Math.hypot(x-dx*along/len,y-dy*along/len)-Math.max(b.r||0,b.triggerRadius||0)-(arena?ARENA_HIT_RADIUS:b.barrage?5:12)*.7;
    if(gap<=0||gap>22)return;
    grazed.add(b);
    grazes++;
    lastGraze=tick;
    if(ability.grazeEnergy && player.energy<stats.energy){
      // Limit only the energy reward in a rolling second. Every distinct
      // graze still counts for cooldown reduction, even in a dense barrage.
      while(grazeCredits.length && grazeCredits[0]<=tick-ticks(1))grazeCredits.shift();
      if(grazeCredits.length<3){
        grazeCredits.push(tick);
        player.energy=Math.min(stats.energy,player.energy+ability.grazeEnergy);
      }
    }
    if(!charges){
      next=Math.max(until,next-ticks(1));
      if(next<=tick){next=tick;charges=1;}
    }
  }
  function status(weapons, reason='') {
    if(!def)return null;
    const remaining=seconds(until-tick);
    const blockedReason=reason||block(weapons);
    const charging=type==='spinal'&&active()&&tick<trigger+ticks(.45);
    return {type,name:def.abilityName,level:ability.level,duration:ability.duration,
      cooldown:ability.cooldown,cooldownRemaining:seconds(next-tick),charges,maxCharges,
      canUse:!blockedReason,blockedReason,active:active(),remaining,charging,
      ...(grazed?{grazes,grazeFlash:Math.max(0,1-(tick-lastGraze)/ticks(.3))}:{}),
      ...(projector?{projections:projector.view(tick)}:{}),
      reserveMax:ability.reserveMax,
      reserve:type==='arsenal'?weapons.filter(regular).reduce((n,w)=>n+Math.floor(w.reserve??ability.initialReserve),0):0,
      panels:panels.map(p=>({...p})),dashing:!!dash,returning:!!dash&&tick>=trigger+dashLeg,
      dash:dash?{...dash}:null,beamWidth:beam.width};
  }
  return {
    type,update,activate,plan,status,moveDash,impact,absorb,updatePanels,volley,slowing,graze,sortie,speedScale,
    equip(nextStats){stats=nextStats;updatePanels();},
    mount:weapons=>type==='carrier'?[...weapons,...scouts]:weapons,
    beam:type==='spinal'?beam:null,
    radius:base=>type==='interceptor'?base*.7:base,
    // moveDash has already restored the start position on the final collision step.
    immune:()=>type==='guardian'&&active()||crossing(),
    regenScale:()=>boosted()?ability.regenScale:1,
    delayScale:w=>boosted()&&(regular(w)||isDrone(w))||sortie()&&isDrone(w) ? ability.delayScale : 1,
  };
}
