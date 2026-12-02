import test from 'node:test';
import assert from 'node:assert/strict';
import { createCombatSimulation } from '../src/combat-simulation.js';

const baseStats = { maxHull: 1e6, shield: 0, armorReduction: 1e4, antiAirReduction: 1e4,
  shieldReduction: 0, antiAir: 0, energy: 100, regen: 0, speed: 4, weapons: [] };
const encounter = { seed: 4, difficulty: 4, danger: 1, supplyRun: false, majorBoss: true };
const emp = { id: 'emp', attackType: 'beam', behavior: 'emp', damage: 180, interval: 60, energyCost: 0, mode: 'manual' };

test('EMP telemetry includes actual damage to all affected enemies and counts projectile clears separately', () => {
  const sim = createCombatSimulation({ stats: { ...baseStats, weapons: [emp] }, hull: 1e6, encounter });
  sim.step(1200);
  const before = sim.snapshot();
  assert.ok(before.enemies.length > 1 && before.projectiles.hostile > 0);
  assert.equal(sim.manualFire(emp.id).ok, true);
  const after = sim.snapshot(), row = after.report.weapons[0];
  const health = snapshot => snapshot.enemies.reduce((total, e) => total + e.hp + e.shield, 0);
  assert.ok(Math.abs(row.damage - (health(before) - health(after))) < 1e-7);
  assert.equal(row.kills, after.kills - before.kills);
  assert.ok(row.hits > 1);
  assert.equal(row.shots, 1); assert.equal(row.projectiles, 0);
  assert.equal(after.report.clearedProjectiles, before.projectiles.hostile);
  assert.equal(after.report.intercepted, 0);
  sim.destroy();
});

test('continuous beam ticks accumulate under one volley and mode changes preserve its historical damage', () => {
  const beam = { ...emp, id: 'lance', behavior: 'sustained', damage: 2, width: 1000, duration: 3, tickInterval: .15 };
  const stats = { ...baseStats, weapons: [beam] };
  const sim = createCombatSimulation({ stats, hull: 1e6, encounter });
  sim.step(1200); sim.manualFire(beam.id); sim.step(60);
  const before = sim.snapshot().report;
  assert.equal(before.totals.shots, 1); assert.equal(before.totals.projectiles, 0);
  assert.ok(before.totals.hits > 1 && before.totals.damage > 0);
  sim.updateLoadout({ ...stats, weapons: [{ ...beam, mode: 'off' }] });
  sim.step(60);
  assert.deepEqual(sim.snapshot().report.weapons, before.weapons);
  sim.updateLoadout(stats);
  assert.deepEqual(sim.snapshot().report.weapons, before.weapons);
  sim.destroy();
});

test('only ready automatic weapons accumulate energy-starved time and snapshots remain detached', () => {
  const automatic = { id: 'auto', attackType: 'kinetic', damage: 10, interval: 1, energyCost: 4, mode: 'auto' };
  const manual = { ...automatic, id: 'manual', mode: 'manual' };
  const stats = { ...baseStats, energy: 0, weapons: [automatic, manual] };
  const sim = createCombatSimulation({ stats, hull: 1e6, encounter });
  sim.step(60);
  const report = sim.snapshot().report;
  assert.ok(Math.abs(report.weapons[0].energyStarvedSeconds - 1) < 1e-8);
  assert.equal(report.weapons[1].energyStarvedSeconds, 0);
  assert.equal(report.totals.shots, 0);
  sim.pause(); sim.step(60);
  assert.deepEqual(sim.snapshot().report, report);
  report.weapons[0].energyStarvedSeconds = 99;
  assert.ok(sim.snapshot().report.weapons[0].energyStarvedSeconds < 2);
  sim.destroy();
});

test('energy reservation counts ready cheaper guns waiting for allocation exactly once per tick', () => {
  const heavy = { id: 'heavy', attackType: 'kinetic', damage: 1, interval: 1, energyCost: 4, mode: 'auto' };
  const light = { ...heavy, id: 'light', energyCost: 1 };
  const pulse = { ...emp, id: 'independent', interval: .5, mode: 'auto' };
  const oversized = { ...heavy, id: 'oversized', energyCost: 5 };
  const manual = { ...light, id: 'manual', mode: 'manual' };
  const stats = { ...baseStats, energy: 4, regen: 1, weapons: [heavy, light, pulse, oversized, manual] };
  const sim = createCombatSimulation({ stats, hull: 1e6, encounter });
  sim.step(121);
  const before = new Map(sim.snapshot().report.weapons.map(row => [row.id, row]));
  assert.equal(before.get('light').shots, 1);
  assert.ok(sim.snapshot().energy >= 1 - 1e-8, 'the light gun can afford its own shot');
  sim.step(120);
  const after = new Map(sim.snapshot().report.weapons.map(row => [row.id, row]));
  assert.equal(after.get('light').shots, before.get('light').shots, 'energy arbitration itself remains unchanged');
  assert.ok(Math.abs(after.get('light').energyStarvedSeconds - before.get('light').energyStarvedSeconds - 2) < 1e-8);
  assert.ok(Math.abs(after.get('heavy').energyStarvedSeconds - before.get('heavy').energyStarvedSeconds - 2) < 1e-8, 'direct shortage is not counted twice');
  assert.ok(Math.abs(after.get('oversized').energyStarvedSeconds - 241 / 60) < 1e-8, 'capacity-blocked weapons count once throughout');
  assert.ok(after.get('independent').shots > before.get('independent').shots);
  assert.equal(after.get('independent').energyStarvedSeconds, 0);
  assert.equal(after.get('manual').energyStarvedSeconds, 0);
  sim.destroy();
});
