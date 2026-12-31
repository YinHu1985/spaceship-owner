import { resolveItem } from '../../equipment.js';
import { countHullParts } from '../../special-storage.js';
import { installedItemStats } from '../../ship-stats.js';
import { SYSTEM_POWER_COSTS } from '../../system-models.js';
import { moduleArt } from '../../art.js';
import {
  AI_NAMES, ITEM_STAT_LABELS, affixLabel, energyValue, itemCategoryLabel, itemDisplayName,
  itemRarity, statValue, weaponPatternParts,
} from '../../item-presentation.js';
import { esc, installed, MODE_NAMES, precise, rarityStyle } from '../view-helpers.js';

const resolved = item => item?.stats && item?.name ? item : resolveItem(item);

// Read-only encounters have no player inventory ID. Preserve the instance's
// stat inputs without copying its layout or binding the preview to drag events.
export function gearPreviewData({type,affixes,refit,enhancements,upgradeLevel,statBonuses}){
  return JSON.stringify({type,affixes,refit,enhancements,upgradeLevel,statBonuses});
}
export function gearPreview(item){
  return `data-gear-preview="${esc(gearPreviewData(item))}"`;
}

function rollRows(d,summary){
  return Object.entries(d.affixes).map(([key,part])=>{
    const tag=key===d.refit?.overlimit?'超限':part===1?'满变':'';
    const effect=esc(affixLabel(d,key,part));
    const tagHtml=tag?`<b class="gear-roll-tag">${tag}</b>`:'';
    const cls=tag?' is-perfect':'';
    if(summary)return `<span class="gear-roll-inline${cls}">${effect}${tagHtml}</span>`;
    return `<div class="gear-roll${cls}"><span class="gear-roll-effect">${effect}</span>${tagHtml}</div>`;
  }).join('');
}

export function renderAffixSummary(item){
  const d=resolved(item);
  return d?.affixScore?`<span class="gear-roll-summary"><b>词条加成</b>${rollRows(d,true)}</span>`:'';
}

const damageKind={beam:'光束',kinetic:'实弹',missile:'导弹'};
const pulseEffects={emp:'全屏消弹，击毁普通敌机',emp_local:'近场消弹',emp_blast:'定点轰击',emp_slow:'敌弹减速',emp_line:'直线打断',emp_lock:'全屏停火'};
// Small fire-rate rolls can change a short interval by only a few milliseconds.
const seconds=value=>Number(value.toFixed(3))+' 秒';
const degrees=value=>precise(value*180/Math.PI)+'°';
const multiplier=value=>'×'+precise(value);
const percent=value=>precise(value*100)+'%';

// Compare numbers, not formatted strings. Shorter cooldowns and lower
// consumption are improvements even though their numeric values decrease.
const row=(label,value,text=precise(value),lower=false)=>({label,value,text,lower});
const cost=(label,value,text)=>row(label,value,text,true);

function weaponRows(d){
  const w=d.weapon;
  const damage=w.damage??d.stats[w.attackType];
  const count=w.clusterCount||w.projectileCount||1;
  const kind=w.clusterCount?'实弹破片':damageKind[w.attackType];
  const damageLabel=w.behavior==='sustained'?'每段伤害':w.behavior==='emp'?'首领伤害':count>1?'每枚伤害':kind+'伤害';
  const rows=[];
  if(damage){
    rows.push(row(damageLabel,damage));
    if(count>1)rows.push(row('每轮弹数',count,count+' 枚'),row('整轮伤害',damage*count));
  }
  rows.push(cost(w.behavior?'充能时间':'射击间隔',w.interval,seconds(w.interval)),
    cost('每轮耗能',w.energyCost,w.energyCost?energyValue(w.energyCost):'独立供能'));
  if(w.energyCost&&w.interval)rows.push(cost('耗能 / 秒',w.energyCost/w.interval,energyValue(w.energyCost/w.interval)));
  if(w.range&&!['emp_slow','emp_local'].includes(w.model))rows.push(row('射程',w.range));
  if(w.projectileSpeed)rows.push(row('弹速',w.projectileSpeed));
  if(w.width)rows.push(row('宽度',w.width));
  if(w.turnRate)rows.push(row('转速',w.turnRate,degrees(w.turnRate)+'/秒'));
  if(w.fragmentSpeed)rows.push(row('破片弹速',w.fragmentSpeed));
  if(w.droneSpeed)rows.push(row('僚机移速',w.droneSpeed));
  if(w.triggerRadius)rows.push(row('感应距离',w.triggerRadius));
  if(w.mineDuration)rows.push(row('驻留时间',w.mineDuration,seconds(w.mineDuration)));
  if(w.loiterTime)rows.push(row('盘旋时间',w.loiterTime,seconds(w.loiterTime)),row('索敌半径',w.seekRadius));
  if(w.armingDistance)rows.push(cost(w.attackType==='missile'?'直飞距离':'引信盲区',w.armingDistance));
  if(w.radius)rows.push(row('作用半径',w.radius));
  if(w.duration)rows.push(row('持续时间',w.duration,seconds(w.duration)));
  if(w.tickInterval)rows.push(cost('结算间隔',w.tickInterval,seconds(w.tickInterval)));
  if(w.slow)rows.push(row('减速强度',w.slow,percent(w.slow)));
  const parts=weaponPatternParts(w,d.family);
  const note=[pulseEffects[w.model],...parts.filter(p=>typeof p==='string')].filter(Boolean).join(' · ');
  return {rows:rows.concat(parts.filter(p=>typeof p!=='string')),note};
}

function fittingRows(m){
  switch(m.kind){
    case 'beam_charge':return [cost('预热时间',m.chargeTime,seconds(m.chargeTime)),row('单发伤害',m.damageMultiplier,multiplier(m.damageMultiplier)),cost('射击间隔',m.intervalMultiplier,multiplier(m.intervalMultiplier)),cost('每轮耗能',m.energyMultiplier,multiplier(m.energyMultiplier))];
    case 'swing_mount':return [row('往复扫射',m.swingAngle,'±'+degrees(m.swingAngle))];
    case 'servo_mount':return [row('自动瞄准',m.servoAngle,'±'+degrees(m.servoAngle))];
    case 'linked_fire':return [row('剩余冷却',m.linkBoost,'−'+percent(m.linkBoost))];
    case 'drone_autonomy':return [row('自主寻敌',m.droneSeekRadius),cost('每轮耗能',m.energyMultiplier,'+'+percent(m.energyMultiplier-1))];
    case 'missile_side':return [cost('侧飞距离',m.sideDistance),cost('每轮耗能',m.energyMultiplier,multiplier(m.energyMultiplier))];
    default:return [];
  }
}

function primary(d,baseKeys){
  if(d.weapon)return weaponRows(d);
  if(d.weaponModifier){
    const note=({linked_fire:'同组每门武器每轮限一次，仍须耗电',missile_side:'侧飞后转向包抄',drone_autonomy:'离舰索敌，无目标时返航',servo_mount:'瞄准最近目标的当前位置，整轮保持方向，散射随中线转动'})[d.weaponModifier.kind];
    return {rows:fittingRows(d.weaponModifier),note};
  }
  // Rolled-only effects (e.g. cross-guards on plain armor) stay in the affix list.
  const rows=baseKeys.filter(key=>ITEM_STAT_LABELS[key]).map(key=>{
    const n=d.stats[key];
    const text=key==='aiLevel'?AI_NAMES[n]:key==='scanner'?n+'（逃离 +'+precise(n*4)+'%）':statValue(key,n);
    return row(ITEM_STAT_LABELS[key],n,text,key==='narrow'||SYSTEM_POWER_COSTS.includes(key));
  });
  if(d.family==='pointdefense')rows.push(row(ITEM_STAT_LABELS.interceptDps,d.stats.antiAir*d.stats.interceptPower));
  return {rows,note:baseKeys.includes('shieldDelayCut')?'每点快速回盾在野外每秒多恢复 1 点护盾，在竞技场提前 1 秒回盾。':''};
}

function renderValue(current,previous){
  if(!current)return '<dd>—</dd>';
  const delta=current.value-(previous?.value??0);
  const changed=delta!==0&&current.text!==previous?.text;
  const improved=current.lower?delta<0:delta>0;
  const tone=changed?(improved?'gear-gain':'gear-loss'):'';
  return `<dd><b${tone?' class="'+tone+'"':''}>${esc(current.text)}</b></dd>`;
}

export function renderEquipmentStats(item,{state,showAffixes=true,compact=false}={}){
  const pair=state&&item?.id?installedItemStats(state,item.id):null;
  const d=pair?.plain??resolved(item);
  if(!d||d.cargoOnly)return '';
  // Template values are only used to choose colors, never printed alongside a roll.
  const base=resolveItem(d.type),keys=Object.keys(base.stats);
  const original=new Map(primary(base,keys).rows.map(r=>[r.label,r]));
  const own=primary(d,keys);
  const fitted=pair?primary(pair.installed,keys):own;
  const self=new Map(own.rows.map(r=>[r.label,r]));
  const compare=pair&&fitted.rows.some(r=>self.get(r.label)?.text!==r.text);
  const rows=fitted.rows.map(r=>{
    const current=self.get(r.label);
    const values=renderValue(current,original.get(r.label))+(compare?renderValue(r,current):'');
    return `<div class="gear-stat"><dt>${esc(r.label)}</dt>${values}</div>`;
  }).join('');
  const heading=compare?'<span>自身</span><span>含邻接</span>':'';
  const repeat=compare?`<div class="gear-section-label gear-continuation" aria-hidden="true"><b></b>${heading}</div>`:'';
  const rolls=showAffixes&&d.affixScore?`<div class="gear-rolls"><div class="gear-section-label"><b>词条加成</b></div>${rollRows(d,false)}</div>`:'';
  return `<div class="gear-stats${compact?' gear-compact':''}${compare?' gear-comparing':''}"><div class="gear-primary"><div class="gear-section-label"><b>主属性</b>${heading}</div>${repeat}<dl>${rows}</dl>${fitted.note?`<div class="gear-mechanic">${esc(fitted.note)}</div>`:''}</div>${rolls}</div>`;
}

function tooltipContent(item,state,comparedWith=null){
  const d=resolved(item);
  if(!d)return '';
  const quality=itemRarity(d);
  const size=d.hullPart?`舰队持有 ${countHullParts(state,d.hullPart)} 件`:d.shape.length+' 格';
  const kind=(comparedWith&&MODE_NAMES[d.mode])||itemCategoryLabel(d);
  const badge=comparedWith?'<span class="tooltip-badge">已装备</span>':'';
  const heading=`<div class="tooltip-title">${moduleArt(d.type)}<div><strong>${badge}${esc(itemDisplayName(item))}</strong><small><b>${quality.label} · ${quality.name}</b> · ${kind} · ${size}</small></div></div>`;
  const body=d.cargoOnly?`<div class="gear-description">${esc(d.description)}</div>`:renderEquipmentStats(d,{state:installed(item)?state:null});
  const footer=!d.cargoOnly&&d.synergy&&d.synergy!==comparedWith?.synergy?`<div class="tooltip-synergy">${esc(d.synergy)}</div>`:'';
  return heading+body+footer;
}

export function renderItemTooltip(item,state,comparison=null){
  if(!comparison)return tooltipContent(item,state);
  const d=resolved(item);
  // Compare the two physical items, without adjacency bonuses from the ship.
  return `<div class="tooltip-card">${tooltipContent(d,null)}</div>
    <div class="tooltip-card tooltip-equipped" style="${rarityStyle(comparison)}">${tooltipContent(comparison,null,d)}</div>`;
}
