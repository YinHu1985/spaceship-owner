import test from 'node:test';
import assert from 'node:assert/strict';
import {
  activateInvasion, completeBattle, createGame, discardPendingLoot, getCampaignPressureInfo,
  getCampaignRules, getOccupationInfo, getSectorCount, moveTo, newSector, setDocked, worldSteps,
} from '../src/domain.js';
import { createSaveRepository } from '../src/platform/save-storage.js';
import { findRoute } from '../src/routes.js';

// Exercise the same serialized checkpoint and validation path as Continue.
function resume(state) {
  const slots = new Map();
  const saves = createSaveRepository({
    setItem: (key, value) => slots.set(key, value),
    getItem: key => slots.get(key),
  });
  assert.ok(saves.save(state));
  const next = saves.load();
  assert.ok(next, `failed to resume sector ${state.sector}, week ${state.day}`);
  assert.equal(next.map, next.sectorMaps[next.sector]);
  assert.equal(next.map.currentId, state.map.currentId);
  assert.equal(worldSteps(next), state.day - 1);
  assert.equal(getCampaignPressureInfo(next).steps, worldSteps(next));
  assert.deepEqual(getCampaignPressureInfo(next), getCampaignPressureInfo(state));
  return next;
}

function win(state) {
  const before = state.day;
  const result = completeBattle(state, {victory:true, hull:100, kills:12, bosses:state.encounter.bossCount});
  assert.ok(result.ok, result.message);
  assert.equal(state.day, before);
  assert.ok(discardPendingLoot(state).ok);
  return result;
}

// Resolve intermediate intercepts, leaving the destination encounter to the caller.
function flyTo(state, target) {
  const path = findRoute(state.map, target);
  assert.ok(path, `no route from ${state.map.currentId} to ${target}`);
  const departure = state.day;
  for (const id of path.slice(1)) {
    const step = moveTo(state, id);
    assert.ok(step.ok, step.message);
    if (id !== target && state.encounter) win(state);
  }
  assert.equal(state.day, departure + path.length - 1);
  assert.equal(state.map.currentId, target);
}

function cross(state, sector) {
  const gate = state.map.nodes.find(n => n.type === 'gate' && n.targetSector === sector);
  assert.ok(gate, `no gate from ${state.sector} to ${sector}`);
  flyTo(state, gate.id);
  if (state.encounter) win(state);
  const departure = state.day;
  const jump = newSector(state);
  assert.ok(jump.ok, jump.message);
  assert.equal(state.day, departure + 1);
  assert.equal(state.sector, sector);
  if (state.encounter) win(state);
}

for (const [name, config, homeFalls] of [
  ['default multi-sector invasion', undefined, true],
  ['multi-sector with pressure off', {sectorCount:3, sectorSize:30, pressure:{preset:'off'}}, false],
  ['single chart under invasion', {mode:'single', sectorSize:80, pressure:{preset:'custom', graceSteps:1}}, true],
  ['single chart with pressure off', {mode:'single', sectorSize:50, pressure:{preset:'off'}}, false],
]) {
  test(`${name} reaches the core by navigation and stays playable after reloading victory`, () => {
    let state = createGame(42, config);
    const last = getSectorCount(state);
    assert.equal(getCampaignRules(state).ruleset, 'invasion');
    assert.equal(getCampaignRules(state).objective, 'core');
    assert.ok(setDocked(state, false).ok);
    for (let sector = 2; sector <= last; sector++) cross(state, sector);
    const cores = Object.values(state.sectorMaps).flatMap(map => map.nodes.filter(n => n.finalBoss));
    assert.equal(cores.length, 1);
    const core = cores[0].id;
    flyTo(state, core);
    assert.ok(state.encounter?.finalBoss);
    const home = state.sectorMaps[1].nodes.find(n => n.id === state.sectorMaps[1].originId);
    assert.equal(getOccupationInfo(state, home, 1).occupied, homeFalls);
    state = resume(state);
    assert.ok(state.encounter?.finalBoss);
    const result = win(state);
    assert.equal(result.campaignCompleted, true);
    assert.equal(result.finalReward.type, 'beam_red');
    state = resume(state);
    assert.equal(state.campaign.completedDay, state.day);
    assert.equal(getCampaignPressureInfo(state).enabled, false);
    for (const [sector, map] of Object.entries(state.sectorMaps)) {
      assert.ok(map.nodes.every(n => !getOccupationInfo(state, n, Number(sector)).occupied));
    }
    flyTo(state, state.map.originId);
    if (state.encounter) win(state);
    flyTo(state, core);
    assert.equal(state.encounter, null);
    if (last > 1) cross(state, last - 1);
    assert.equal(resume(state).campaign.finalBossDefeated, true);
  });
}

test('open-world invasion starts at activation and a blockade victory grants passage without completing the campaign', () => {
  let state = createGame(81, {
    ruleset:'open', sectorCount:3, sectorSize:50,
    pressure:{preset:'custom', graceSteps:2, intervalSteps:1, restSteps:0},
  });
  assert.ok(setDocked(state, false).ok);
  cross(state, 3);
  state = resume(state);
  assert.equal(getCampaignRules(state).objective, 'none');
  assert.ok(state.map.nodes.every(n => !n.finalBoss));
  cross(state, 1);
  const home = state.map.originId;
  flyTo(state, home);
  const {steps, enabled, wave} = getCampaignPressureInfo(state);
  assert.ok(steps > 2);
  assert.equal(steps, worldSteps(state));
  assert.equal(enabled, false);
  assert.equal(wave, 0);
  assert.ok(activateInvasion(state).ok);
  assert.equal(getCampaignPressureInfo(state).nextWaveIn, 2);
  const neighbor = state.map.edges.find(pair => pair.includes(home)).find(id => id !== home);
  flyTo(state, neighbor);
  if (state.encounter) win(state);
  state = resume(state);
  assert.equal(getCampaignPressureInfo(state).nextWaveIn, 1);
  const port = state.map.nodes.find(n => n.id === home);
  const warning = getOccupationInfo(state, port);
  assert.equal(warning.occupied, false);
  assert.equal(warning.imminent, true);
  assert.equal(warning.fallAtStep, steps + 2);
  flyTo(state, home);
  assert.equal(getCampaignPressureInfo(state).wave, 1);
  assert.equal(state.encounter?.occupation, true);
  state = resume(state);
  const result = win(state);
  assert.equal(result.campaignCompleted, undefined);
  assert.equal(result.finalReward, undefined);
  state = resume(state);
  assert.equal(state.campaign.finalBossDefeated, false);
  assert.equal(getCampaignPressureInfo(state).passageRemaining, 2);
});
