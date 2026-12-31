import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, getTradePrice, getCommodityMarkets, quoteTrade, readShop, transact, CATALOG } from '../src/domain.js';
import { getCommercialNpcs } from '../src/npcs.js';
import { createContractActions } from '../src/ui/actions/contract-actions.js';
import { setDocked } from '../src/location-access.js';
import { renderTaskJournal } from '../src/ui/views/contracts.js';
import { catalogEntries, renderCatalogRows } from '../src/ui/views/catalog.js';
import { renderTradePage, renderCommercialPage } from '../src/ui/views/commerce.js';
import { renderMarketReport } from '../src/ui/views/market-report.js';

const fmt = number => Math.round(number).toLocaleString('zh-CN');

test('market report prioritizes the staged product and compares real port bids without disturbing the offer', () => {
  const state = createGame(42,{mode:'single',sectorSize:80});
  const npcId = getCommercialNpcs(state).find(person=>person.stockRule==='commodity').id;
  const stock = readShop(state,npcId);
  const item = stock.find(i=>i.type!==stock[0].type);
  const ui = {page:'trade',npcId,facility:'shop',buy:[item.id],sell:[]};
  const before = structuredClone({state,ui});
  const target = getCommodityMarkets(state,item).find(m=>m.hops>0);
  const delta = target.price-item.price;
  const selection = () => quoteTrade(state,{npcId:ui.npcId,buyIds:ui.buy,sellIds:ui.sell});
  const quote = selection();
  assert.doesNotMatch(renderTradePage({state,ui}),/data-action="market-report"/);
  let html;
  const actions = createContractActions({getState:()=>state,getUI:()=>ui,host:{
    show(body,modal){assert.equal(modal,'contract-modal journal-modal');html=body;},
  }});
  actions['voyage-log']();
  assert.match(html,/data-section="market" aria-pressed="false">\s*行情/);
  assert.doesNotMatch(html,/market-stock/);
  actions['task-journal']({dataset:{section:'market'}});
  assert.match(html,/data-section="market" aria-pressed="true"[^]*journal-body[^]*当前交易对象/);
  assert.equal(html.match(/<h2>/g).length,1);
  const selected = html.match(/<details class="market-stock"[^>]* open>([\s\S]*?)<\/details>/)[1];
  assert.ok(selected.includes(CATALOG[item.type].name+' × '+stock.filter(i=>i.type===item.type).length));
  assert.ok(selected.includes('购入 '+fmt(item.price)));
  assert.ok(selected.includes(target.node.name));
  assert.ok(selected.includes(target.hops+' 周'));
  assert.ok(selected.includes('回收 <b>'+fmt(target.price)));
  assert.ok(selected.includes('回报率 <b>'+Number((100*delta/item.price).toFixed(1))+'%'));
  assert.ok(selected.includes('每格毛利 <b>'+fmt(delta/CATALOG[item.type].shape.length)));
  assert.match(selected,/其余 \d+ 座星港/);
  assert.deepEqual(selection(),quote);
  assert.deepEqual({state,ui},before);
});

test('cargo in hand uses the current local bid as a comparison and never assumes a purchase cost', () => {
  const state = createGame(42);
  const npcId = getCommercialNpcs(state).find(person=>person.stockRule==='commodity').id;
  state.credits = 50000;
  const item = readShop(state,npcId)[0];
  const {bought} = transact(state,{npcId,buyIds:[item.id]});
  const ui = {page:'trade',npcId,facility:'shop',buy:[],sell:[bought[0].id]};
  const html = renderMarketReport(state,ui);
  const own = html.split('</section>')[0];
  assert.match(own,/自有货物 · 与当地回收价比较/);
  assert.match(own,/回收差价/);
  assert.ok(own.includes('回收 '+fmt(getTradePrice(state,bought[0],'sell'))));
  assert.doesNotMatch(own,/毛利|回报率/);
  const port = {page:'commercial'};
  assert.doesNotMatch(renderCommercialPage({state,ui:port}),/data-action="market-report"/);
  assert.match(renderTaskJournal(state,'market',{ui:port}),/货物商[^]*在售货物/);
});

test('undocked journal compares owned goods against actual bids without an invented local quote',()=>{
  const state=createGame(42);
  state.credits=50000;
  const item=readShop(state,'commodity')[0];
  assert.ok(transact(state,{npcId:'commodity',buyIds:[item.id]}).ok);
  assert.ok(setDocked(state,false).ok);
  const market=getCommodityMarkets(state,item).find(m=>m.hops>0);
  const before=structuredClone(state);
  const html=renderTaskJournal(state,'market',{ui:{page:'map',node:market.node.id}});
  assert.match(html,/已知星港回收价/);
  assert.ok(html.includes(market.node.name));
  assert.ok(html.includes('回收 <b>'+fmt(market.price)+'</b>'));
  assert.doesNotMatch(html,/回收差价|货物商|在售货物|单件毛利|回报率|NaN/);
  assert.deepEqual(state,before);
});

test('cargo catalog supports family searches and displays both trade partners for single-cell items', () => {
  const ui = { catalogCategory:'commodity',catalogRarity:'all',catalogQuery:'计算设备' };
  const entries = catalogEntries(ui);
  assert.equal(entries.length,4);
  const rows = renderCatalogRows({ui});
  assert.match(rows,/光子存储器/);
  assert.match(rows,/导航芯片/);
  assert.match(rows,/1 格/);
  assert.match(rows,/特产供应 · 科研计算站/);
  assert.match(rows,/高价收购 · 采掘站/);
  ui.catalogQuery = '机电制造站';
  assert.ok(catalogEntries(ui).some(([id])=>id==='helium3'),'individual secondary consumers remain searchable');
});
