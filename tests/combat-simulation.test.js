import test from 'node:test';
import assert from 'node:assert/strict';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { COMBAT_STEP } from '../src/combat-world.js';

const stats = {
  maxHull: 10000, shield: 80, energy: 130, regen: 6.2, speed: 4.2,
  armorReduction: 3, shieldReduction: 2, antiAirReduction: 2, antiAir: 5, aiLevel: 2,
  weapons: [
    { id: 'beam', attackType: 'beam', damage: 25, interval: .3, energyCost: 1.2, mode: 'auto' },
    { id: 'cannon', attackType: 'kinetic', damage: 18, interval: .41, energyCost: 1.1, mode: 'auto' },
    { id: 'missile', attackType: 'missile', damage: 40, interval: 2, energyCost: 3, mode: 'manual' },
    { id: 'emp', attackType: 'beam', behavior: 'emp', damage: 180, interval: 60, energyCost: 0, mode: 'manual' },
    { id: 'lance', attackType: 'beam', behavior: 'sustained', damage: 30, interval: 45, energyCost: 0, mode: 'manual', duration: 3, tickInterval: .15, width: 180 },
  ],
};
const encounter = { seed: 4, difficulty: 6, danger: 3, majorBoss: true, supplyRun: true, sceneContext: { stellarType: 'yellow-star', nodeType: 'town' } };
const options = { stats, hull: stats.maxHull, encounter, autopilot: true, simulationSpeed: 4 };

function replay(chunks, onEvent) {
  const battle = createCombatSimulation({ ...options, onEvent });
  const commands = [
    [60, () => battle.setControls({ moveX: 1 })],
    [120, () => battle.setControls()],
    [180, () => battle.setControls({ target: { x: 270, y: 680 } })],
    [240, () => battle.setControls()],
    [300, () => battle.setAutopilot(true)],
    [500, () => assert.equal(battle.manualFire('missile').ok, true)],
    [900, () => assert.equal(battle.manualFire('lance').ok, true)],
    [1150, () => assert.equal(battle.manualFire('emp').ok, true)],
    [1250, () => { battle.pause(); assert.equal(battle.step(120), 0); battle.resume(); }],
    [1400, () => assert.equal(battle.updateLoadout({ ...stats, energy: 70, weapons: stats.weapons.map(w => w.id === 'beam' ? { ...w, mode: 'off' } : w) }).ok, true)],
    [1600, () => assert.equal(battle.updateLoadout(stats).ok, true)],
  ];
  let tick = 0, index = 0;
  const trace = [];
  for (const [at, command] of [...commands, [2100, () => {}]]) {
    while (tick < at) {
      const count = Math.min(chunks[index++ % chunks.length], at - tick);
      assert.equal(battle.step(count), count);
      tick += count;
    }
    command();
    trace.push(battle.snapshot());
  }
  return { trace, frame: battle.frame() };
}

test('headless battles replay the same commands across step batching and presentation observer failures', () => {
  const events = [];
  const baseline = replay([1], event => events.push(event));
  assert.deepEqual(replay([73, 8, 240, 1]), baseline);
  assert.deepEqual(replay([120], () => { throw new Error('presentation offline'); }), baseline);
  assert.ok(events.some(event => event.type === 'sound' && event.sound.attackType === 'missile'));
  assert.ok(events.some(event => event.type === 'emp'));
  assert.ok(events.some(event => event.type === 'notice' && event.name === 'boss-arrival'));
  assert.equal(baseline.frame.environment.surface, 'station');
  assert.ok(baseline.trace.some(frame => frame.enemyActivity.surfaceSpawned > 0));
});

test('simulation never reads a browser clock, input surface, or unseeded randomness', () => {
  const names = ['window', 'document', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'ResizeObserver'];
  const saved = names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
  const random = Math.random;
  try {
    for (const name of names) Object.defineProperty(globalThis, name, { configurable: true, get() { throw new Error(`platform dependency: ${name}`); } });
    Math.random = () => { throw new Error('unseeded random'); };
    const result = replay([150]);
    assert.equal(result.frame.simTick, 2100);
    assert.equal(result.frame.elapsed, 2100 * COMBAT_STEP);
  } finally {
    Math.random = random;
    for (const [name, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});

test('HUD and renderer snapshots cannot mutate live battle state or seeded future outcomes', () => {
  const battle = createCombatSimulation(options), control = createCombatSimulation(options);
  battle.step(1200); control.step(1200);
  const before = battle.frame(), stable = structuredClone(before), hud = battle.snapshot();
  assert.ok(before.enemies.length && before.bullets.length && before.aiPlan.path.length);
  before.player.hull = -100;
  before.player.x = 99999;
  before.environment.palette.base = 'magenta';
  before.environment.clouds[0].x = -9999;
  before.enemies[0].hp = -1;
  before.bullets[0].damage = 9999;
  before.weapons[0].energyCost = 0;
  before.aiPlan.path[0].x = 0;
  if (before.aiPlan.target) before.aiPlan.target.x = 0;
  before.enemies.push({ modelId: 'warden' });
  hud.enemies[0].hp = -1000;
  hud.weaponStatus[0].cooldownRemaining = 0;
  hud.recoveredDrops.push('beam_red');
  assert.deepEqual(battle.frame(), stable);
  battle.step(300); control.step(300);
  assert.deepEqual(battle.snapshot(), control.snapshot());
  assert.deepEqual(battle.frame(), control.frame());
});

test('logical controls take over from AI, clear on pause, and do not retain caller-owned destinations', () => {
  const battle = createCombatSimulation(options);
  const destination = { x: 400, y: 780 };
  battle.setControls({ target: destination });
  destination.x = 32;
  assert.equal(battle.status().autopilot, false);
  assert.equal(battle.status().speedMultiplier, 1);
  battle.step(30);
  assert.deepEqual(battle.snapshot().player, { x: 400, y: 780 });
  battle.setControls({ moveX: -1, moveY: -1 });
  battle.pause();
  const position = battle.snapshot().player;
  assert.equal(battle.step(60), 0);
  battle.resume(); battle.step(20);
  assert.deepEqual(battle.snapshot().player, position);
  assert.throws(() => battle.step(-1), RangeError);
  assert.throws(() => battle.step(.5), RangeError);
  assert.equal(battle.step(0), 0);
});

test('headless completion and disposal stop stepping and settle combat only once', () => {
  const results = [];
  const battle = createCombatSimulation({ stats: { ...stats, shield: 0, armorReduction: 0, antiAirReduction: 0, antiAir: 0, weapons: [] }, hull: 1, encounter, onComplete: result => results.push(result) });
  assert.ok(battle.step(7200) < 7200);
  assert.equal(results.length, 1);
  assert.equal(results[0].victory, false);
  const final = battle.snapshot();
  assert.equal(battle.step(120), 0);
  assert.equal(battle.manualFire('beam').ok, false);
  assert.equal(battle.updateLoadout(stats).ok, false);
  assert.deepEqual(battle.snapshot(), final);
  battle.destroy(); battle.destroy();
  assert.equal(battle.status().alive, false);
  assert.equal(battle.step(120), 0);
  assert.equal(results.length, 1);
});
