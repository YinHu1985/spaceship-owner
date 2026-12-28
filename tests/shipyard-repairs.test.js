import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/domain.js';
import { renderCommercialPage } from '../src/ui/views/port.js';

function damagedFleet() {
  const state=G.createGame(42);
  state.credits=30000;
  state.scrap=500;
  for(const type of ['guardian','assault','phase']){
    state.fleet.parts[type]=3;
    assert.ok(G.buyShip(state,type).ok);
  }
  const [wing,standby]=state.fleet.ships;
  assert.ok(G.toggleEscort(state,wing.ship.id).ok);
  state.hull--;
  wing.hull--;
  standby.ship.upgrades.hull=1;
  standby.hull=G.computeStats(standby).maxHull-1;
  return state;
}

test('the yard quotes per-ship rounding and repairs the whole fleet in one payment',()=>{
  const state=damagedFleet();
  state.credits=6;
  const before=structuredClone(state);
  const info=G.getFleetRepairInfo(state);
  assert.equal(info.ok,true);
  assert.equal(info.count,3);
  assert.equal(info.cost,6);
  assert.deepEqual(info.ships.map(ship=>ship.cost),[2,2,2,0]);
  assert.deepEqual(state,before);
  const result=G.repairAllShips(state);
  assert.ok(result.ok);
  assert.equal(result.cost,6);
  assert.equal(state.credits,0);
  assert.equal(state.log.length,before.log.length+1);
  assert.deepEqual(state.fleet.wingIds,before.fleet.wingIds);
  assert.deepEqual(state.ship,before.ship);
  assert.deepEqual(state.items,before.items);
  for(const entry of G.getFleet(state))assert.equal(entry.hull,entry.stats.maxHull);
  assert.ok(G.validateState(structuredClone(state)));
  assert.equal(G.getFleetRepairInfo(state).count,0);
  const repaired=structuredClone(state);
  assert.equal(G.repairAllShips(state).ok,false);
  assert.deepEqual(state,repaired);
});

test('repairs never spend a partial sum or bypass docking, battle and pending-loot restrictions',()=>{
  for(const change of [
    state=>state.credits=5,
    state=>G.setDocked(state,false),
    state=>state.encounter={phase:'preparation'},
    state=>state.pendingLoot.push({type:'beam'}),
  ]){
    const state=damagedFleet();
    change(state);
    const before=structuredClone(state);
    assert.equal(G.getFleetRepairInfo(state).ok,false);
    assert.equal(G.repairAllShips(state).ok,false);
    assert.deepEqual(state,before);
  }
});

test('the yard separately enables the chosen ship and the fleet with their own totals',()=>{
  const state=damagedFleet(),shipId=state.fleet.ships[1].ship.id;
  const render=()=>renderCommercialPage({state,ui:{page:'commercial',facility:'yard',shipId}});
  state.credits=5;
  const html=render();
  assert.ok(html.includes(`value="${shipId}" selected`));
  assert.match(html,/全队待修 3 艘/);
  assert.match(html,/data-action="repair-all"[^>]*disabled[^>]*>一键全修<small>6 信用点/);
  assert.match(html,/data-action="repair"[^>]*>维修本舰<small>2 信用点/);
  assert.doesNotMatch(html,/data-action="repair"[^>]*disabled/);
  assert.ok(G.repairShip(state,shipId).ok);
  assert.match(render(),/data-action="repair"[^>]*disabled/);
  state.credits=4;
  assert.doesNotMatch(render(),/data-action="repair-all"[^>]*disabled/);
});
