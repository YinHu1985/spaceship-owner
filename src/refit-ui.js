/** Equipment workbench presentation. Selecting a cargo tile never moves its item. */
import { CATALOG } from './catalog.js';
import { getCargoItems, getCargoSize, cargoShape as getShape } from './cargo.js';
import { itemDisplayName, itemCategoryLabel, itemRarity, itemRarityStyle as qualityStyle } from './item-presentation.js';
import { icon, moduleArt } from './art.js';
import { renderCargoGrid } from './cargo-ui.js';
import { getShipLoadout } from './ship-management.js';
import { renderShipSelector } from './ui/views/ship-selector.js';
import { getRefitInfo, materialCounts } from './refit.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=value=>Number((Number(value)||0).toFixed(4)).toLocaleString('zh-CN',{maximumFractionDigits:4});
const help=()=>`<button type="button" class="context-help" data-action="context-help" data-topic="refit" aria-label="改造说明">${icon('help',15)}<span>说明</span></button>`;
const statNames={beam:'单次光束伤害',kinetic:'单次实弹伤害',missile:'单次制导伤害',energy:'储能容量',regen:'能量恢复 / 秒',shield:'护盾容量',armor:'装甲耐久',antiAir:'拦截处理量',speed:'推进性能',armorReduction:'实弹固定减伤',shieldReduction:'光束固定减伤',antiAirReduction:'制导固定减伤'};

function materialLedger(counts){
  const materials=Object.entries(CATALOG).filter(([,d])=>d.category==='material');
  return `<section class="refit-material-ledger" aria-labelledby="refit-materials-title"><header><h3 id="refit-materials-title">改造材料</h3><span>同类堆叠</span></header><div class="refit-material-list">${materials.map(([type,d])=>`<div class="refit-material-row${counts[type]?'':' is-empty'}" style="${qualityStyle(d)}"><span class="refit-material-symbol">${moduleArt(type)}</span><span>${esc(d.name)}</span><b>${number(counts[type])}</b></div>`).join('')}</div></section>`;
}

function itemMetrics(item){
  const rows=Object.entries(item.stats||{}).filter(([key])=>Object.hasOwn(statNames,key)).map(([key,value])=>[statNames[key],number(value)]);
  if(item.weapon){
    rows.push(['单次冷却',`${number(item.weapon.interval)} 秒`]);
    rows.push(['单次耗能',number(item.weapon.energyCost)]);
    if(item.weapon.energyCost>0&&item.weapon.interval>0)rows.push(['持续开火耗能',`${number(item.weapon.energyCost/item.weapon.interval)} / 秒`]);
  }
  return rows.length?`<dl class="refit-current-stats">${rows.map(([label,value])=>`<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`:'';
}

function trackCard(track,itemId){
  const maxed=track.level>=track.maxLevel;
  const changes=(track.changes||[]).map(change=>{
    const delta=change.after-change.before,better=change.lowerBetter?delta<0:delta>0;
    return `<div class="refit-change"><span>${esc(change.label)}</span><span class="refit-change-values"><i>${number(change.before)}${esc(change.unit)}</i><span aria-hidden="true">→</span><b class="${delta===0?'':better?'is-better':'is-costlier'}">${number(change.after)}${esc(change.unit)}</b></span></div>`;
  }).join('');
  const costs=(track.costs||[]).map(cost=>`<li class="${cost.owned<cost.count?'is-short':''}"><span>${esc(cost.name||CATALOG[cost.type]?.name||cost.type)}</span><b>${number(cost.owned)} <i>/ ${number(cost.count)}</i></b></li>`).join('');
  return `<section class="refit-track${maxed?' is-maxed':''}">
    <header><h3>${esc(track.label)}</h3><span>${track.level} <i>/ ${track.maxLevel}</i></span></header>
    <div class="refit-track-levels" aria-label="${esc(track.label)} ${track.level} 级，最高 ${track.maxLevel} 级">${Array.from({length:track.maxLevel},(_,i)=>`<i class="${i<track.level?'filled':''}"></i>`).join('')}</div>
    <button type="button" class="btn primary wide" data-action="refit-enhance" data-module-id="${esc(itemId)}" data-track="${esc(track.id)}" ${track.ok&&!maxed?'':'disabled'}>${icon('upgrade',16)}${maxed?'已达上限':`强化至 ${track.level+1} 级`}</button>
    ${track.description?`<p class="refit-track-description">${esc(track.description)}</p>`:''}
    <div class="refit-changes">${maxed?'<p class="refit-track-complete">已完成此项改造</p>':changes}</div>
    ${!maxed?`<div class="refit-costs"><span>材料 · 持有 / 所需</span><ul>${costs}</ul></div>`:''}
    ${!track.ok&&!maxed&&track.reason?`<p class="refit-blocked" role="status">${esc(track.reason)}</p>`:''}
  </section>`;
}

function dismantlePanel(info){
  const dismantle=info.dismantle||{};
  const yields=(dismantle.yields||[]).map(yieldInfo=>`<div class="refit-yield"><span class="refit-material-symbol">${moduleArt(yieldInfo.type)}</span><span>${esc(yieldInfo.name||CATALOG[yieldInfo.type]?.name||yieldInfo.type)}</span><b>${yieldInfo.min===yieldInfo.max?number(yieldInfo.min):`${number(yieldInfo.min)}–${number(yieldInfo.max)}`} 件</b><small>${number(yieldInfo.chance*100)}%</small></div>`).join('');
  return `<section class="refit-dismantle">
    <header><div><h3>拆解回收</h3><span>${esc(itemDisplayName(info.item))}</span></div><button type="button" class="btn subtle" data-action="refit-dismantle" data-module-id="${esc(info.instance.id)}" ${dismantle.ok?'':'disabled'}>${icon('scrap',17)}拆解装备</button></header>
    ${yields?`<div class="refit-yields" aria-label="可能回收的材料">${yields}</div>`:''}
    ${!dismantle.ok&&dismantle.reason?`<p class="refit-blocked">${esc(dismantle.reason)}</p>`:''}
  </section>`;
}

function selectionDetail(info,counts){
  const item=info.item;
  if(!item)return `<section class="panel refit-empty"><span class="refit-empty-icon">${icon('upgrade',44)}</span><h2>选择改造对象</h2><p>从货仓选择一件装备</p><span>也可在下方「已装备」中卸下模块进行改造</span>${help()}</section>`;
  const rarity=itemRarity(item),cargoOnly=item.cargoOnly;
  const heading=`<header class="refit-selected-header" style="${qualityStyle(item)}"><span class="refit-selected-art">${moduleArt(item.type)}</span><div><span class="refit-item-category">${esc(rarity.label)} · ${esc(itemCategoryLabel(item,{compact:true}))}</span><h2>${esc(itemDisplayName(item,{includeEnhancements:false}))}</h2>${cargoOnly?'':`<span class="refit-item-upgrades">${item.enhancementLevel?`已完成 ${item.enhancementLevel} 次改造`:'未改造'}</span>`}</div>${help()}</header>`;
  if(cargoOnly){
    const material=item.category==='material';
    return `<section class="panel refit-selected">${heading}<div class="refit-cargo-info"><h3>${material?'改造材料':'贸易货物'}</h3><p>${esc(item.description||'')}</p>${material?`<div class="refit-material-quantity"><span>货仓持有</span><strong>${number(counts[item.type])} 件</strong><span>强化仅扣除配方所需数量</span></div>`:'<span class="refit-blocked">贸易货物不参与装备改造</span>'}</div></section>`;
  }
  return `<section class="panel refit-selected">${heading}${itemMetrics(item)}<div class="refit-upgrade-area"><div class="refit-section-heading"><h3>改造项目</h3><span>预览数值不含邻接加成</span></div>${info.tracks?.length?`<div class="refit-tracks">${info.tracks.map(track=>trackCard(track,info.instance.id)).join('')}</div>`:`<div class="refit-unavailable">${icon('settings',20)}<span>${esc(info.reason||'这类特殊装备暂不支持强化')}</span></div>`}</div></section>`;
}

function installedModules(state,shipId) {
  const loadout=getShipLoadout(state,shipId)||state;
  const items=loadout.items.filter(item=>Number.isInteger(item.x)).sort((a,b)=>a.y-b.y||a.x-b.x);
  return `<section class="refit-equipped">
    <h3>${icon('ship',16)}已装备 · ${items.length} 件</h3>
    ${renderShipSelector(state,loadout.ship,'选择要卸下装备的舰船')}
    <div class="refit-equipped-list">
      ${items.map(item=>`<div class="unload-bar" style="${qualityStyle(item)}">
        ${moduleArt(item.type)}
        <span>${esc(itemDisplayName(item))}<small>第 ${item.y+1} 行 · 第 ${item.x+1} 列</small></span>
        <button type="button" class="btn subtle" data-action="unload-equipped" data-module-id="${esc(item.id)}" data-ship-id="${esc(loadout.ship.id)}" ${state.encounter?'disabled':''}>卸入货仓</button>
      </div>`).join('')||'<p class="muted">这艘舰船未安装模块</p>'}
    </div>
  </section>`;
}

export function renderRefit(state,{selectedId=null,shipId=null}={}){
  const items=getCargoItems(state),size=getCargoSize(state),counts=materialCounts(state);
  const selected=items.find(item=>item.id===selectedId),info=getRefitInfo(state,selected?.id||null);
  const used=items.reduce((sum,item)=>sum+getShape(item.type,item.rotation).length,0);
  return `<div class="refit-layout">
    <aside class="panel refit-cargo-panel">
      <header class="refit-cargo-heading"><h2>${icon('cargo',18)}货仓</h2><span>${used} / ${size.width*size.height} 格</span></header>
      <div class="refit-inventory">
        <div class="refit-cargo-grid">${renderCargoGrid({id:'refit-cargo-grid',items,...size,selectedId:selected?.id||null,interaction:'select',selectAction:'refit-select',label:'改造货仓',rotate:false})}
          ${installedModules(state,shipId)}
        </div>
        ${info.item && !info.item.cargoOnly ? dismantlePanel(info) : ''}
      </div>
      ${materialLedger(counts)}
      <button type="button" class="btn text-button refit-cargo-link" data-action="nav" data-page="hangar">${icon('cargo',15)}前往舱室整理</button>
    </aside>
    ${selectionDetail(info,counts)}
  </div>`;
}
