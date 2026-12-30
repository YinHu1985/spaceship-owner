/** Pure installed-equipment aggregation: adjacency, defenses and combat profiles. */
import { cargoShape as getShape } from './cargo.js';
import { resolveItem } from './equipment.js';
import { applyWeaponModifiers } from './weapon-modifiers.js';
import { applyNeighborAffixes } from './neighbor-affixes.js';
import { isWeaponDefinition } from './weapon-profiles.js';
import { COMBAT_STEP } from './combat-world.js';
import { abilityProfile } from './hull-abilities.js';

const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
export const BASE_DRIVE=2.4;

function adjacent(a,b) {
  const ac=getShape(a.type,a.rotation).map(([x,y])=>[x+a.x,y+a.y]);
  const bc=getShape(b.type,b.rotation).map(([x,y])=>[x+b.x,y+b.y]);
  return ac.some(([x,y])=>bc.some(([bx,by])=>Math.abs(x-bx)+Math.abs(y-by)===1));
}

// Full fire assumes every enabled weapon fires on cooldown, with every shot
// hitting one undefended boss. Count EMP once and never multiply by AoE targets.
function summarizeFirepower(weapons) {
  const totals={
    beam:0,kinetic:0,missile:0,beamDps:0,kineticDps:0,missileDps:0,totalDps:0,autoDps:0,
    weaponEnergyPerSecond:0,fireEnergyPerSecond:0,maxShotCost:0,
    installedWeaponCount:weapons.length,weaponCount:0,droneCount:0,autoWeaponCount:0,manualWeaponCount:0,
  };
  const ticks=seconds=>Math.max(1,Math.round(seconds/COMBAT_STEP));
  for(const weapon of weapons){
    if(weapon.mode==='off')continue;
    totals.weaponCount++;
    if(weapon.family==='drone')totals.droneCount+=weapon.droneCount||1;
    const volley=weapon.damage*(weapon.clusterCount || weapon.projectileCount || 1);
    const type=weapon.clusterCount?'kinetic':weapon.attackType;
    // Sustained fire first hits one step after activation, then every tick interval.
    const hits=weapon.behavior==='sustained'?Math.ceil(ticks(weapon.duration)/ticks(weapon.tickInterval)):1;
    const dps=volley*hits/weapon.interval;
    const draw=weapon.energyCost/weapon.interval;
    totals[type]+=volley;
    totals[type+'Dps']+=dps;
    totals.totalDps+=dps;
    totals.weaponEnergyPerSecond+=draw;
    totals.maxShotCost=Math.max(totals.maxShotCost,weapon.energyCost);
    if(weapon.mode==='auto'){
      totals.autoWeaponCount++;
      totals.autoDps+=dps;
      totals.fireEnergyPerSecond+=draw;
    }else totals.manualWeaponCount++;
  }
  return totals;
}

// Both inspection and combat resolve the same physical layout. Stop before
// ship-wide totals and computer bonuses so those cannot look like adjacency.
function resolveLayout(items) {
  const weapons=[],synergies=[];
  const installed=items.filter(item=>Number.isInteger(item.x)&&Number.isInteger(item.y)).map(item=>({item,def:resolveItem(item)})).filter(entry=>entry.def&&!entry.def.cargoOnly).map(entry=>({...entry,stats:{...entry.def.stats},modifiers:[],profile:{...entry.def.weapon}}));
  function apply(a,b,key,amount,name,description){a.stats[key]=(a.stats[key]||0)+amount;synergies.push({name,description,sourceId:b.item.id,targetId:a.item.id,kind:'stat',stat:key,amount,ids:[a.item.id,b.item.id]});}
  for (const a of installed) {
    if(a.def.mode==='off')continue;
    const near=installed.filter(b=>b!==a&&b.def.mode!=='off'&&adjacent(a.item,b.item));
    a.modifiers=near.filter(b=>b.def.weaponModifier);
    const {family,stats:base}=a.def, w=a.profile;
    const enabled=id=>w.compatible?.includes(id);
    // One supply interface per consumer. Multiple tiny cells cannot multiply the same bonus.
    const best=key=>near.filter(b=>b.def.stats[key]).sort((b,c)=>c.def.stats[key]-b.def.stats[key])[0];
    const storage=best('beamSupply'),core=near.find(b=>b.def.family==='reactor');
    const pct=v=>Number((100*v).toFixed(2))+'%';
    if(family==='beam'&&storage&&a.def.rarity!=='red'){
      const bonus=storage.def.stats.beamSupply;
      apply(a,storage,'beam',base.beam*bonus,'直连供能','光束伤害 +'+pct(bonus));
    }
    const prism=best('focus');
    if(enabled('prism')&&prism){
      const {focus,narrow,focusSpeed=0}=prism.def.stats;
      apply(a,prism,'beam',base.beam*focus,'聚焦光路','光束伤害 +'+pct(focus)+'，束宽 −'+pct(narrow));
      w.width*=1-narrow;w.projectileSpeed*=1+focusSpeed;
    }
    const plate=best('mount');
    if(['cannon','railgun'].includes(family)&&plate){
      const bonus=plate.def.stats.mount;
      apply(a,plate,'kinetic',base.kinetic*bonus,'稳定炮架','实弹伤害 +'+pct(bonus));
    }
    const scanner=best('scanDamage');
    if(scanner&&enabled('scanner')){
      const {scanDamage,scanSpeed}=scanner.def.stats;
      w.projectileSpeed*=1+scanSpeed;
      apply(a,scanner,w.attackType,base[w.attackType]*scanDamage,family==='drone'?'僚机校准':'制导链路',
        '伤害 +'+pct(scanDamage)+'，弹速 +'+pct(scanSpeed));
    }
    if(storage&&base.loop)apply(a,storage,'regen',base.regen*base.loop,'闭环供电','反应堆恢复 +'+pct(base.loop));
    if(core&&base.shieldTap)apply(a,core,'shield',base.shield*base.shieldTap,'护盾增幅','护盾容量 +'+pct(base.shieldTap));
    if(core&&base.driveTap)apply(a,core,'speed',base.driveTap,'引擎超频','动力 +'+base.driveTap);
    const detector=best('scanAA');
    if(family==='pointdefense'&&detector){
      const bonus=detector.def.stats.scanAA;
      apply(a,detector,'antiAir',base.antiAir*bonus,'防空追踪','近防射速 +'+pct(bonus));
    }
    applyNeighborAffixes(a,near,synergies);
  }
  for(const entry of installed){
    if(isWeaponDefinition(entry.def)){
      // resolveItem supplies the single authoritative profile, including refits.
      const profile=entry.profile;
      if(!profile)throw new Error(`Missing weapon profile: ${entry.def.type}`);
      const {attackType}=profile;
      const {weapon,sources}=applyWeaponModifiers({...profile,id:entry.item.id,type:entry.item.type,family:entry.def.family,mode:entry.def.mode,damage:Math.round(entry.stats[attackType]*10000)/10000},entry.modifiers);
      weapons.push(weapon);
      for(const source of sources)synergies.push({name:source.def.name,description:source.def.synergy,sourceId:source.item.id,targetId:entry.item.id,kind:'modifier',modifierKind:source.def.weaponModifier.kind,ids:[entry.item.id,source.item.id]});
    }
  }
  // A fire-control link requires at least two enabled guns on the same unit.
  const linked=new Map(),receivers=new Set();
  for(const w of weapons)if(w.linkId&&w.mode!=='off'){
    linked.set(w.linkId,(linked.get(w.linkId)||0)+1);
    if(w.mode==='auto')receivers.add(w.linkId);
  }
  const connected=id=>receivers.has(id)&&linked.get(id)>=2;
  for(const w of weapons)if(w.linkId){
    if(connected(w.linkId)){
      if(w.linkCost)w.energyCost=Number((w.energyCost*(1-w.linkCost)).toFixed(5));
      if(w.linkDamage)w.damage*=1+w.linkDamage;
      if(w.linkVelocity)w.projectileSpeed*=1+w.linkVelocity;
    }else{
      delete w.linkId;delete w.linkBoost;delete w.linkSaving;delete w.linkCost;
      w.modifierFamilies=w.modifierFamilies.filter(f=>f!=='linked_fire');
    }
    delete w.linkDamage;delete w.linkVelocity;
  }
  return {installed,weapons,synergies:synergies.filter(s=>s.modifierKind!=='linked_fire'||connected(s.sourceId))};
}

/** Compare the same rolled item in isolation and with its active neighbors. */
export function installedItemStats(state,itemId) {
  if(itemId==null||!state?.items)return null;
  const layout=resolveLayout(state.items);
  const entry=layout.installed.find(e=>e.item.id===itemId);
  if(!entry||entry.def.mode==='off')return null;
  const plain=entry.def,installed={...plain,stats:entry.stats};
  const weapon=layout.weapons.find(w=>w.id===itemId);
  if(weapon){
    const damage=Math.round(weapon.damage*10000)/10000;
    installed.weapon={...weapon,damage};
    installed.stats[weapon.attackType]=damage;
  }
  return {plain,installed};
}

export function computeStats(state) {
  const {installed,weapons,synergies}=resolveLayout(state.items);
  const ability=abilityProfile(state.ship.hullType,state.ship.upgrades.ability);
  const stats={hullType:state.ship.hullType,abilityLevel:ability.level,maxHull:120+(state.ship.upgrades.hull||0)*35,energy:0,regen:0,
    driveEnergyPerSecond:0,shieldEnergyPerSecond:0,shieldEnergyPerPoint:0,interceptEnergyCost:0,
    pointDefenses:[],interceptDps:0,maxInterceptCost:0,
    shield:0,armor:0,antiAir:0,armorReduction:0,shieldReduction:0,antiAirReduction:0,armorBeamReduction:0,shieldKineticReduction:0,shieldRegen:0,shieldDelayCut:0,collisionReduction:0,interceptRange:0,escapeBonus:0,speed:BASE_DRIVE,scanner:state.ship.upgrades.scanner||0,repair:0,aiLevel:1,aiDamageBonus:0,weapons,synergies};
  // The average shot cost is descriptive only. Each gun pays its own cost.
  const weights={armorReduction:'armor',armorBeamReduction:'armor',shieldReduction:'shield',shieldKineticReduction:'shield',antiAirReduction:'antiAir',
    shieldEnergyPerPoint:'shield',interceptEnergyCost:'antiAir'};
  const weighted={};
  for(const key of Object.keys(weights))weighted[key]=0;
  for(const entry of installed){
    if(entry.def.mode==='off')continue;
    // Apply the hull bonus after adjacency, only to actual reactors. Auxiliary
    // generators on batteries, engines and repair modules keep their own rate.
    if(stats.hullType==='energy'&&entry.def.family==='reactor')stats.regen+=entry.stats.regen*(ability.passiveScale-1);
    if(entry.def.family==='pointdefense'){
      const {antiAir,interceptPower,interceptRange,interceptEnergyCost}=entry.stats;
      stats.pointDefenses.push({id:entry.item.id,type:entry.item.type,antiAir,interceptPower,interceptRange,interceptEnergyCost});
      stats.interceptDps+=antiAir*interceptPower;
      stats.interceptRange=Math.max(stats.interceptRange,interceptRange);
      stats.maxInterceptCost=Math.max(stats.maxInterceptCost,interceptEnergyCost);
    }
    for(const [key,value]of Object.entries(entry.stats)){
      if(key===entry.def.weapon?.attackType||key==='interceptRange')continue;
      if(key==='aiLevel'||key==='aiDamageBonus')stats[key]=Math.max(stats[key],value);
      else if(Object.hasOwn(stats,key)&&!Object.hasOwn(weights,key))stats[key]+=value;
    }
    for(const [key,scale] of Object.entries(weights))weighted[key]+=(entry.stats[scale]||0)*(entry.stats[key]||0);
  }
  for(const weapon of stats.weapons)weapon.damage=Math.round(weapon.damage*(1+stats.aiDamageBonus)*10000)/10000;
  Object.assign(stats,summarizeFirepower(stats.weapons));
  // Steady load assumes continuous movement. Recovery and interception are event costs.
  stats.systemEnergyPerSecond=stats.driveEnergyPerSecond+stats.shieldEnergyPerSecond;
  stats.totalEnergyPerSecond=stats.weaponEnergyPerSecond+stats.systemEnergyPerSecond;
  for(const [key,scale] of Object.entries(weights))stats[key]=stats[scale]>0?weighted[key]/stats[scale]:0;
  stats.collisionReduction=Math.min(.6,stats.collisionReduction);
  stats.shieldDelayCut=Math.min(2.8,stats.shieldDelayCut);
  stats.maxHull+=stats.armor;
  stats.escapeChance=clamp(.25+stats.speed*.075+stats.scanner*.04+stats.escapeBonus-(state.encounter?.danger??1)*.055,.15,.92);
  for(const key of Object.keys(stats))if(typeof stats[key]==='number'&&!key.endsWith('Reduction'))stats[key]=Math.round(stats[key]*10000)/10000;
  return stats;
}
