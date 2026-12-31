/** Equipment workbench presentation. Selecting a cargo tile never moves its item. */
import { CATALOG } from './catalog.js';
import { getCargoItems, getCargoSize, cargoShape as getShape } from './cargo.js';
import { affixLabel, itemDisplayName, itemCategoryLabel, itemRarity, itemRarityStyle as qualityStyle } from './item-presentation.js';
import { gearPreview, renderAffixSummary, renderEquipmentStats } from './ui/views/equipment-stats.js';
import { icon, moduleArt } from './art.js';
import { renderCargoGrid } from './cargo-ui.js';
import { getShipLoadout } from './ship-management.js';
import { renderShipSelector } from './ui/views/ship-selector.js';
import { canDismantle, getRefitInfo, materialCounts } from './refit.js';
import { countHullParts } from './special-storage.js';
import { button, esc } from './ui/view-helpers.js';

const number=value=>Number((Number(value)||0).toFixed(4)).toLocaleString('zh-CN',{maximumFractionDigits:4});

function materialLedger(counts){
  const rows=Object.entries(counts).map(([type,count])=>{
    const material=CATALOG[type];
    return `<div class="refit-material-row${count?'':' is-empty'}" style="${qualityStyle(material)}">
      <span class="refit-material-symbol">${moduleArt(type)}</span>
      <span>${esc(material.name)}</span><b>${number(count)}</b>
    </div>`;
  });
  return `<section class="refit-material-ledger" aria-label="改造材料总量" data-hint="合计专用收纳和普通货仓中的原料，改造时优先消耗专用收纳。">
    <h3>改造材料</h3><div class="refit-material-list">${rows.join('')}</div>
  </section>`;
}

const blocked=reason=>reason?`<p class="refit-blocked">${esc(reason)}</p>`:'';
const target=(id,key)=>`data-module-id="${esc(id)}" data-key="${esc(key)}"`;

function costsList(costs,caption='消耗'){
  if(!costs.length)return '';
  return `<div class="refit-costs"><span>${caption} · 持有 / 所需</span><ul>${costs.map(cost=>
    `<li class="${cost.owned<cost.count?'is-short':''}"><span>${esc(cost.name)}</span><b>${number(cost.owned)} <i>/ ${number(cost.count)}</i></b></li>`
  ).join('')}</ul></div>`;
}

function rerollPanel({item,rerolls,eligible,reason}){
  // Explain the cap once and mark affected rows when limits differ.
  const commonReason=rerolls.every(row=>row.reason===rerolls[0].reason)?rerolls[0].reason:'';
  const limitedCount=rerolls.filter(row=>row.limited).length;
  const rows=rerolls.map(({key,value,limited,ok,reason:rowReason})=>{
    const effect=esc(affixLabel(item,key,value));
    const status=value===1?'满变':value>1?'超限':'';
    return `<li>
      <div><strong${status?' class="is-perfect"':''}>${effect}</strong>${status?`<span>${status}</span>`:''}
        ${limited&&limitedCount<rerolls.length?'<span class="refit-roll-warning">受品质限制</span>':''}</div>
      ${eligible?`${button('refit-reroll','重铸','','primary',`${target(item.id,key)} aria-label="重铸${effect}" ${limited?'aria-describedby="refit-roll-warning"':''} ${ok?'':'disabled'}`)}
      ${!commonReason?blocked(rowReason):''}`:''}
    </li>`;
  }).join('');
  return `<section class="refit-track refit-rolls">
    <header><h3>词条加成</h3></header>
    ${eligible?'<p class="refit-track-description">只重铸所选词条，<strong>结果可能降低</strong>，品质不变。</p>':''}
    ${limitedCount?'<p class="refit-track-description" id="refit-roll-warning"><strong>装备已经逼近该品质的强化上限，重铸可能无法取得最好的结果。</strong></p>':''}
    <ul class="refit-roll-list">${rows}</ul>
    ${eligible?costsList(rerolls[0].costs,'每次重铸'):''}
    ${blocked(reason||commonReason)}
  </section>`;
}

function promotionPanel({item,promotion}){
  const {after,costs,ok,reason}=promotion;
  const next=after&&itemRarity(after);
  return `<section class="refit-track">
    <header><h3>提升品质</h3>${next?`<span>${itemRarity(item).label} → <b style="color:${next.color}">${next.label}</b></span>`:''}</header>
    ${next?`<p class="refit-track-description">提高装备的强化上限，保留原有词条和数值。每件限升一次。升品后每次重铸需 ${number(promotion.rerollCredits)} 信用点。${after.rarity==='purple'?'超限将改用奇点晶核。':''}</p>
    ${costsList(costs)}`:''}${blocked(reason)}
    ${button('refit-promote',next?'升至'+next.label:'无法升品','upgrade','primary wide',`data-module-id="${esc(item.id)}" ${ok?'':'disabled'}`)}
  </section>`;
}

const limitEffect=({key,after})=>`超限后 · <span class="refit-effect-gain">${esc(affixLabel(after,key,after.affixes[key]))}</span>`;

function overlimitPanel({item,overlimits}){
  const full=overlimits.filter(row=>row.after);
  const option=full[0]||overlimits[0];
  return `<section class="refit-track">
    <header><h3>超限改装</h3></header>
    <p class="refit-track-description">选一条满变词条突破上限。品质不变，<strong>整件装备无法再改造</strong>。</p>
    ${costsList(option.costs)}${blocked(option.reason)}
    ${full.map(row=>button('refit-overlimit',limitEffect(row),'','wide subtle',`${target(item.id,row.key)} aria-haspopup="dialog" ${row.ok?'':'disabled'}`)).join('')||'<button class="btn wide subtle" disabled>需要满变词条</button>'}
  </section>`;
}

export function renderOverlimitReview({item},option){
  return `<div class="eyebrow">WORKSHOP / OVERLIMIT</div><h2>确认超限改装？</h2>
    <h3>${esc(itemDisplayName(item))} · ${itemRarity(item).label}</h3>
    <strong>${limitEffect(option)}</strong>
    <p>装备品质不变。</p>
    ${costsList(option.costs)}
    <p class="refit-blocked">此操作不可撤销。整件装备将永久锁定，无法再重铸词条、提升品质或超限改装。</p>
    <div class="modal-actions">${button('close-modal','取消','','subtle')}${button('refit-overlimit-confirm','确认超限','upgrade','danger',target(item.id,option.key))}</div>`;
}

function dismantleAction({instance,dismantle}){
  return `<button type="button" class="btn refit-dismantle" data-action="refit-dismantle"
    data-module-id="${esc(instance.id)}" aria-haspopup="dialog"
    ${dismantle.ok?'':'disabled aria-describedby="refit-dismantle-reason"'}>${icon('scrap',16)}拆解装备</button>`;
}

function selectionDetail(state,info,counts){
  const item=info.item;
  if(!item)return `<section class="panel refit-empty"><span class="refit-empty-icon">${icon('upgrade',44)}</span><h2>选择改造对象</h2><p>从货仓选择一件装备</p><span>也可在下方「已装备」中卸下模块进行改造</span></section>`;
  const rarity=itemRarity(item),cargoOnly=item.cargoOnly;
  const heading=`<header class="refit-selected-header" style="${qualityStyle(item)}">
    <span class="refit-selected-art">${moduleArt(item.type)}</span>
    <div>
      <span class="refit-item-category">${esc(rarity.label)} · ${esc(itemCategoryLabel(item,{compact:true}))}</span>
      <h2>${esc(itemDisplayName(item,{includeEnhancements:false}))}</h2>
      ${cargoOnly?'':`<span class="refit-item-upgrades">${item.refit?.overlimit?'超限锁定 · ':''}${item.refit?.promoted?'已升品 · ':''}重铸 ${number(item.refit?.rollCount)} 次${item.enhancementLevel?' · 旧版改造 '+number(item.enhancementLevel):''}</span>`}
    </div>
    ${cargoOnly?'':dismantleAction(info)}
  </header>`;
  if(cargoOnly){
    const held=item.hullPart?countHullParts(state,item.hullPart):counts[item.type];
    const purpose=item.hullPart?'购舰和舰体升级':'改造';
    return `<section class="panel refit-selected">${heading}<div class="refit-cargo-info"><h3>${item.hullPart?'舰船零件':item.material?'改造材料':'贸易货物'}</h3><p>${esc(item.description||'')}</p>${held!==undefined?`<div class="refit-material-quantity"><span>舰队持有</span><strong>${number(held)} 件</strong><span>${purpose}时优先消耗专用收纳</span></div>`:'<span class="refit-blocked">贸易货物不参与装备改造</span>'}</div></section>`;
  }
  const dismantleReason=info.dismantle.ok?'':`<p class="refit-blocked" id="refit-dismantle-reason">${esc(info.dismantle.reason)}</p>`;
  return `<section class="panel refit-selected">${heading}${dismantleReason}${renderEquipmentStats(item,{compact:true,showAffixes:false})}
    <div class="refit-upgrade-area">
      <div class="refit-section-heading"><h3>改造项目</h3><span>预览数值不含邻接加成</span></div>
      ${item.affixScore?`<div class="refit-tracks">
        ${rerollPanel(info)}
        ${info.eligible?promotionPanel(info)+overlimitPanel(info):''}
      </div>`:`<div class="refit-unavailable">${icon('settings',20)}<span>${esc(info.reason)}</span></div>`}
    </div>
  </section>`;
}

function installedModules(state,shipId) {
  const loadout=getShipLoadout(state,shipId)||state;
  const items=loadout.items.filter(item=>Number.isInteger(item.x)).sort((a,b)=>a.y-b.y||a.x-b.x);
  return `<section class="refit-equipped">
    <h3>${icon('ship',16)}已装备 · ${items.length} 件</h3>
    ${renderShipSelector(state,loadout.ship,'选择要卸下装备的舰船')}
    <div class="refit-equipped-list">
      ${items.map(item=>`<div class="unload-bar" style="${qualityStyle(item)}">
        <span class="refit-listed-item" ${gearPreview(item)}>
          ${moduleArt(item.type)}
          <span>${esc(itemDisplayName(item))}<small>第 ${item.y+1} 行 · 第 ${item.x+1} 列</small></span>
        </span>
        <button type="button" class="btn subtle" data-action="unload-equipped" data-module-id="${esc(item.id)}" data-ship-id="${esc(loadout.ship.id)}" ${state.encounter?'disabled':''}>卸入货仓</button>
      </div>`).join('')||'<p class="muted">这艘舰船未安装模块</p>'}
    </div>
  </section>`;
}

function batchList(items,editable){
  return `<ul class="refit-batch-list" aria-label="待拆解装备">${items.map(item=>{
    const name=esc(itemDisplayName(item)),position=`第 ${item.cargoY+1} 行 · 第 ${item.cargoX+1} 列`;
    return `<li style="${qualityStyle(item)}">
      <span class="refit-listed-item" ${gearPreview(item)}>
        ${moduleArt(item.type)}
        <span><strong>${name}</strong><small>${esc(itemRarity(item).label)} · ${position}</small>${renderAffixSummary(item)}</span>
      </span>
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
    <p>${units?'材料将自动放入专用收纳，合并同类材料。':'本次拆解不会回收任何材料。'}装备拆解后无法找回。</p>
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
    ${selectionDetail(state,getRefitInfo(state,selected?.id||null),counts)}
  </div>`;
}
