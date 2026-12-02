import test from 'node:test';
import assert from 'node:assert/strict';
import { createCombatTelemetry } from '../src/combat-telemetry.js';
import { resolveHit } from '../src/combat-damage.js';

const gun = { id: 'gun-a', type: 'cannon', attackType: 'kinetic', mode: 'auto', energyCost: 4 };

test('telemetry preserves separate permanent weapon instances and excludes overkill from effective damage', () => {
  const other = { ...gun, id: 'gun-b' };
  const telemetry = createCombatTelemetry([gun, other]);
  telemetry.recordVolley(gun, { projectiles: 3 });
  telemetry.recordVolley(other, { projectiles: 1 });
  const hit = resolveHit({ hull: 10, shield: 5, armorReduction: 5 }, { attackType: 'kinetic', damage: 100 });
  telemetry.recordHit(gun.id, hit, { kill: true });
  const { weapons, totals } = telemetry.snapshot(2);
  assert.equal(weapons[0].damage, 15);
  assert.equal(weapons[0].blocked, 5);
  assert.equal(weapons[0].kills, 1);
  assert.equal(weapons[1].damage, 0);
  assert.equal(totals.shots, 2);
  assert.equal(totals.projectiles, 4);
  assert.equal(totals.energySpent, 8);
});

test('multiple target impacts and beam ticks do not create extra volleys or energy use', () => {
  const beam = { ...gun, id: 'beam', attackType: 'beam', behavior: 'sustained' };
  const telemetry = createCombatTelemetry([beam]);
  telemetry.recordVolley(beam);
  for (let i = 0; i < 6; i++) telemetry.recordHit(beam.id, { shieldDamage: 2, hullDamage: 3, blocked: 1 });
  const row = telemetry.snapshot().weapons[0];
  assert.deepEqual([row.shots, row.projectiles, row.hits, row.damage, row.blocked, row.energySpent], [1, 0, 6, 30, 6, 4]);
});

test('loadout changes preserve history and manual or disabled weapon waits never count as energy starvation', () => {
  const telemetry = createCombatTelemetry([gun]);
  telemetry.recordVolley(gun, { projectiles: 1 });
  telemetry.recordStarved(gun, .5);
  telemetry.register({ ...gun, mode: 'off' });
  telemetry.recordStarved({ ...gun, mode: 'off' }, 20);
  telemetry.register({ ...gun, mode: 'manual' });
  telemetry.recordStarved({ ...gun, mode: 'manual' }, 20);
  telemetry.register({ ...gun, mode: 'auto' });
  telemetry.recordStarved(gun, .25);
  const row = telemetry.snapshot().weapons[0];
  assert.equal(row.shots, 1);
  assert.equal(row.energyStarvedSeconds, .75);
});

test('incoming damage separates attack types and collisions, interception and clearing', () => {
  const telemetry = createCombatTelemetry();
  telemetry.recordIncoming('kinetic', { shieldDamage: 3, hullDamage: 2, blocked: 1 });
  telemetry.recordIncoming('kinetic', { shieldDamage: 0, hullDamage: 4, blocked: 2 }, { source: 'collision' });
  telemetry.recordIncoming('unknown', { hullDamage: 5 });
  telemetry.recordIntercept(3); telemetry.recordClear(20);
  const report = telemetry.snapshot();
  assert.deepEqual(report.incoming.map(row => [row.type, row.damage, row.blocked]), [['kinetic', 5, 1], ['collision', 4, 2], ['other', 5, 0]]);
  assert.equal(report.intercepted, 3);
  assert.equal(report.clearedProjectiles, 20);
});

test('detached reports cannot mutate live counters and invalid counters stay finite', () => {
  const telemetry = createCombatTelemetry([gun]);
  telemetry.recordHit('absent', { hullDamage: 100 });
  telemetry.recordStarved(gun, Infinity);
  telemetry.recordHit(gun.id, { shieldDamage: NaN, hullDamage: -4, blocked: Infinity });
  telemetry.recordIntercept(-1); telemetry.recordClear(NaN);
  const before = telemetry.snapshot(1), report = telemetry.snapshot(1);
  report.weapons[0].damage = 1000; report.totals.damage = 1000; report.weapons.push({ id: 'fake' });
  assert.deepEqual(telemetry.snapshot(1), before);
  assert.equal(before.totals.damage, 0);
  assert.equal(before.totals.energyStarvedSeconds, 0);
});
