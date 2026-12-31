import test from 'node:test';
import assert from 'node:assert/strict';
import { getGateAccess, getSectorInfo, normalizeCampaignConfig } from '../src/campaign.js';
import { expectedSectorNodeCount, generateWorld } from '../src/world.js';
import {
  currentLocation, gateToward, getSectorLinks, nextSectorHop, resolveLocation,
  sectorDistances, sectorLocation, sectorMapId, setCurrentLocation,
} from '../src/world-links.js';
import { createGame, newSector } from '../src/voyage.js';
import { getGateArrivalInfo } from '../src/contacts.js';
import { validateState } from '../src/save-state.js';
import { acceptContract, getContractBoard } from '../src/contracts.js';
import { renderSectorMap } from '../src/sector-map.js';
import { renderSectorMenu } from '../src/ui/views/map-menu.js';
import { createContractActions } from '../src/ui/actions/contract-actions.js';
import { returnFromEncounter } from '../src/ui/model.js';

test('ring and chain resolve different next gates for the same destination', () => {
  const chain = normalizeCampaignConfig({sectorCount:5});
  const ring = normalizeCampaignConfig({ruleset:'open', sectorCount:5});
  assert.equal(nextSectorHop(chain, 1, 4), 2);
  assert.equal(nextSectorHop(ring, 1, 4), 5);
  assert.equal(nextSectorHop(ring, 4, 1), 5);
  assert.equal(nextSectorHop(ring, 2, 2), null);
  assert.equal(nextSectorHop(ring, 1, 6), null);
  assert.equal(sectorDistances(chain, 1).get(5), 4);
  assert.equal(sectorDistances(ring, 1).get(5), 1);
});

test('open maps have exactly the planned reversible gates, even on small charts', () => {
  for (const [sectorCount, sectorSize] of [[1,50],[2,15],[2,30],[3,15],[4,30],[5,50],[3,80]]) {
    const config = normalizeCampaignConfig({ruleset:'open', mode:sectorCount===1?'single':'sectors', sectorCount, sectorSize});
    for (let sector=1; sector<=sectorCount; sector++) {
      const map = generateWorld(791, sector, config);
      assert.equal(map.mapId, sectorMapId(sector));
      assert.equal(map.nodes.length, expectedSectorNodeCount(sector, config));
      assert.ok(map.nodes.every(n => !n.finalBoss && n.name !== '静默中枢'));
      const gates = map.nodes.filter(n => n.type === 'gate');
      assert.equal(gates.length, Math.min(2, sectorCount - 1));
      assert.deepEqual(new Set(gates.map(g => g.targetSector)), new Set(getSectorLinks(config, sector)));
      for (const gate of gates) {
        assert.ok(getSectorLinks(config, gate.targetSector).includes(sector));
        assert.ok(getGateAccess({sector, config}, gate).open);
      }
    }
  }
});

test('a compact ring persists its two end gates, rejects inconsistent links and keeps its return unlocked', () => {
  let state = createGame(122, {ruleset:'open', sectorCount:5, sectorSize:15});
  state.campaign.gateRequirements[1] = 'unlockNext';
  assert.equal(getGateAccess(state, gateToward(state, 2)).open, false);
  const departure = gateToward(state, 5);
  assert.equal(departure.targetSector, 5);
  assert.equal(getGateAccess(state, departure).open, true);
  state.map.currentId = departure.id;
  assert.ok(newSector(state).ok);
  assert.equal(state.sector, 5);
  const arrival = gateToward(state, 1);
  assert.equal(state.map.currentId, arrival.id);
  assert.equal(landingTarget(state), 1);
  state = JSON.parse(JSON.stringify(state));
  assert.ok(validateState(state));
  assert.equal(state.map, state.sectorMaps[5]);
  assert.deepEqual(currentLocation(state), sectorLocation(5, arrival.id));
  const broken = structuredClone(state);
  gateToward(broken, 1).targetSector = 2;
  assert.equal(validateState(broken), false);
  assert.ok(newSector(state).ok);
  assert.deepEqual(currentLocation(state), sectorLocation(1, departure.id));
  assert.equal(landingTarget(state), 5);

  function landingTarget(s) {
    return resolveLocation(s, currentLocation(s)).node.targetSector;
  }
});

test('story locks can target either exit of a ring without locking the opposite direction', () => {
  const state = createGame(122, {ruleset:'open'});
  state.campaign.gateRequirements[1] = {2:'inner',4:'outer'};
  const next = gateToward(state, 2), back = gateToward(state, 4);
  assert.equal(getGateAccess(state, next).requiredFlag, 'inner');
  assert.equal(getGateAccess(state, back).requiredFlag, 'outer');
  for (const gate of [next,back]) {
    state.map.currentId = gate.id;
    const before = structuredClone(state);
    assert.equal(getGateArrivalInfo(state, gate), null);
    assert.equal(newSector(state).ok, false);
    assert.deepEqual(state, before);
  }
  state.campaign.storyFlags.outer = true;
  assert.equal(getGateAccess(state, next).open, false);
  assert.ok(getGateArrivalInfo(state, back));
  assert.ok(newSector(state).ok);
  assert.equal(state.sector, 4);
  state.campaign.storyFlags.outer = false;
  assert.ok(newSector(state).ok);
  assert.equal(state.sector, 1);
  assert.equal(getGateAccess(state, back).open, false);
});

test('a story can explicitly share a flag across multiple gates, including a terminal return', () => {
  const state = createGame(42, {sectorCount:3});
  state.campaign.gateRequirements = {2:{1:'pass',3:'pass'},3:{2:'pass'}};
  const copy = JSON.parse(JSON.stringify(state));
  assert.ok(validateState(copy));
  for (const [from,to] of [[2,1],[2,3],[3,2]]) {
    const check = () => getGateAccess({...copy,sector:from}, {type:'gate',targetSector:to});
    assert.equal(check().open, false);
    copy.campaign.storyFlags.pass = true;
    assert.equal(check().open, true);
    copy.campaign.storyFlags.pass = false;
  }
  assert.ok(getGateAccess(copy, gateToward(copy, 2)).open);
});

test('explicit gate locks require a real directed link and a valid flag', () => {
  const state = createGame(42, {ruleset:'open'});
  for (const invalid of [
    {1:{3:'skip'}}, {1:{1:'self'}}, {1:{'02':'alias'}}, {5:{1:'missing'}},
    {1:{2:false}}, {1:{2:''}}, {1:null}, {1:[]}, {1:{}},
  ]) {
    const copy = structuredClone(state);
    copy.campaign.gateRequirements = invalid;
    assert.equal(validateState(copy), false);
  }
});

test('map identity scopes node lookup, save migration and post-battle route restoration', () => {
  const state = createGame(8);
  state.sectorMaps[2] = generateWorld(state.seed, 2, state);
  const home = currentLocation(state), other = sectorLocation(2, home.nodeId);
  assert.notEqual(resolveLocation(state, home).node, resolveLocation(state, other).node);
  const before = structuredClone(state);
  for (const mapId of ['sector:02','sector:3','sector:-1','instance:2',null]) {
    assert.equal(setCurrentLocation(state, {mapId, nodeId:'n0'}), false);
  }
  assert.equal(setCurrentLocation(state, sectorLocation(2,'n999')), false);
  assert.deepEqual(state, before);
  assert.ok(setCurrentLocation(state, other));
  assert.equal(state.map, state.sectorMaps[2]);
  assert.deepEqual(currentLocation(state), other);
  state.docked = false;
  const ui = {};
  returnFromEncounter(ui, state, {sector:2, mapId:home.mapId, routeDestination:'n1'});
  assert.equal(ui.node, other.nodeId);
  returnFromEncounter(ui, state, {sector:2, mapId:other.mapId, routeDestination:'n1'});
  assert.equal(ui.node, 'n1');

  const legacy = structuredClone(state);
  for (const map of Object.values(legacy.sectorMaps)) delete map.mapId;
  assert.ok(validateState(legacy));
  assert.deepEqual(currentLocation(legacy), other);
  assert.equal(resolveLocation(legacy, home).map, legacy.sectorMaps[1]);
  legacy.sectorMaps[1].mapId = other.mapId;
  assert.equal(validateState(legacy), false);
});

test('overview, sector menu and task tracker all use the short route around the ring', () => {
  const state = createGame(513, {ruleset:'open', sectorCount:5});
  const job = getContractBoard(state).offers.find(job => job.kind === 'freight');
  assert.ok(acceptContract(state, job.id).ok);
  for (const sector of [5, 4]) {
    state.map.currentId = gateToward(state, sector).id;
    assert.ok(newSector(state).ok);
  }
  const before = structuredClone(state);
  const html = renderSectorMap(state, 1);
  assert.equal((html.match(/class="sector-map-link\b/g)||[]).length, 5);
  assert.doesNotMatch(html, /由边境向核心递增|NaN|undefined/);
  const menu = renderSectorMenu(state, {mapMenu:'expanded'}, getSectorInfo(1,state));
  const gate = state.map.nodes.find(node => node.targetSector === 5);
  assert.match(menu, new RegExp(`data-node-id="${gate.id}"`));
  assert.match(menu, /data-sector-select="5"/);
  assert.match(menu, /data-sector-select="2"/);
  let navigation;
  createContractActions({
    getState:()=>state, host:{close(){}}, navigate:(...args)=>{navigation=args;},
  })['track-contract']();
  assert.deepEqual(navigation, ['map',gate.id]);
  assert.deepEqual(state, before);
});
