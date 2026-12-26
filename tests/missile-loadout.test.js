import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG, createGame, computeStats, resolveItem, setItemMode, placeItem, toCargo, canPlace, hullDimensions } from '../src/domain.js';
import { makeItemInstance } from '../src/item-instances.js';
import { previewLoadout } from '../src/loadout-preview.js';
import { effectiveVolleyDamage } from '../src/combat-damage.js';

const tiers = [
  { type: 'missile_salvo_green', count: 3, damageScale: .45, energyScale: 1.2 },
  { type: 'missile_salvo_blue', count: 4, damageScale: .38, energyScale: 1.3 },
  { type: 'missile_salvo_purple', count: 5, damageScale: .33, energyScale: 1.4 },
];
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < .0003, `${actual} versus ${expected}`);
const item = (id, type, x, y, source = {}) => makeItemInstance(type, { id, x, y, source,
  ...(x === null ? { cargoX: 0, cargoY: 0 } : {}),
});
function game(items) {
  const state = createGame(739);
  state.ship.upgrades.grid=3;
  state.ship.gridHeight=hullDimensions(state.ship.hullType,3).main.height;
  state.items = items;
  state.pendingLoot = [];
  for (const module of items.filter(module => module.x !== null)) {
    assert.equal(canPlace(state, module, module.x, module.y, module.rotation), true, `${module.id} has a valid fixture footprint`);
  }
  return state;
}
const weapon = (stats, id = 'launcher') => stats.weapons.find(entry => entry.id === id);

test('each salvo tier changes one ordinary launcher into a round of independently damaging missiles', () => {
  for (const tier of tiers) {
    const launcher = item('launcher', 'missile', 2, 2);
    const modifier = item('modifier', tier.type, 4, 2);
    const state = game([launcher, modifier]), before = structuredClone(state);
    const definition = resolveItem(launcher), stats = computeStats(state), profile = weapon(stats);
    assert.equal(definition.stats.missile, 60);
    assert.equal(definition.weapon.interval, 1.2);
    assert.equal(definition.weapon.energyCost, 4);
    assert.equal(profile.projectileCount, tier.count);
    assert.deepEqual(profile.modifierFamilies, ['missile_salvo']);
    close(profile.damage, 60 * tier.damageScale);
    close(profile.interval, 1.2 * 1.15);
    close(profile.energyCost, 4 * tier.energyScale);
    close(stats.missile, profile.damage * tier.count);
    close(stats.fireEnergyPerSecond, profile.energyCost / profile.interval);
    assert.equal(stats.weaponCount, 1, 'additional projectiles are not additional installed weapons');
    assert.deepEqual(state, before, 'aggregation cannot customize or move either physical instance');
    assert.equal(CATALOG.missile.stats.missile, 60, 'adjacency never mutates the base template');
    assert.equal(resolveItem(launcher).weapon.projectileCount, undefined, 'the salvo is derived from installation, not stored on the weapon');
  }
});

test('a disabled, cargo-held, diagonal, or separated salvo module never affects a launcher', () => {
  const configurations = [
    { x: 4, y: 2, mode: 'off' },
    { x: null, y: null, mode: 'on' },
    { x: 4, y: 4, mode: 'on' },
    { x: 5, y: 2, mode: 'on' },
  ];
  const launcher = item('launcher', 'missile', 2, 2);
  const baseline = computeStats(game([launcher]));
  for (const configuration of configurations) {
    const modifier = item('modifier', tiers[0].type, configuration.x, configuration.y, { mode: configuration.mode });
    const stats = computeStats(game([launcher, modifier]));
    assert.deepEqual(weapon(stats), weapon(baseline), JSON.stringify(configuration));
    close(stats.missile, baseline.missile);
    close(stats.fireEnergyPerSecond, baseline.fireEnergyPerSecond);
  }
});

test('adjacent salvo modules affect ordinary missiles at every rarity but leave drone profiles intact', () => {
  for (const [type, definition] of Object.entries(CATALOG).filter(([, definition]) => definition.family === 'missile')) {
    const launcher = item('launcher', type, 2, 2);
    const stats = computeStats(game([launcher, item('modifier', tiers[0].type, 4, 2)]));
    assert.equal(weapon(stats).projectileCount, 3, definition.name);
    close(weapon(stats).damage, resolveItem(launcher).stats.missile * .45);
  }
  const drone = item('drone', 'drone', 2, 2);
  const baseline = computeStats(game([drone]));
  const stats = computeStats(game([drone, item('modifier', tiers[2].type, 5, 2)]));
  assert.deepEqual(weapon(stats, 'drone'), weapon(baseline, 'drone'));
  close(stats.missile, baseline.missile);
  close(stats.fireEnergyPerSecond, baseline.fireEnergyPerSecond);
});

test('only the highest active adjacent salvo tier applies, including duplicate modules and fallback on shutdown', () => {
  const state = game([
    item('launcher', 'missile', 2, 2),
    item('green-a', tiers[0].type, 4, 2), item('green-b', tiers[0].type, 3, 4),
    item('blue', tiers[1].type, 3, 0), item('purple', tiers[2].type, 1, 2),
  ]);
  for (const [disabled, expected] of [[null, tiers[2]], ['purple', tiers[1]], ['blue', tiers[0]], ['green-a', tiers[0]]]) {
    if (disabled) assert.equal(setItemMode(state, disabled, 'off').ok, true);
    const profile = weapon(computeStats(state));
    assert.equal(profile.projectileCount, expected.count);
    close(profile.damage, 60 * expected.damageScale);
    close(profile.energyCost, 4 * expected.energyScale);
    close(profile.interval, 1.2 * 1.15);
  }
  assert.equal(setItemMode(state, 'green-b', 'off').ok, true);
  const profile = weapon(computeStats(state));
  assert.equal(profile.projectileCount, undefined);
  assert.equal(profile.damage, 60);
  assert.equal(profile.interval, 1.2);
  assert.equal(profile.energyCost, 4);
});

test('salvo modifiers compose with instance refits, adjacent guidance and global AI without affecting siblings', () => {
  const launcher = item('launcher', 'missile_blue', 2, 2, {
    upgradeLevel: 2, statBonuses: { missile: 3 }, enhancements: { power: 2, cooldown: 1, efficiency: 2 },
  });
  const sibling = item('sibling', 'missile_blue', null, null);
  const state = game([launcher, sibling, item('modifier', tiers[1].type, 4, 2),
    item('scanner', 'scanner', 2, 1), item('ai', 'ai_basic', 0, 3)]);
  const before = structuredClone(state), base = resolveItem(launcher), stats = computeStats(state), profile = weapon(stats);
  close(profile.damage, base.stats.missile * 1.2 * .38 * 1.08);
  close(profile.interval, base.weapon.interval * 1.15);
  close(profile.energyCost, base.weapon.energyCost * 1.3);
  close(stats.missile, profile.damage * 4);
  close(stats.fireEnergyPerSecond, profile.energyCost / profile.interval);
  assert.deepEqual(state, before);
  assert.equal(resolveItem(sibling).stats.missile, CATALOG.missile_blue.stats.missile);
  assert.equal(resolveItem(sibling).weapon.projectileCount, undefined);
});

test('firepower sums complete active rounds while auto energy sums one cost per round', () => {
  const state = game([
    item('auto', 'missile', 1, 1), item('auto-modifier', tiers[0].type, 3, 1),
    item('manual', 'missile', 4, 4, { mode: 'manual' }), item('manual-modifier', tiers[1].type, 6, 4),
    item('off', 'missile', 5, 1, { mode: 'off' }), item('drone', 'drone', 1, 4),
  ]);
  const stats = computeStats(state), automatic = weapon(stats, 'auto'), manual = weapon(stats, 'manual'), drone = weapon(stats, 'drone');
  close(stats.missile, automatic.damage * 3 + manual.damage * 4);
  close(stats.beam, drone.damage);
  close(stats.fireEnergyPerSecond, automatic.energyCost / automatic.interval + drone.energyCost / drone.interval);
  assert.equal(stats.installedWeaponCount, 4);
  assert.equal(stats.weaponCount, 3);
  assert.equal(stats.autoWeaponCount, 2);
  assert.equal(stats.manualWeaponCount, 1);
});

test('combat mode changes recompute the salvo without moving items or turning manual rounds into continuous draw', () => {
  const state = game([item('launcher', 'missile', 2, 2), item('modifier', tiers[0].type, 4, 2)]);
  state.encounter = { danger: 1 };
  const before = state.items.map(({ mode, ...physical }) => structuredClone(physical));
  const initial = computeStats(state);
  assert.equal(setItemMode(state, 'launcher', 'manual').ok, true);
  const manual = computeStats(state);
  close(manual.missile, initial.missile);
  assert.equal(weapon(manual).projectileCount, 3);
  assert.equal(manual.fireEnergyPerSecond, 0);
  assert.equal(setItemMode(state, 'launcher', 'off').ok, true);
  assert.equal(computeStats(state).missile, 0);
  assert.equal(setItemMode(state, 'launcher', 'auto').ok, true);
  assert.equal(setItemMode(state, 'modifier', 'off').ok, true);
  assert.equal(weapon(computeStats(state)).projectileCount, undefined);
  assert.equal(setItemMode(state, 'modifier', 'on').ok, true);
  assert.deepEqual(computeStats(state), initial);
  assert.deepEqual(state.items.map(({ mode, ...physical }) => physical), before);
});

test('placement and removal previews show full salvo changes without modifying the save', () => {
  const modifier = item('modifier', tiers[0].type, null, null);
  const state = game([item('launcher', 'missile', 2, 2), modifier]);
  const original = structuredClone(state);
  const separated = previewLoadout(state, modifier.id, { x: 5, y: 2 });
  assert.equal(separated.ok, true);
  assert.equal(weapon(separated.after).projectileCount, undefined);
  const placement = previewLoadout(state, modifier.id, { x: 4, y: 2 });
  assert.equal(placement.ok, true);
  assert.equal(weapon(placement.before).projectileCount, undefined);
  assert.equal(weapon(placement.after).projectileCount, 3);
  close(placement.after.missile, 81);
  close(placement.after.fireEnergyPerSecond, 4.8 / 1.38);
  assert.deepEqual(state, original);
  assert.equal(placeItem(state, modifier.id, 4, 2).ok, true);
  assert.deepEqual(computeStats(state), placement.after);
  const installed = structuredClone(state), removal = previewLoadout(state, modifier.id, { remove: true });
  assert.equal(removal.ok, true);
  assert.equal(weapon(removal.after).projectileCount, undefined);
  close(removal.after.missile, 60);
  assert.deepEqual(state, installed);
  assert.equal(toCargo(state, modifier.id).ok, true);
  assert.deepEqual(computeStats(state), removal.after);
});

test('volley estimates apply fixed reduction to each missile, with omitted counts remaining one impact', () => {
  const target = { hull: 200, shield: 0, antiAirReduction: 5 };
  const salvo = { attackType: 'missile', damage: 10, projectileCount: 3 };
  assert.equal(effectiveVolleyDamage([salvo], target), 15);
  assert.equal(effectiveVolleyDamage([salvo, { attackType: 'missile', damage: 20 }], target), 30);
  assert.equal(effectiveVolleyDamage([{ ...salvo, damage: 4, projectileCount: 5 }], target), 0);
  assert.deepEqual(target, { hull: 200, shield: 0, antiAirReduction: 5 });
});
