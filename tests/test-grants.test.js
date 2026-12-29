import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG } from '../src/catalog.js';
import { grantCatalogItem, grantTestCredits, isTestGrant, TEST_CREDITS } from '../src/test-grants.js';
import { getCargoItems, getCargoSize, validCargoLayout } from '../src/cargo.js';
import { resolveItem } from '../src/equipment.js';
import { MAX_MATERIAL_QUANTITY } from '../src/material-stacks.js';
import { rng } from '../src/random.js';
import { createGame } from '../src/voyage.js';
import { validateState } from '../src/save-state.js';

test('each cargo item in the test catalog grants an ordinary item in a free slot', () => {
  const state = createGame(12), random = rng('catalog');
  const before = structuredClone(state.items);
  for (const [type, def] of Object.entries(CATALOG)) {
    assert.equal(isTestGrant(type), !def.legacy);
    if (!isTestGrant(type) || def.hullPart) continue;
    const { ok, item } = grantCatalogItem(state, type, { random });
    assert.ok(ok, type);
    assert.equal(item.type, type);
    assert.equal(resolveItem(item).rarity, def.affixPool?.length ? 'orange' : def.rarity, type);
    assert.ok(validCargoLayout(getCargoItems(state), getCargoSize(state)), type);
    assert.equal(state.items.pop(), item);
  }
  assert.deepEqual(state.items, before);
});

test('all ship parts go directly to the fleet and preserve cargo space and item IDs', () => {
  const state = createGame(12), before = structuredClone(state);
  for (const key of Object.keys(state.fleet.parts)) {
    const type = 'hull_part_' + key;
    assert.ok(grantCatalogItem(state, type).ok);
    assert.ok(grantCatalogItem(state, type, {quantity:10}).ok);
    assert.equal(state.fleet.parts[key], before.fleet.parts[key] + 11);
  }
  assert.deepEqual(state.items, before.items);
  assert.equal(state.nextId, before.nextId);
  assert.ok(validateState(JSON.parse(JSON.stringify(state))));
  state.fleet.parts.arsenal = 1e12 - 1;
  assert.equal(grantCatalogItem(state, 'hull_part_arsenal', {quantity:10}).ok, false);
  assert.equal(state.fleet.parts.arsenal, 1e12 - 1);
});

test('chosen qualities, fixed rewards, goods and materials survive the ordinary save round trip', () => {
  const state = createGame(33), random = rng('rolls');
  const types = ['white', 'green', 'blue', 'purple', 'orange'];
  const weapons = types.map(rarity => grantCatalogItem(state, 'missile', { rarity, random }).item);
  const red = grantCatalogItem(state, 'beam_red').item;
  const goods = grantCatalogItem(state, 'ore_iron_nickel').item;
  const cores = grantCatalogItem(state, 'refit_core', { quantity: 10 }).item;
  assert.deepEqual(weapons.map(item => resolveItem(item).rarity), types);
  assert.equal(resolveItem(red).rarity, 'red');
  assert.equal(goods.affixes, undefined);
  assert.equal(cores.quantity, 10);
  const loaded = JSON.parse(JSON.stringify(state));
  assert.ok(validateState(loaded));
  assert.deepEqual(loaded.items, state.items);
});

test('invalid grants do not consume IDs or currency, change cargo or draw random values', () => {
  const state = createGame(31), before = structuredClone(state);
  for (const type of [null, ['beam'], 'constructor', '__proto__', 'missing', 'siegebeam', 'hull_part_unknown']) {
    assert.equal(grantCatalogItem(state, type).ok, false);
  }
  for (const [type, options] of [
    ['beam', { rarity:'red' }], ['beam', { rarity:'missing' }], ['beam', { quantity:10 }],
    ['refit_core', { quantity:-1 }], ['refit_core', { quantity:2 }],
  ]) assert.equal(grantCatalogItem(state, type, { ...options, random: assert.fail }).ok, false);
  assert.deepEqual(state, before);
  state.nextId = Number.MAX_SAFE_INTEGER;
  assert.equal(grantCatalogItem(state, 'beam', { random: assert.fail }).ok, false);
  assert.deepEqual(state.items, before.items);
});

test('material grants can merge in a full hold, but overflow and other grants fail atomically', () => {
  const state = createGame(24);
  const stack = grantCatalogItem(state, 'refit_singularity').item;
  const { width, height } = getCargoSize(state);
  const occupied = getCargoItems(state).reduce((sum, item) => sum + CATALOG[item.type].shape.length, 0);
  for (let n = occupied; n < width * height; n++) {
    assert.ok(grantCatalogItem(state, 'ai_basic', { rarity:'white' }).ok);
  }
  const nextId = state.nextId;
  assert.equal(grantCatalogItem(state, 'refit_singularity', { quantity:10 }).item, stack);
  assert.equal(stack.quantity, 11);
  assert.equal(state.nextId, nextId);
  stack.quantity = MAX_MATERIAL_QUANTITY;
  const full = structuredClone(state);
  for (const type of ['refit_singularity', 'ai_basic', 'beam_red']) {
    assert.equal(grantCatalogItem(state, type, { random: assert.fail }).ok, false);
    assert.deepEqual(state, full);
  }
  assert.ok(validateState(JSON.parse(JSON.stringify(state))));
});

test('credit grants respect the voyage save limit', () => {
  const state = createGame(4), before = state.credits;
  assert.equal(TEST_CREDITS, 100_000);
  assert.ok(grantTestCredits(state).ok);
  assert.equal(state.credits, before + TEST_CREDITS);
  state.credits = 1e12 - 5;
  assert.equal(grantTestCredits(state).income.credits, 5);
  assert.equal(grantTestCredits(state).ok, false);
  assert.equal(state.credits, 1e12);
  assert.ok(validateState(JSON.parse(JSON.stringify(state))));
});
