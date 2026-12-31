import test from 'node:test';
import assert from 'node:assert/strict';
import {
  acceptContract, completeBattle, computeStats, createGame, deliverContract, discardPendingLoot, getActiveContract, getContractBoard,
  getFleetRepairInfo, getGateAccess, getOccupationInfo, getShop, isDocked, isLocationServiceAvailable,
  moveTo, newSector, quoteTrade, repair, transact, upgrade, validateState,
} from '../src/domain.js';
import {
  changeFactionStanding, getFactionRelation, getFactionRelationBetween, getFactionStanding,
  getTerritory, setTerritoryControl,
} from '../src/factions.js';
import { canVisit } from '../src/location-access.js';
import { renderUpgradePage } from '../src/ui/views/commerce.js';
import { renderUpgrade } from '../src/ui/views/dialogs.js';
import { renderFleetPage } from '../src/ui/views/fleet.js';

const copy = state => JSON.parse(JSON.stringify(state));
const open = {ruleset:'open',sectorCount:3,sectorSize:15};

test('standing thresholds are independent of NPC identity, inter-faction diplomacy and permanent enemies', () => {
  const state = createGame(42,open), npcs = structuredClone(state.npcs);
  const political = getFactionRelationBetween('guild','federation');
  assert.equal(getFactionRelation(state,'federation'),'neutral');
  for (const [delta,score,relation] of [
    [24,24,'neutral'], [1,25,'friendly'], [200,100,'friendly'],
    [-124,-24,'neutral'], [-1,-25,'hostile'], [-200,-100,'hostile'],
  ]) {
    const result = changeFactionStanding(state,'federation',delta);
    assert.ok(result.ok);
    assert.equal(result.standing,score);
    assert.equal(getFactionStanding(state,'federation'),score);
    assert.equal(getFactionRelation(state,'federation'),relation);
    assert.equal(getFactionRelation(state,'guild'),'neutral');
  }
  assert.deepEqual(state.npcs,npcs);
  assert.equal(political,'friendly');
  assert.equal(getFactionRelationBetween('federation','guild'),political);
  assert.equal(getFactionRelationBetween('federation','pirates'),'hostile');
  assert.equal(getFactionRelationBetween('pirates','beasts'),'neutral');
  assert.equal(getFactionRelationBetween('guild','guild'),'friendly');
  const before = structuredClone(state);
  for (const id of ['ai','beasts','pirates']) {
    assert.equal(getFactionRelation(state,id),'hostile');
    assert.equal(changeFactionStanding(state,id,100).ok,false);
  }
  assert.equal(changeFactionStanding(state,'__proto__',5).ok,false);
  assert.equal(changeFactionStanding(state,'guild',1.5).ok,false);
  assert.deepEqual(state,before);
});

test('an AI blockade overlays local control, even during protected docking, without changing the original claim', () => {
  const state = createGame(42,{pressure:{preset:'custom',graceSteps:2}});
  const home = state.map.nodes[0];
  const territory = () => getTerritory(state,home,getOccupationInfo(state,home));
  assert.deepEqual(territory(),{ownerId:'federation',controllerId:'federation'});
  assert.ok(setTerritoryControl(state,home,'guild').ok);
  assert.equal(setTerritoryControl(state,{...home},'ai').ok,false);
  assert.equal(setTerritoryControl(state,home,'unknown').ok,false);
  assert.equal(territory().controllerId,'guild');
  assert.ok(moveTo(state,'n1').ok);
  assert.ok(moveTo(state,'n0').ok);
  assert.ok(state.encounter?.occupation);
  assert.deepEqual(territory(),{ownerId:'federation',controllerId:'ai'});
  assert.equal(isLocationServiceAvailable(state,'trade'),false);
  assert.equal(setTerritoryControl(state,home,null).ok,false);
  assert.equal(changeFactionStanding(state,'guild',100).ok,false);
  assert.ok(completeBattle(state,{victory:true,hull:100}).ok);
  assert.ok(discardPendingLoot(state).ok);
  assert.equal(isLocationServiceAvailable(state,'trade'),true);
  assert.equal(territory().controllerId,'ai');
  assert.equal(home.controllerId,'guild');
  state.campaign.finalBossDefeated = true;
  assert.deepEqual(territory(),{ownerId:'federation',controllerId:'guild'});
  assert.ok(setTerritoryControl(state,home,null).ok);
  assert.deepEqual(territory(),{ownerId:'federation',controllerId:null});
});

test('a hostile controller leaves port services open by default, each service can close independently', () => {
  const state = createGame(42,open), home = state.map.nodes[0];
  assert.ok(changeFactionStanding(state,'federation',-80).ok);
  state.hull = 60;
  const order = getContractBoard(state).offers.find(job => job.kind === 'freight');
  const selection = {buyIds:[getShop(state)[0].id]};
  assert.ok(order);
  assert.ok(quoteTrade(state,selection).ok);
  assert.ok(isDocked(state));
  assert.ok(getFleetRepairInfo(state).ok);
  home.closedServices = ['trade'];
  const before = structuredClone(state);
  assert.equal(canVisit(state,'market'),false);
  assert.equal(canVisit(state,'shop'),false);
  assert.deepEqual(getShop(state),[]);
  assert.equal(quoteTrade(state,selection).ok,false);
  assert.equal(transact(state,selection).ok,false);
  assert.deepEqual(state,before);
  assert.ok(canVisit(state,'yard'));
  home.closedServices = ['contracts','repair'];
  assert.equal(getContractBoard(state).offers.length,0);
  assert.equal(acceptContract(state,order.id).ok,false);
  assert.equal(repair(state).ok,false);
  assert.ok(quoteTrade(state,selection).ok);
  assert.ok(upgrade(state,'cargo',state.cargo.height).ok);
  home.closedServices = ['yard'];
  assert.match(upgrade(state,'cargo',state.cargo.height).message,/船坞/);
  assert.ok(canVisit(state,'yard'),'repair counter is still open');
  assert.ok(repair(state).ok);
  assert.ok(acceptContract(state,order.id).ok);
  assert.equal(getActiveContract(state).id,order.id);
  home.closedServices = ['yard','repair'];
  assert.equal(canVisit(state,'yard'),false);
  assert.ok(isDocked(state));
  assert.ok(validateState(copy(state)));
  state.map.currentId = order.destination.id;
  order.destination.closedServices = ['contracts'];
  const suspended = structuredClone(state);
  assert.equal(getActiveContract(state).canDeliver,false);
  assert.equal(deliverContract(state,order.id).ok,false);
  assert.deepEqual(state,suspended);
  delete order.destination.closedServices;
  assert.ok(deliverContract(state,order.id).ok);
});

test('gate closure prevents jumping, and reopening preserves story and topology checks', () => {
  const state = createGame(42,open);
  const gate = state.map.nodes.find(node => node.targetSector === 2);
  state.map.currentId = gate.id;
  state.docked = false;
  gate.closedServices = ['gate'];
  const before = structuredClone(state);
  assert.equal(canVisit(state,'gate'),false);
  assert.equal(getGateAccess(state,gate).open,false);
  assert.equal(newSector(state).ok,false);
  assert.deepEqual(state,before);
  delete gate.closedServices;
  state.campaign.gateRequirements[1] = 'unlock';
  assert.equal(getGateAccess(state,gate).open,false);
  state.campaign.storyFlags.unlock = true;
  assert.ok(newSector(state).ok);
  assert.equal(state.sector,2);
  assert.equal(state.map.nodes.find(node => node.type === 'station').ownerId,'guild');
});

test('repair and upgrade buttons follow their own service on the ship and fleet screens', () => {
  const state = createGame(42);
  state.hull -= 20;
  state.scrap = 200;
  state.fleet.parts[state.ship.hullType] = 10;
  function disabled(markup,selector) {
    const button = markup.match(new RegExp('<button[^>]*' + selector + '[^>]*>'))?.[0];
    assert.ok(button,selector);
    return button.includes('disabled');
  }
  for (const closed of [[],['repair'],['yard'],['repair','yard']]) {
    state.map.nodes[0].closedServices = closed;
    const ship = renderUpgradePage({state,stats:computeStats(state),ui:{page:'upgrade'}});
    const fleet = renderFleetPage({state,ui:{page:'fleet'}});
    assert.equal(ship.includes('维修服务暂停'),closed.includes('repair'));
    assert.equal(disabled(ship,'data-action="repair"'),closed.includes('repair'));
    assert.equal(disabled(fleet,'data-action="fleet-repair"'),closed.includes('repair'));
    for (const key of ['hull','scanner','ability','cargo','grid']) {
      assert.equal(disabled(ship,`data-key="${key}"`),closed.includes('yard'));
    }
    assert.equal(disabled(renderUpgrade({state,key:'hull'}),'data-action="buy-upgrade"'),closed.includes('yard'));
  }
});

test('saved control, diplomatic scores and restrictions survive reload, legacy charts get safe defaults', () => {
  const state = createGame(42);
  const home = state.map.nodes[0];
  assert.ok(setTerritoryControl(state,home,'guild').ok);
  assert.ok(changeFactionStanding(state,'guild',50).ok);
  home.closedServices = ['repair'];
  const saved = copy(state);
  assert.ok(validateState(saved));
  assert.deepEqual(saved,state);
  const legacy = copy(state);
  delete legacy.campaign.factions;
  for (const map of [legacy.map,...Object.values(legacy.sectorMaps)]) for (const n of map.nodes) {
    delete n.controllerId;
    delete n.ownerId;
    delete n.closedServices;
  }
  assert.ok(validateState(legacy));
  assert.equal(legacy.map.nodes[0].controllerId,'federation');
  assert.equal(getFactionStanding(legacy,'guild'),0);
  assert.ok(validateState(copy(legacy)));
  for (const corrupt of [
    s => { s.campaign.factions.version = 99; },
    s => { s.campaign.factions.standing.guild = 101; },
    s => { s.campaign.factions.standing.ai = 100; },
    s => { s.campaign.factions.standing = null; },
    s => { s.map.nodes[0].ownerId = 'constructor'; },
    s => { s.map.nodes[0].controllerId = 'invalid'; },
    s => { s.map.nodes[0].closedServices = ['repair','repair']; },
    s => { s.map.nodes[0].closedServices = ['wrong']; },
  ]) {
    const invalid = copy(state);
    corrupt(invalid);
    assert.equal(validateState(invalid),false,corrupt.toString());
  }
});
