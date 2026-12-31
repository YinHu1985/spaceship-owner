import test from 'node:test';
import assert from 'node:assert/strict';
import {
  acceptContract, activateInvasion, completeBattle, createGame, discardPendingLoot,
  getActiveContract, getCampaignPressureInfo, getCampaignRules, getContractBoard,
  getOccupationInfo, getShop, isDocked, moveTo, normalizeCampaignConfig,
  setDocked, validateState, worldSteps,
} from '../src/domain.js';
import { advanceWorldTime } from '../src/campaign-operations.js';
import { getCommercialNpcs, getNpcRecord } from '../src/npcs.js';
import { campaignIntro } from '../src/ui/views/officer.js';

const copy = state => JSON.parse(JSON.stringify(state));
const pressure = {preset:'custom', graceSteps:12, intervalSteps:1, restSteps:0};

// Simulate the previous save format. A rescue incremented day alone, leaving
// visitor selection, supply timestamps, board cycles and the front unchanged.
function legacySave(state, rescueWeeks) {
  const saved = copy(state);
  saved.npcs.version = 1;
  saved.npcs.steps = state.day - 1;
  saved.day += rescueWeeks;
  delete saved.campaign.invasion.startedAt;
  for (const map of [saved.map, ...Object.values(saved.sectorMaps)]) delete map.mapId;
  if (saved.encounter) {
    delete saved.encounter.rewardDifficulty;
    delete saved.encounter.mapId;
  }
  const homes = Object.values(saved.npcs.records).map(npc => npc.home);
  for (const entry of [saved.encounter?.retreat, saved.campaign.occupationClearance, ...homes]) {
    if (!entry) continue;
    entry.sector = Number(entry.mapId.split(':')[1]);
    delete entry.mapId;
  }
  return saved;
}

test('legacy calendar gap preserves schedules, funds and a shipment without triggering a free refresh', () => {
  const state = createGame(42, {pressure});
  advanceWorldTime(state, 11);
  const merchant = getCommercialNpcs(state)[0];
  getNpcRecord(state, merchant.id).credits = 73;
  const stock = getShop(state, merchant.id);
  assert.ok(acceptContract(state, getContractBoard(state).offers.find(o => o.kind === 'freight').id).ok);
  const contract = getActiveContract(state);
  const restored = legacySave(state, 4);
  assert.ok(validateState(restored));
  assert.equal(restored.day, 16);
  assert.equal(worldSteps(restored), 11);
  assert.equal(getCampaignRules(restored).ruleset, 'invasion');
  assert.equal(getCampaignPressureInfo(restored).nextWaveIn, 1);
  assert.equal(getContractBoard(restored).refreshIn, 1);
  assert.deepEqual(getCommercialNpcs(restored).map(n => n.id), getCommercialNpcs(state).map(n => n.id));
  assert.deepEqual(getShop(restored, merchant.id), stock);
  assert.equal(getNpcRecord(restored, merchant.id).credits, 73);
  assert.deepEqual(getNpcRecord(restored, merchant.id).home, {mapId:'sector:1',nodeId:'n0'});
  assert.equal(getActiveContract(restored).cargoId, contract.cargoId);
  const again = copy(restored);
  assert.ok(validateState(again));
  assert.deepEqual(again, restored);
  assert.ok(moveTo(again, 'n1').ok);
  assert.equal(again.day, 17);
  assert.equal(worldSteps(again), 12);
  assert.equal(getCampaignPressureInfo(again).wave, 1);
  assert.equal(getContractBoard(again).refreshIn, 12);
  assert.notEqual(getNpcRecord(again, merchant.id).credits, 73);
  assert.equal(getActiveContract(again).credits, contract.credits);
  assert.ok(validateState(copy(again)));
});

test('legacy occupation contact and visit permit migrate to map-scoped references without losing protection', () => {
  const state = createGame(42, {pressure:{...pressure,graceSteps:2}});
  assert.ok(moveTo(state, 'n1').ok);
  assert.ok(moveTo(state, 'n0').ok);
  const contact = legacySave(state, 3);
  assert.ok(validateState(contact));
  assert.deepEqual(contact.encounter, state.encounter);
  assert.ok(completeBattle(state, {victory:true,hull:100}).ok);
  assert.ok(discardPendingLoot(state).ok);
  assert.ok(setDocked(state,true).ok);
  const secured = legacySave(state, 3);
  assert.ok(validateState(secured));
  assert.deepEqual(secured.campaign.occupationClearance, state.campaign.occupationClearance);
  assert.equal(getCampaignPressureInfo(secured).passageRemaining, 2);
  assert.ok(isDocked(secured));
  advanceWorldTime(secured);
  assert.equal(secured.campaign.occupationClearance, undefined);
  assert.ok(isDocked(secured));
  assert.ok(validateState(copy(secured)));
  advanceWorldTime(secured, 2);
  assert.equal(isDocked(secured), false);
  assert.ok(validateState(copy(secured)));
});

test('rescue week updates supply, board and occupation before choosing a safe port', () => {
  const state = createGame(42, {pressure});
  const owner = getNpcRecord(state, getCommercialNpcs(state)[0].id);
  owner.credits = 0;
  const home = state.map.nodes[0];
  advanceWorldTime(state, 10);
  assert.ok(moveTo(state, 'n2').ok);
  assert.ok(state.encounter);
  const before = structuredClone(state);
  assert.throws(() => advanceWorldTime(state), RangeError);
  assert.deepEqual(state, before);
  assert.equal(getOccupationInfo(state,home).imminent, true);
  assert.equal(getContractBoard(state).refreshIn, 1);
  const defeat = completeBattle(state, {victory:false, hull:0});
  assert.equal(defeat.campaignNotice.key, 'aiAwakened');
  assert.equal(worldSteps(state), 12);
  assert.equal(getContractBoard(state).refreshIn, 12);
  assert.equal(owner.lastRefreshStep, 12);
  assert.ok(owner.credits > 0);
  assert.equal(getOccupationInfo(state,home).occupied, true);
  assert.notEqual(state.map.currentId, home.id);
  assert.ok(isDocked(state));
  assert.ok(validateState(copy(state)));
});

test('explicit off, scripted activation and objective selection remain independent of chart size', () => {
  for (const ruleset of [null, 3, 'unknown', ['open']]) {
    assert.equal(normalizeCampaignConfig({ruleset}), null);
  }
  for (const ruleset of ['open','invasion']) {
    const state = createGame(42, {mode:'single',ruleset,pressure:{preset:'off'}});
    const before = structuredClone(state);
    assert.equal(activateInvasion(state).ok, false);
    assert.deepEqual(state, before);
    assert.equal(state.map.nodes.some(n => n.finalBoss), ruleset === 'invasion');
    assert.equal(JSON.stringify(campaignIntro(state)).includes('静默中枢'), ruleset === 'invasion');
    assert.ok(validateState(copy(state)));
  }
  const state = createGame(42, {ruleset:'open',mode:'single',pressure});
  advanceWorldTime(state, 50);
  assert.equal(getOccupationInfo(state,state.map.nodes[0]).fallAtStep, null);
  assert.ok(activateInvasion(state).ok);
  advanceWorldTime(state, 5);
  const before = structuredClone(state);
  assert.equal(activateInvasion(state).ok, false);
  assert.deepEqual(state, before);
  assert.equal(getCampaignPressureInfo(state).nextWaveIn, 7);
  assert.equal(getOccupationInfo(state,state.map.nodes[0]).fallAtStep, 62);
  assert.ok(validateState(copy(state)));
  for (const change of [
    s => { s.campaign.invasion.startedAt = 56; },
    s => { s.campaign.invasion.startedAt = -1; },
    s => { s.campaign.finalBossDefeated = true; },
    s => { s.campaign.config.ruleset = 'unknown'; },
    s => { s.campaign.legacyRescueWeeks = s.day; },
    s => { s.npcs.steps = 0; },
  ]) {
    const invalid = copy(state);
    change(invalid);
    assert.equal(validateState(invalid), false);
  }
  for (const steps of [-1, 1.5, state.day]) {
    const invalid = legacySave(state, 0);
    invalid.npcs.steps = steps;
    assert.equal(validateState(invalid), false);
  }
});
