import test from 'node:test';
import assert from 'node:assert/strict';
import { startCombat } from '../src/combat.js';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { MISSILE_GAP_TICKS as gap } from '../src/missile-salvo.js';

const cannon = { id: 'cannon', attackType: 'kinetic', damage: 50, interval: .25, energyCost: 1, mode: 'auto' };
const base = { maxHull: 9999, shield: 100, energy: 1000, regen: 20, speed: 4, aiLevel: 0, weapons: [cannon] };

function environment(run) {
  const saved = new Map(['window', 'document', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'ResizeObserver'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const noop = () => {};
  const events = () => ({ addEventListener: noop, removeEventListener: noop });
  let clock = 0, pending;
  const context = new Proxy({}, { get: (o, key) => key === 'createRadialGradient' ? () => ({ addColorStop: noop }) : o[key] ?? noop, set: (o, key, value) => { o[key] = value; return true; } });
  const canvas = { ...events(), style: {}, getContext: () => context, getBoundingClientRect: () => ({ width: 600, height: 700, left: 0, top: 0 }), setAttribute: noop, focus: noop };
  Object.defineProperties(globalThis, {
    window: { configurable: true, writable: true, value: { ...events(), devicePixelRatio: 1 } },
    document: { configurable: true, writable: true, value: { ...events(), hidden: false } },
    performance: { configurable: true, writable: true, value: { now: () => clock } },
    requestAnimationFrame: { configurable: true, writable: true, value: fn => { pending = fn; return 1; } },
    cancelAnimationFrame: { configurable: true, writable: true, value: () => { pending = undefined; } },
    ResizeObserver: { configurable: true, writable: true, value: undefined },
  });
  const frame = (milliseconds = 1000 / 60) => { const callback = pending; pending = undefined; clock += milliseconds; callback?.(clock); };
  const advance = seconds => { for (let i = 0; i < seconds * 60; i++) frame(); };
  try { return run({ canvas, frame, advance }); }
  finally { for (const [key, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; } }
}

test('each actual weapon shot reports its own attack type and launch tick', () => environment(({ canvas, frame, advance }) => {
  const sounds = [];
  const weapons = Array.from({ length: 10 }, (_, i) => ({ ...cannon, interval:1.2, id: `gun-${i}`, attackType: ['beam', 'kinetic', 'missile'][i % 3], damage: i + 10 }));
  const battle = startCombat(canvas, { stats: { ...base, regen:0, weapons }, hull: 9999, onSound: event => sounds.push(event) });
  frame();
  assert.equal(sounds.length, 8, 'only the first rack fires alongside the seven guns');
  advance(.22);
  assert.equal(sounds.length, 10, 'the audio mixer receives the full salvo and controls audible density separately');
  let rack = 0;
  assert.deepEqual(sounds, weapons.map(w => ({ type: 'weapon', attackType: w.attackType, weaponId: w.id, damage: w.damage,
    tick: 1 + (w.attackType === 'missile' ? rack++ * gap : 0) })).sort((a,b) => a.tick - b.tick));
  assert.deepEqual(battle.snapshot().shotsFired.map(w => w.shots), Array(10).fill(1));
  assert.equal(battle.snapshot().energy, 990);
  battle.destroy();
}));

test('rejected manual shots, pause and destroyed controllers never produce sound', () => environment(({ canvas, frame, advance }) => {
  const sounds = [], stats = { ...base, energy: 1, regen: 0, weapons: [{ ...cannon, mode: 'manual' }, { ...cannon, id: 'disabled', mode: 'off' }] };
  const battle = startCombat(canvas, { stats, hull: 9999, onSound: e => sounds.push(e) });
  assert.equal(battle.manualFire('missing').ok, false);
  assert.equal(battle.manualFire('disabled').ok, false);
  battle.pause();
  assert.equal(battle.manualFire('cannon').ok, false);
  advance(1);
  assert.equal(sounds.length, 0);
  battle.resume();
  assert.equal(battle.manualFire('cannon').ok, true);
  assert.equal(sounds.length, 1);
  assert.equal(battle.manualFire('cannon').ok, false, 'cooldown blocks a second sound');
  advance(.3);
  assert.match(battle.manualFire('cannon').message, /能量/);
  assert.equal(sounds.length, 1);
  battle.destroy();
  assert.equal(battle.manualFire('cannon').ok, false);
  frame();
  assert.equal(sounds.length, 1);
}));

test('projectile budget rejection and insufficient battery capacity emit no phantom shot', () => environment(({ canvas, frame }) => {
  const sounds = [], weapons = Array.from({ length: 240 }, (_, i) => ({ ...cannon, id: `gun-${i}`, energyCost: 0 }));
  const manual = { ...cannon, id: 'manual', mode: 'manual' };
  const battle = startCombat(canvas, { stats: { ...base, weapons: [...weapons, manual] }, hull: 9999, onSound: e => sounds.push(e) });
  frame();
  assert.equal(sounds.length, 240);
  assert.match(battle.manualFire('manual').message, /弹体/);
  assert.equal(sounds.length, 240);
  battle.destroy();
  const lowBattery = startCombat(canvas, { stats: { ...base, energy: 0, regen: 0, weapons: [manual] }, hull: 9999, onSound: e => sounds.push(e) });
  assert.match(lowBattery.manualFire('manual').message, /容量/);
  frame();
  assert.equal(sounds.length, 240);
  lowBattery.destroy();
}));

function replay({ callback = 'record', speed = 1, fps = 60, defenses = 0, weapons = base.weapons, seconds = 65 } = {}) {
  return environment(({ canvas, frame }) => {
    const sounds = [];
    let result;
    const battle = startCombat(canvas, {
      stats: { ...base, shield: defenses > 0 ? 100 : 0, aiLevel: 1, armorReduction: defenses, shieldReduction: defenses, antiAirReduction: defenses, weapons }, hull: 9999,
      encounter: { seed: 42, bossCount: 1, danger: 1, supplyRun:false }, autopilot: speed !== 1, simulationSpeed: speed,
      onSound: callback === 'absent' ? undefined : event => { sounds.push(event); if (callback === 'throw') throw new Error('Disconnected audio device'); },
      onComplete: value => { result = value; },
    });
    for (let i = 0; i < seconds * fps / speed; i++) frame(1000 / fps);
    const snapshot = battle.snapshot();
    battle.destroy();
    return { snapshot, result, sounds };
  });
}
test('outgoing hits, incoming impacts and kills have distinct, factual sound events', () => {
  const { snapshot, sounds } = replay();
  const hits = sounds.filter(e => e.type === 'hit');
  assert.ok(hits.some(e => e.shieldDamage > 0));
  assert.ok(hits.some(e => e.hullDamage > 0));
  assert.ok(hits.every(e => e.weaponId === cannon.id && e.attackType === cannon.attackType
    && e.damage > 0 && e.damage === e.hullDamage + e.shieldDamage));
  assert.ok(Math.abs(hits.reduce((sum, e) => sum + e.damage, 0) - snapshot.report.totals.damage) < 1e-6);
  const impacts = sounds.filter(e => e.type === 'impact'), explosions = sounds.filter(e => e.type === 'explosion');
  assert.ok(impacts.length > 0);
  assert.ok(explosions.some(e => e.boss));
  assert.equal(explosions.filter(e => e.cause === 'weapon').length, snapshot.kills);
  assert.equal(explosions.filter(e => e.boss).length, snapshot.bosses);
  assert.ok(impacts.every(e => e.damage > 0 && e.damage === e.hullDamage + e.shieldDamage));
  assert.ok(sounds.filter(e => e.type === 'weapon').every(e => e.weaponId === cannon.id));
});

test('escort beams and drones report only effective hits and distinguish hostile fire', () => {
  const sounds = [];
  const drone = { ...cannon, id: 'drone', family: 'drone', attackType: 'beam', damage: 1 };
  const beam = { ...cannon, id: 'lance', attackType: 'beam', behavior: 'sustained', damage: .5,
    interval: 3, duration: 3, width: 2200, tickInterval: .15 };
  const battle = createCombatSimulation({
    stats: { ...base, weapons: [] }, hull: base.maxHull,
    escorts: [{ ship: { id: 'wing', hullType: 'energy' }, hull: base.maxHull,
      stats: { ...base, hullType: 'energy', weapons: [drone, beam] } }],
    encounter: { seed: 4, danger: 1, majorBoss: true, supplyRun: false },
    onEvent: e => { if (e.type === 'sound') sounds.push(e.sound); },
  });
  battle.step(26 * 60);
  const hits = sounds.filter(e => e.type === 'hit');
  const totals = battle.snapshot().report.totals;
  assert.ok(totals.blocked > 0 && hits.length < totals.hits, 'fully resisted hits stay silent');
  assert.ok(hits.every(e => e.damage > 0));
  assert.equal(hits.reduce((sum, e) => sum + e.damage, 0), totals.damage);
  for (const id of ['wing/drone', 'wing/lance']) {
    assert.ok(sounds.some(e => e.type === 'weapon' && e.weaponId === id && !e.hostile));
    assert.ok(hits.some(e => e.weaponId === id));
  }
  assert.ok(sounds.some(e => e.behavior === 'boss-beam' && e.hostile));
  battle.destroy();
});

test('fully absorbed player hits and patrols leaving the screen do not generate damage or explosion sounds', () => {
  const { snapshot, sounds } = replay({ defenses: 10000, weapons: [], seconds: 30 });
  assert.ok(snapshot.incomingHits > 0);
  assert.equal(snapshot.hull, 9999);
  assert.equal(snapshot.kills, 0);
  assert.ok(sounds.every(e => e.type === 'explosion' && e.cause === 'collision'), 'only actual collision deaths can sound in an unarmed run');
});

test('audio callback exceptions cannot change simulation snapshots or seeded outcomes', () => {
  const silent = replay({ callback: 'absent' });
  for (const callback of ['record', 'throw']) {
    const audible = replay({ callback });
    assert.deepEqual(audible.snapshot, silent.snapshot);
    assert.deepEqual(audible.result, silent.result);
  }
});
