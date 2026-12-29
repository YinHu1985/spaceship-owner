import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG, createGame, validateState } from '../src/game.js';
import { getCommercialNpcs, getNpcRecord, npcStockKey } from '../src/npcs.js';
import { getShop, readShop, quoteTrade, getTradeView, transact } from '../src/commerce.js';
import { resolveItem } from '../src/equipment.js';

test('stock previews are pure even before the NPC inventory has been initialized', () => {
  const state = createGame(41), npc = getCommercialNpcs(state).find(n => n.kind === 'traveler');
  delete state.shops[npcStockKey(npc)];
  const before = JSON.stringify(state), stock = readShop(state, npc.id);
  const view = getTradeView(state, { npcId: npc.id });
  assert.ok(stock.length > 0);
  assert.deepEqual(view.shop, stock);
  assert.equal(view.npc.id, npc.id);
  assert.equal(view.quote.ok, true);
  assert.equal(JSON.stringify(state), before, 'opening stock and quote views cannot initialize saved inventory');
  assert.deepEqual(getShop(state, npc.id), stock, 'the explicit command commits exactly the previewed deterministic stock');
});

test('fresh station and adventurer offers use the full green and blue score bands and affix counts', () => {
  const state = createGame(41);
  state.shops = {};
  for (const record of Object.values(state.npcs.records)) record.level = 10;
  for (const kind of ['standard', 'traveler']) {
    const offers = getCommercialNpcs(state).filter(npc => npc.kind === kind && npc.stockRule !== 'commodity')
      .flatMap(npc => readShop(state, npc.id)).map(resolveItem).filter(item => !item.cargoOnly);
    const green = offers.filter(i => i.rarity === 'green'), blue = offers.filter(i => i.rarity === 'blue');
    assert.ok(green.some(i => i.affixScore > .50));
    assert.ok(blue.some(i => i.affixScore > 1));
    assert.ok(green.every(i => i.affixScore >= .25 && i.affixScore <= .75 && [1,2].includes(Object.keys(i.affixes).length)));
    assert.ok(blue.every(i => i.affixScore >= .80 && i.affixScore <= 1.5 && [2,3].includes(Object.keys(i.affixes).length)));
  }
});

test('an extraneous stock rule in a save cannot turn a traveler into a bulk supplier', () => {
  const state = createGame(41), npc = getCommercialNpcs(state).find(n => n.kind === 'traveler');
  const original = structuredClone(getShop(state, npc.id));
  assert.equal(original.filter(item => !CATALOG[item.type].cargoOnly).length, 8);
  delete state.shops[npcStockKey(npc)];
  getNpcRecord(state, npc.id).stockRule = 'commodity';
  assert.ok(validateState(state));
  assert.deepEqual(getShop(state, npc.id), original);
});

test('prices, normalization and cargo repair in a preview never mutate saved inventory or nested customization', () => {
  const state = createGame(18), npc = getCommercialNpcs(state)[0], stock = getShop(state, npc.id);
  const offer = stock.find(item => item.type === 'beam');
  offer.enhancements = { power: 2 };
  offer.cargoX = null;
  offer.price = 1;
  delete offer.statBonuses;
  stock.push({ id: 'invalid-stock', type: 'siegebeam', x: null, y: null, rotation: 0, price: 0 });
  const before = JSON.stringify(state), view = getTradeView(state, { npcId: npc.id });
  const projected = view.shop.find(item => item.id === offer.id);
  assert.ok(Number.isInteger(projected.cargoX));
  assert.ok(projected.price > 1);
  assert.equal(view.shop.some(item => item.id === 'invalid-stock'), false);
  assert.deepEqual(projected.statBonuses, {});
  projected.enhancements.power = 5;
  assert.equal(offer.enhancements.power, 2);
  assert.equal(JSON.stringify(state), before);
  assert.equal(quoteTrade(state, { npcId: npc.id, buyIds: ['missing'] }).ok, false);
  assert.equal(transact(state, { npcId: npc.id, buyIds: ['missing'] }).ok, false);
  assert.equal(JSON.stringify(state), before, 'failed quotes and trades cannot silently repair or prune stock');
});

test('an unaffordable first trade leaves missing inventory, metadata, money and IDs unchanged', () => {
  const state = createGame(4), npc = getCommercialNpcs(state)[0];
  delete state.shops[npcStockKey(npc)];
  state.credits = 0;
  state.shopCatalogVersion = 0;
  const offer = readShop(state, npc.id)[0], before = JSON.stringify(state);
  assert.equal(quoteTrade(state, { npcId: npc.id, buyIds: [offer.id] }).ok, false);
  const result = transact(state, { npcId: npc.id, buyIds: [offer.id] });
  assert.equal(result.ok, false);
  assert.match(result.message, /信用点不足/);
  assert.equal(JSON.stringify(state), before);
});

test('a successful first trade commits the previewed stock once and conserves both balances', () => {
  const state = createGame(8), npc = getCommercialNpcs(state)[0];
  delete state.shops[npcStockKey(npc)];
  const view = getTradeView(state, { npcId: npc.id }), offer = view.shop.find(item => item.type === 'beam');
  const totalCredits = state.credits + getNpcRecord(state, npc.id).credits, nextId = state.nextId;
  const result = transact(state, { npcId: npc.id, buyIds: [offer.id] });
  assert.equal(result.ok, true);
  assert.equal(result.buyTotal, offer.price);
  assert.equal(result.bought.length, 1);
  assert.equal(state.nextId, nextId + 1);
  assert.equal(result.bought[0].type, offer.type);
  assert.equal(state.credits + getNpcRecord(state, npc.id).credits, totalCredits);
  assert.deepEqual(getShop(state, npc.id), view.shop.filter(item => item.id !== offer.id));
});

test('multi-item purchases refuse exhausted instance IDs before committing even the NPC stock', () => {
  const state = createGame(5), npc = getCommercialNpcs(state)[0];
  state.credits = 100000;
  state.nextId = Number.MAX_SAFE_INTEGER - 1;
  delete state.shops[npcStockKey(npc)];
  const offers = readShop(state, npc.id).filter(item => ['beam', 'cannon'].includes(item.type));
  assert.equal(offers.length, 2);
  const before = JSON.stringify(state), result = transact(state, { npcId: npc.id, buyIds: offers.map(item => item.id) });
  assert.equal(result.ok, false);
  assert.match(result.message, /物品实例/);
  assert.equal(JSON.stringify(state), before);
});

test('buying, selling, save validation and buying back retain affixes and price without sharing references', () => {
  const state = createGame(7);
  state.credits = 100000;
  const base = getShop(state).find(item => item.type === 'beam');
  const affixes = structuredClone(base.affixes);
  assert.ok(Object.keys(affixes).length);
  const bought = transact(state,{buyIds:[base.id]}).bought[0];
  assert.deepEqual(bought.affixes,affixes);
  assert.notStrictEqual(bought.affixes,base.affixes);
  // A high-quality player sale is eligible for buyback even in a low-level shop.
  bought.affixes = {power:1,rate:.9,efficiency:.45};
  const price = resolveItem(bought).price;
  const sale = transact(state,{sellIds:[bought.id]});
  assert.ok(sale.ok);
  assert.equal(sale.sellTotal,Math.floor(price*.6));
  const resale = getShop(state).find(item => item.id === bought.id);
  assert.notStrictEqual(resale.affixes,bought.affixes);
  assert.deepEqual(resale.affixes,bought.affixes);
  assert.equal(resolveItem(resale).rarity,'orange');
  const loaded = JSON.parse(JSON.stringify(state));
  assert.ok(validateState(loaded));
  const purchase = transact(loaded,{buyIds:[resale.id]});
  assert.equal(purchase.buyTotal,price);
  assert.deepEqual(purchase.bought[0].affixes,bought.affixes);
  assert.notEqual(purchase.bought[0].id,bought.id);
});
