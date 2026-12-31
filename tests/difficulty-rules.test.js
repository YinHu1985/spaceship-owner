import test from 'node:test';
import assert from 'node:assert/strict';
import { getBattleDifficulty, getOccupationDifficulty, resolveDifficulty } from '../src/difficulty.js';
import { getLocalEncounterInfo } from '../src/encounter-state.js';
import {
  acceptContract, completeBattle, createGame, getActiveContract, getContractBoard,
  getLocationInfo, moveTo, setDocked, toCargo, validateState,
} from '../src/domain.js';

test('fixed and rolled units ignore unselected factors and reproduce their own roll', () => {
  const levels = new Set();
  for (let seed = 0; seed < 50; seed++) {
    const endgame = {weeks:1000, power:10, danger:5, story:3};
    assert.equal(resolveDifficulty({base:9}, endgame, seed), 9);
    const wildlife = {base:[1,3]};
    const level = resolveDifficulty(wildlife, {}, seed);
    assert.equal(resolveDifficulty(wildlife, endgame, seed), level);
    levels.add(level);
  }
  assert.deepEqual(levels, new Set([1,2,3]));
  assert.throws(() => resolveDifficulty({base:[5,2]}), RangeError);
  assert.throws(() => resolveDifficulty({min:1,max:11}), RangeError);
  assert.throws(() => resolveDifficulty({weights:{weeks:1}}, {}), TypeError);
});

test('weighted growth is bounded and independent of the reward and economic levels', () => {
  const factors = {weeks:12, power:4, story:1, milestones:2, danger:2, depth:2, region:3};
  const hunter = {
    enemy:{base:1, weights:{weeks:1/12, power:.5, story:1, milestones:.5, danger:.5, depth:.5}, max:9},
    reward:{weights:{region:1}},
  };
  assert.deepEqual(getBattleDifficulty(hunter, factors, 1),
    {difficulty:8, enemyScale:3.24, rewardDifficulty:3, rewardScale:2.2});
  const later = getBattleDifficulty(hunter, {...factors, weeks:500}, 1);
  assert.equal(later.difficulty, 9);
  assert.equal(later.rewardDifficulty, 3);
  assert.deepEqual(getBattleDifficulty({enemy:{base:4}, reward:{weights:{enemy:.5}}}, {}, 1),
    {difficulty:4, enemyScale:1.96, rewardDifficulty:2, rewardScale:1.6});
});

test('one unit crosses each fractional threshold once, nearby units do not all level up together', () => {
  const fractional = Array.from({length:50}, (_, seed) => {
    const rule = {base:1, weights:{weeks:1/12}, min:2, max:6};
    const level = weeks => resolveDifficulty(rule, {weeks}, seed);
    assert.equal(level(0), 2);
    assert.equal(level(600), 6);
    const sequence = Array.from({length:72}, (_, week) => level(week));
    assert.deepEqual(sequence, [...sequence].sort((a,b) => a-b));
    return level(18);
  });
  assert.deepEqual(new Set(fractional), new Set([2,3]));
});

test('occupation follows the original wave progression, independent of local danger', () => {
  for (const count of [1,3,7,30,90]) {
    for (let wave = 0; wave <= count; wave++) {
      const expected = 5 + Math.round(5 * Math.max(0, wave - 1) / Math.max(1, count - 1));
      assert.equal(getOccupationDifficulty(wave, count), expected);
    }
  }
});

test('open patrols grow without repricing missions, changing supplier levels or rerolling at loadout and reload', () => {
  const state = createGame(42, {ruleset:'open', sectorCount:3, sectorSize:15});
  const patrol = state.map.nodes.find(node => node.id === 'n2');
  const regional = getLocationInfo(state, patrol);
  const levels = () => Object.values(state.npcs.records).map(npc => npc.level);
  const startingLevels = levels();
  const offer = getContractBoard(state).offers.find(job => job.kind === 'escort');
  assert.ok(acceptContract(state, offer.id).ok);
  assert.ok(setDocked(state, false).ok);
  assert.equal(getLocalEncounterInfo(state, patrol).difficulty, 1);
  // Complete actual navigation cycles, including NPC and contract refreshes.
  for (let round = 0; round < 96; round++) {
    assert.ok(moveTo(state, 'n1').ok);
    assert.ok(moveTo(state, 'n0').ok);
  }
  assert.equal(getActiveContract(state).credits, offer.credits);
  assert.deepEqual(levels(), startingLevels);
  assert.deepEqual(getLocationInfo(state, patrol), regional);
  assert.ok(moveTo(state, patrol.id).ok);
  const encounter = structuredClone(state.encounter);
  assert.equal(encounter.mapId, state.map.mapId);
  assert.equal(encounter.difficulty, 8);
  assert.equal(encounter.rewardDifficulty, 8);
  assert.notEqual(encounter.rewardScale, regional.rewardScale);
  assert.ok(toCargo(state, state.items.find(item => item.type === 'beam').id).ok);
  const save = JSON.parse(JSON.stringify(state));
  Object.assign(save.encounter, {difficulty:10, enemyScale:999, rewardScale:999, rewardDifficulty:10});
  assert.ok(validateState(save));
  assert.deepEqual(save.encounter, encounter);
  const result = completeBattle(save, {victory:true, hull:100, kills:8, bosses:1});
  assert.ok(result.ok);
  assert.equal(result.credits, Math.round((110 + 55 * encounter.danger + 8 * 3) * encounter.rewardScale));
});
