import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CATALOG, STATION_TYPES, createGame, getCargoItems, getStationSpecialties,
  getShop, readShop, transact, validateState,
} from '../src/domain.js';
import { COMMODITIES } from '../src/commodity-data.js';
import { SHOP_CARGO, validCargoLayout } from '../src/cargo.js';
import { getCommercialNpcs, getNpcRecord, npcStockKey } from '../src/npcs.js';

test('local batches and a single import line fit the shop across all ten supplier levels', () => {
  const state = createGame(42, { sectorSize:50 });
  for (const [industry, profile] of Object.entries(STATION_TYPES)) {
    state.map.currentId = state.map.nodes.find(n => n.stationType === industry).id;
    const npc = getCommercialNpcs(state).find(n => n.stockRule === 'commodity');
    const record = getNpcRecord(state, npc.id);
    delete state.shops[npcStockKey(npc)];
    for (let level = 1; level <= 10; level++) {
      record.level = level;
      const stock = readShop(state, npc.id);
      assert.ok(validCargoLayout(stock, SHOP_CARGO));
      assert.deepEqual(stock, readShop(state, npc.id), 'preview must not reroll a lot');
      const counts = new Map();
      for (const item of stock) counts.set(item.type, (counts.get(item.type) || 0) + 1);
      const groups = stock.filter((item, i) => item.type !== stock[i - 1]?.type);
      assert.equal(groups.length, counts.size, 'crates of the same type stay in one batch');
      for (const type of profile.specialties) {
        const [low, high] = COMMODITIES[type].supply;
        const mean = low + (high - low) * (level - 1) / 9;
        assert.ok(counts.get(type) > 0 && Math.abs(counts.get(type) - mean) < 1, type);
        counts.delete(type);
      }
      assert.equal(counts.size, 1);
      const [[imported, count]] = counts;
      assert.equal(count, Math.min(4, Math.floor(SHOP_CARGO.width / CATALOG[imported].shape.length)));
    }
  }
});

test('an oversized order fails atomically and a smaller batch fills the shared cargo hold exactly', () => {
  const state = createGame(42, { sectorSize:50 });
  state.map.currentId = state.map.nodes.find(n => n.stationType === 'energy').id;
  state.credits = 500000;
  // A high-level energy supplier offers 68 cells of local goods, four more
  // than a completely empty fleet hold can take.
  const merchant=getCommercialNpcs(state).find(n=>n.stockRule==='commodity');
  getNpcRecord(state,merchant.id).level=10;
  delete state.shops[npcStockKey(merchant)];
  const local = getStationSpecialties(state);
  const stock = getShop(state, 'commodity');
  const order = stock.filter(item => local.includes(item.type));
  const helium = order.filter(i => i.type === 'helium3');
  assert.equal(helium.length,9);
  assert.equal(order.filter(item => item.type === 'antimatter_catalyst').length,3);
  const cells=items=>items.reduce((n,i)=>n+CATALOG[i.type].shape.length,0);
  assert.equal(cells(order),68);
  const before = structuredClone(state);
  const trade = items => transact(state, {
    npcId:'commodity', buyIds:items.map(i => i.id), sellIds:getCargoItems(state).map(i => i.id),
  });
  const overflow = trade(order);
  assert.equal(overflow.ok, false);
  assert.match(overflow.message, /我方货仓/);
  assert.deepEqual(state, before);
  const batch = order.filter(i=>i!==helium[0]);
  const result = trade(batch);
  assert.equal(result.ok, true, result.message);
  assert.equal(result.bought.length, batch.length);
  assert.equal(result.buyTotal, batch.reduce((sum, item) => sum + item.price, 0));
  assert.equal(cells(getCargoItems(state)),64);
  assert.equal(getShop(state, 'commodity').filter(i=>local.includes(i.type)).length,1);
  assert.ok(validateState(state));
});
