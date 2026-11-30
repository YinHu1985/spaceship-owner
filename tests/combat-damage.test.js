import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveHit, effectiveVolleyDamage } from '../src/combat-damage.js';

test('simultaneous 20 + 10 + 10 impacts each pay reduction 5, dealing 25 instead of 35', () => {
  const initial = Object.freeze({ hull: 100, shield: 0, armorReduction: 5, hitAt: 10 });
  let target = initial;
  const damage = [];
  for (const amount of [20, 10, 10]) {
    const hit = resolveHit(target, { type: 'kinetic', damage: amount });
    damage.push(hit.hullDamage);
    target = { ...target, hull: hit.hull, shield: hit.shield, hitAt: 10 };
  }
  assert.deepEqual(damage, [15, 5, 5]);
  assert.equal(target.hull, 75);
  assert.equal(initial.hull, 100, 'resolving damage must not mutate observations used by AI');
  assert.equal(effectiveVolleyDamage([20, 10, 10].map(amount => ({ attackType: 'kinetic', damage: amount })), initial), 25);
});

test('shield break carries remaining damage into hull once and removes beam reduction on the next hit', () => {
  const ship = { hull: 100, shield: 5, shieldReduction: 8, armorReduction: 2, antiAirReduction: 3 };
  const first = resolveHit(ship, { type: 'beam', damage: 20 });
  assert.deepEqual(first, { hull: 93, shield: 0, blocked: 8, shieldDamage: 5, hullDamage: 7, effectiveDamage: 12 });
  const second = resolveHit({ ...ship, hull: first.hull, shield: first.shield }, { type: 'beam', damage: 10 });
  assert.equal(second.hull, 83);
  assert.equal(second.blocked, 0);
  assert.equal(effectiveVolleyDamage([{ attackType: 'beam', damage: 20 }, { attackType: 'beam', damage: 10 }], ship), 22);
});

test('each defense reduces only its matching attack; no shield, armor or anti-air percentage multiplier remains', () => {
  const ship = { hull: 100, shield: 0, armor: 9999, antiAir: 9999, shieldReduction: 50, armorReduction: 7, antiAirReduction: 4 };
  assert.equal(resolveHit(ship, { type: 'beam', damage: 20 }).hullDamage, 20);
  assert.equal(resolveHit(ship, { type: 'kinetic', damage: 20 }).hullDamage, 13);
  assert.equal(resolveHit(ship, { type: 'missile', damage: 20 }).hullDamage, 16);
  assert.equal(resolveHit(ship, { type: 'kinetic', damage: 5 }).hullDamage, 0);
  assert.equal(resolveHit({ ...ship, shield: 3 }, { type: 'kinetic', damage: 20 }).hullDamage, 10);
});

test('player hull and enemy hp use identical hit resolution, including shield exhaustion and overkill', () => {
  const defenses = { shield: 3, shieldReduction: 4, armorReduction: 8, antiAirReduction: 6 };
  for (const type of ['beam', 'kinetic', 'missile']) {
    const player = resolveHit({ hull: 7, ...defenses }, { type, damage: 30 });
    const enemy = resolveHit({ hp: 7, ...defenses }, { type, damage: 30 });
    assert.deepEqual(player, enemy);
    assert.equal(player.hull, 0);
    assert.equal(player.shield, 0);
  }
});

test('ordinary enemies with zero reductions take all fire types; heavy single shots outperform equal small-shot totals against armor', () => {
  const ordinary = { hp: 100, shield: 0, shieldReduction: 0, armorReduction: 0, antiAirReduction: 0 };
  for (const type of ['beam', 'kinetic', 'missile']) assert.equal(resolveHit(ordinary, { type, damage: 10 }).hull, 90);
  const armored = { ...ordinary, armorReduction: 8 };
  assert.equal(effectiveVolleyDamage(Array.from({ length: 3 }, () => ({ attackType: 'kinetic', damage: 10 })), armored), 6);
  assert.equal(effectiveVolleyDamage([{ attackType: 'kinetic', damage: 30 }], armored), 22);
});
