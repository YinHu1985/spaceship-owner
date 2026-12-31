/** Shared item vocabulary. These helpers only read templates or resolved instances. */
import { CATALOG, RARITIES } from './catalog.js';
import { affixLabel, affixRule } from './affixes.js';
export { affixLabel };
import { resolveItem } from './equipment.js';
import { starterLayout } from './starter-layout.js';
import { isWeaponDefinition } from './weapon-profiles.js';
import { SYSTEM_POWER_COSTS } from './system-models.js';

export const ITEM_CATEGORY_LABELS=Object.freeze({weapon:'武装系统',drone:'无人机',energy:'能源系统',defense:'防御系统',engine:'动力系统',utility:'辅助系统',ai:'驾驶智能',commodity:'贸易货物',material:'改造材料',hullPart:'舰型零件'});
const COMPACT_CATEGORIES=Object.freeze({weapon:'武装',energy:'能源',defense:'防御',engine:'动力',utility:'辅助'});
export const ITEM_STAT_LABELS=Object.freeze({
  driveEnergyPerSecond:'移动耗能 / 秒',shieldEnergyPerSecond:'维持耗能 / 秒',shieldEnergyPerPoint:'每点回盾耗能',interceptEnergyCost:'近防单发耗能',
  interceptPower:'单发拦截威力',interceptDps:'每秒拦截威力',interceptRange:'拦截半径',antiAir:'近防射速',
  weaponEnergyPerSecond:'武器耗能 / 秒',systemEnergyPerSecond:'系统耗能 / 秒',
  beamSupply:'邻接光束增伤',shieldRegen:'额外回盾/秒',loop:'储能直连回能',shieldDelayCut:'快速回盾',armorBeamReduction:'装甲减光束',shieldKineticReduction:'护盾减实弹',mount:'邻接实弹增伤',collisionReduction:'碰撞减伤',shieldTap:'邻接反应堆增容',driveTap:'邻接反应堆提速',escapeBonus:'撤离率加成',scanDamage:'邻接火力',scanSpeed:'邻接弹速',scanAA:'邻接近防射速',focus:'聚焦增伤',narrow:'束宽损失',focusSpeed:'聚焦弹速',
  totalDps:'总预期 DPS',beamDps:'光束 DPS',kineticDps:'实弹 DPS',missileDps:'导弹 DPS',totalEnergyPerSecond:'总耗能 / 秒',
  beam:'光束火力',kinetic:'实弹火力',missile:'导弹火力',energy:'电池容量',regen:'能量恢复 / 秒',shield:'护盾容量',armor:'装甲耐久',shieldReduction:'护盾减光束',armorReduction:'装甲减实弹',antiAirReduction:'制导减伤',maxHull:'船体上限',weaponCount:'独立武器数',droneCount:'出动僚机数',fireEnergyPerSecond:'自动火力耗能 / 秒',escapeChance:'逃离概率',speed:'推进性能',scanner:'扫描等级',repair:'战后修复',aiLevel:'驾驶规划等级',aiDamageBonus:'火控伤害加成'});
export const AI_NAMES=Object.freeze(['基础驾驶','基础驾驶','战术规避','预测规划']);
const definition=item=>item?.name&&item?.stats?item:resolveItem(item);
const precise=value=>Number((Number(value)||0).toFixed(2)).toLocaleString('zh-CN');
const pct=value=>Math.round(value*100);

// Compact physical tiles must not round inventory up to a unit the fleet
// does not have. The item name, tooltip and quantity editor retain all digits.
export function shortQuantity(n) {
  if(n<1000)return String(n);
  const [scale,unit]=n>=1e12?[1e12,'兆']:n>=1e8?[1e8,'亿']:n>=1e4?[1e4,'万']:[1000,'千'];
  const precision=n<10*scale?10:1;
  return Math.floor(n/(scale/precision))/precision+unit;
}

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
  if(d.storageGroup && d.quantity>1)return d.name+' ×'+d.quantity;
  const name=d.name+(d.upgradeLevel>0?' +'+d.upgradeLevel:'');
  if(!includeEnhancements)return name;
  const legacy=d.enhancementLevel?' · 改造 '+d.enhancementLevel:'';
  return name+legacy+(d.refit?.overlimit?' · 超限':d.refit?.promoted?' · 已升品':'');
}
export function refitHistory(item) {
  const {enhancementLevel,refit}=definition(item);
  return [
    enhancementLevel&&'旧版改造 '+enhancementLevel+' 次',
    refit?.rollCount&&'重铸 '+refit.rollCount+' 次',
    refit?.promoted&&'已升品',
    refit?.overlimit&&'超限锁定',
  ].filter(Boolean).map(label=>' · '+label).join('');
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
  const rarity=typeof item==='string'?CATALOG[item]?.rarity:
    item?.affixes?definition(item)?.rarity:item?.rarity||CATALOG[item?.type]?.rarity;
  return RARITIES[rarity]||RARITIES.white;
}
export function itemRarityStyle(item,{includeItemColor=false}={}) {
  const r=itemRarity(item);return `${includeItemColor?`--item-color:${r.color};`:''}--rarity-color:${r.color};--rarity-bg:${r.bg}`;
}

const percentages = new Set(['beamSupply','loop','shieldTap','mount','collisionReduction','escapeBonus','aiDamageBonus','focus','narrow','focusSpeed','scanDamage','scanSpeed','scanAA']);
// The smallest efficiency roll can change a per-second cost by less than 0.01.
export const energyValue=value=>Number(value.toFixed(4)).toString();
export function statValue(key,value){
  if(percentages.has(key))return precise(value*100)+'%';
  if(key==='antiAir')return energyValue(value)+' 发/秒';
  if(key==='regen'||key==='interceptPower'||key.endsWith('EnergyPerSecond')||SYSTEM_POWER_COSTS.includes(key))return energyValue(value);
  return Math.abs(value)<.01?Number(value.toFixed(4)).toString():precise(value);
}
export function affixText(item) {
  const d=definition(item);
  return Object.entries(d?.affixes||{}).map(([key,part])=>
    affixLabel(d,key,part)+(key===d.refit?.overlimit?'（超限）':'')).join(' · ');
}
export function affixPoolText(item,{limits=false}={}) {
  const d=definition(item);
  return (d?.affixPool||[]).map(key=>limits?affixLabel(d,key,1):affixRule(d,key).label).join('、');
}

/** Plain text only: callers escape this when inserting it into HTML. */
export function equipmentEffect(item) {
  const d=definition(item);if(!d)return '';
  if(d.hullPart)return '舰型零件 · 可专用收纳 · 不可出售';
  if(d.cargoOnly)return d.category==='material'?'改造材料 · 单格存储 · 同类堆叠':'贸易货物 · 货仓专用';
  if(d.weaponModifier)return attachmentEffect(d);
  const w=d.weapon;
  if(w){
    const stats=[];
    if(d.stats[w.attackType])stats.push(({beam:'光束',kinetic:'实弹',missile:w.clusterCount?'实弹破片':'导弹'})[w.attackType]+' '+weaponVolleyText({...w,damage:d.stats[w.attackType]}));
    stats.push(precise(w.interval)+(w.behavior?' 秒充能':' 秒 / 轮'),w.energyCost?precise(w.energyCost)+' 电能 / 轮':'独立供能');
    if(w.range&&!['emp_slow','emp_local'].includes(w.model))stats.push('射程 '+precise(w.range));
    if(w.projectileSpeed)stats.push('弹速 '+precise(w.projectileSpeed));
    if(w.turnRate)stats.push('转速 '+precise(w.turnRate*180/Math.PI)+'°/秒');
    if(w.width)stats.push('宽度 '+precise(w.width));
    if(w.triggerRadius)stats.push('感应 '+precise(w.triggerRadius));
    if(w.mineDuration)stats.push('驻留 '+precise(w.mineDuration)+' 秒');
    if(w.loiterTime)stats.push('盘旋 '+precise(w.loiterTime)+' 秒 · 索敌 '+precise(w.seekRadius));
    if(w.armingDistance)stats.push((w.attackType==='missile'?'直飞 ':'盲区 ')+precise(w.armingDistance));
    if(w.radius)stats.push('半径 '+precise(w.radius));
    if(w.duration)stats.push('持续 '+precise(w.duration)+' 秒');
    if(w.behavior==='emp')stats.push(({emp:'全屏消弹，击毁普通敌机',emp_local:'近场消弹',emp_blast:'定点轰击',emp_slow:'敌弹减速 '+precise(w.slow*100)+'%',emp_line:'直线打断',emp_lock:'全屏停火'})[w.model]);
    return [...stats,weaponPatternText(w,d.family)].filter(Boolean).join(' · ');
  }
  // Conditional bonuses for other modules are already shown by affixText.
  const gun=d.family==='pointdefense';
  const stats=gun?{...d.stats,interceptDps:d.stats.antiAir*d.stats.interceptPower}:d.stats;
  return Object.entries(stats).filter(([key])=>Object.hasOwn(ITEM_STAT_LABELS,key)).map(([key,value])=>key==='aiLevel'?AI_NAMES[value]:
    key==='regen'?'能量恢复 +'+precise(value)+'/秒':key==='repair'?'胜利后恢复 '+precise(value)+' 船体':
    key==='scanner'?'扫描 +'+value+'（逃离 +'+value*4+' 个百分点）':
    ITEM_STAT_LABELS[key]+(gun||SYSTEM_POWER_COSTS.includes(key)?' ':' +')+statValue(key,value)).join(' · ');
}

function attachmentEffect(def) {
  const m=def.weaponModifier;
  const rate='间隔 ×'+(m.intervalMultiplier??1)+' · 耗能 ×'+precise(m.energyMultiplier??1);
  switch(m.kind){
    case 'beam_charge': return '蓄能 '+precise(m.chargeTime)+' 秒 · 单发 ×'+precise(m.damageMultiplier)+' · '+rate;
    case 'swing_mount': return '往复扫射 ±'+Math.round(m.swingAngle*180/Math.PI)+'°';
    case 'servo_mount': return '自动瞄准 ±'+Math.round(m.servoAngle*180/Math.PI)+'°';
    case 'linked_fire': return '剩余冷却 −'+precise(m.linkBoost*100)+'% · 每门每轮限一次 · 仍须耗电';
    case 'drone_autonomy': return '自主寻敌 '+precise(m.droneSeekRadius)+' · 无目标返航 · 每轮耗能 +'+precise((m.energyMultiplier-1)*100)+'%';
    case 'missile_side': return '侧飞 '+precise(m.sideDistance)+' 后转向 · '+rate;
    default: return def.synergy;
  }
}

/** Effective firing-profile labels, used only where a mounted loadout is available. */
export function weaponVolleyText(weapon) {
  const count=weapon.clusterCount||weapon.projectileCount||1;
  return count>1?`${precise(weapon.damage)} × ${count} 枚 / 轮`:`${precise(weapon.damage)} / ${weapon.behavior==='sustained'?'段':'次'}`;
}

// Keep numeric trajectory effects structured so equipment cards can highlight
// a change without trying to extract values from translated descriptions.
export function weaponPatternParts(weapon, family=weapon.family) {
  const parts=[];
  const measure=(label,key,unit='',lower=false)=>{
    const value=weapon[key];
    if(!value)return;
    const text=unit==='%'?precise(value*100)+'%':unit===' 秒'?Number(value.toFixed(3))+' 秒':precise(value);
    parts.push({label,value,text,lower});
  };
  const missileKind=({light:'轻型导弹',medium:'中型导弹',heavy:'重型导弹',torpedo:'重型鱼雷'})[weapon.missileClass];
  if(family==='drone'){
    parts.push(weapon.autonomous?'自主寻敌':weapon.id?'随舰飞行':'每舱 '+weapon.droneCount+' 架僚机');
    parts.push('独立发射'+(missileKind||({beam:'光束',kinetic:'实弹',missile:'导弹'})[weapon.attackType]));
  }else if(missileKind)parts.push(missileKind);
  measure(weapon.clusterCount?'母弹耐久':'弹体耐久','missileHp');
  measure('预热','chargeTime',' 秒',true);
  if(weapon.swingAngle)parts.push('摆动扫射 ±'+Math.round(weapon.swingAngle*180/Math.PI)+'°');
  if(weapon.servoAngle)parts.push({label:'自动瞄准',value:weapon.servoAngle,text:'±'+Math.round(weapon.servoAngle*180/Math.PI)+'°'});
  if(weapon.clusterCount)parts.push('分裂为 '+weapon.clusterCount+' 枚实弹');
  if(weapon.rippleMaxWidth)parts.push('波动 · 射程内不限目标数');
  measure('波动末宽','rippleMaxWidth');
  if(weapon.spreadAngle)parts.push('扇形散射 '+Math.round(weapon.spreadAngle*180/Math.PI)+'°');
  if(weapon.launchMode==='side')parts.push('侧向制导');
  measure('连发间隔','burstInterval',' 秒',true);
  measure('贯穿保留','pierceRetention','%');
  measure('忽略减伤','pierce','%');
  measure('爆炸半径','splashRadius');
  if(weapon.splashRadius)measure('溅射','splashFactor','%');
  if(weapon.linkId)parts.push('联动火控 · 剩余冷却 −'+pct(weapon.linkBoost)+'%');
  return parts;
}

export function weaponPatternText(weapon, family=weapon.family) {
  return weaponPatternParts(weapon,family).map(part=>typeof part==='string'?part:part.label+' '+part.text).join(' · ');
}
