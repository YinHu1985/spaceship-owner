import { HULL_TYPES } from './hull-types.js';
import { COMBAT_WIDTH as W, COMBAT_HEIGHT as H, COMBAT_STEP as STEP } from './combat-world.js';
import { isDrone } from './combat-drones.js';

const ticks = seconds => Math.round(seconds / STEP);
const seconds = duration => Math.max(0, duration) * STEP;
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
const distance = (a, b) => Math.hypot(a.x-b.x, a.y-b.y);
const duration = { spinal:3.45, assault:.35, guardian:4, carrier:6, arsenal:1, phase:1.5, energy:6 };
const regular = w => w.mode !== 'off' && !isDrone(w) && (!w.behavior || w.behavior === 'projectile');
const panelStrength = stats => 32 + Math.sqrt(Math.max(0, stats.shield || 0)) * 3;
const impactDamage = stats => Math.round(85 + Math.sqrt(stats.armor || 0) * 6 + Math.sqrt(stats.speed || 0) * 16);

export function orbitOffset(age, side, radius) {
  const angle=age*.92 + side*Math.PI;
  return { dx:Math.cos(angle)*radius, dy:Math.sin(angle)*radius };
}

// One controller per ship, outside the inventory. Equipment toggles cannot
// replace it, refill its cooldown or repair a broken panel.
export function createHullController(stats, player, arena, damageScale, prefix, canPower) {
  const type=stats.hullType, def=HULL_TYPES[type];
  let tick=0, next=0, until=0, trigger=-Infinity, precision=false;
  let reserveCursor=0;
  let charges=type==='assault'?2:1;
  const cooldown=def?ticks(def.cooldown):0;
  const panels=type==='guardian'?[0,1].map(side=>({side,hp:panelStrength(stats),readyAt:0})):[];
  const contacts=new Set();
  let dash=null;
  const attack={id:prefix+'hull-'+type,type:def?.abilityName,energyCost:0,attackType:type==='assault'?'kinetic':'beam'};
  const beam={...attack,behavior:'sustained',mode:'manual',width:64,damage:30,activeUntil:-1,beamTickInterval:ticks(.15),beamTick:Infinity};
  const scout={id:prefix+'hull-carrier',family:'drone',attackType:'beam',type:'舰载截击机',damage:10,interval:.55,mode:'auto',energyCost:0};
  const active = () => tick < until;
  const phased = () => type==='phase' && active();
  const sortie = () => type==='carrier' && active();
  const boosted = () => type==='energy' && active();
  const exhausted = () => type==='energy' && tick>=until && tick<trigger+ticks(10);

  function updatePanels() {
    for(const panel of panels) {
      const max=panelStrength(stats);
      if(panel.hp<=0 && tick>=panel.readyAt)panel.hp=max;
      panel.hp=Math.min(max,panel.hp);
      const offset=active()?{dx:panel.side?30:-30,dy:-58}:orbitOffset(tick*STEP,panel.side,67);
      Object.assign(panel,{x:player.x+offset.dx,y:player.y+offset.dy,r:active()?32:23,max});
    }
  }
  updatePanels();

  function absorb(b) {
    const panel=panels.find(p=>p.hp>0 && distance(p,b)<=p.r+b.r);
    if(!panel)return false;
    panel.hp=Math.max(0,panel.hp-b.damage*damageScale);
    if(!panel.hp)panel.readyAt=tick+ticks(5);
    return true;
  }

  function update(time, weapons) {
    tick=time;
    if(tick>=next && charges<(type==='assault'?2:1)){
      charges++;
      if(charges===1 && type==='assault')next+=cooldown;
    }
    if(type==='arsenal')for(const w of weapons) {
      if(!regular(w))continue;
      // A ready gun builds its second reserve fastest when held for a volley.
      const amount=(w.reserve??1)+(w.nextTick<=tick?4:1)*STEP/8;
      w.reserve=amount>=2-1e-9?2:Math.abs(1-amount)<1e-9?1:amount;
    }
  }
  function block(weapons) {
    if(!def)return '未搭载舰型能力';
    if(type==='interceptor')return '';
    if(active()||dash)return '能力生效中';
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
    if(type==='interceptor'){
      precision=!precision;
      return {ok:true};
    }
    if(type!=='assault'||charges===2)next=tick+cooldown;
    charges--;
    trigger=tick;
    until=tick+ticks(duration[type]);
    if(type==='assault'){
      contacts.clear();
      const d=Math.hypot(direction.x,direction.y)||1;
      const len=arena?Math.max(270, (player.y-45)/Math.max(.45,-direction.y/d)):340;
      dash={x:player.x,y:player.y,toX:clamp(player.x+direction.x/d*len,32,W-32),
        toY:clamp(player.y+direction.y/d*len,55,H-45),damage:impactDamage(stats)};
      telemetry.recordVolley(attack);
    }else if(type==='spinal'){
      beam.beamTick=tick+ticks(.45);
      beam.activeUntil=until-1;
      beam.damage=30*(1+(stats.aiDamageBonus||0));
      telemetry.recordVolley(beam);
    }else if(type==='guardian')updatePanels();
    sound({type:'weapon',attackType:attack.attackType,weaponId:attack.id,behavior:type==='spinal'?'sustained':type,damage:30});
    return {ok:true};
  }

  // The CPU sees the same positions, telegraphs and cooldowns as the pilot.
  function plan({enemies, threats, hazards, weapons}) {
    if(block(weapons))return null;
    const ahead=enemies.filter(e=>!e.dead&&e.y>0&&e.y<player.y-25&&e.x>=0&&e.x<=W);
    const boss=ahead.find(e=>e.boss||arena);
    const danger=()=>threats.some(b=>!b.friendly&&!b.dead&&distance(b,player)<105&&
      Math.hypot(b.x+.18*b.vx-player.x,b.y+.18*b.vy-player.y)<45);
    if(type==='interceptor'){
      // Thread dense unguided fire slowly, but keep lateral speed for a salvo.
      const incoming=threats.some(b=>!b.friendly&&!b.dead&&b.type==='missile'&&distance(b,player)<190);
      const slow=!incoming&&threats.filter(b=>!b.friendly&&!b.dead&&distance(b,player)<125).length>=4;
      return slow!==precision?{}:null;
    }
    if(type==='phase'||type==='guardian'){
      const beam=type==='phase'&&hazards.some(h=>Math.abs(player.x-h.x)<h.width/2+16&&h.timeToFire<.32);
      return beam||danger()?{}:null;
    }
    if(!ahead.length)return null;
    if(type==='spinal')return boss&&Math.abs(player.x-boss.x)<boss.r+24?{}:null;
    if(type==='assault'){
      if(tick-trigger<ticks(2))return null;
      const target=arena?boss:ahead.find(e=>!e.surface&&distance(e,player)<315&&(e.boss||charges===2));
      if(!target||Math.abs(target.x-player.x)>180)return null;
      return {x:target.x-player.x,y:target.y-player.y};
    }
    if(type==='energy'&&player.energy>(stats.energy||0)*.8&&!boss)return null;
    return boss||ahead.length>=3?{}:null;
  }

  function moveDash() {
    if(!dash)return false;
    const progress=(tick-trigger)/ticks(duration.assault);
    if(progress>1){
      if(!arena||progress>=2){
        if(arena){player.x=dash.x;player.y=dash.y;}
        dash=null;
        return true;
      }
    }
    const t=progress<1?progress:2-progress;
    player.x=dash.x+(dash.toX-dash.x)*t;
    player.y=dash.y+(dash.toY-dash.y)*t;
    return true;
  }
  function impact(enemies,damageEnemy) {
    if(!dash||tick>until)return;
    for(const e of enemies){
      if(e.dead||e.surface||contacts.has(e.id)||distance(player,e)>e.r+25)continue;
      contacts.add(e.id);
      e.contactAt=tick*STEP+.55;
      damageEnemy(e,{weaponId:attack.id,type:'kinetic',damage:dash.damage,x:player.x,y:player.y});
    }
    if(!arena&&tick>=until)dash=null;
  }
  function volley(weapons,emitWeapon) {
    if(type!=='arsenal'||!active()||tick===trigger)return;
    // Resume after the last successful rack so every launcher gets a turn
    // before one spends both reserves, even if the barrage runs out of time.
    const start=reserveCursor;
    for(let i=0;i<weapons.length;i++){
      const index=(start+i)%weapons.length, w=weapons[index];
      if(!regular(w)||w.reserve<1||!canPower(w))continue;
      // Missile rails have their own cadence; polling them only on gun ticks
      // would miss free slots in the one-second barrage.
      if(w.attackType!=='missile'&&(tick-trigger)%6!==1)continue;
      if(!emitWeapon(w,until-tick))continue;
      w.reserve--;
      if(w.attackType==='missile')reserveCursor=index+1;
    }
  }
  function speedScale() {
    if(type==='interceptor')return precision ? .48 : 1.25;
    if(type==='spinal'&&active())return .65;
    if(type==='assault'&&trigger>=0&&tick>=until&&tick<until+ticks(arena ? .7 : .4))return .5;
    return 1;
  }
  function status(weapons, reason='') {
    if(!def)return null;
    const remaining=seconds(until-tick);
    const blockedReason=reason||block(weapons);
    const charging=type==='spinal'&&active()&&tick<trigger+ticks(.45);
    return {type,name:def.abilityName,cooldown:def.cooldown,cooldownRemaining:seconds(next-tick),charges,
      canUse:!blockedReason,blockedReason,active:active()||precision,remaining,precision,charging,exhausted:exhausted(),
      reserve:type==='arsenal'?weapons.filter(regular).reduce((n,w)=>n+Math.floor(w.reserve??1),0):0,
      panels:panels.map(p=>({...p})),dashing:!!dash,dash:dash?{...dash}:null,beamWidth:beam.width};
  }
  return {
    type,update,activate,plan,status,moveDash,impact,absorb,updatePanels,volley,phased,sortie,speedScale,
    equip(nextStats){stats=nextStats;updatePanels();},
    mount:weapons=>type==='carrier'?[...weapons,scout]:weapons,
    beam:type==='spinal'?beam:null,
    radius:base=>type==='interceptor'?base*.7:base,
    immune:b=>phased()||!!dash&&b.source==='collision',
    regenScale:()=>boosted() ? 2 : exhausted() ? .5 : 1,
    delayScale:w=>boosted()&&(regular(w)||isDrone(w)) ? .7 : sortie()&&isDrone(w) ? .6 : 1,
  };
}
