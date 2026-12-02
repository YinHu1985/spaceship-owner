import test from 'node:test';
import assert from 'node:assert/strict';
import { BATTLE_TYPES, createEncounterPlan, getEncounterPlan } from '../src/encounter-plan.js';
import { ENEMY_MODELS } from '../src/enemy-types.js';

test('new encounter roles are deterministic and saved type reproduces the complete briefing', () => {
  const counts = { balanced: 0, swarm: 0, fortified: 0 };
  for (let seed = 1; seed <= 3000; seed++) {
    const encounter = { seed, danger: 3, bossCount: 2 }, before = structuredClone(encounter);
    const created = createEncounterPlan(encounter);
    counts[created.battleType]++;
    assert.deepEqual(createEncounterPlan(encounter), created);
    assert.deepEqual(getEncounterPlan({ ...encounter, battleType: created.battleType }), created);
    assert.deepEqual(encounter, before);
  }
  assert.ok(counts.balanced > 1200 && counts.balanced < 1500, JSON.stringify(counts));
  assert.ok(counts.swarm > 750 && counts.swarm < 1050, JSON.stringify(counts));
  assert.ok(counts.fortified > 600 && counts.fortified < 900, JSON.stringify(counts));
});

test('all three roles expose matching boss hulls and stable defense directions', () => {
  const ordinarySeen = new Set(), defenses = new Set();
  for (const battleType of Object.keys(BATTLE_TYPES)) for (let seed = 1; seed <= 200; seed++) {
    const encounter = { seed, battleType, danger: 1, bossCount: 2, majorBoss: false };
    const plan = getEncounterPlan(encounter);
    assert.equal(plan.bosses.length, 2);
    assert.equal(new Set(plan.bosses.map(boss => boss.modelId)).size, 2);
    for (const boss of plan.bosses) {
      assert.equal(boss.defenseType, ENEMY_MODELS[boss.modelId].defenseType);
      assert.equal(ENEMY_MODELS[boss.modelId].boss, true);
      assert.equal(ENEMY_MODELS[boss.modelId].major, undefined);
      ordinarySeen.add(boss.modelId);
    }
    if (battleType === 'fortified') {
      assert.equal(new Set(plan.bosses.map(boss => boss.defenseType)).size, 1);
      defenses.add(plan.bosses[0].defenseType);
    }
  }
  assert.deepEqual([...ordinarySeen].sort(), ['arsenal', 'bastion', 'hive', 'lance', 'prism', 'scythe']);
  assert.deepEqual([...defenses].sort(), ['beam', 'kinetic', 'missile']);
});

test('major hull eligibility preserves existing seed rules and specialist markings', () => {
  for (let seed = 1; seed <= 200; seed++) for (const battleType of Object.keys(BATTLE_TYPES)) {
    const featureSeed = (seed ^ 0x5bd1e995) >>> 0;
    const major = (featureSeed >>> 8) % 100 < 35;
    assert.equal(getEncounterPlan({ seed, danger: 3, battleType }).bosses[0].modelId === 'siege', major);
    assert.notEqual(getEncounterPlan({ seed, danger: 2, battleType }).bosses[0].modelId, 'siege');
    const forced = getEncounterPlan({ seed, danger: 1, bossCount: 2, battleType, majorBoss: true });
    assert.equal(forced.bosses[0].modelId, 'siege');
    if (battleType === 'fortified') assert.ok(forced.bosses.every(boss => boss.defenseType === 'beam'));
    assert.ok(getEncounterPlan({ seed, danger: 5, battleType, majorBoss: false }).bosses.every(boss => boss.modelId !== 'siege'));
  }
});

test('loadout, presentation choices and caller mutation cannot reroll encounter intelligence', () => {
  const encounter = { seed: 901, danger: 4, bossCount: 2, battleType: 'fortified' }, expected = getEncounterPlan(encounter);
  const changed = getEncounterPlan({ ...encounter, weapons: [{ damage: 999 }], autopilot: false, simulationSpeed: 4, sceneContext: { stellarType: 'blackhole' } });
  assert.deepEqual(changed, expected);
  changed.bosses[0].modelId = 'dart'; changed.bosses.push({ modelId: 'warden' });
  assert.deepEqual(getEncounterPlan(encounter), expected);
  assert.equal(getEncounterPlan({ ...encounter, battleType: undefined }).battleType, 'balanced');
  assert.equal(getEncounterPlan({ ...encounter, battleType: '__proto__' }).battleType, 'balanced');
  assert.ok(Object.isFrozen(BATTLE_TYPES) && Object.values(BATTLE_TYPES).every(Object.isFrozen));
});

test('the final encounter retains its single dedicated flagship regardless of random role or overrides', () => {
  for (const battleType of [undefined, ...Object.keys(BATTLE_TYPES)]) {
    const encounter = { seed: 42, danger: 1, bossCount: 2, finalBoss: true, majorBoss: false, battleType };
    const plan = getEncounterPlan(encounter);
    assert.equal(plan.label, '最终决战');
    assert.equal(plan.battleType, 'balanced');
    assert.deepEqual(plan.bosses, [{ modelId: 'warden', defenseType: 'beam' }]);
    assert.deepEqual(createEncounterPlan(encounter), plan);
  }
});
