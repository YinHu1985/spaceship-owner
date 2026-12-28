/** Shared item vocabulary. These helpers only read templates or resolved instances. */
import { CATALOG, RARITIES } from './catalog.js';
import { resolveItem } from './equipment.js';
import { starterLayout } from './starter-layout.js';
import { isWeaponDefinition } from './weapon-profiles.js';

export const ITEM_CATEGORY_LABELS=Object.freeze({weapon:'武装系统',drone:'无人机',energy:'能源系统',defense:'防御系统',engine:'动力系统',utility:'辅助系统',ai:'驾驶智能',commodity:'贸易货物',material:'改造材料'});
const COMPACT_CATEGORIES=Object.freeze({weapon:'武装',energy:'能源',defense:'防御',engine:'动力',utility:'辅助'});
export const ITEM_STAT_LABELS=Object.freeze({
  totalDps:'总预期 DPS',beamDps:'光束 DPS',kineticDps:'实弹 DPS',missileDps:'导弹 DPS',totalEnergyPerSecond:'总耗能 / 秒',
  beam:'光束火力',kinetic:'实弹火力',missile:'导弹火力',energy:'电池容量',regen:'能量恢复 / 秒',shield:'护盾容量',armor:'装甲耐久',antiAir:'防空处理量',shieldReduction:'护盾固定减伤',armorReduction:'装甲固定减伤',antiAirReduction:'防空固定减伤',maxHull:'船体上限',weaponCount:'独立武器数',droneCount:'出动僚机数',fireEnergyPerSecond:'自动火力耗能 / 秒',escapeChance:'逃离概率',speed:'推进性能',scanner:'扫描等级',repair:'战后修复',aiLevel:'驾驶规划等级',aiDamageBonus:'火控伤害加成'});
export const AI_NAMES=Object.freeze(['基础驾驶','基础驾驶','战术规避','预测规划']);
const definition=item=>item?.name&&item?.stats?item:resolveItem(item);
const precise=value=>Number((Number(value)||0).toFixed(2)).toLocaleString('zh-CN');
const pct=value=>Math.round(value*100);

export function starterWeapons(hullType) {
  const counts=new Map();
  for(const [type] of starterLayout(hullType)) {
    if(isWeaponDefinition(CATALOG[type]))counts.set(type,(counts.get(type)||0)+1);
  }
  return [...counts].map(([type,count])=>CATALOG[type].name+(count>1?' ×'+count:'')).join(' · ');
}

export function itemDisplayName(item,{includeEnhancements=true}={}) {
  const d=definition(item);if(!d)return '未知物品';
  if(item?.shipment)return '封存 · '+d.name;
  if(d.material && d.quantity>1)return d.name+' ×'+d.quantity;
  return `${d.name}${d.upgradeLevel>0?' +'+d.upgradeLevel:''}${includeEnhancements&&d.enhancementLevel?' · 改造 '+d.enhancementLevel:''}`;
}
export function itemCategoryLabel(itemOrCategory,{compact=false}={}) {
  const key=typeof itemOrCategory==='string'&&Object.hasOwn(ITEM_CATEGORY_LABELS,itemOrCategory)?itemOrCategory:definition(itemOrCategory)?.category;
  return (compact?COMPACT_CATEGORIES[key]:null)||ITEM_CATEGORY_LABELS[key]||'装备';
}
export function itemStorageLabel(item) {
  const d=definition(item);return d?.cargoOnly?itemCategoryLabel(d):'';
}
export function itemHelpLink(item) {
  const d=definition(item);
  return d?.category==='material'?{topic:'refit',label:'改造说明'}:d?.cargoOnly?{topic:'trade',label:'贸易规则'}:{topic:'modes',label:'运行模式说明'};
}
export function itemRarity(item) {
  const rarity=typeof item==='string'?CATALOG[item]?.rarity:item?.rarity||CATALOG[item?.type]?.rarity;
  return RARITIES[rarity]||RARITIES.white;
}
export function itemRarityStyle(item,{includeItemColor=false}={}) {
  const r=itemRarity(item);return `${includeItemColor?`--item-color:${r.color};`:''}--rarity-color:${r.color};--rarity-bg:${r.bg}`;
}

/** Plain text only: callers escape this when inserting it into HTML. */
export function equipmentEffect(item) {
  const d=definition(item);if(!d)return '';
  if(d.cargoOnly)return d.category==='material'?'改造材料 · 单格存储 · 同类堆叠':'贸易货物 · 货仓专用';
  if(d.weaponModifier)return attachmentEffect(d);
  const effects=Object.entries(d.stats).map(([key,value])=>key==='aiLevel'?AI_NAMES[value]:key==='aiDamageBonus'?`火控伤害 +${pct(value)}%`:key.endsWith('Reduction')?`${ITEM_STAT_LABELS[key]} ${precise(value)}`:key==='regen'?`能量恢复 +${precise(value)}/秒`:key==='repair'?`胜利后恢复 ${value} 船体`:key==='scanner'?`扫描 +${value}（逃离 +${value*4} 个百分点）`:`${ITEM_STAT_LABELS[key]||key} +${precise(value)}`);
  if(d.weapon?.behavior==='emp')return `清除敌弹与非首领单位 · 首领伤害 ${precise(d.stats.beam)} · ${d.weapon.interval}s 充能 · 独立供能`;
  if(d.weapon?.behavior==='sustained')return `照射 ${d.weapon.duration}s · 每 ${d.weapon.tickInterval}s 伤害 ${precise(d.stats.beam)} · ${d.weapon.interval}s 充能 · 独立供能`;
  if(d.category==='drone')effects.unshift('每舱 1 架僚机');
  if(d.weapon)effects.push(`${precise(d.weapon.interval)} 秒 / 发`,`${precise(d.weapon.energyCost)} 电能 / 发`);
  return effects.length?effects.join(' · '):'通过邻接增强普通光束炮';
}

/** Give the catalog's effect and adjacency columns distinct information. */
function attachmentEffect(def) {
  const m=def.weaponModifier;
  const rate=`间隔 ×${m.intervalMultiplier??1} · 耗能 ×${m.energyMultiplier??1}`;
  switch(m.kind){
    case 'beam_charge': return `光束蓄能 · 单发 ×${m.damageMultiplier} · ${rate}`;
    case 'missile_cluster': return `母弹可拦截 · ${m.clusterCount} 枚实弹 × ${pct(m.damageMultiplier)}% · ${rate}`;
    case 'swing_mount': return `往复扫射 ±${Math.round(m.swingAngle*180/Math.PI)}° · ${rate}`;
    case 'linked_fire': return `剩余冷却 −${pct(m.linkBoost)}% · 每门每轮限一次 · 仍须耗电`;
    case 'drone_autonomy': return `自主寻敌 · 无目标返航 · 每发耗能 +${pct(m.energyMultiplier-1)}%`;
    case 'beam_ripple': return `波宽 ${m.rippleMaxWidth} · 至多 ${m.rippleMaxTargets} 个目标 · ${rate}`;
    case 'kinetic_spread': return `${m.projectileCount} 枚实弹 × ${pct(m.damageMultiplier)}% · ${rate}`;
    case 'missile_salvo': return `${m.projectileCount} 枚导弹 × ${pct(m.damageMultiplier)}% · ${rate}`;
    case 'missile_side': return `侧向发射 · 额外 ${m.additionalProjectiles} 枚导弹 · ${rate}`;
    default: return def.synergy;
  }
}

/** Effective firing-profile labels, used only where a mounted loadout is available. */
export function weaponVolleyText(weapon) {
  const count=weapon.clusterCount||weapon.projectileCount||1;
  return count>1?`${precise(weapon.damage)} × ${count} 枚 / 轮`:`${precise(weapon.damage)} / ${weapon.behavior==='sustained'?'段':'次'}`;
}

export function weaponPatternText(weapon, family=weapon.family) {
  if(family==='drone'){
    const flight=weapon.autonomous?'自主寻敌':weapon.id?'随舰飞行':'每舱 1 架僚机';
    return `${flight} · 独立发射光束`;
  }
  const labels=[];
  if(weapon.chargeTime)labels.push('蓄能光束');
  if(weapon.swingAngle)labels.push(`摆动扫射 ±${Math.round(weapon.swingAngle*180/Math.PI)}°`);
  if(weapon.clusterCount)labels.push(`集束导弹 · 分裂为 ${weapon.clusterCount} 枚实弹`);
  else if(weapon.projectilePattern==='ripple')labels.push(`扩展波纹 · 每圈最多命中 ${weapon.rippleMaxTargets} 个目标`);
  else if(weapon.projectilePattern==='spread')labels.push(`扇形散射 · ${Math.round(weapon.spreadAngle*180/Math.PI)}° · ${weapon.projectileCount} 发 / 轮`);
  else if(weapon.launchMode==='side')labels.push(`侧向制导 · ${weapon.projectileCount||1} 枚 / 轮`);
  else if((weapon.projectileCount||1)>1)labels.push(`多目标齐射 · ${weapon.projectileCount} 枚 / 轮`);
  if(weapon.linkId)labels.push(`联动火控 · 剩余冷却 −${pct(weapon.linkBoost)}%`);
  return labels.join(' · ');
}
