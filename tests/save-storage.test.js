import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/voyage.js';
import { setDocked } from '../src/location-access.js';
import { validateState } from '../src/save-state.js';
import { SAVE_KEY, createSaveRepository, saveGame, loadGame } from '../src/platform/save-storage.js';

function memoryStorage() {
  const values = new Map();
  return {
    values,
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
  };
}

test('an injected memory store round-trips a customized campaign without browser globals', () => {
  const storage = memoryStorage(), repository = createSaveRepository(storage), state = createGame(42);
  const cannon = state.items.find(item => item.type === 'cannon');
  cannon.enhancements = {power: 2, cooldown: 1, efficiency: 1};
  cannon.statBonuses = {kinetic: 3};
  const before = JSON.stringify(state);
  assert.equal(repository.save(state), true);
  assert.equal(JSON.stringify(state), before, 'saving does not normalize or mutate the live campaign');
  assert.equal(storage.values.get(SAVE_KEY), before);
  const expected = JSON.parse(before);assert.equal(validateState(expected), true);
  const restored = repository.load();
  assert.deepEqual(restored, expected);
  assert.notStrictEqual(restored.items, state.items);
  assert.strictEqual(restored.sectorMaps[restored.sector], restored.map, 'the current sector reference is restored');
  restored.items.find(item => item.id === cannon.id).enhancements.power = 4;
  assert.equal(cannon.enhancements.power, 2);
  assert.equal(repository.load().items.find(item => item.id === cannon.id).enhancements.power, 2);
});

test('saved departure is distinct from docking at the same node, with safe legacy defaults',()=>{
  const state=createGame(42), repository=createSaveRepository(memoryStorage());
  assert.equal(state.docked,true);
  assert.equal(setDocked(state,false).ok,true);
  repository.save(state);
  assert.equal(repository.load().docked,false);
  delete state.docked;
  repository.save(state);
  assert.equal(repository.load().docked,true);
  state.map.currentId='n1';
  repository.save(state);
  assert.equal(repository.load().docked,false);
  assert.equal(setDocked(state,true).ok,false);
  state.docked=true;
  repository.save(state);
  assert.equal(repository.load().docked,false);
});

test('hosts can isolate multiple save slots using the same storage port', () => {
  const storage = memoryStorage(), first = createSaveRepository(storage, {key:'slot-a'}), second = createSaveRepository(storage, {key:'slot-b'});
  assert.equal(first.save(createGame(31)), true);
  assert.equal(second.load(), null);
  assert.equal(second.save(createGame(99)), true);
  assert.notEqual(first.load().seed, second.load().seed);
  assert.equal(storage.values.has(SAVE_KEY), false);
});

test('invalid serialized saves and missing records return null without throwing', () => {
  const storage = memoryStorage(), repository = createSaveRepository(storage);
  assert.equal(repository.load(), null);
  assert.deepEqual(repository.loadWithStatus(), {state:null, status:'empty'});
  for(const raw of ['', '{broken', 'null', '[]', '42', '{"version":1}', '{"version":999}']) {
    storage.setItem(SAVE_KEY, raw);
    assert.equal(repository.load(), null, raw);
    assert.deepEqual(repository.loadWithStatus(), {state:null, status:'invalid'});
    assert.equal(storage.getItem(SAVE_KEY), raw);
  }
  repository.save(createGame(13));
  assert.deepEqual(repository.loadWithStatus(), {state:repository.load(), status:'loaded'});
  const invalid = createGame(7);invalid.items[0].enhancements = {power: 6};
  storage.setItem(SAVE_KEY, JSON.stringify(invalid));assert.equal(repository.load(), null);
});

test('storage failures and unserializable state remain false/null at the host boundary', () => {
  const unavailable = createSaveRepository(null);
  assert.equal(unavailable.save(createGame(4)), false);assert.equal(unavailable.load(), null);
  const denied = createSaveRepository({getItem(){throw new Error('denied');},setItem(){throw new Error('quota');}});
  assert.equal(denied.save(createGame(4)), false);assert.equal(denied.load(), null);
  assert.deepEqual(denied.loadWithStatus(), {state:null, status:'unavailable'});
  const storage = memoryStorage(), repository = createSaveRepository(storage), cyclic = {};
  cyclic.self = cyclic;
  assert.equal(repository.save(cyclic), false);assert.equal(storage.values.size, 0);
});

test('the pure validator preserves optional normalization and rejects broken required data', () => {
  const state = createGame(56);state.log = [null];state.shops.bad = [null];
  delete state.items[0].enhancements;
  const expectedOwned = state.items.map(item => item.id);
  assert.equal(validateState(state), true);assert.deepEqual(state.log, []);
  assert.equal(Object.hasOwn(state.shops, 'bad'), false);
  assert.deepEqual(state.items.map(item => item.id), expectedOwned);
  assert.deepEqual(state.items[0].enhancements, {});
  for (const broken of [null, {}, {...state, nextId:NaN}, {...state, items:[null]}]) {
    assert.equal(validateState(broken), false);
  }
});

test('the browser compatibility adapter safely handles a denied localStorage getter', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {configurable:true,get(){throw new Error('storage blocked');}});
  try {
    assert.equal(saveGame(createGame(1)), false);assert.equal(loadGame(), null);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  }
});
