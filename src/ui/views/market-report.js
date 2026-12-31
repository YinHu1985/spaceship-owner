/** Read-only route comparisons. Only the current seller's stock is queried. */
import { getArrivalInfo } from '../../contacts.js';
import { isServiceOpen } from '../../factions.js';
import { isKnownLocation, isLiveLocation, isFullyExplored } from '../../intel.js';
import { interceptionAlert } from './contact-intel.js';
import { CATALOG } from '../../catalog.js';
import { COMMODITY_CATEGORIES, getStationProfile } from '../../location-profiles.js';
import { getCommodityMarkets, getTradePrice, readShop } from '../../commerce.js';
import { getCargoItems } from '../../cargo.js';
import { icon, moduleArt } from '../../art.js';
import { button, currentNode, esc, fmt, rarityStyle } from '../view-helpers.js';

export function marketButton() {
  return button('market-report','行情','trade','subtle','aria-label="查看商路行情"');
}

function counts(items) {
  const result = new Map();
  for (const item of items) {
    if (CATALOG[item.type].category !== 'commodity' || item.shipment || item.untradeable) continue;
    result.set(item.type, (result.get(item.type) || 0) + 1);
  }
  return result;
}

function quoteRow(state, market, cost, cells, buying) {
  const {node,hops,price} = market;
  const delta = price - cost;
  const difference = delta > 0 ? '+' + fmt(delta) : fmt(delta);
  const rate = Number((delta / cost * 100).toFixed(1));
  const status = isLiveLocation(state,node) ? marketStatus(state,node,hops) : '视野外，风险未知';
  return `<div class="route-quote">
    <span class="quote-port">${esc(node.name)}<small>${esc(getStationProfile(node).name)} · ${hops} 周${status?`<em> · ${esc(status)}</em>`:''}</small></span>
    <span>回收 <b>${fmt(price)}</b></span>
    <span>${buying?'单件毛利':'回收差价'} <b class="${delta<0?'loss':'gain'}">${difference}</b></span>
    ${buying?`<span>回报率 <b>${rate}%</b></span>`:''}
    <span>每格${buying?'毛利':'差价'} <b>${fmt(delta / cells)}</b></span>
  </div>`;
}

function marketStatus(state,node,hops) {
  const contact = getArrivalInfo(state,node,{day:state.day+hops});
  const arrival = contact.occupation;
  const risk = interceptionAlert(contact) || (arrival.protectedPassage ? '可安全通行' : arrival.occupied ? `抵达时有 ${arrival.difficulty} 级守军` : arrival.warning ? '失守预警' : '');
  return [!isServiceOpen(node,'trade') && '暂停贸易',risk].filter(Boolean).join(' · ');
}

function marketGroup(state, items, {buying, expanded, selected}) {
  const stock = counts(items);
  if (!stock.size) return '';
  const title = buying ? '在售货物 · 按当地购入价试算' : '自有货物 · 与当地回收价比较';
  const types = [...stock.keys()];
  if (selected && stock.has(selected)) types.unshift(...types.splice(types.indexOf(selected),1));
  return `<section class="market-group${buying?'':' owned'}"><h3>${title}</h3>${types.map((type,index) => {
    const item = CATALOG[type], cells = item.shape.length;
    const cost = getTradePrice(state,type,buying?'buy':'sell');
    const destinations = getCommodityMarkets(state,type).filter(m=>m.hops>0 && isKnownLocation(state,m.node));
    const quotes = destinations.map(m=>quoteRow(state,m,cost,cells,buying));
    return `<details class="market-stock" name="market-goods" style="${rarityStyle(type)}"${index===0&&expanded?' open':''}>
      <summary>${moduleArt(type)}<span>${esc(item.name)} × ${stock.get(type)}
        <small>${COMMODITY_CATEGORIES[item.commodityCategory].name} · 每件 ${cells} 格</small></span>
        <strong>${buying?'购入':'回收'} ${fmt(cost)}</strong>${icon('chevron',15)}
      </summary>
      ${quotes.slice(0,3).join('')||(isFullyExplored(state)?'<p>本星区暂无其他港口</p>':'<p>暂无其他港口的报价，到访后可查看。</p>')}
      ${quotes.length>3?`<details class="market-others"><summary>其余 ${quotes.length-3} 座星港</summary>${quotes.slice(3).join('')}</details>`:''}
    </details>`;
  }).join('')}</section>`;
}

export function renderMarketReport(state, ui) {
  const trading = ui.page === 'trade';
  const stock = readShop(state,trading?ui.npcId:'commodity');
  const own = getCargoItems(state);
  const activeBuy = stock.find(item=>ui.buy?.includes(item.id) && CATALOG[item.type].category==='commodity');
  const activeSale = !activeBuy && own.find(item=>ui.sell?.includes(item.id) && CATALOG[item.type].category==='commodity');
  const offers = marketGroup(state, stock, {buying:true,expanded:!activeSale,selected:activeBuy?.type});
  const cargo = marketGroup(state, own, {buying:false,expanded:!!activeSale||!offers,selected:activeSale?.type});
  const content = activeSale ? cargo + offers : offers + cargo;
  return `<h2>商路行情</h2><div class="market-origin">${esc(currentNode(state).name)} · ${trading?'当前交易对象':'货物商'} · 本星区</div>
    ${content || '<p>双方货仓暂无可交易商品</p>'}`;
}
