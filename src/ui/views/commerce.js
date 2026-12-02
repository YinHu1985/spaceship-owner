/** Read-only view: explicit data in, HTML out. DOM ownership belongs to its controller. */
import { CATALOG } from '../../catalog.js';
import { SHIP_CONFIGURATIONS } from '../../ship-config.js';
import { resolveItem } from '../../equipment.js';
import { getCargoItems, getCargoSize } from '../../cargo.js';
import { getUpgradeInfo } from '../../shipyard.js';
import { getTradePrice } from '../../commerce.js';
import { icon, moduleArt, shipArt, npcPortrait } from '../../art.js';
import { esc, fmt, precise, currentNode, pageHead, panelHead, button, contextHelp, rarityStyle } from '../view-helpers.js';
import { itemDisplayName as itemName, itemRarity as rarityOf, equipmentEffect } from '../../item-presentation.js';
import { getCommercialNpcs } from '../../npcs.js';
import { getTradeView } from '../../commerce.js';
import { renderDocking } from '../../docking-ui.js';
import { renderRefit } from '../../refit-ui.js';
import { renderShipConfigurations } from '../../ship-config-ui.js';
import { renderCargoGrid } from '../../cargo-ui.js';
import { getStationProfile, stationDemandGoods } from '../../location-profiles.js';
import { isLocationServiceAvailable } from '../../campaign-pressure.js';
import { renderOccupationIntel } from './campaign-intel.js';

export function renderCommercialPage({state,ui}){
 const node=currentNode(state),npcs=getCommercialNpcs(state),available=isLocationServiceAvailable(state);
 return `${pageHead(ui,'LOCAL / DOCKING','停泊','',button('nav','返回星图','map','subtle','data-page="map"'))}${renderOccupationIntel(state,node)}${renderDocking({node,npcs,specialtyHtml:node.type==='station'?renderSpecialtyPanel({state}):'',encounter:!!state.encounter,serviceBlocked:!available,blockedReason:state.campaign.emergencyShelter?'应急避难 · 港口服务未开放':'AI 占领 · 港口服务封锁'})}`;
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

export function renderTradePage({state,ui}){
 const {npc,shop,own,quote,cargoSize,shopCargoSize}=getTradeView(state,{buyIds:ui.buy,sellIds:ui.sell,npcId:ui.npcId});
 if(!npc)return renderCommercialPage({state,ui});
 const stock=shop;
 const staged=[...own.filter(i=>ui.sell.includes(i.id)).map(i=>({...i,side:'sell'})),...shop.filter(i=>ui.buy.includes(i.id)).map(i=>({...i,side:'buy'}))];
 return `${pageHead(ui,'PERSONAL EXCHANGE',`与${npc.name}交易`,'',button('nav','返回停泊区','home','subtle','data-page="commercial"'))}
 <div class="trade-partner panel" style="--npc-accent:${npc.accent}"><span class="trade-partner-portrait">${npcPortrait(npc)}</span><div><strong>${esc(npc.name)} <small>${esc(npc.role)} · 友好</small></strong><p>${esc(currentNode(state).name)} · ${shop.length} 件库存</p></div>${button('npc-talk','再聊聊','scan','text-button',`data-npc="${npc.id}"`)}</div>
 <div class="trade-layout"><section class="panel trader-panel">${panelHead('我的货仓',`${own.length} 件物品 · ${cargoSize.width} × ${cargoSize.height}`,`<span class="trader-avatar">${icon('ship',24)}</span>`)}<div class="exchange-grid-wrap">${renderCargoGrid({id:'own-trade-grid',items:own,...cargoSize,interaction:'trade',side:'sell',selectedTradeIds:ui.sell,prices:Object.fromEntries(own.map(i=>[i.id,getTradePrice(state,i,'sell',ui.npcId)]))})}</div>${renderTradeFooter({side:'player',credits:state.credits,note:'出售待选'})}</section>
 <section class="panel offer-panel">${panelHead('交换区')}<div class="offer-drop" id="offer-drop"><div class="offer-label"><span class="teal-text">购买 ${ui.buy.length}</span><span class="amber-text">出售 ${ui.sell.length}</span></div>${staged.length?staged.map(i=>`<button class="offer-item rarity-surface" style="${rarityStyle(i.type)}" data-trade-id="${i.id}" data-side="${i.side}"><span class="offer-art">${moduleArt(i.type)}</span><span><strong>${esc(itemName(i))}</strong><small>${rarityOf(i.type).label} · ${i.side==='buy'?'购入 · 存入货仓':'出售 · 货仓物品'}</small><em>${esc(equipmentEffect(resolveItem(i)))}</em></span>${icon('close',14)}</button>`).join(''):`<div class="offer-empty">${icon('trade',32)}<h3>未选择物品</h3>${contextHelp('trade','交易说明')}</div>`}</div><div class="trade-summary"><div><span>购入合计</span><b>${fmt(quote.buyTotal)}</b></div><div><span>出售抵扣</span><b class="teal-text">− ${fmt(quote.sellTotal)}</b></div><div class="trade-total"><span>${quote.net>=0?'需要支付':'预计收入'}</span><strong class="${quote.net<0?'teal-text':''}">${icon('credits',18)} ${fmt(Math.abs(quote.net))}</strong></div><p>交易后余额 <b>${fmt(state.credits-(quote.net||0))}</b></p>${!quote.ok?`<p class="trade-capacity-error" role="status">${esc(quote.message)}</p>`:quote.discardedByShop?.length?`<p class="trade-capacity-note">商店将回收处理 ${quote.discardedByShop.length} 件物品，不再陈列。</p>`:''}${button('confirm-trade','确认交易','check','primary wide',!staged.length||!quote.ok||quote.net>state.credits?'disabled':'')}${staged.length?button('clear-trade','清空交换区','','text-button wide'):''}</div></section>
 <section class="panel trader-panel merchant-panel">${panelHead(npc.name,npc.stockRule==='standard'?'舰装最高蓝色 · 含贸易货物':'冒险者货舱 · 稀有藏品',`<span class="merchant-avatar">${npcPortrait(npc)}</span>`)}<div class="exchange-grid-wrap">${renderCargoGrid({id:'shop-trade-grid',items:stock,...shopCargoSize,interaction:'trade',side:'buy',selectedTradeIds:ui.buy,prices:Object.fromEntries(stock.map(i=>[i.id,i.price]))})}</div>${renderTradeFooter({side:'npc',credits:npc.credits,note:`${shopCargoSize.width} × ${shopCargoSize.height} · ${npc.kind==='standard'?'满仓仍可回收':'满仓停止收购'}`,refreshInSteps:npc.refreshInSteps})}</section></div>`;
}

export function renderUpgradePage({state,ui,stats:st}){
 const u=state.ship.upgrades,station=currentNode(state).type==='station'&&isLocationServiceAvailable(state);
 return `${pageHead(ui,'SHIP / REFIT','舰船','',`<span class="tag ${station?'teal':''}">${station?'维修服务就绪':'未停靠'}</span>`)}<div class="upgrade-hero panel"><div class="upgrade-ship">${shipArt(state.ship)}</div><div><div class="eyebrow">PF-07 / REFIT</div><h2>${esc(state.ship.name)}号</h2><div class="dock-ship-stats"><span>船体上限 <b>${precise(st.maxHull)}</b></span><span>构型 <b>${esc(SHIP_CONFIGURATIONS[state.ship.configuration||'balanced'].name)}</b></span><span>主格仓 <b>${state.ship.gridWidth} × ${state.ship.gridHeight}</b></span><span>货仓 <b>${getCargoSize(state).width} × ${getCargoSize(state).height}</b></span><span>导航等级 <b>${u.scanner||0}</b></span></div></div><div class="repair-block"><span>船体完整度</span><strong>${fmt(state.hull)}<small> / ${precise(st.maxHull)}</small></strong><div class="progress-track"><i style="width:${state.hull/st.maxHull*100}%"></i></div>${button('repair','维修船体','upgrade','primary',state.hull>=st.maxHull||!station?'disabled':'')}<small>费用 ${Math.ceil((st.maxHull-state.hull)*1.3)} 信用点</small></div></div>${renderShipConfigurations(state)}<div class="upgrade-cards">${[['hull','shield','结构加固','船体上限 +35'],['grid','expand','舱体扩建','主格仓 +1 行'],['scanner','scan','导航阵列','逃离概率 +4%']].map(([key,ico,title,effect])=>{const info=getUpgradeInfo(state,key);return `<section class="panel upgrade-card"><div class="upgrade-icon">${icon(ico,28)}</div><span class="tag">LV ${u[key]||0} / ${key==='grid'?3:5}</span><h2>${title}</h2><p class="upgrade-effect">${effect}</p><div class="upgrade-levels">${Array.from({length:key==='grid'?3:5},(_,i)=>`<i class="${i<(u[key]||0)?'filled':''}"></i>`).join('')}</div><div class="upgrade-cost" data-cost="${key}">${info?.maxed?'已达上限':`${icon('credits',16)} ${fmt(info.credits)} <span>${icon('scrap',16)} ${fmt(info.scrap)}</span>`}</div>${button('upgrade',info?.maxed?'已达上限':'升级','plus','subtle wide',`data-key="${key}" ${!station||info?.maxed?'disabled':''}`)}</section>`;}).join('')}</div>`;
}
