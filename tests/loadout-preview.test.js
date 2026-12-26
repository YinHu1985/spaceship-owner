import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, computeStats, placeItem, toCargo, CATALOG } from '../src/game.js';
import { previewLoadout, suggestedPlacement } from '../src/loadout-preview.js';

test('placement preview includes actual adjacency and exactly matches the resulting layout without mutating the save', () => {
  const state = createGame(16);
  const armor = state.items.find(item => item.type === 'armor');
  const placement = suggestedPlacement(state, armor.id, 1);
  assert.ok(placement);
  const before = JSON.stringify(state);
  const preview = previewLoadout(state, armor.id, placement);
  assert.equal(preview.ok, true);
  assert.equal(JSON.stringify(state), before);
  assert.ok(preview.after.maxHull > preview.before.maxHull);
  assert.ok(preview.after.kinetic > preview.before.kinetic,'the rotated plate touches the cannon');
  assert.equal(placeItem(state, armor.id, placement.x, placement.y, placement.rotation).ok, true);
  assert.deepEqual(preview.after, computeStats(state));
  const removal = previewLoadout(state, armor.id, { remove: true });
  assert.equal(toCargo(state, armor.id).ok, true);
  assert.deepEqual(removal.after, computeStats(state));
});

test('mixed-quality shield preview shows more capacity but less fixed reduction', () => {
  const state = createGame(17);
  state.items = [
    { id: 'shield-good', type: 'shield_purple', x: 1, y: 1, rotation: 0, upgradeLevel: 0, statBonuses: {} },
    { id: 'shield-low', type: 'shield', x: null, y: null, rotation: 0, upgradeLevel: 0, statBonuses: {} },
  ];
  const preview = previewLoadout(state, 'shield-low', { x: 4, y: 3 });
  assert.equal(preview.ok, true);
  assert.ok(preview.after.shield > preview.before.shield);
  assert.ok(preview.after.shieldReduction < preview.before.shieldReduction);
  const good = CATALOG.shield_purple.stats, low = CATALOG.shield.stats;
  const expected = (good.shield * good.shieldReduction + low.shield * low.shieldReduction) / (good.shield + low.shield);
  assert.ok(Math.abs(preview.after.shieldReduction - expected) < .011);
});

test('invalid overlap and cargo-only goods never produce a valid equipment preview', () => {
  const state = createGame(18);
  const armor = state.items.find(item => item.type === 'armor');
  const occupied = state.items.find(item => item.x !== null);
  assert.equal(previewLoadout(state, armor.id, { x: occupied.x, y: occupied.y }).ok, false);
  state.items.push({ id: 'cargo-ore', type: 'ore_titanium', x: null, y: null, rotation: 0 });
  assert.equal(previewLoadout(state, 'cargo-ore', { x: 3, y: 5 }).ok, false);
  assert.equal(suggestedPlacement(state, 'cargo-ore'), null);
});
