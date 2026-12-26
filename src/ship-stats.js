/** Pure installed-equipment aggregation: adjacency, defenses and combat profiles. */
import { cargoShape as getShape } from './cargo.js';
import { resolveItem } from './equipment.js';
import { applyWeaponModifiers } from './weapon-modifiers.js';
import { isWeaponDefinition } from './weapon-profiles.js';
import { weaponProjectilesPerShot } from './combat-guidance.js';
import { COMBAT_STEP } from './combat-world.js';

const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));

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
    totalEnergyPerSecond:0,fireEnergyPerSecond:0,maxShotCost:0,
    installedWeaponCount:weapons.length,weaponCount:0,droneCount:0,autoWeaponCount:0,manualWeaponCount:0,
  };
  const ticks=seconds=>Math.max(1,Math.round(seconds/COMBAT_STEP));
  for(const weapon of weapons){
    if(weapon.mode==='off')continue;
    totals.weaponCount++;
    if(weapon.family==='drone')totals.droneCount++;
    const volley=weapon.damage*(weapon.clusterCount || weaponProjectilesPerShot(weapon));
    const type=weapon.clusterCount?'kinetic':weapon.attackType;
    // Sustained fire first hits one step after activation, then every tick interval.
    const hits=weapon.behavior==='sustained'?Math.ceil(ticks(weapon.duration)/ticks(weapon.tickInterval)):1;
    const dps=volley*hits/weapon.interval;
    const draw=weapon.energyCost/weapon.interval;
    totals[type]+=volley;
    totals[type+'Dps']+=dps;
    totals.totalDps+=dps;
    totals.totalEnergyPerSecond+=draw;
    totals.maxShotCost=Math.max(totals.maxShotCost,weapon.energyCost);
    if(weapon.mode==='auto'){
      totals.autoWeaponCount++;
      totals.autoDps+=dps;
      totals.fireEnergyPerSecond+=draw;
    }else totals.manualWeaponCount++;
  }
  return totals;
}

export function computeStats(state) {
  const stats={hullType:state.ship.hullType,maxHull:120+(state.ship.upgrades.hull||0)*35,energy:0,regen:0,shield:0,armor:0,antiAir:0,armorReduction:0,shieldReduction:0,antiAirReduction:0,speed:2.4,scanner:state.ship.upgrades.scanner||0,repair:0,aiLevel:1,aiDamageBonus:0,weapons:[],synergies:[]};
  const installed=state.items.filter(item=>Number.isInteger(item.x)&&Number.isInteger(item.y)).map(item=>({item,def:resolveItem(item)})).filter(entry=>entry.def&&!entry.def.cargoOnly).map(entry=>({...entry,stats:{...entry.def.stats},modifiers:[]}));
  function apply(a,b,key,amount,name,description){a.stats[key]=(a.stats[key]||0)+amount;stats.synergies.push({name,description,sourceId:b.item.id,targetId:a.item.id,kind:'stat',stat:key,amount,ids:[a.item.id,b.item.id]});}
  for(const a of installed)for(const b of installed){
    if(a===b||a.def.mode==='off'||b.def.mode==='off'||!adjacent(a.item,b.item))continue;
    const af=a.def.family,bf=b.def.family;
    if(isWeaponDefinition(a.def)&&b.def.weaponModifier)a.modifiers.push(b);
    if(af==='beam'&&['battery','capacitor'].includes(bf))apply(a,b,'beam',a.def.stats.beam*.2,'直连供能','本门光束炮伤害 +20%');
    if(af==='beam'&&bf==='prism')apply(a,b,'beam',a.def.stats.beam*.25,'聚焦光路','本门光束炮伤害 +25%');
    if(['cannon','railgun'].includes(af)&&bf==='armor')apply(a,b,'kinetic',a.def.stats.kinetic*.15,'稳定炮架','本门实弹伤害 +15%');
    if(af==='missile'&&bf==='scanner')apply(a,b,'missile',a.def.stats.missile*.2,'制导链路','本门制导伤害 +20%');
    if(af==='drone'&&bf==='scanner')apply(a,b,'beam',a.def.stats.beam*.2,'僚机校准','本架僚机光束伤害 +20%');
    if(af==='reactor'&&['battery','capacitor'].includes(bf))apply(a,b,'regen',a.def.stats.regen*.25,'闭环供电','反应堆恢复 +25%');
    if(af==='shield'&&bf==='reactor')apply(a,b,'shield',a.def.stats.shield*.2,'护盾增幅','本件护盾容量 +20%，参与减伤权重');
    if(['thruster','booster'].includes(af)&&bf==='reactor')apply(a,b,'speed',.5,'引擎超频','动力 +0.5');
    if(af==='pointdefense'&&bf==='scanner')apply(a,b,'antiAir',8,'防空追踪','本件拦截处理量 +8，参与减伤权重');
  }
  const weighted={armor:0,shield:0,antiAir:0};
  for(const entry of installed){
    const active=entry.def.mode!=='off';
    if(active){
      for(const [key,value]of Object.entries(entry.stats)){
        if(key===entry.def.weapon?.attackType)continue;
        if(key==='aiLevel'||key==='aiDamageBonus')stats[key]=Math.max(stats[key],value);
        else if(!key.endsWith('Reduction'))stats[key]=(stats[key]||0)+value;
      }
      for(const key of Object.keys(weighted))weighted[key]+=(entry.stats[key]||0)*(entry.stats[key+'Reduction']||0);
    }
    if(isWeaponDefinition(entry.def)){
      // resolveItem supplies the single authoritative profile, including refits.
      const profile=entry.def.weapon;
      if(!profile)throw new Error(`Missing weapon profile: ${entry.def.type}`);
      const {attackType}=profile;
      const {weapon,sources}=applyWeaponModifiers({...profile,id:entry.item.id,type:entry.item.type,family:entry.def.family,mode:entry.def.mode,damage:Math.round(entry.stats[attackType]*10000)/10000},entry.modifiers);
      stats.weapons.push(weapon);
      for(const source of sources)stats.synergies.push({name:source.def.name,description:source.def.synergy,sourceId:source.item.id,targetId:entry.item.id,kind:'modifier',modifierKind:source.def.weaponModifier.kind,ids:[entry.item.id,source.item.id]});
    }
  }
  // A fire-control link requires at least two enabled guns on the same unit.
  const linked=new Map(),receivers=new Set();
  for(const w of stats.weapons)if(w.linkId&&w.mode!=='off'){
    linked.set(w.linkId,(linked.get(w.linkId)||0)+1);
    if(w.mode==='auto')receivers.add(w.linkId);
  }
  const connected=id=>receivers.has(id)&&linked.get(id)>=2;
  stats.synergies=stats.synergies.filter(s=>s.modifierKind!=='linked_fire'||connected(s.sourceId));
  for(const w of stats.weapons)if(w.linkId&&!connected(w.linkId)){
    delete w.linkId;delete w.linkBoost;w.modifierFamilies=w.modifierFamilies.filter(f=>f!=='linked_fire');
  }
  for(const weapon of stats.weapons)weapon.damage=Math.round(weapon.damage*(1+stats.aiDamageBonus)*10000)/10000;
  Object.assign(stats,summarizeFirepower(stats.weapons));
  for(const key of Object.keys(weighted))stats[key+'Reduction']=stats[key]>0?weighted[key]/stats[key]:0;
  stats.maxHull+=stats.armor;
  stats.escapeChance=clamp(.25+stats.speed*.075+stats.scanner*.04-(state.encounter?.danger??1)*.055,.15,.92);
  for(const key of Object.keys(stats))if(typeof stats[key]==='number'&&!key.endsWith('Reduction'))stats[key]=Math.round(stats[key]*10000)/10000;
  return stats;
}
