/** Read-only view: explicit data in, HTML out. DOM ownership belongs to its controller. */
import { CATALOG } from '../../catalog.js';
import { SHIP_CONFIGURATIONS } from '../../ship-config.js';
import { resolveItem } from '../../equipment.js';
import { getCargoItems, getCargoSize } from '../../cargo.js';
import { getUpgradeInfo } from '../../shipyard.js';
import { getTradePrice, getTradeView } from '../../commerce.js';
import { icon, moduleArt, shipArt, npcPortrait } from '../../art.js';
import { esc, fmt, precise, currentNode, pageHead, panelHead, button, contextHelp, rarityStyle } from '../view-helpers.js';
import { itemDisplayName as itemName, equipmentEffect } from '../../item-presentation.js';
import { getCommercialNpcs } from '../../npcs.js';
import { renderDocking } from '../../docking-ui.js';
import { renderRefit } from '../../refit-ui.js';
import { renderShipConfigurations } from '../../ship-config-ui.js';
import { renderCargoGrid } from '../../cargo-ui.js';
import { getStationProfile, stationDemandGoods } from '../../location-profiles.js';
import { isLocationServiceAvailable } from '../../campaign-pressure.js';
import { renderOccupationIntel } from './campaign-intel.js';
import { renderDockDispatch } from './contracts.js';

export function renderCommercialPage({state,ui}){
 const node=currentNode(state),npcs=getCommercialNpcs(state),available=isLocationServiceAvailable(state);
 const dispatchHtml = !state.encounter && (available || state.contracts?.active) ? renderDockDispatch(state) : '';
 const heading = pageHead(ui,'LOCAL / DOCKING','停泊','',button('nav','返回星图','map','subtle','data-page="map"'));
 return heading + renderDocking({
   node, npcs, dispatchHtml, intelHtml:renderOccupationIntel(state,node),
   specialtyHtml:node.type==='station'?renderSpecialtyPanel({state}):'',
   encounter:!!state.encounter, serviceBlocked:!available,
   blockedReason:state.campaign.emergencyShelter?'应急避难 · 港口服务未开放':'AI 占领 · 港口服务封锁',
 });
}

export function renderRefitPage({state,ui}){
 const selectedId=getCargoItems(state).some(item=>item.id===ui.refitSelected)?ui.refitSelected:null;
 return `${pageHead(ui,'ENGINEERING / WORKSHOP','改造','',button('nav','整理舱室','cargo','subtle','data-page="hangar"'))}${renderRefit(state,{selectedId})}`;
}

export function renderSpecialtyPanel({state}){
 const node=currentNode(state),profile=getStationProfile(node);if(!profile)return '';
 const groups=[{title:'特产供应 · 产地半价',types:profile.specialties,side:'buy',label:'购入'},{title:'高价收购',types:stationDemandGoods(node),side:'sell',label:'回收'}];
 return `<section class="panel specialty-panel"><div class="specialty-heading"><h3>${esc(profile.name)}</h3>${contextHelp('trade','贸易说明')}</div>${groups.map(group=>`<div class="specialty-market-group"><h4>${group.title}</h4><div class="specialty-list">${group.types.map(type=>{const d=CATALOG[type];return `<div class="specialty-card" style="${rarityStyle(type)}">${moduleArt(type)}<div><strong>${esc(d.name)}</strong><span>${group.label} ${fmt(getTradePrice(state,type,group.side))} 信用点</span><span>普通地区回收 ${fmt(d.price*.6)}</span></div></div>`;}).join('')}</div></div>`).join('')}</section>`;
}

function renderTradeFooter({side,credits,note,refreshInSteps}){
 return `<footer class="trade-panel-footer"><div class="trade-cargo-status"><span>${icon('cargo',15)} ${note}</span>${refreshInSteps===undefined?'':`<small>距补货 ${refreshInSteps} 步</small>`}</div><div class="trade-funds" data-party="${side}"><span>${side==='player'?'我方':'对方'}资金</span><span class="trade-funds-amount">${icon('credits',15)}<b>${fmt(credits)}</b></span></div></footer>`;
}

function renderOfferItem(item, side, price) {
  const purchase = side === 'buy';
  const direction = purchase ? '购入' : '出售';
  const name = itemName(item);
  return `<button type="button" class="offer-item rarity-surface" style="${rarityStyle(item.type)}"
    data-trade-id="${esc(item.id)}" data-side="${side}" aria-label="移除${direction}项，${esc(name)}，${fmt(price)} 信用点">
    <span class="offer-art">${moduleArt(item.type)}</span>
    <span class="offer-line-copy"><strong>${esc(name)}</strong>
      <span class="offer-line-value"><span>${direction}</span><b>${purchase ? '−' : '+'}${fmt(price)}</b></span>
      <em>${esc(equipmentEffect(resolveItem(item)))}</em>
    </span>${icon('close',14)}</button>`;
}

export function renderTradePage({state,ui}){
 const {npc,shop,own,quote,cargoSize,shopCargoSize}=getTradeView(state,{buyIds:ui.buy,sellIds:ui.sell,npcId:ui.npcId});
 if(!npc)return renderCommercialPage({state,ui});
 const sellPrices = Object.fromEntries(own.map(item => [item.id, getTradePrice(state, item, 'sell', npc.id)]));
 const staged=[...own.filter(i=>ui.sell.includes(i.id)).map(i=>({...i,side:'sell'})),...shop.filter(i=>ui.buy.includes(i.id)).map(i=>({...i,side:'buy'}))];
 return `${pageHead(ui,'PERSONAL EXCHANGE',`与${npc.name}交易`,'',button('nav','返回停泊区','home','subtle','data-page="commercial"'))}
 <div class="trade-partner panel" style="--npc-accent:${npc.accent}"><span class="trade-partner-portrait">${npcPortrait(npc)}</span><div><strong>${esc(npc.name)} <small>${esc(npc.role)} · 友好</small></strong><p>${esc(currentNode(state).name)} · ${shop.length} 件库存</p></div>${button('npc-talk','再聊聊','scan','text-button',`data-npc="${npc.id}"`)}</div>
 <div class="trade-layout"><section class="panel trader-panel">${panelHead('我的货仓',`${own.length} 件物品 · ${cargoSize.width} × ${cargoSize.height}`,`<span class="trader-avatar">${icon('ship',24)}</span>`)}<div class="exchange-grid-wrap">${renderCargoGrid({id:'own-trade-grid',items:own,...cargoSize,interaction:'trade',side:'sell',selectedTradeIds:ui.sell,label:'我的交易货仓',prices:sellPrices})}</div>${renderTradeFooter({side:'player',credits:state.credits,note:'出售待选'})}</section>
 <section class="panel offer-panel">${panelHead('交换区')}<div class="offer-drop" id="offer-drop"><div class="offer-label"><span class="amber-text">购入 ${ui.buy.length}</span><span class="teal-text">出售 ${ui.sell.length}</span></div>${staged.length?staged.map(item=>renderOfferItem(item,item.side,item.side==='buy'?item.price:sellPrices[item.id])).join(''):`<div class="offer-empty">${icon('trade',32)}<h3>未选择物品</h3>${contextHelp('trade','交易说明')}</div>`}</div><div class="trade-summary"><div><span>购入合计</span><b>${fmt(quote.buyTotal)}</b></div><div><span>出售抵扣</span><b class="teal-text">− ${fmt(quote.sellTotal)}</b></div><div class="trade-total"><span>${quote.net>=0?'需要支付':'预计收入'}</span><strong class="${quote.net<0?'teal-text':''}">${icon('credits',18)} ${fmt(Math.abs(quote.net))}</strong></div>${staged.length && quote.ok ? `<p>交易后余额 <b>${fmt(state.credits - quote.net)}</b></p>` : ''}${!quote.ok?`<p class="trade-capacity-error" role="status">${esc(quote.message)}</p>`:quote.discardedByShop?.length?`<p class="trade-capacity-note">商店将回收处理 ${quote.discardedByShop.length} 件物品，不再陈列。</p>`:''}${button('confirm-trade','确认交易','check','primary wide',!staged.length||!quote.ok||quote.net>state.credits?'disabled':'')}${staged.length?button('clear-trade','清空交换区','','text-button wide'):''}</div></section>
 <section class="panel trader-panel merchant-panel">${panelHead(npc.name,npc.stockRule==='standard'?'舰装最高蓝色 · 含贸易货物':'冒险者货舱 · 稀有藏品',`<span class="merchant-avatar">${npcPortrait(npc)}</span>`)}<div class="exchange-grid-wrap">${renderCargoGrid({id:'shop-trade-grid',items:shop,label:'对方交易货仓',...shopCargoSize,interaction:'trade',side:'buy',selectedTradeIds:ui.buy})}</div>${renderTradeFooter({side:'npc',credits:npc.credits,note:`${shopCargoSize.width} × ${shopCargoSize.height} · ${npc.kind==='standard'?'满仓仍可回收':'满仓停止收购'}`,refreshInSteps:npc.refreshInSteps})}</section></div>`;
}

const upgradeCards = [
 ['hull','shield','结构加固','船体上限 +35'],
 ['grid','expand','舱体扩建','主格仓 +1 行'],
 ['scanner','scan','导航阵列','逃离概率 +4%'],
];

function renderUpgradeCard(state, station, [key,glyph,title,effect]) {
 const info = getUpgradeInfo(state,key);
 const shortCredits = state.credits < info.credits;
 const shortAlloy = state.scrap < info.scrap;
 const affordable = !shortCredits && !shortAlloy;
 const enabled = station && !info.maxed && affordable;
 const label = info.maxed ? '已达上限' : !station ? '需港口服务' : affordable ? '升级' : '资源不足';
 const cost = info.maxed ? '' : `<div class="upgrade-cost" data-cost="${key}">
   <span class="${shortCredits?'cost-short':''}">${icon('credits',16)} ${fmt(info.credits)} <small>信用点</small></span>
   <span class="${shortAlloy?'cost-short':''}">${icon('scrap',16)} ${fmt(info.scrap)} <small>合金</small></span>
 </div>`;
 return `<section class="panel upgrade-card">
   <div class="upgrade-icon">${icon(glyph,28)}</div><span class="tag">${info.level} / ${info.max} 级</span>
   <h2>${title}</h2><p class="upgrade-effect">${effect}</p>
   <div class="upgrade-levels" aria-hidden="true">${Array.from({length:info.max},(_,i)=>`<i class="${i<info.level?'filled':''}"></i>`).join('')}</div>
   ${cost}${button('upgrade',label,'plus','subtle wide',`data-key="${key}" ${enabled?'':'disabled'}`)}
 </section>`;
}

export function renderUpgradePage({state,ui,stats:st}){
 const node = currentNode(state);
 const localPort = node.type === 'station';
 const station = localPort && isLocationServiceAvailable(state);
 const status = station ? '维修服务就绪' : localPort ? '港口服务封锁' : '需停靠空间站';
 const missing = Math.max(0,st.maxHull-state.hull);
 const cost = Math.ceil(missing*1.3);
 const canRepair = station && missing > 0 && state.credits >= cost;
 const repairLabel = !missing ? '船体完好' : !station ? '需港口服务' : state.credits < cost ? '信用点不足' : '维修船体';
 const cargo = getCargoSize(state);
 return `${pageHead(ui,'','舰船','',`<span class="tag ${station?'teal':''}">${status}</span>`)}
 <div class="upgrade-hero panel"><div class="upgrade-ship">${shipArt(state.ship)}</div>
 <div><h2>${esc(state.ship.name)}号</h2><div class="dock-ship-stats">
   <span>构型 <b>${esc(SHIP_CONFIGURATIONS[state.ship.configuration||'balanced'].name)}</b></span>
   <span>主格仓 <b>${state.ship.gridWidth} × ${state.ship.gridHeight}</b></span>
   <span>货仓 <b>${cargo.width} × ${cargo.height}</b></span><span>导航等级 <b>${state.ship.upgrades.scanner||0}</b></span>
 </div></div>
 <div class="repair-block"><span>船体完整度</span><strong>${fmt(state.hull)}<small> / ${precise(st.maxHull)}</small></strong>
 <div class="progress-track"><i style="width:${Math.min(100,state.hull/st.maxHull*100)}%"></i></div>
 ${button('repair',repairLabel,'upgrade','primary',canRepair?'':'disabled')}
 ${missing?`<small class="${state.credits<cost?'cost-short':''}">费用 ${fmt(cost)} 信用点</small>`:''}</div></div>
 ${renderShipConfigurations(state)}<div class="upgrade-cards">${upgradeCards.map(card=>renderUpgradeCard(state,station,card)).join('')}</div>`;
}
