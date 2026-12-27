import { inspectShip } from './hull-inspection.js';
/** Read-only view: explicit data in, HTML out. DOM ownership belongs to its controller. */
import { HULL_BAYS, hullDimensions } from '../../ship-config.js';
import { HULL_TYPES, normalizeHullType } from '../../hull-types.js';
import { resolveItem } from '../../equipment.js';
import { CATALOG } from '../../catalog.js';
import { COMMODITY_CATEGORIES } from '../../location-profiles.js';
import { getCargoItems } from '../../cargo.js';
import { getUpgradeInfo } from '../../shipyard.js';
import { getTradePrice, getTradeView } from '../../commerce.js';
import { icon, moduleArt, shipArt, npcPortrait } from '../../art.js';
import { esc, fmt, precise, currentNode, pageHead, panelHead, button, contextHelp, rarityStyle } from '../view-helpers.js';
import { itemDisplayName as itemName, equipmentEffect } from '../../item-presentation.js';
import { backToYard } from '../../docking-ui.js';
import { contactsAt, tradeReturn } from '../locations.js';
import { renderCommercialPage } from './port.js';
import { tradeHoldHeading, renderTradeLoadout } from './trade-loadout.js';
import { marketButton } from './market-report.js';
import { renderRefit } from '../../refit-ui.js';
import { renderShipSelector } from './ship-selector.js';
import { renderCargoGrid } from '../../cargo-ui.js';
import { isLocationServiceAvailable } from '../../campaign-pressure.js';

export { renderCommercialPage, renderSpecialtyPanel } from './port.js';

export function renderRefitPage({state,ui}){
 const selectedId=getCargoItems(state).some(item=>item.id===ui.refitSelected)?ui.refitSelected:null;
 return `${pageHead(ui,'ENGINEERING / WORKSHOP','装备改造','',backToYard(ui)+button('nav','整理舱室','cargo','subtle','data-page="hangar"'))}${renderRefit(state,{selectedId})}`;
}

function renderTradeFooter({side,credits,note,refreshInSteps}){
 return `<footer class="trade-panel-footer"><div class="trade-cargo-status"><span>${icon('cargo',15)} ${note}</span>${refreshInSteps===undefined?'':`<small>距补货 ${refreshInSteps} 步</small>`}</div><div class="trade-funds" data-party="${side}"><span>${side==='player'?'我方':'对方'}资金</span><span class="trade-funds-amount">${icon('credits',15)}<b>${fmt(credits)}</b></span></div></footer>`;
}

function renderOfferItem(item, side, price) {
  const purchase = side === 'buy';
  const direction = purchase ? '购入' : '出售';
  const name = itemName(item);
  const definition = CATALOG[item.type];
  const note = definition.category === 'commodity'
    ? COMMODITY_CATEGORIES[definition.commodityCategory].name + ' · ' + definition.shape.length + ' 格'
    : equipmentEffect(resolveItem(item));
  return `<button type="button" class="offer-item rarity-surface" style="${rarityStyle(item.type)}"
    data-trade-id="${esc(item.id)}" data-side="${side}" aria-label="移除${direction}项，${esc(name)}，${fmt(price)} 信用点">
    <span class="offer-art">${moduleArt(item.type)}</span>
    <span class="offer-line-copy"><strong>${esc(name)}</strong>
      <span class="offer-line-value"><span>${direction}</span><b>${purchase ? '−' : '+'}${fmt(price)}</b></span>
      <em>${esc(note)}</em>
    </span>${icon('close',14)}</button>`;
}

function renderMerchantActions(state, ui, npc) {
  const people = ['market','shop'].includes(ui.facility) ? contactsAt(state, ui.facility) : [];
  const index = people.findIndex(person => person.id === npc.id);
  if (index < 0 || people.length < 2) return `<span class="merchant-avatar">${npcPortrait(npc)}</span>`;

  const next = people[(index + 1) % people.length];
  const pending = ui.buy.length || ui.sell.length;
  const hint = pending ? '请先确认交易或清空交换区' : `与${next.name}交易`;
  const label = ui.facility === 'shop' ? next.role : '下一位';
  return button('npc-trade', esc(label), 'chevron', 'subtle trade-next',
    `data-npc="${esc(next.id)}" title="${esc(hint)}" aria-label="${esc(label)}，${esc(hint)}" ${pending ? 'disabled' : ''}`);
}

function renderExchange(state, ui, quote, staged, sellPrices) {
  const canConfirm = staged.length && quote.ok && quote.net <= state.credits;
  const items = staged.map(item => renderOfferItem(item, item.side,
    item.side === 'buy' ? item.price : sellPrices[item.id])).join('');
  const discarded = quote.discardedByShop?.length;
  return `<section class="panel offer-panel">
    <header class="panel-heading">
      <h2>交换区</h2>
      <div class="offer-label"><span class="amber-text">购入 ${ui.buy.length}</span><span class="teal-text">出售 ${ui.sell.length}</span></div>
      ${button('clear-trade','清空','','text-button',`aria-label="清空交换区" ${staged.length?'':'disabled'}`)}
    </header>
    <div class="offer-drop" id="offer-drop">
      ${items || `<div class="offer-empty">${icon('trade',32)}<h3>未选择物品</h3>${contextHelp('trade','交易说明')}</div>`}
    </div>
    <div class="trade-summary">
      <div><span>购入合计</span><b>${fmt(quote.buyTotal)}</b></div>
      <div><span>出售抵扣</span><b class="teal-text">− ${fmt(quote.sellTotal)}</b></div>
      <div class="trade-total"><span>${quote.net>=0?'需要支付':'预计收入'}</span>
        <strong class="${quote.net<0?'teal-text':''}">${icon('credits',18)} ${fmt(Math.abs(quote.net))}</strong>
      </div>
      <div class="trade-feedback" role="status">
        ${canConfirm ? `<p>交易后余额 <b>${fmt(state.credits - quote.net)}</b></p>` : ''}
        ${!quote.ok ? `<p class="trade-capacity-error">${esc(quote.message)}</p>` :
          discarded ? `<p class="trade-capacity-note">商店将回收处理 ${discarded} 件物品，不再陈列。</p>` : ''}
      </div>
      ${button('confirm-trade','确认交易','check','primary wide',canConfirm?'':'disabled')}
    </div>
  </section>`;
}

export function renderTradePage({state,ui,stats}){
 const {npc,shop,own,quote,cargoSize,shopCargoSize}=getTradeView(state,{buyIds:ui.buy,sellIds:ui.sell,npcId:ui.npcId});
 if(!npc)return renderCommercialPage({state,ui});
 const inspecting=!!ui.tradeInspection;
 const sellPrices = Object.fromEntries(own.map(item => [item.id, getTradePrice(state, item, 'sell', npc.id)]));
 const staged=[...own.filter(i=>ui.sell.includes(i.id)).map(i=>({...i,side:'sell'})),...shop.filter(i=>ui.buy.includes(i.id)).map(i=>({...i,side:'buy'}))];
 const market=shop.concat(own).some(item=>CATALOG[item.type].category==='commodity'&&!item.shipment)?marketButton():'';
 return `${pageHead(ui,'PERSONAL EXCHANGE',`与${npc.name}交易`,'',market+button('leave-trade',tradeReturn(ui.facility),ui.facility?'home':'map','subtle'))}
 <div class="trade-partner panel" style="--npc-accent:${npc.accent}"><span class="trade-partner-portrait">${npcPortrait(npc)}</span><div><strong>${esc(npc.name)} <small>${esc(npc.role)} · 友好</small></strong><p>${esc(currentNode(state).name)} · ${shop.length} 件库存</p></div>${button('trade-hold',inspecting?'看货仓':'看舰装',inspecting?'cargo':'ship','subtle trade-hold-mobile',`data-hold="${inspecting?'cargo':'installed'}"`)}${button('npc-talk','再聊聊','scan','text-button',`data-npc="${npc.id}"`)}</div>
 <div class="trade-layout"><section class="panel trader-panel player-panel${inspecting?' inspecting':''}">
   ${tradeHoldHeading(inspecting)}
   ${inspecting?renderTradeLoadout({state,stats,shop,ui}):`<div class="exchange-grid-wrap">${renderCargoGrid({id:'own-trade-grid',items:own,...cargoSize,interaction:'trade',side:'sell',selectedTradeIds:ui.sell,label:'我的交易货仓',prices:sellPrices})}</div>`}
   ${renderTradeFooter({side:'player',credits:state.credits,note:inspecting
     ?`主格仓 · ${hullDimensions(state.ship.hullType,state.ship.upgrades.grid).main.usable} 格`
     :`出售待选 · ${own.length} 件物品 · ${cargoSize.width} × ${cargoSize.height}`})}
 </section>
 ${renderExchange(state,ui,quote,staged,sellPrices)}
 <section class="panel trader-panel merchant-panel">${panelHead(npc.name,npc.kind==='standard'?npc.stockLabel:'冒险者货舱 · 稀有藏品',renderMerchantActions(state,ui,npc))}<div class="exchange-grid-wrap">${renderCargoGrid({id:'shop-trade-grid',items:shop,label:'对方交易货仓',...shopCargoSize,interaction:'trade',side:'buy',selectedTradeIds:ui.buy})}</div>${renderTradeFooter({side:'npc',credits:npc.credits,note:`${shopCargoSize.width} × ${shopCargoSize.height} · ${npc.kind==='standard'?'满仓仍可回收':'满仓停止收购'}`,refreshInSteps:npc.refreshInSteps})}</section></div>`;
}

const upgradeCards = [
 ['hull','shield','结构加固','船体上限 +35'],
 ['grid','expand','舱体扩建'],
 ['scanner','scan','导航阵列','逃离概率 +4%'],
];

function renderUpgradeCard(state, station, [key,glyph,title,effect]) {
 const info = getUpgradeInfo(state,key);
 if(key==='grid'){
   const capacity=level=>hullDimensions(state.ship.hullType,level).main.usable;
   effect=`主格仓 ${capacity(info.level)} 格`+(info.maxed?'':` → ${capacity(info.level+1)} 格`);
 }
 const shortCredits = state.credits < info.credits;
 const shortAlloy = state.scrap < info.scrap;
 const shortParts = info.ownedParts < info.parts;
 const affordable = !shortCredits && !shortAlloy && !shortParts;
 const enabled = station && !info.maxed && affordable;
 const label = info.maxed ? '已达上限' : !station ? '需港口服务' : affordable ? '升级' : '资源不足';
 const cost = info.maxed ? '' : `<div class="upgrade-cost" data-cost="${key}">
   <span class="${shortCredits?'cost-short':''}">${icon('credits',16)} ${fmt(info.credits)} <small>信用点</small></span>
   <span class="${shortAlloy?'cost-short':''}">${icon('scrap',16)} ${fmt(info.scrap)} <small>合金</small></span>
   <span class="upgrade-parts ${shortParts?'cost-short':''}">${icon('upgrade',16)} <small>${HULL_TYPES[state.ship.hullType].name}回收零件</small> ${fmt(info.ownedParts)} / ${fmt(info.parts)}</span>
 </div>`;
 return `<section class="panel upgrade-card">
   <div class="upgrade-icon">${icon(glyph,28)}</div><span class="tag">${info.level} / ${info.max} 级</span>
   <h2>${title}</h2><p class="upgrade-effect">${effect}</p>
   <div class="upgrade-levels" aria-hidden="true">${Array.from({length:info.max},(_,i)=>`<i class="${i<info.level?'filled':''}"></i>`).join('')}</div>
   ${cost}${button('upgrade',label,'plus','subtle wide',`data-key="${key}" ${enabled?'':'disabled'}`)}
 </section>`;
}

export function renderUpgradePage({state,campaign=state,ui,stats:st}){
 const node = currentNode(state);
 const {upgrades,hullType}=state.ship;
 const {main,cargo}=hullDimensions(normalizeHullType(hullType),upgrades.grid);
 const localPort = node.type === 'station';
 const station = localPort && isLocationServiceAvailable(state);
 const status = station ? '维修服务就绪' : localPort ? '港口服务封锁' : '需停靠空间站';
 const missing = Math.max(0,st.maxHull-state.hull);
 const cost = Math.ceil(missing*1.3);
 const canRepair = station && missing > 0 && state.credits >= cost;
 const repairLabel = !missing ? '船体完好' : !station ? '需港口服务' : state.credits < cost ? '信用点不足' : '维修船体';
 return `${pageHead(ui,'','舰体','',backToYard(ui)+`<span class="tag ${station?'teal':''}">${status}</span>`,renderShipSelector(campaign,state.ship))}
 <div class="upgrade-hero panel"><div class="upgrade-ship">${shipArt(state.ship)}${inspectShip(state.ship)}</div>
 <div class="dock-identity"><h2>${esc(state.ship.name)}号</h2>
 <span class="dock-hull-class">${esc(HULL_TYPES[hullType].name)} · ${esc(HULL_TYPES[hullType].abilityName)}</span>
 <div class="dock-ship-stats">
   <span>仓型 <b>${esc(HULL_BAYS[hullType].name)}</b></span>
   <span>主格仓 <b>${main.usable} 格</b></span>
   <span>舰队货仓 <b>${cargo.width} × ${cargo.height}</b></span><span>导航等级 <b>${state.ship.upgrades.scanner||0}</b></span>
 </div></div>
 <div class="repair-block"><span>船体完整度</span><strong>${fmt(state.hull)}<small> / ${precise(st.maxHull)}</small></strong>
 <div class="progress-track"><i style="width:${Math.min(100,state.hull/st.maxHull*100)}%"></i></div>
 ${button('repair',repairLabel,'upgrade','primary',canRepair?'':'disabled')}
 ${missing?`<small class="${state.credits<cost?'cost-short':''}">费用 ${fmt(cost)} 信用点</small>`:''}</div></div>
 <div class="upgrade-cards">${upgradeCards.map(card=>renderUpgradeCard(state,station,card)).join('')}</div>`;
}
