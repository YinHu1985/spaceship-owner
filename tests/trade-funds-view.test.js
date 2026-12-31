import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, getShop, transact } from '../src/domain.js';
import { getCommercialNpcs, getNpcRecord } from '../src/npcs.js';
import { getTradeView } from '../src/commerce.js';
import { createOwnedItem } from '../src/item-instances.js';
import { storeSpecialItem } from '../src/special-storage.js';
import { renderCommercialPage, renderTradePage } from '../src/ui/views/commerce.js';

function balances(html) {
  const footers = [...html.matchAll(/<footer class="trade-panel-footer">([\s\S]*?)<\/footer>/g)].map(match => match[1]);
  assert.equal(footers.length, 2);
  return Object.fromEntries(footers.map(footer => [footer.match(/data-party="(player|npc)"/)[1], footer]));
}

test('large sale quantities retain exact controls and totals within compact trade labels',()=>{
  const state=createGame(42), npcId=getCommercialNpcs(state)[0].id;
  const amount=1e12, stack=createOwnedItem(state,'refit_optics',null,null,0,{quantity:amount});
  const {item}=storeSpecialItem(state,stack);
  const ui={page:'trade',facility:'shop',npcId,buy:[],sell:[item.id],sellQuantities:{[item.id]:amount}};
  const html=renderTradePage({state,ui});
  assert.match(html,/data-hint="1,000,000,000,000 件"[^>]*>≈1兆<\/span>/);
  assert.match(html,/data-hint="36,000,000,000,000 信用点"[^>]*>≈36兆<\/span>/);
  assert.match(html,/type="range"[^>]*max="1000000000000" step="1" value="1000000000000"/);
  assert.match(html,/售后剩余 0 件<\/span><b>\+36,000,000,000,000<\/b>/);
  assert.match(html,/data-action="confirm-trade"[^>]*disabled/);
});

for (const [facility, kind, count] of [['shop', 'standard', 2], ['market', 'traveler', 4]]) {
  test(`${facility} switches directly between its own traders and never bypasses a pending offer`, () => {
    const state = createGame(42), people = getCommercialNpcs(state).filter(npc => npc.kind === kind);
    assert.equal(people.length, count);
    const page = (npc, sell = [], buy = []) => renderTradePage({ state,
      ui: { page: 'trade', facility, npcId: npc.id, buy, sell } });
    const next = html => html.match(/<button[^>]*class="[^"]*trade-next[^"]*"[^>]*>/)?.[0];
    for (const [index, person] of people.entries()) {
      const link = next(page(person));
      const partner = people[(index + 1) % people.length];
      assert.match(link, /data-action="npc-trade"/);
      assert.ok(link.includes(`data-npc="${partner.id}"`));
      assert.ok(link.includes(`data-hint="与${partner.name}交易"`));
      assert.doesNotMatch(link, /disabled/);
    }
    const { own, shop } = getTradeView(state, { npcId: people[0].id });
    assert.match(next(page(people[0], [own[0].id])), /disabled/);
    assert.match(next(page(people[0], [], [shop[0].id])), /disabled/);
  });
}

test('trade controls and feedback keep their slots before and after staging', () => {
  const state = createGame(42), npc = getCommercialNpcs(state)[0];
  const { own } = getTradeView(state, { npcId: npc.id });
  for (const sell of [[], [own[0].id]]) {
    const html = renderTradePage({state, ui:{page:'trade', facility:'shop', npcId:npc.id, buy:[], sell}});
    assert.equal((html.match(/data-action="confirm-trade"/g) || []).length, 1);
    const clear = html.match(/<button[^>]*data-action="clear-trade"[^>]*>/)[0];
    assert.equal(clear.includes('disabled'), !sell.length);
    assert.match(html, /class="trade-feedback" role="status"/);
  }
});

test('staged trade lines retain their actual prices and a rejected quote has no post-trade balance', () => {
  const state = createGame(42);
  const npc = getCommercialNpcs(state).find(person => person.kind === 'traveler');
  const { own, shop } = getTradeView(state, { npcId: npc.id });
  const ui = { page: 'trade', facility: 'market', npcId: npc.id, buy: [shop[0].id], sell: [own[0].id] };
  state.credits = 100000;
  const selection = { npcId: npc.id, buyIds: ui.buy, sellIds: ui.sell };
  const { quote } = getTradeView(state, selection);
  assert.equal(quote.ok, true);
  const money = amount => amount.toLocaleString('zh-CN');
  const receipt = renderTradePage({ state, ui });
  assert.ok(receipt.includes(`<b>−${money(quote.buyTotal)}</b>`));
  assert.ok(receipt.includes(`<b>+${money(quote.sellTotal)}</b>`));
  assert.ok(receipt.includes(`交易后余额 <b>${money(state.credits - quote.net)}</b>`));

  state.credits = 0;
  const refused = renderTradePage({ state, ui: { ...ui, sell: [] } });
  assert.match(refused, /信用点不足/);
  assert.doesNotMatch(refused, /交易后余额/);
});

test('each cargo footer shows its own current funds before and after a shop or adventurer exchange', () => {
  for (const kind of ['standard', 'traveler']) {
    const state = createGame(42), npc = getCommercialNpcs(state).find(person => person.kind === kind);
    state.credits = 100000;
    const ui = { page: 'trade', facility: kind === 'standard' ? 'shop' : 'market', npcId: npc.id, buy: [], sell: [] };
    const offer = getShop(state, npc.id).find(item => !item.untradeable);
    for (const phase of ['before', 'after']) {
      if (phase === 'after') assert.equal(transact(state, { npcId: npc.id, buyIds: [offer.id] }).ok, true);
      const html = renderTradePage({ state, ui }), funds = balances(html);
      assert.ok(funds.player.includes('我方资金'));
      assert.ok(funds.player.includes(`<b>${state.credits.toLocaleString('zh-CN')}</b>`));
      assert.ok(funds.npc.includes('对方资金'));
      assert.ok(funds.npc.includes(`<b>${getNpcRecord(state, npc.id).credits.toLocaleString('zh-CN')}</b>`));
      assert.ok(funds.npc.includes(`距补货 ${npc.refreshInSteps} 周`));
      assert.ok(!html.slice(0, html.indexOf('<div class="trade-layout">')).includes('对方资金'), 'the partner header no longer owns the wallet');
    }
    const docking = renderCommercialPage({ state, ui: { ...ui, page: 'commercial' } });
    assert.ok(docking.includes('class="npc-wallet"'), 'nearby captains retain their docking wallet');
    assert.equal(docking.includes('class="docking-shop-ledger"'), kind === 'standard', 'only fixed storefronts have a shop ledger');
  }
});
