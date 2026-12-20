import { CATALOG } from '../../catalog.js';
import { icon, moduleArt } from '../../art.js';
import { resolveItem } from '../../equipment.js';
import { equipmentEffect, itemDisplayName, itemRarity } from '../../item-presentation.js';
import { esc, installed, MODE_NAMES, rarityStyle } from '../view-helpers.js';
import { renderInstalledGrid } from './installed-grid.js';

function comparisonCard(item,label,empty,aboard=false) {
  if(!item)return `<div class="trade-spec empty"><small>${label}</small><span>${empty}</span></div>`;
  const def=resolveItem(item);
  const mode=aboard?MODE_NAMES[def.mode]?.replace('发射',''):'';
  const meta=[itemRarity(item).label,def.shape.length+' 格',mode].filter(Boolean);
  const effects=equipmentEffect(def).split(' · ').map(effect=>`<span>${esc(effect)}</span>`).join('');
  return `<div class="trade-spec" style="${rarityStyle(item)}">
    <small>${label} · ${meta.join(' · ')}</small>
    <strong>${moduleArt(item.type)}${esc(itemDisplayName(item))}</strong>
    <div class="trade-effects">${effects}</div>
  </div>`;
}

/** Compare instance values on both sides, without predicting an installation or its neighbours. */
export function tradeComparison(state,inspection,stock) {
  const modules=state.items.filter(installed);
  const pinned=modules.find(item=>item.id===inspection.pinned);
  const offer=stock&&!CATALOG[stock.type].cargoOnly?stock:null;
  const template=offer&&CATALOG[offer.type];
  const match=template&&modules.find(item=>{
    const def=CATALOG[item.type];
    return def.family===template.family || (def.category==='ai'&&template.category==='ai');
  });
  const current=pinned||match||(offer?null:modules[0]);
  const label=pinned?'已锁定':match?'同类舰装':'已装备';
  return {
    matchId:current?.id,
    html:comparisonCard(current,label,modules.length?'未装备同类物品':'主格仓为空',true)+
      comparisonCard(offer,'对方','待选装备'),
  };
}

export function tradeHoldHeading(inspecting){
  const toggle=(gear,label,glyph)=>`<button type="button" data-action="trade-hold" data-hold="${gear?'installed':'cargo'}" aria-pressed="${gear===inspecting}">${icon(glyph,15)}${label}</button>`;
  return `<header class="panel-heading trade-hold-heading">
    <div class="trade-hold-switch" role="group" aria-label="我方舱室">${toggle(false,'我的货仓','cargo')}${toggle(true,'已装备','ship')}</div>
    ${inspecting?'<span class="inspection-badge">只读</span>':''}
  </header>`;
}

export function renderTradeLoadout({state,stats,shop,ui}){
  const inspection=ui.tradeInspection;
  const equipment=new Map(shop.filter(item=>!CATALOG[item.type].cargoOnly).map(item=>[item.id,item]));
  const stock=equipment.get(inspection.stockId)||equipment.get(ui.buy.findLast(id=>equipment.has(id)));
  const {html,matchId}=tradeComparison(state,inspection,stock);
  const grid=renderInstalledGrid({state,stats,inspection:true,selectedId:inspection.pinned,matchId});
  return `<div class="trade-comparison" aria-label="装备属性对照" aria-live="polite">${html}</div>
    <div class="exchange-grid-wrap">${grid}</div>`;
}
