/** Shared projections for the initial exchange and in-place quantity edits. */
import { CATALOG } from '../../catalog.js';
import { getTradeView, getTradeUnitPrice } from '../../commerce.js';
import { countUnits, itemQuantity } from '../../material-stacks.js';
import { shortQuantity } from '../../item-presentation.js';
import { getStoredMaterials } from '../../special-storage.js';
import { icon, moduleArt } from '../../art.js';
import { button, esc, fmt } from '../view-helpers.js';

export function tradeSelection(ui) {
  // Never rely on the domain API's legacy whole-stack default.
  const sellQuantities = Object.fromEntries(ui.sell.map(id => [id, ui.sellQuantities?.[id] ?? 1]));
  return { npcId:ui.npcId, buyIds:ui.buy, sellIds:ui.sell, sellQuantities };
}

export function tradeOffer(state,ui) {
  const selection = tradeSelection(ui);
  const view = getTradeView(state,selection);
  const stored = getStoredMaterials(state);
  const owned = new Map([...view.own,...stored].map(item=>[item.id,item]));
  const sales = [...ui.sell].reverse().map(id=>owned.get(id)).filter(Boolean).map(item=>{
    const unit = getTradeUnitPrice(state,item,'sell',ui.npcId);
    if(!CATALOG[item.type].material)return {...item,side:'sell',price:unit};
    const quantity = selection.sellQuantities[item.id];
    return {...item,side:'sell',quantity,available:itemQuantity(item),stored:stored.includes(item),unit,price:unit*quantity};
  });
  const purchases = view.shop.filter(i=>ui.buy.includes(i.id)).map(i=>({...i,side:'buy'}));
  return {...view,staged:[...sales,...purchases]};
}

// The compact exchange labels have very little horizontal space on a phone.
// Keep full quantities, unit prices and subtotals in the editable row.
export function tradeNumber(amount,unit='信用点') {
  if(amount<(unit==='件'?10000:10000000))return fmt(amount);
  const exact = fmt(amount)+' '+unit;
  return `<span class="trade-figure" tabindex="0" data-hint="${exact}" aria-label="${exact}">≈${shortQuantity(amount)}</span>`;
}

export function renderOfferCounts(staged) {
  const count = side => tradeNumber(countUnits(staged.filter(i=>i.side===side)),'件');
  return `<span class="amber-text">购入 ${count('buy')}</span><span class="teal-text">出售 ${count('sell')}</span>`;
}

export function renderSaleQuantity({id,type,stored,available,quantity,unit,price}) {
  const name = CATALOG[type].name, source = stored?'专用收纳':'普通货仓';
  const label = esc(source+' · '+name);
  const bounds = `min="1" max="${available}" step="1" value="${quantity}"`;
  const step = (cmd,text,action,disabled) => `<button type="button" data-sale-adjust="${cmd}" aria-label="${action}${label}" ${disabled?'disabled':''}>${text}</button>`;
  return `<div class="sale-stack${available>=100000?' large-stack':''}" data-sale-id="${esc(id)}" role="group" aria-label="出售${label}">
    <div class="sale-head">
      <span class="offer-art">${moduleArt(type)}</span>
      <div><strong>${esc(name)}</strong><small><span>${source} · 单价 ${fmt(unit)}</span><span class="sale-price-short">${stored?'收纳':'货仓'} · ${fmt(unit)}/件</span></small></div>
      <button class="sale-remove" type="button" data-trade-id="${esc(id)}" data-side="sell" aria-label="移除出售项，${label}">${icon('close',16)}</button>
    </div>
    <div class="sale-units"><label for="qty-${esc(id)}">出售数量</label><span>持有 ${fmt(available)} 件</span></div>
    <div class="sale-stepper">
      ${step('less','−','减少一件',quantity===1)}
      <input type="number" id="qty-${esc(id)}" data-sale-quantity aria-label="${label}出售数量" inputmode="numeric" autocomplete="off" required ${bounds}>
      ${step('more','＋','增加一件',quantity===available)}
      ${step('all','全部','选中全部',quantity===available)}
    </div>
    <div class="sale-warning" role="alert" hidden>请输入 1 至 ${fmt(available)} 之间的整数</div>
    <input type="range" data-sale-quantity aria-label="调整${label}出售数量" ${bounds}>
    <div class="sale-subtotal"><span>售后剩余 ${fmt(available-quantity)} 件</span><b>+${fmt(price)}</b></div>
  </div>`;
}

export function renderTradeSummary(state,quote,staged) {
  const canConfirm = staged.length && quote.ok && quote.net <= state.credits;
  const discarded = countUnits(staged.filter(item=>quote.discardedByShop?.includes(item.id)));
  return `<div><span>购入合计</span><b>${tradeNumber(quote.buyTotal)}</b></div>
    <div><span>出售抵扣</span><b class="teal-text">− ${tradeNumber(quote.sellTotal)}</b></div>
    <div class="trade-total"><span>${quote.net>=0?'需要支付':'预计收入'}</span>
      <strong class="${quote.net<0?'teal-text':''}">${icon('credits',18)} ${tradeNumber(Math.abs(quote.net))}</strong>
    </div>
    <div class="trade-feedback" role="status">
      ${canConfirm ? `<p>交易后余额 <b>${fmt(state.credits - quote.net)}</b></p>` : ''}
      ${!quote.ok ? `<p class="trade-capacity-error">${esc(quote.message)}</p>` :
        discarded ? `<p class="trade-capacity-note">商店将回收处理 ${discarded} 件物品，不再陈列。</p>` : ''}
    </div>
    ${button('confirm-trade','确认交易','check','primary wide',canConfirm?'':'disabled')}`;
}
