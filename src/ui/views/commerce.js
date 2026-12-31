/** Read-only view: explicit data in, HTML out. DOM ownership belongs to its controller. */
import { HULL_BAYS, shipBaySize } from '../../ship-config.js';
import { HULL_TYPES } from '../../hull-types.js';
import { renderCapacityCard } from './bay-expansion.js';
import { renderTrainingCard } from './ability-training.js';
import { resolveItem } from '../../equipment.js';
import { countUnits, itemQuantity } from '../../material-stacks.js';
import { CATALOG } from '../../catalog.js';
import { COMMODITY_CATEGORIES } from '../../location-profiles.js';
import { getCargoItems, getCargoSize } from '../../cargo.js';
import { getUpgradeInfo } from '../../shipyard.js';
import { getTradeUnitPrice } from '../../commerce.js';
import { countHullParts } from '../../special-storage.js';
import { icon, moduleArt, npcPortrait } from '../../art.js';
import { esc, fmt, precise, currentNode, pageHead, panelHead, button, contextHelp, rarityStyle } from '../view-helpers.js';
import { renderAffixSummary } from './equipment-stats.js';
import { itemDisplayName as itemName, equipmentEffect } from '../../item-presentation.js';
import { closeButton, serviceReturn } from '../../docking-ui.js';
import { contactsAt, tradeReturn } from '../locations.js';
import { renderCommercialPage } from './port.js';
import { renderTradeLoadout } from './trade-loadout.js';
import { renderSpecialStorage } from './special-storage.js';
import { tradeNumber, tradeOffer, renderOfferCounts, renderSaleQuantity, renderTradeSummary } from './trade-offer.js';
import { marketButton } from './market-report.js';
import { renderRefit } from '../../refit-ui.js';
import { renderShipWindow } from './ship-overview.js';
import { renderCargoGrid } from '../../cargo-ui.js';
import { isDocked } from '../../location-access.js';
import { isLocationServiceAvailable } from '../../campaign-pressure.js';
import { isServiceOpen } from '../../factions.js';

export { renderCommercialPage, renderSpecialtyPanel } from './port.js';

export function renderRefitPage({state,ui}){
 const selectedId=getCargoItems(state).some(item=>item.id===ui.refitSelected)?ui.refitSelected:null;
 return `${pageHead(ui,'ENGINEERING / WORKSHOP','装备改造','',serviceReturn(ui))}${renderRefit(state,{selectedId,shipId:ui.shipId,batch:ui.refitBatch})}`;
}

function renderTradeFooter({side,credits,note,refreshInSteps}){
 return `<footer class="trade-panel-footer"><div class="trade-cargo-status"><span>${icon('cargo',15)} ${note}</span>${refreshInSteps===undefined?'':`<small>距补货 ${refreshInSteps} 周</small>`}</div><div class="trade-funds" data-party="${side}"><span>${side==='player'?'我方':'对方'}资金</span><span class="trade-funds-amount">${icon('credits',15)}<b>${fmt(credits)}</b></span></div></footer>`;
}

function renderOfferItem(state, item) {
  if(item.side==='sell'&&item.available>1)return renderSaleQuantity(item);
  const {side,price}=item;
  const purchase = side === 'buy';
  const direction = purchase ? '购入' : '出售';
  const name = itemName(item);
  const definition = CATALOG[item.type];
  const held = definition.hullPart ? countHullParts(state,definition.hullPart) : 0;
  const note = definition.hullPart
    ? `舰队零件 ${fmt(held)} → ${fmt(held+itemQuantity(item))} · 不占货仓`
    : definition.material
    ? (purchase?'购入后存入专用收纳':item.stored?'专用收纳':'普通货仓')
    : definition.category === 'commodity'
    ? COMMODITY_CATEGORIES[definition.commodityCategory].name + ' · ' + definition.shape.length + ' 格'
    : equipmentEffect(resolveItem(item));
  return `<button type="button" class="offer-item rarity-surface" style="${rarityStyle(item)}"
    data-trade-id="${esc(item.id)}" data-side="${side}" aria-label="移除${direction}项，${esc(name)}，${fmt(price)} 信用点">
    <span class="offer-art">${moduleArt(item.type)}</span>
    <span class="offer-line-copy"><strong>${esc(name)}</strong>
      <span class="offer-line-value"><span>${direction}</span><b>${purchase ? '−' : '+'}${fmt(price)}</b></span>
      ${renderAffixSummary(item)||`<em>${esc(note)}</em>`}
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
    `data-npc="${esc(next.id)}" data-hint="${esc(hint)}" aria-label="${esc(label)}，${esc(hint)}" ${pending ? 'disabled' : ''}`);
}

function renderExchange(state, quote, staged) {
  const items = staged.map(item => renderOfferItem(state,item)).join('');
  return `<section class="panel offer-panel">
    <header class="panel-heading">
      <h2>交换区</h2>
      <div class="offer-label">${renderOfferCounts(staged)}</div>
      ${button('clear-trade','清空','','text-button',`aria-label="清空交换区" ${staged.length?'':'disabled'}`)}
    </header>
    <div class="offer-drop" id="offer-drop">
      ${items || `<div class="offer-empty">${icon('trade',32)}<h3>未选择物品</h3>${contextHelp('trade','交易说明')}</div>`}
    </div>
    <div class="trade-summary">${renderTradeSummary(state,quote,staged)}</div>
  </section>`;
}

export function renderTradePage({state,ui,stats}){
 const {npc,shop,own,quote,staged,cargoSize,shopCargoSize}=tradeOffer(state,ui);
 if(!npc)return renderCommercialPage({state,ui});
 const sellPrices = Object.fromEntries(own.map(item => [item.id, getTradeUnitPrice(state, item, 'sell', npc.id)]));
 const market=shop.concat(own).some(item=>CATALOG[item.type].category==='commodity'&&!item.shipment)?marketButton():'';
 return `<header class="trade-partner panel" style="--npc-accent:${npc.accent}">
   <span class="trade-partner-portrait">${npcPortrait(npc)}</span>
   <div class="trade-identity"><strong>与${esc(npc.name)}交易 <small>${esc(npc.role)} · 友好</small></strong>
     <p>${esc(currentNode(state).name)} · ${tradeNumber(countUnits(shop),'件')} 件库存</p></div>
   <div class="trade-controls">
     ${button('npc-talk','再聊聊','scan','text-button',`data-npc="${npc.id}" aria-label="再聊聊"`)}
     ${market}${contextHelp('trade')}${closeButton('leave-trade',tradeReturn(ui.facility))}
   </div>
 </header>
 <div class="trade-layout"><section class="panel trader-panel player-panel">
   <div class="exchange-grid-wrap">
     <header class="panel-heading trade-bay-heading">
       <h2>${icon('cargo',16)}我的货仓</h2><span>主仓在下方 ↓</span>
       ${button('cargo-arrange','整理','','subtle','aria-label="整理货仓"')}
     </header>
     <div class="trade-cargo-deck">
       ${renderCargoGrid({id:'own-trade-grid',items:own,...cargoSize,interaction:'trade',side:'sell',selectedTradeIds:ui.sell,label:'我的交易货仓',prices:sellPrices})}
       ${renderSpecialStorage(state,ui,'trade')}
     </div>
     ${renderTradeLoadout({state,stats,ui})}
   </div>
   ${renderTradeFooter({side:'player',credits:state.credits,note:`出售待选 · ${tradeNumber(countUnits(own),'件')} 件物品 · ${cargoSize.width} × ${cargoSize.height}`})}
 </section>
 ${renderExchange(state,quote,staged)}
 <section class="panel trader-panel merchant-panel">${panelHead(npc.name,npc.stockLabel,renderMerchantActions(state,ui,npc))}<div class="exchange-grid-wrap">${renderCargoGrid({id:'shop-trade-grid',items:shop,label:'对方交易货仓',...shopCargoSize,interaction:'trade',side:'buy',selectedTradeIds:ui.buy})}</div>${renderTradeFooter({side:'npc',credits:npc.credits,note:`${shopCargoSize.width} × ${shopCargoSize.height} · ${npc.kind==='standard'?'满仓仍可回收':'满仓停止收购'}`,refreshInSteps:npc.refreshInSteps})}</section></div>`;
}

function renderUpgradeCard(state, blocked, key,glyph,title,effect) {
 const info = getUpgradeInfo(state,key);
 const shortCredits = state.credits < info.credits;
 const shortParts = info.ownedParts < info.parts;
 const affordable = !shortCredits && !shortParts;
 const enabled = !blocked && !info.maxed && affordable;
 const label = info.maxed ? '已达上限' : blocked || (affordable ? '升级' : '资源不足');
 const cost = info.maxed ? '' : `<div class="upgrade-cost" data-cost="${key}">
   <span class="${shortCredits?'cost-short':''}">${icon('credits',16)} ${fmt(info.credits)} <small>信用点</small></span>
   <span class="upgrade-parts ${shortParts?'cost-short':''}">${icon('upgrade',16)} <small>${HULL_TYPES[state.ship.hullType].name}回收零件</small> ${fmt(info.ownedParts)} / ${fmt(info.parts)}</span>
 </div>`;
 return `<section class="panel upgrade-card">
   <div class="upgrade-icon">${icon(glyph,28)}</div><span class="tag">${info.level} / ${info.max} 级</span>
   <h2>${title}</h2><p class="upgrade-effect">${esc(effect??info.description)}</p>
   <div class="upgrade-levels" aria-hidden="true">${Array.from({length:info.max},(_,i)=>`<i class="${i<info.level?'filled':''}"></i>`).join('')}</div>
   ${cost}${button('upgrade',label,'plus','subtle wide',`data-key="${key}" ${enabled?'':'disabled'}`)}
 </section>`;
}

export function renderUpgradePage({state,campaign=state,ui,stats:st}){
 const node = currentNode(state);
 const {hullType}=state.ship;
 const main=shipBaySize(state.ship),cargo=getCargoSize(state);
 const localPort = node.type === 'station';
 const station = isDocked(state);
 const repairOpen = station && isServiceOpen(node,'repair');
 const yardBlocked = !station ? '需港口服务' : isServiceOpen(node,'yard') ? '' : '船坞暂停服务';
 const status = repairOpen ? '维修服务就绪' : station ? '维修服务暂停' :
   localPort && !isLocationServiceAvailable(state) ? '港口服务封锁' : '需进入星港';
 const missing = Math.max(0,st.maxHull-state.hull);
 const cost = Math.ceil(missing*1.3);
 const canRepair = repairOpen && missing > 0 && state.credits >= cost;
 const repairLabel = !missing ? '船体完好' : !station ? '需港口服务' : !repairOpen ? '暂停维修' : state.credits < cost ? '信用点不足' : '维修船体';
 const hull=`<section class="hull-services">
 <div class="panel hull-maintenance">
   <div class="maintenance-info">
     <h2>${icon('upgrade',20)}舰体维修</h2><span class="tag ${repairOpen?'teal':''}">${status}</span>
     <div class="dock-ship-stats">
       <span>仓型 <b>${esc(HULL_BAYS[hullType].name)}</b></span>
       <span>主格仓 <b>${main.usable} 格</b></span>
       <span>舰队货仓 <b>${cargo.width} × ${cargo.height}</b></span>
       <span>导航等级 <b>${state.ship.upgrades.scanner||0}</b></span>
     </div>
   </div>
   <div class="maintenance-action">
     <span>${missing?'待修复 '+precise(missing)+' 点 · '+fmt(cost)+' 信用点':'无需维修'}</span>
     ${button('repair',repairLabel,'upgrade','primary',canRepair?'':'disabled')}
   </div>
 </div>
 ${renderTrainingCard(state)}
 <div class="upgrade-cards">
   ${renderUpgradeCard(state,yardBlocked,'hull','shield','结构加固','船体上限 +35')}
   ${renderCapacityCard(state)}
   ${renderUpgradeCard(state,yardBlocked,'scanner','scan','导航阵列')}
 </div></section>`;
 return renderShipWindow({state,campaign,ui,stats:st},hull);
}
