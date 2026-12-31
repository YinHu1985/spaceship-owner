import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/domain.js';
import { createOwnedItem } from '../src/item-instances.js';
import { getCommercialNpcs, getNpcRecord } from '../src/npcs.js';
import { getRefitInfo } from '../src/refit.js';
import { createCommerceActions } from '../src/ui/actions/commerce-actions.js';
import { createSession } from '../src/ui/session.js';
import { createUIState } from '../src/ui/model.js';
import { renderTradePage } from '../src/ui/views/commerce.js';
import { renderItemTooltip } from '../src/ui/views/equipment-stats.js';
import { tradeComparison } from '../src/ui/views/trade-loadout.js';

function fixture(state = G.createGame(42)) {
  const ui = createUIState(state), saves = [], accepted = [], notifications = [], scrolls = [];
  const session = createSession({ state, repository: { save: value => { saves.push(structuredClone(value)); return true; } } });
  const actions = createCommerceActions({
    getState: session.getState, getUI: () => ui, dialogs: {}, rememberPage: () => ({page:ui.page}),
    host: { close: () => { ui.modal = null; } }, persist: session.persist,
    render() {}, notify: (...args) => notifications.push(args), navigate: page => { ui.page = page; }, scrollTop: () => scrolls.push(ui.page),
    act(result, { showIncome = true } = {}) {
      const outcome = session.accept(result);
      accepted.push({ result, ...outcome });
      if (showIncome && outcome.receipt) ui.income = outcome.receipt;
      return result.ok;
    },
  });
  return { state, ui, session, actions, saves, accepted, notifications, scrolls };
}
const button = dataset => ({ dataset });

test('one trade panel holds both cargo and a read-only installed grid without interrupting the offer', () => {
  const { state, ui, actions, saves } = fixture();
  const owner = getCommercialNpcs(state).find(npc => npc.stockRule === 'standard');
  Object.assign(ui, { page: 'commercial', facility: 'shop' });
  actions['npc-trade'](button({ npc: owner.id }));
  const stock = G.getShop(state, owner.id), cargo = G.getCargoItems(state)[0];
  const gun = state.items.find(item => item.type === 'beam');
  const sale = stock.find(item => G.CATALOG[item.type].family === 'beam');
  ui.buy = [stock.find(item => item.type === 'shield').id, sale.id];
  ui.sell = [cargo.id];
  const before = structuredClone(state);
  const offer = { buy: [...ui.buy], sell: [...ui.sell] };
  const total = html => html.match(/<div class="trade-total">[\s\S]*?<\/div>/)[0];
  const writes = saves.length;
  const view = renderTradePage({ state, ui });
  assert.doesNotMatch(view, /trade-hold|data-hold=/);
  assert.match(view, /class="panel trader-panel player-panel">\s*<div class="exchange-grid-wrap">[\s\S]*?id="own-trade-grid"[\s\S]*?id="trade-installed-grid"/);
  const panel = view.match(/<section class="trade-loadout">[\s\S]*?<\/section>/)[0];
  assert.match(panel, /id="trade-installed-grid"/);
  assert.match(panel, /data-grid="inspection"/);
  assert.doesNotMatch(panel, /trade-comparison|trade-spec|data-match|同类舰装/);
  assert.equal(panel.match(/data-action="trade-inspect"/g).length, state.items.length - G.getCargoItems(state).length);
  assert.ok(panel.includes(`data-module-id="${gun.id}" aria-pressed="false"`));
  assert.equal(panel.includes(`data-module-id="${cargo.id}"`), false);
  assert.doesNotMatch(panel, /data-item=|data-trade-id=|data-inventory=|data-action="rotate"|exchange-item/);
  assert.match(view, /id="shop-trade-grid"/);
  for (const id of [...ui.buy, ...ui.sell]) assert.ok(view.includes(`data-trade-id="${id}"`));
  actions['trade-inspect'](button({ moduleId: cargo.id }));
  assert.equal(ui.tradeInspection.pinned, null);
  actions['trade-inspect'](button({ moduleId: gun.id }));
  assert.equal(ui.tradeInspection.pinned, gun.id);
  actions['trade-inspect'](button({ moduleId: gun.id }));
  assert.equal(ui.tradeInspection.pinned, null);
  assert.equal(total(renderTradePage({ state, ui })), total(view));
  assert.deepEqual({ buy: ui.buy, sell: ui.sell }, offer);
  assert.deepEqual(state, before);
  assert.equal(saves.length, writes);
});

test('trade comparison respects refits, rolled affixes, different models, pins and missing matches', () => {
  const { state } = fixture();
  const gun = state.items.find(item => item.type === 'beam');
  const shield = state.items.find(item => item.type === 'shield');
  gun.enhancements = { power: 1 };
  gun.mode = 'off';
  const compare = (type, pinned = null) => tradeComparison(state, { pinned }, { type });
  const stock = { type: 'beam_twin', id: 'stock', affixes: {power:.8,rate:.3} };
  const match = compare(stock.type);
  assert.equal(match, gun);
  const html = renderItemTooltip(stock, state, match);
  assert.equal(html.match(/class="tooltip-title"/g).length, 2);
  assert.equal(html.match(/已装备/g).length, 1);
  assert.match(html, /改造 1/);
  assert.match(html, /光束伤害<\/dt><dd><b class="gear-gain">10\.8<\/b>/);
  assert.doesNotMatch(html, /含邻接|gear-roll-value|gear-prior/);
  assert.match(html, /蓝色 · 稀有.*3 格/);
  assert.match(html, /威力 \+28%/);
  assert.match(html, /射速 \+7\.5%/);
  assert.match(html, /关闭/);
  assert.equal(compare('beam_twin', shield.id), gun);
  assert.equal(compare('missile', shield.id), null, 'a loose missile and an installed shield cannot match');
  assert.equal(compare('ai_tactical').type, 'ai_basic');
  assert.equal(compare('refit_core', gun.id), null);
  const twin = createOwnedItem(state, 'beam_twin', 1, 1);
  state.items.push(twin);
  assert.equal(compare('beam_twin'), twin, 'prefer the exact model within a family');
  assert.equal(compare('beam_twin', gun.id), gun, 'the selected module must be in the same family');
  assert.equal(renderItemTooltip(stock,state,twin).match(/class="tooltip-synergy"/g).length,1);
  state.fleet.ships.push({ship:{id:'escort'},items:[twin]});
  state.items=state.items.filter(item=>item!==twin);
  const onEscort=type=>tradeComparison(state,{shipId:'escort',pinned:gun.id},{type});
  assert.equal(onEscort('beam'),twin);
  assert.equal(onEscort('shield'),null,'only the flagship carries a shield');
  state.items = G.getCargoItems(state);
  assert.equal(compare('beam', gun.id), null);
  assert.equal(renderItemTooltip(stock,state,compare(stock.type)),renderItemTooltip(stock,state));
});

test('staging a rolled model keeps the quality color and bonus text from the shop grid', () => {
  const {state, ui} = fixture();
  const owner = getCommercialNpcs(state).find(n => n.stockRule === 'standard');
  const beam = G.getShop(state, owner.id).find(i => i.type === 'beam');
  beam.affixes = {power:.8,rate:.3};
  Object.assign(ui, {page:'trade', npcId:owner.id, facility:'shop'});
  const offered = renderTradePage({state,ui});
  assert.ok(offered.includes(owner.stockLabel));
  assert.match(offered,/红激光炮，蓝色，购入，[^"<>]*2 格，词条加成，威力 \+28%/);
  assert.doesNotMatch(offered,/\stitle=/);
  ui.buy = [beam.id];
  const staged = renderTradePage({state,ui}).match(/<button type="button" class="offer-item[^]*?<\/button>/)[0];
  assert.ok(staged.includes(G.RARITIES.blue.color));
  assert.match(staged, /威力 \+28%/);
});

test('returning from a conversation keeps the open exchange and comparing requires an empty offer', () => {
  const f = fixture();
  const people = getCommercialNpcs(f.state);
  const owner = people.find(npc => npc.kind === 'standard');
  const [first, second] = people.filter(npc => npc.kind === 'traveler');
  const enter = person => {
    f.ui.modal = 'npc-dialogue';
    f.actions['npc-trade'](button({ npc: person.id }));
  };
  f.ui.page = 'commercial'; f.ui.facility = 'market';
  enter(first);
  const buy = G.getShop(f.state, first.id)[0].id, sell = G.getCargoItems(f.state)[0].id;
  f.ui.buy = [buy]; f.ui.sell = [sell];
  const writes = f.saves.length;
  enter(first);
  assert.equal(f.ui.modal, null);
  assert.equal(f.saves.length, writes);
  assert.deepEqual(f.scrolls, ['trade']);
  assert.deepEqual(f.ui.buy, [buy]); assert.deepEqual(f.ui.sell, [sell]);

  enter(second);
  assert.match(f.notifications.at(-1)[0], /清空交换区/);
  assert.equal(f.ui.npcId, first.id);
  assert.deepEqual(f.ui.buy, [buy]); assert.deepEqual(f.ui.sell, [sell]);
  f.actions['clear-trade']();
  enter(owner);
  assert.match(f.notifications.at(-1)[0], /无法联系/);
  assert.equal(f.ui.npcId, first.id);
  enter(second);
  assert.equal(f.ui.npcId, second.id);
  assert.equal(f.ui.modal, null);
  assert.deepEqual(f.scrolls, ['trade'], 'only the initial entry scrolls to the page heading');
});

test('trade actions retain the chosen NPC and commit customized purchases once without an income dialog', () => {
  const state = G.createGame(42), npc = getCommercialNpcs(state).find(npc => npc.kind === 'traveler');
  state.credits = 100000;
  const offer = G.getShop(state, npc.id).find(item => G.CATALOG[item.type].family === 'beam') || G.getShop(state, npc.id)[0];
  offer.upgradeLevel = 2;
  offer.mode = G.CATALOG[offer.type].category === 'weapon' ? 'manual' : 'off';
  const f = fixture(state);
  f.ui.page = 'commercial'; f.ui.facility = 'market';
  f.ui.buy = ['stale']; f.ui.sell = ['stale']; f.ui.modal = 'npc-dialogue';
  f.actions['npc-trade'](button({ npc: npc.id }));
  assert.equal(f.ui.page, 'trade');
  assert.equal(f.ui.npcId, npc.id);
  assert.equal(f.ui.modal, null);
  assert.deepEqual(f.ui.buy, []); assert.deepEqual(f.ui.sell, []);
  const total = state.credits + getNpcRecord(state, npc.id).credits;
  f.ui.buy = [offer.id];
  f.actions['confirm-trade']();
  const purchase = f.accepted.at(-1), bought = purchase.result.bought[0];
  assert.equal(purchase.result.ok, true);
  assert.equal(bought.upgradeLevel, 2); assert.equal(bought.mode, offer.mode);
  assert.notEqual(bought.id, offer.id);
  assert.deepEqual(purchase.receipt.items.map(item => item.id), [bought.id]);
  assert.deepEqual(purchase.receipt.gains, { credits: 0, scrap: 0 });
  assert.equal(f.ui.income, null, 'an explicit exchange does not interrupt the trade screen with a receipt');
  assert.equal(state.credits + getNpcRecord(state, npc.id).credits, total);
  assert.deepEqual(f.ui.buy, []); assert.deepEqual(f.ui.sell, []);
  assert.equal(G.validateState(f.saves.at(-1)), true);

  const before = JSON.stringify(state), writes = f.saves.length, receipt = f.ui.income;
  f.actions['confirm-trade']();
  assert.equal(f.accepted.at(-1).result.ok, false);
  assert.equal(f.saves.length, writes);
  assert.equal(JSON.stringify(state), before);
  assert.equal(f.ui.income, receipt, 'a repeated confirm cannot replace the original receipt or grant goods again');
  assert.equal(f.session.accept({ ok: true }).receipt, null, 'suppressing the trade dialog still advances the income baseline');
});

test('failed trade actions preserve the staged selection and do not persist a partial exchange', () => {
  const state = G.createGame(17), npc = getCommercialNpcs(state)[0];
  state.credits = 0;
  const offer = G.getShop(state, npc.id).find(item => item.type === 'beam'), f = fixture(state);
  f.ui.page = 'commercial'; f.ui.facility = 'shop';
  f.actions['npc-trade'](button({ npc: npc.id }));
  f.ui.buy = [offer.id];
  const before = JSON.stringify(state), writes = f.saves.length;
  f.actions['confirm-trade']();
  assert.equal(f.accepted.at(-1).result.ok, false);
  assert.match(f.accepted.at(-1).result.message, /信用点不足/);
  assert.equal(f.ui.income, null);
  assert.deepEqual(f.ui.buy, [offer.id]);
  assert.equal(f.saves.length, writes);
  assert.equal(JSON.stringify(state), before);
});

test('workshop actions save only paid rerolls, then deposit recovery without a second prompt or command', () => {
  const state = G.createGame(42);
  state.items = [];
  const item = createOwnedItem(state, 'cannon', null, null, 0, {affixes:{power:.8,rate:.6}});
  state.items.push(item);
  const costs = getRefitInfo(state, item.id).rerolls[0].costs;
  state.scrap=15;
  for (const cost of costs) state[cost.type] = cost.count;
  assert.equal(G.autoArrangeCargo(state).ok, true);
  const f = fixture(state);
  Object.assign(f.ui,{ page:'refit', refitSelected:item.id });
  const reroll = () => f.actions['refit-reroll'](button({ moduleId: item.id, key: 'power' }));
  f.ui.refitBatch = [];
  reroll();
  f.ui.refitBatch = null;
  f.actions['refit-reroll'](button({ moduleId: 'other', key:'power' }));
  assert.equal(f.accepted.length,0);
  reroll();
  assert.equal(f.accepted.at(-1).result.ok, true);
  assert.equal(f.accepted.at(-1).receipt, null, 'spending materials is not income');
  assert.equal(item.refit.rollCount, 1);
  assert.equal(item.affixes.rate,.6);
  assert.equal(state.credits,0);
  assert.equal(state.scrap,15);
  assert.deepEqual(state.items, [item]);
  assert.equal(G.validateState(f.saves.at(-1)), true);
  assert.deepEqual(f.saves.at(-1).items[0], item);
  const paid = structuredClone(state);
  reroll();
  assert.equal(f.accepted.at(-1).result.ok,false);
  assert.deepEqual(state,paid);
  assert.equal(f.saves.length,1);

  f.ui.modal = 'refit-dismantle-modal';
  f.actions['refit-dismantle-confirm'](button({ moduleId: item.id }));
  const recovery = f.accepted.at(-1);
  assert.equal(recovery.result.ok, true);
  assert.equal(f.ui.modal, null); assert.equal(f.ui.refitSelected, null);
  assert.equal(f.ui.income, null);
  assert.deepEqual(state.pendingLoot, []);
  assert.ok(recovery.result.yields.length);
  assert.deepEqual(G.getCargoItems(state),[]);
  assert.deepEqual(state.storedMaterials.map(({type,quantity})=>({type,count:quantity})), recovery.result.yields);
  const saved = f.saves.at(-1);
  assert.equal(G.validateState(saved), true);
  assert.deepEqual(saved.items, state.items);
  assert.deepEqual(saved.storedMaterials, state.storedMaterials);
  assert.deepEqual(saved.pendingLoot, []);
  assert.equal(f.session.accept({ ok:true }).receipt, null, 'the next action cannot report the same materials again');
  const before = JSON.stringify(state), writes = f.saves.length, accepted = f.accepted.length;
  f.actions['refit-dismantle-confirm'](button({ moduleId: item.id }));
  assert.equal(f.accepted.length, accepted, 'a closed confirmation cannot issue another dismantle command');
  assert.equal(JSON.stringify(state), before); assert.equal(f.saves.length, writes);
});
