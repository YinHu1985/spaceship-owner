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
import { tradeComparison } from '../src/ui/views/trade-loadout.js';

function fixture(state = G.createGame(42)) {
  const ui = createUIState(state), saves = [], accepted = [], notifications = [], scrolls = [];
  const session = createSession({ state, repository: { save: value => { saves.push(structuredClone(value)); return true; } } });
  const actions = createCommerceActions({
    getState: session.getState, getUI: () => ui, dialogs: {},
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

test('inspecting the ship keeps both sides of an offer and exposes no trade or placement controls on installed items', () => {
  const { state, ui, actions, saves } = fixture();
  const owner = getCommercialNpcs(state).find(npc => npc.stockRule === 'standard');
  Object.assign(ui, { page: 'commercial', facility: 'shop' });
  actions['npc-trade'](button({ npc: owner.id }));
  const stock = G.getShop(state, owner.id), cargo = G.getCargoItems(state)[0];
  const gun = state.items.find(item => item.type === 'beam');
  const sale = stock.find(item => G.CATALOG[item.type].family === 'beam');
  ui.buy = [stock.find(item => item.type === 'shield').id, sale.id];
  ui.sell = [cargo.id];
  const original = renderTradePage({ state, ui }), before = structuredClone(state);
  const offer = { buy: [...ui.buy], sell: [...ui.sell] };
  const total = html => html.match(/<div class="trade-total">[\s\S]*?<\/div>/)[0];
  const writes = saves.length;
  assert.match(original, /id="own-trade-grid"/);
  actions['trade-hold'](button({ hold: 'installed' }));
  const view = renderTradePage({ state, ui });
  const panel = view.match(/<section class="panel trader-panel player-panel inspecting">[\s\S]*?<\/section>/)[0];
  assert.match(panel, /id="trade-installed-grid"/);
  assert.match(panel, /data-grid="inspection"/);
  assert.match(panel, /同类舰装/);
  assert.equal(panel.match(/data-action="trade-inspect"/g).length, state.items.length - G.getCargoItems(state).length);
  assert.ok(panel.includes(`data-module-id="${gun.id}" aria-pressed="false" data-match="true"`));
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
  actions['trade-hold'](button({ hold: 'cargo' }));
  assert.equal(total(view), total(original));
  assert.match(renderTradePage({ state, ui }), /id="own-trade-grid"/);
  assert.deepEqual({ buy: ui.buy, sell: ui.sell }, offer);
  assert.deepEqual(state, before);
  assert.equal(saves.length, writes);
});

test('trade comparison respects instance refits, cross-tier families, pins and missing matches', () => {
  const { state } = fixture();
  const gun = state.items.find(item => item.type === 'beam');
  const shield = state.items.find(item => item.type === 'shield');
  gun.enhancements = { power: 1 };
  gun.mode = 'off';
  const compare = (type, pinned = null) => tradeComparison(state, { pinned }, { type, id: 'stock' });
  const result = compare('beam_green');
  assert.equal(result.matchId, gun.id);
  assert.match(result.html, /改造 1/);
  assert.match(result.html, /光束火力 \+19\.44/);
  assert.match(result.html, /关闭/);
  assert.equal(compare('beam_green', shield.id).matchId, shield.id);
  assert.match(compare('missile').html, /未装备同类物品/);
  assert.match(compare('ai_tactical').html, /同类舰装/);
  state.items = G.getCargoItems(state);
  assert.match(compare('beam', gun.id).html, /主格仓为空/);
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

test('workshop actions persist the upgraded instance, then expose recovery once across collection and reload', () => {
  const state = G.createGame(42);
  state.items = [];
  const item = createOwnedItem(state, 'cannon');
  state.items.push(item);
  const costs = getRefitInfo(state, item.id).tracks.find(track => track.id === 'power').costs;
  for (const cost of costs) for (let i = 0; i < cost.count; i++) state.items.push(createOwnedItem(state, cost.type));
  assert.equal(G.autoArrangeCargo(state).ok, true);
  const f = fixture(state);
  f.ui.refitSelected = item.id;
  f.actions['refit-enhance'](button({ moduleId: item.id, track: 'power' }));
  assert.equal(f.accepted.at(-1).result.ok, true);
  assert.equal(f.accepted.at(-1).receipt, null, 'spending materials is not income');
  assert.deepEqual(item.enhancements, { power: 1 });
  assert.deepEqual(state.items, [item]);
  assert.equal(G.validateState(f.saves.at(-1)), true);
  assert.deepEqual(f.saves.at(-1).items[0].enhancements, { power: 1 });

  f.ui.modal = 'refit-dismantle-modal';
  f.actions['refit-dismantle-confirm'](button({ moduleId: item.id }));
  const recovery = f.accepted.at(-1);
  assert.equal(recovery.result.ok, true);
  assert.equal(f.ui.modal, null); assert.equal(f.ui.refitSelected, null);
  assert.equal(recovery.receipt.title, '拆解结果');
  assert.deepEqual(recovery.receipt.items.map(material => material.id), state.pendingLoot.map(material => material.id));
  assert.equal(G.validateState(f.saves.at(-1)), true);
  for (const material of [...state.pendingLoot]) {
    const result = G.collectLoot(state, material.id);
    assert.equal(result.ok, true);
    assert.equal(f.session.accept(result).receipt, null, 'moving already-reported recovery into cargo cannot count it twice');
  }
  const before = JSON.stringify(state), writes = f.saves.length;
  f.actions['refit-dismantle-confirm'](button({ moduleId: item.id }));
  assert.equal(f.accepted.at(-1).result.ok, false);
  assert.equal(JSON.stringify(state), before); assert.equal(f.saves.length, writes);
});
