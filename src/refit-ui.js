/** Equipment workbench presentation. Selecting a cargo tile never moves its item. */
import { CATALOG } from './catalog.js';
import { getCargoItems, getCargoSize, cargoShape as getShape } from './cargo.js';
import { itemDisplayName, itemCategoryLabel, itemRarity, itemRarityStyle as qualityStyle } from './item-presentation.js';
import { icon, moduleArt } from './art.js';
import { renderCargoGrid } from './cargo-ui.js';
import { getShipLoadout } from './ship-management.js';
import { renderShipSelector } from './ui/views/ship-selector.js';
import { canDismantle, getRefitInfo, materialCounts } from './refit.js';
import { button, esc } from './ui/view-helpers.js';

const number=value=>Number((Number(value)||0).toFixed(4)).toLocaleString('zh-CN',{maximumFractionDigits:4});
const statNames={beam:'单次光束伤害',kinetic:'单次实弹伤害',missile:'单次制导伤害',energy:'储能容量',regen:'能量恢复 / 秒',shield:'护盾容量',armor:'装甲耐久',antiAir:'拦截处理量',speed:'推进性能',armorReduction:'实弹固定减伤',shieldReduction:'光束固定减伤',antiAirReduction:'制导固定减伤'};

function materialLedger(counts){
  const rows=Object.entries(counts).map(([type,count])=>{
    const material=CATALOG[type];
    return `<div class="refit-material-row${count?'':' is-empty'}" style="${qualityStyle(material)}">
      <span class="refit-material-symbol">${moduleArt(type)}</span>
      <span>${esc(material.name)}</span><b>${number(count)}</b>
    </div>`;
  });
  return `<section class="refit-material-ledger" aria-label="改造材料">
    <h3>改造材料</h3><div class="refit-material-list">${rows.join('')}</div>
  </section>`;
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

function dismantleAction({instance,dismantle}){
  return `<button type="button" class="btn refit-dismantle" data-action="refit-dismantle"
    data-module-id="${esc(instance.id)}" aria-haspopup="dialog"
    ${dismantle.ok?'':'disabled aria-describedby="refit-dismantle-reason"'}>${icon('scrap',16)}拆解装备</button>`;
}

function selectionDetail(info,counts){
  const item=info.item;
  if(!item)return `<section class="panel refit-empty"><span class="refit-empty-icon">${icon('upgrade',44)}</span><h2>选择改造对象</h2><p>从货仓选择一件装备</p><span>也可在下方「已装备」中卸下模块进行改造</span></section>`;
  const rarity=itemRarity(item),cargoOnly=item.cargoOnly;
  const heading=`<header class="refit-selected-header" style="${qualityStyle(item)}">
    <span class="refit-selected-art">${moduleArt(item.type)}</span>
    <div>
      <span class="refit-item-category">${esc(rarity.label)} · ${esc(itemCategoryLabel(item,{compact:true}))}</span>
      <h2>${esc(itemDisplayName(item,{includeEnhancements:false}))}</h2>
      ${cargoOnly?'':`<span class="refit-item-upgrades">${item.enhancementLevel?`已完成 ${item.enhancementLevel} 次改造`:'未改造'}</span>`}
    </div>
    ${cargoOnly?'':dismantleAction(info)}
  </header>`;
  if(cargoOnly){
    const material=item.category==='material';
    return `<section class="panel refit-selected">${heading}<div class="refit-cargo-info"><h3>${material?'改造材料':'贸易货物'}</h3><p>${esc(item.description||'')}</p>${material?`<div class="refit-material-quantity"><span>货仓持有</span><strong>${number(counts[item.type])} 件</strong><span>强化仅扣除配方所需数量</span></div>`:'<span class="refit-blocked">贸易货物不参与装备改造</span>'}</div></section>`;
  }
  const blocked=info.dismantle.ok?'':`<p class="refit-blocked" id="refit-dismantle-reason">${esc(info.dismantle.reason)}</p>`;
  return `<section class="panel refit-selected">${heading}${blocked}${itemMetrics(item)}<div class="refit-upgrade-area"><div class="refit-section-heading"><h3>改造项目</h3><span>预览数值不含邻接加成</span></div>${info.tracks?.length?`<div class="refit-tracks">${info.tracks.map(track=>trackCard(track,info.instance.id)).join('')}</div>`:`<div class="refit-unavailable">${icon('settings',20)}<span>${esc(info.reason||'这类特殊装备暂不支持强化')}</span></div>`}</div></section>`;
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

function batchList(items,editable){
  return `<ul class="refit-batch-list" aria-label="待拆解装备">${items.map(item=>{
    const name=esc(itemDisplayName(item)),position=`第 ${item.cargoY+1} 行 · 第 ${item.cargoX+1} 列`;
    return `<li style="${qualityStyle(item)}">
      ${moduleArt(item.type)}<div><strong>${name}</strong><small>${esc(itemRarity(item).label)} · ${position}</small></div>
      ${editable?button('refit-batch-toggle','取消选择','minus','subtle',`data-module-id="${esc(item.id)}" aria-label="取消选择${name}，${position}"`):''}
    </li>`;
  }).join('')}</ul>`;
}

function batchSummary(items,available){
  return `<section class="panel refit-batch-summary">
    <header><h2>${icon('scrap',18)}批量拆解</h2><span>已选 ${items.length} 件</span></header>
    <p>${available?'点选货仓中的装备，再点一次取消。灰色物品不可拆解。':'货仓中没有可拆解的装备。'}</p>
    ${items.length?batchList(items,true):`<div class="refit-batch-empty">${icon('cargo',40)}${available?'从货仓选择要拆解的装备':'已安装的装备需先卸入货仓'}</div>`}
  </section>`;
}

export function renderBatchReview({items,yields}){
  const units=yields.reduce((sum,row)=>sum+row.count,0);
  return `<div class="eyebrow">WORKSHOP / RECOVERY</div><h2>拆解 ${items.length} 件装备？</h2>
    ${batchList(items,false)}
    <h3>回收材料 · ${number(units)} 件</h3>
    ${units?`<ul class="refit-batch-yields">${yields.map(({type,count})=>`<li>${moduleArt(type)}<span>${esc(CATALOG[type].name)}</span><b>×${number(count)}</b></li>`).join('')}</ul>`:''}
    <p>${units?'材料将自动放入货仓，优先合并同类材料。':'本次拆解不会回收任何材料。'}装备拆解后无法找回。</p>
    <div class="modal-actions">${button('close-modal','继续选择','','subtle')}${button('refit-batch-confirm','确认拆解','scrap','danger')}</div>`;
}

export function renderRefit(state,{selectedId=null,shipId=null,batch=null}={}){
  const items=getCargoItems(state),size=getCargoSize(state),counts=materialCounts(state);
  const selected=items.find(item=>item.id===selectedId);
  const grid={id:'refit-cargo-grid',items,...size,interaction:'select',label:'改造货仓',rotate:false};
  const arrange=button('cargo-arrange','整理','','subtle','aria-label="整理货仓"');
  if(batch){
    const selectableIds=items.filter(item=>canDismantle(state,item)).map(item=>item.id);
    const byId=new Map(items.map(item=>[item.id,item]));
    const chosen=batch.map(id=>byId.get(id)).filter(Boolean);
    return `${materialLedger(counts)}
      <div class="refit-layout is-batch">
        <aside class="panel refit-cargo-panel">
          <header class="refit-cargo-heading">
            <strong aria-live="polite">已选 ${chosen.length} 件</strong>
            ${arrange}
            ${button('refit-batch-cancel','取消','','subtle')}
            ${button('refit-batch-review','核对回收','scrap','primary',`aria-haspopup="dialog" ${chosen.length?'':'disabled'}`)}
          </header>
          <div class="refit-cargo-grid">
            ${renderCargoGrid({...grid,selectAction:'refit-batch-toggle',selectedIds:batch,selectableIds})}
          </div>
        </aside>
        ${batchSummary(chosen,selectableIds.length)}
      </div>`;
  }
  const used=items.reduce((sum,item)=>sum+getShape(item.type,item.rotation).length,0);
  return `${materialLedger(counts)}
  <div class="refit-layout">
    <aside class="panel refit-cargo-panel">
      <header class="refit-cargo-heading">
        <h2>${icon('cargo',18)}货仓</h2><span>${used} / ${size.width*size.height} 格</span>
        ${arrange}
        ${button('refit-batch-start','批量拆解','scrap','subtle',state.encounter||state.pendingLoot?.length?'disabled':'')}
      </header>
      <div class="refit-cargo-grid">
        ${renderCargoGrid({...grid,selectedId:selected?.id||null})}
        ${installedModules(state,shipId)}
      </div>
      <button type="button" class="btn text-button refit-cargo-link" data-action="refit-hangar">${icon('cargo',15)}前往舱室整理</button>
    </aside>
    ${selectionDetail(getRefitInfo(state,selected?.id||null),counts)}
  </div>`;
}
