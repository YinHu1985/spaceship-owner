import * as G from './game.js';
import { icon, moduleArt } from './art.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const installed = item => Number.isInteger(item.x) && Number.isInteger(item.y) && G.CATALOG[item.type] && !G.CATALOG[item.type].cargoOnly;
const labels = {auto:'自动',manual:'手动',off:'关闭',on:'启用'};
const categories = {weapon:'武器控制',energy:'能源系统',defense:'防御系统',engine:'推进系统',utility:'辅助系统',ai:'驾驶智能'};
const statLabels = {beam:'光束伤害',kinetic:'实弹伤害',missile:'制导伤害',energy:'电能容量',regen:'恢复 / 秒',shield:'护盾容量',armor:'装甲耐久',antiAir:'拦截处理量',speed:'推进性能',scanner:'扫描等级',repair:'战后修复',aiLevel:'驾驶等级'};
const number = value => Number.isInteger(value) ? value : Number(value.toFixed(2));

/** Legacy instances use the same defaults as the simulation. This never mutates an item. */
export function battleModuleMode(item) {
  const weapon = G.CATALOG[item.type]?.category === 'weapon';
  const mode=G.resolveItem(item)?.mode ?? item.mode;
  return (weapon?['off','auto','manual']:['off','on']).includes(mode) ? mode : weapon?'auto':'on';
}
function rarityStyle(item) {
  const quality=G.RARITIES[G.CATALOG[item.type].rarity] || G.RARITIES.white;
  return `--rarity-color:${quality.color};--rarity-bg:${quality.bg}`;
}
function itemName(item,definition) { return `${definition.name}${item.upgradeLevel?` +${item.upgradeLevel}`:''}`; }
function initialStatus(mode,weapon) { return mode==='off'?'已关闭':weapon?'等待遥测':'运行中'; }
function fireButton(item,{inline=false,mode=battleModuleMode(item)}={}) {
  return `<button type="button" class="${inline?'bay-inline-fire':'bay-fire-button'}" data-action="fire-weapon" data-module-id="${escape(item.id)}" data-fire-label="${inline?'发射':'发射一次'}" disabled title="${mode==='off'?'武器已关闭':mode!=='manual'?'切换为手动模式后可发射':'等待战斗遥测'}">${inline?'':icon('target',17)}<span>${inline?'发射':'发射一次'}</span></button>`;
}
function renderGridItem(item,selectedId) {
  const def=G.resolveItem(item),shape=G.getShape(item.type,item.rotation),w=Math.max(...shape.map(([x])=>x))+1,h=Math.max(...shape.map(([,y])=>y))+1;
  const rotation=((item.rotation||0)%4+4)%4,mode=battleModuleMode(item),weapon=def.category==='weapon';
  const bottom=Math.max(...shape.map(([,y])=>y)),lastRow=shape.filter(([,y])=>y===bottom).map(([x])=>x).sort((a,b)=>a-b);
  const anchor=lastRow[0],fireWidth=lastRow.filter((x,i)=>x===anchor+i).length;
  const badgeCell=Math.max(...shape.filter(([,y])=>y===0).map(([x])=>x));
  const occupied=shape.map(([x,y])=>`<span class="bay-item-cell" style="left:${x/w*100}%;top:${y/h*100}%;width:${100/w}%;height:${100/h}%"></span>`).join('');
  const name=escape(itemName(item,def)),id=escape(item.id);
  return `<div class="battle-bay-item ${weapon?'weapon':'system'} mode-${mode}${selectedId===item.id?' selected':''}" data-bay-module="${id}" data-mode="${mode}" style="${rarityStyle(item)};grid-column:${item.x+1}/span ${w};grid-row:${item.y+1}/span ${h};--bay-item-w:${w};--bay-item-h:${h};--badge-left:${(badgeCell+1)/w*100}%;--fire-left:${anchor/w*100}%;--fire-top:${bottom/h*100}%;--fire-width:${fireWidth/w*100}%;--fire-height:${100/h}%">
    <button type="button" class="bay-item-select" data-action="battle-module" data-module-id="${id}" aria-label="${name}，${labels[mode]}，点击查看运行控制" aria-pressed="${selectedId===item.id}" title="${name} · ${labels[mode]}">${occupied}<span class="bay-sr-only">选择${name}</span></button>
    <span class="bay-item-art" style="width:calc(100% * ${(rotation%2?h:w)/w} - 6px);height:calc(100% * ${(rotation%2?w:h)/h} - 6px);transform:translate(-50%,-50%) rotate(${rotation*90}deg)">${moduleArt(item.type)}</span>
    <span class="bay-mode-badge" data-module-mode="${id}">${mode==='on'?'开':labels[mode]}</span>
    ${weapon?`<span class="bay-item-cooldown" aria-hidden="true"><i data-weapon-cooldown="${id}" style="width:0%"></i></span>${fireButton(item,{inline:true,mode})}<span class="bay-hover-status" data-weapon-status="${id}">${initialStatus(mode,true)}</span>`:''}
  </div>`;
}

/** A persistent touch-friendly control area for the selected installed module. */
export function renderBattleModuleControls(state,id) {
  const item=state.items.find(entry=>entry.id===id&&installed(entry));
  if(!item)return `<section class="bay-module-controls bay-controls-empty" id="battle-module-controls">${icon('target',24)}<h3>选择一件舰载模块</h3><p>点击格仓里的装备，调整运行状态。</p></section>`;
  const def=G.resolveItem(item),mode=battleModuleMode(item),weapon=def.category==='weapon',quality=G.RARITIES[def.rarity]||G.RARITIES.white;
  const modes=weapon?['off','auto','manual']:['off','on'];
  const description=weapon?(mode==='auto'?'冷却完成且能源充足时，这门武器自动开火。':mode==='manual'?'点击格仓上的「发射」，或使用下方按钮逐次发射。':'这门武器已停止射击。选择自动或手动可以重新启用。'):(mode==='off'?'模块已暂停提供属性与邻接协同。':'模块正在提供属性，并参与兼容装备的邻接协同。');
  const weaponStats=weapon?G.computeStats(state).weapons.find(entry=>entry.id===item.id):null;
  const values=weaponStats?[['单发伤害',weaponStats.damage],['电能 / 发',weaponStats.energyCost],['射击间隔',`${number(weaponStats.interval)}s`]]:Object.entries(def.stats).filter(([key,value])=>statLabels[key]&&value).slice(0,2).map(([key,value])=>[statLabels[key],value]);
  return `<section class="bay-module-controls mode-${mode}" id="battle-module-controls" data-selected-module="${escape(item.id)}" style="${rarityStyle(item)}">
    <div class="bay-control-heading"><span class="bay-control-art">${moduleArt(item.type)}</span><div><small>${categories[def.category]||'模块控制'} · ${quality.label}</small><h3>${escape(itemName(item,def))}</h3></div></div>
    <div class="bay-control-status"><i></i><span ${weapon?`data-weapon-status="${escape(item.id)}"`:`data-module-status="${escape(item.id)}"`}>${initialStatus(mode,weapon)}</span><b data-module-mode="${escape(item.id)}">${labels[mode]}</b></div>
    <div class="bay-mode-controls" role="group" aria-label="${escape(def.name)}运行模式">${modes.map(value=>`<button type="button" data-action="module-mode" data-module-id="${escape(item.id)}" data-mode="${value}" aria-pressed="${value===mode}" class="mode-${value}">${value==='off'?icon('pause',13):value==='manual'?icon('target',14):icon('bolt',14)}${labels[value]}</button>`).join('')}</div>
    <p class="bay-mode-description">${description}</p>
    ${weapon?`<div class="bay-ready-track" role="progressbar" aria-label="武器冷却" aria-valuemin="0" aria-valuemax="100"><i data-weapon-cooldown="${escape(item.id)}" style="width:0%"></i></div>${fireButton(item,{mode})}`:''}
    ${values.length?`<div class="bay-selected-stats">${values.map(([label,value])=>`<span>${label}<b>${typeof value==='number'?number(value):escape(value)}</b></span>`).join('')}</div>`:''}
    <span class="bay-control-serial">${escape(item.id)} · ${G.getShape(item.type).length} 格</span>
  </section>`;
}

/** Read-only physical layout; mode and fire events are delegated by the main UI. */
export function renderBattleBay(state,selectedId=null) {
  const items=state.items.filter(installed),selected=items.some(item=>item.id===selectedId)?selectedId:(items.find(item=>G.CATALOG[item.type].category==='weapon')||items[0])?.id;
  const cols=state.ship.gridWidth,rows=state.ship.gridHeight,active=items.filter(item=>battleModuleMode(item)!=='off').length;
  const cells=[];
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++)cells.push(`<span class="bay-grid-cell${G.isCellAvailable(state,x,y)?'':' unavailable'}" style="grid-column:${x+1};grid-row:${y+1}" aria-hidden="true"></span>`);
  return `<aside class="battle-bay panel" id="battle-bay" aria-label="战斗舰载模块控制">
    <header class="bay-header"><div><span>MODULE CONTROL</span><h2>${icon('cargo',18)}舰载格仓</h2></div><b>${active}<small> / ${items.length} 运行</small></b></header>
    <div class="battle-bay-body"><section class="bay-grid-section"><div class="bay-grid-caption"><span>主格仓 · ${cols} × ${rows}</span><span>装配位置锁定</span></div>
      <div class="battle-module-grid" role="group" aria-label="已安装装备，仅可切换运行状态" style="--bay-cols:${cols};--bay-rows:${rows}">${cells.join('')}${items.map(item=>renderGridItem(item,selected)).join('')}</div>
      <div class="bay-mode-legend"><span class="auto"><i></i>自动 / 启用</span><span class="manual"><i></i>手动</span><span class="off"><i></i>关闭</span></div>
    </section>${renderBattleModuleControls(state,selected)}</div>
    <footer class="bay-footer">${icon('settings',14)}位置锁定 · 可调运行状态</footer>
  </aside>`;
}
