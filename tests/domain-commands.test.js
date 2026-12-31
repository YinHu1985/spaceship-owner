import { worldSteps } from '../src/world-clock.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { investigate } from '../src/investigation.js';
import * as Voyage from '../src/voyage.js';
import * as Inventory from '../src/inventory.js';
import * as Shipyard from '../src/shipyard.js';
import { getShipOffer, buyShip } from '../src/fleet.js';
import { createOwnedItem } from '../src/item-instances.js';
import { getCargoItems } from '../src/cargo.js';
import { computeStats } from '../src/ship-stats.js';
import { validateState } from '../src/save-state.js';

test('headless domain commands replay identically after a JSON checkpoint', () => {
  const original = Voyage.createGame(74);
  assert.equal(Shipyard.upgrade(original, 'hull').ok, true);
  const cannon = original.items.find(item => item.type === 'cannon');
  assert.equal(Inventory.bindWeapon(original, 'e', cannon.id).ok, true);
  assert.equal(Voyage.moveTo(original, 'n1').ok, true);
  for (const item of [...original.pendingLoot]) assert.equal(Inventory.collectLoot(original, item.id).ok, true);
  const restored = JSON.parse(JSON.stringify(original));
  assert.equal(validateState(restored), true);
  assert.deepEqual(restored, original);

  const results = [];
  for (const state of [original, restored]) {
    const events = [];
    events.push(Inventory.setItemMode(state, cannon.id, 'auto'));
    for (let i = 0; i < 13; i++) {
      events.push(Voyage.moveTo(state, state.map.currentId === 'n0' ? 'n1' : 'n0'));
      for (const item of [...state.pendingLoot]) events.push(Inventory.collectLoot(state, item.id));
    }
    events.push(Voyage.moveTo(state, 'n2'));
    assert.ok(state.encounter);
    events.push(Voyage.completeBattle(state, { victory: true, hull: 95, kills: 20, bosses: 1, recoveredDrops: ['cannon'] }));
    assert.ok(state.pendingLoot.length >= 2);
    for (const item of [...state.pendingLoot]) events.push(Inventory.collectLoot(state, item.id));
    assert.ok(events.every(event => event.ok));
    assert.equal(validateState(state), true);
    results.push(events);
  }
  assert.deepEqual(results[1], results[0]);
  assert.deepEqual(restored, original);
  assert.equal(worldSteps(original), 15, 'all 15 successful hops advance the world by one week each');
  assert.equal(original.ship.upgrades.hull, 1);
  assert.equal(computeStats(original).maxHull, 155);
});

test('shared pending-income queue blocks departure and ship purchases until physical collection', () => {
  const state = Voyage.createGame(9), material = createOwnedItem(state, 'refit_conductor');
  state.fleet.parts.guardian=3;state.credits=10000;state.scrap=100;
  material.cargoX = 4; material.cargoY = 2;
  assert.equal(Inventory.queueLoot(state, material), material);
  assert.equal(Inventory.hasPendingLoot(state), true);
  assert.equal(material.cargoX, null);
  assert.equal(material.cargoY, null);
  const waiting = JSON.stringify(state);
  assert.equal(Voyage.moveTo(state, 'n1').ok, false);
  assert.equal(buyShip(state, 'guardian').ok, false);
  assert.equal(JSON.stringify(state), waiting);

  assert.equal(Inventory.collectLoot(state, material.id,{destination:'cargo'}).ok, true);
  assert.equal(Inventory.hasPendingLoot(state), false);
  assert.ok(getCargoItems(state).some(item => item.id === material.id));
  assert.ok(Number.isInteger(material.cargoX) && Number.isInteger(material.cargoY));
  const previewBefore = JSON.stringify(state), preview = getShipOffer(state, 'guardian');
  assert.equal(preview.ok, true);
  assert.equal(JSON.stringify(state), previewBefore);
  const cargo=structuredClone(getCargoItems(state));
  assert.equal(buyShip(state, 'guardian').ok, true);
  assert.deepEqual(getCargoItems(state),cargo);
  assert.equal(validateState(state), true);
});

test('exhausted IDs only block item-bearing investigations, never transit', () => {
  let checkedLoot = false, checkedEmpty = false;
  for (let seed = 1; seed <= 30 && (!checkedLoot || !checkedEmpty); seed++) {
    const preview = Voyage.createGame(seed);
    assert.equal(Voyage.moveTo(preview, 'n1').ok, true);
    if(investigate(preview).event)continue;
    const state = Voyage.createGame(seed);
    state.nextId = Number.MAX_SAFE_INTEGER;
    assert.equal(validateState(state), true, 'ID exhaustion is possible in a valid imported state');
    assert.equal(Voyage.moveTo(state, 'n1').ok,true);
    const before = JSON.stringify(state), result = investigate(state);
    if (preview.pendingLoot.length) {
      assert.equal(result.ok, false);
      assert.match(result.message, /物品实例/);
      assert.equal(JSON.stringify(state), before);
      checkedLoot = true;
    } else {
      assert.equal(result.ok, true);
      assert.equal(state.map.currentId, 'n1');
      assert.equal(worldSteps(state), 1);
      assert.equal(state.nextId, Number.MAX_SAFE_INTEGER);
      checkedEmpty = true;
    }
  }
  assert.ok(checkedLoot && checkedEmpty);
});

test('victory reserves every recovered item ID before clearing the encounter or paying rewards', () => {
  const result = { victory: true, hull: 90, kills: 10, bosses: 1, recoveredDrops: ['cannon', 'beam'] };
  for (const finalBattle of [false, true]) {
    const requiredIds = finalBattle ? 4 : 3;
    for (const remainingIds of [0, requiredIds - 1, requiredIds]) {
      const state = Voyage.createGame(1, finalBattle ? { mode: 'single', sectorCount: 1, sectorSize: 50 } : undefined);
      const target = finalBattle ? state.map.nodes.find(node => node.finalBoss) : state.map.nodes.find(node => node.id === 'n2');
      if (finalBattle) state.map.currentId = state.map.edges.find(edge => edge.includes(target.id)).find(id => id !== target.id);
      assert.equal(Voyage.moveTo(state, target.id).ok, true);
      assert.ok(state.encounter);
      state.nextId = Number.MAX_SAFE_INTEGER - remainingIds;
      assert.equal(validateState(state), true);
      const before = JSON.stringify(state), settled = Voyage.completeBattle(state, result);
      if (remainingIds < requiredIds) {
        assert.equal(settled.ok, false);
        assert.match(settled.message, /战利品实例/);
        assert.equal(JSON.stringify(state), before);
      } else {
        assert.equal(settled.ok, true);
        assert.equal(settled.loot.length, requiredIds);
        assert.equal(state.encounter, null);
        assert.equal(state.nextId, Number.MAX_SAFE_INTEGER);
        assert.equal(state.campaign.finalBossDefeated, finalBattle);
        assert.equal(validateState(state), true);
      }
    }
  }
});
