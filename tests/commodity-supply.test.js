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

test('a freight hold can take the energy station’s full local shipment where a balanced hold cannot', () => {
  for (const configuration of ['balanced', 'freight']) {
    const state = createGame(42, { sectorSize:50 }, { configuration });
    state.map.currentId = state.map.nodes.find(n => n.stationType === 'energy').id;
    state.credits = 500000;
    const local = getStationSpecialties(state);
    const stock = getShop(state, 'commodity');
    const order = stock.filter(item => local.includes(item.type));
    assert.ok(order.filter(item => item.type === 'helium3').length >= 6);
    assert.equal(order.filter(item => item.type === 'antimatter_catalyst').length, 1);
    const before = structuredClone(state);
    const result = transact(state, {
      npcId:'commodity', buyIds:order.map(i => i.id), sellIds:getCargoItems(state).map(i => i.id),
    });
    if (configuration === 'balanced') {
      assert.equal(result.ok, false);
      assert.match(result.message, /我方货仓/);
      assert.deepEqual(state, before);
    } else {
      assert.equal(result.ok, true, result.message);
      assert.equal(result.bought.length, order.length);
      assert.equal(result.buyTotal, order.reduce((sum, item) => sum + item.price, 0));
      assert.ok(getShop(state, 'commodity').every(item => !local.includes(item.type)));
      assert.ok(validateState(state));
    }
  }
});
