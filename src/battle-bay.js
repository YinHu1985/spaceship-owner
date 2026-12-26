import { CATALOG } from './catalog.js';
import { resolveItem } from './equipment.js';
import { cargoShape as getShape } from './cargo.js';
import { computeStats } from './ship-stats.js';
import { isCellAvailable } from './ship-layout.js';
import { hullDimensions } from './ship-config.js';
import { itemDisplayName, itemRarity, itemRarityStyle as rarityStyle, weaponPatternText } from './item-presentation.js';
import { icon, moduleArt } from './art.js';
import { renderSlotGrid, renderSlotItem } from './slot-grid.js';
import { renderWeaponBindings } from './weapon-controls.js';
import { isWeaponDefinition } from './weapon-profiles.js';
import { createSynergyView, synergyItemDecoration, renderSynergyConnections, renderSynergyDetails } from './synergy-view.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const installed = item => Number.isInteger(item.x) && Number.isInteger(item.y) && CATALOG[item.type] && !CATALOG[item.type].cargoOnly;
const labels = {auto:'自动',manual:'手动',off:'关闭',on:'启用'};
const categories = {weapon:'武器控制',drone:'无人机控制',energy:'能源系统',defense:'防御系统',engine:'推进系统',utility:'辅助系统',ai:'驾驶智能'};
const statLabels = {beam:'光束伤害',kinetic:'实弹伤害',missile:'制导伤害',energy:'电能容量',regen:'恢复 / 秒',shield:'护盾容量',armor:'装甲耐久',antiAir:'拦截处理量',speed:'推进性能',scanner:'扫描等级',repair:'战后修复',aiLevel:'驾驶等级',aiDamageBonus:'火控伤害加成'};
const number = value => Number.isInteger(value) ? value : Number(value.toFixed(2));

/** Legacy instances use the same defaults as the simulation. This never mutates an item. */
export function battleModuleMode(item) {
  const weapon = isWeaponDefinition(CATALOG[item.type]);
  const mode=resolveItem(item)?.mode ?? item.mode;
  return (weapon?['off','auto','manual']:['off','on']).includes(mode) ? mode : weapon?'auto':'on';
}
function initialStatus(mode,weapon) { return mode==='off'?'已关闭':weapon?'等待遥测':'运行中'; }
function fireButton(item,{inline=false,mode=battleModuleMode(item)}={}) {
  return `<button type="button" class="${inline?'bay-inline-fire':'bay-fire-button'}" data-action="fire-weapon" data-module-id="${escape(item.id)}" data-fire-label="${inline?'发射':'发射一次'}" disabled title="${mode==='off'?'武器已关闭':mode!=='manual'?'切换为手动模式后可发射':'等待战斗遥测'}">${inline?'':icon('target',17)}<span>${inline?'发射':'发射一次'}</span></button>`;
}
function renderGridItem(item,selectedId,synergy) {
  const def=resolveItem(item),shape=getShape(item.type,item.rotation),mode=battleModuleMode(item),weapon=isWeaponDefinition(def);
  const bottom=Math.max(...shape.map(([,y])=>y)),lastRow=shape.filter(([,y])=>y===bottom).map(([x])=>x).sort((a,b)=>a-b);
  const anchor=lastRow[0],fireWidth=lastRow.filter((x,i)=>x===anchor+i).length;
  const badgeCell=Math.max(...shape.filter(([,y])=>y===0).map(([x])=>x));
  const name=itemDisplayName(def),id=escape(item.id),decoration=synergyItemDecoration(synergy,item);
  return renderSlotItem({item,x:item.x,y:item.y,shape,className:`battle-bay-item ${weapon?'weapon':'system'} mode-${mode}`,selected:selectedId===item.id,
    attributes:{'data-bay-module':item.id,'data-mode':mode,...decoration.attributes},tileClass:'bay-item-cell',artClass:'bay-item-art',
    style:`--slot-badge-x:${badgeCell};--slot-fire-x:${anchor};--slot-fire-y:${bottom};--slot-fire-w:${fireWidth}`,
    selector:{className:'bay-item-select',attributes:{'data-action':'battle-module','data-module-id':item.id,'aria-pressed':selectedId===item.id,title:`${name} · ${labels[mode]}`},label:`${name}，${labels[mode]}，点击查看运行控制${decoration.label?'，'+decoration.label:''}`,content:`<span class="bay-sr-only">选择${escape(name)}</span>`},
    after:`${decoration.marker}<span class="bay-mode-badge" data-module-mode="${id}">${mode==='on'?'开':labels[mode]}</span>${weapon?`<span class="bay-item-cooldown" aria-hidden="true"><i data-weapon-cooldown="${id}" style="width:0%"></i></span>${fireButton(item,{inline:true,mode})}<span class="bay-hover-status" data-weapon-status="${id}">${initialStatus(mode,true)}</span>`:''}`});
}

/** A persistent touch-friendly control area for the selected installed module. */
export function renderBattleModuleControls(state,id,stats=computeStats(state)) {
  const item=state.items.find(entry=>entry.id===id&&installed(entry));
  if(!item)return `<section class="bay-module-controls bay-controls-empty" id="battle-module-controls">${icon('target',24)}<h3>选择一件舰载模块</h3></section>`;
  const def=resolveItem(item),mode=battleModuleMode(item),weapon=isWeaponDefinition(def),quality=itemRarity(def);
  const modes=weapon?['off','auto','manual']:['off','on'];
  const weaponStats=weapon?stats.weapons.find(entry=>entry.id===item.id):null;
  const count=weaponStats?.clusterCount||weaponStats?.projectileCount||1;
  const values=weaponStats?[[weaponStats.behavior==='sustained'?'每段伤害':weaponStats.behavior==='emp'?'首领伤害':count>1?'每枚伤害':'单发伤害',weaponStats.damage],...(count>1?[['每轮弹数',count],['整轮伤害',weaponStats.damage*count]]:[]),[count>1?'电能 / 轮':'电能 / 发',weaponStats.energyCost],[weaponStats.behavior?'充能时间':'射击间隔',`${number(weaponStats.interval)}s`],...(weaponStats.behavior==='sustained'?[['照射 / 结算',`${weaponStats.duration}s / ${weaponStats.tickInterval}s`]]:[])]:Object.entries(def.stats).filter(([key,value])=>statLabels[key]&&value).slice(0,2).map(([key,value])=>[statLabels[key],key==='aiDamageBonus'?`${Math.round(value*100)}%`:value]);
  return `<section class="bay-module-controls mode-${mode}" id="battle-module-controls" data-selected-module="${escape(item.id)}" style="${rarityStyle(item)}">
    <div class="bay-control-heading"><span class="bay-control-art">${moduleArt(item.type)}</span><div><small>${categories[def.category]||'模块控制'} · ${quality.label}</small><h3>${escape(itemDisplayName(def))}</h3></div></div>
    <div class="bay-mode-controls" role="group" aria-label="${escape(def.name)}运行模式">${modes.map(value=>`<button type="button" data-action="module-mode" data-module-id="${escape(item.id)}" data-mode="${value}" aria-pressed="${value===mode}" class="mode-${value}">${value==='off'?icon('pause',13):value==='manual'?icon('target',14):icon('bolt',14)}${labels[value]}</button>`).join('')}</div>
    ${weapon?`<div class="bay-ready-track" role="progressbar" aria-label="武器冷却" aria-valuemin="0" aria-valuemax="100"><i data-weapon-cooldown="${escape(item.id)}" style="width:0%"></i></div>${fireButton(item,{mode})}`:''}
    ${renderWeaponBindings(state,item)}
    <div class="bay-control-status"><i></i><span ${weapon?`data-weapon-status="${escape(item.id)}"`:`data-module-status="${escape(item.id)}"`}>${initialStatus(mode,weapon)}</span><b data-module-mode="${escape(item.id)}">${labels[mode]}</b></div>
    ${values.length?`<div class="bay-selected-stats">${values.map(([label,value])=>`<span>${label}<b>${typeof value==='number'?number(value):escape(value)}</b></span>`).join('')}</div>`:''}
    ${weaponStats&&weaponPatternText(weaponStats)?`<span class="bay-control-serial">${escape(weaponPatternText(weaponStats))}</span>`:''}
    ${renderSynergyDetails(createSynergyView(state,stats,item.id),item.id)}
    ${def.untradeable?'<span class="special-item-tag">特殊物品 · 不可出售</span>':''}
    <span class="bay-control-serial">${escape(item.id)} · ${getShape(item.type).length} 格</span>
  </section>`;
}

/** Read-only physical layout; mode and fire events are delegated by the main UI. */
export function renderBattleBay(state,selectedId=null) {
  const items=state.items.filter(installed),selected=items.some(item=>item.id===selectedId)?selectedId:(items.find(item=>isWeaponDefinition(CATALOG[item.type]))||items[0])?.id;
  const cols=state.ship.gridWidth,rows=state.ship.gridHeight,active=items.filter(item=>battleModuleMode(item)!=='off').length,stats=computeStats(state),synergy=createSynergyView(state,stats,selected);
  const grid=renderSlotGrid({id:'battle-module-grid',columns:cols,rows,label:'已安装装备，仅可切换运行状态',className:'battle-module-grid',kind:'battle',cellClass:'bay-grid-cell',cellTag:'span',unavailable:(x,y)=>!isCellAvailable(state,x,y),items:items.map(item=>renderGridItem(item,selected,synergy)).join(''),overlays:renderSynergyConnections(synergy,cols,rows)});
  return `<aside class="battle-bay panel" id="battle-bay" aria-label="战斗舰载模块控制">
    <header class="bay-header"><div><h2>${icon('cargo',18)}舰载格仓<button type="button" class="context-help" data-action="context-help" data-topic="modes" aria-label="装备控制说明">${icon('help',15)}</button></h2></div><b>${active}<small> / ${items.length} 运行</small></b></header>
    <div class="battle-bay-body"><section class="bay-grid-section"><div class="bay-grid-caption"><span>主格仓 · ${hullDimensions(state.ship.hullType,state.ship.upgrades.grid).main.usable} 格</span><span>装配锁定</span></div>
      ${grid}
      <div class="bay-mode-legend"><span class="auto"><i></i>自动 / 启用</span><span class="manual"><i></i>手动</span><span class="off"><i></i>关闭</span></div>
    </section>${renderBattleModuleControls(state,selected,stats)}</div>
  </aside>`;
}
