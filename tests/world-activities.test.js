import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame, generateMap, moveTo, completeBattle, investigate, discardPendingLoot,
  getInvestigationInfo, getPatrolInfo, validateState, normalizeCampaignConfig,
} from '../src/domain.js';
import { findRoute } from '../src/routes.js';

function reload(state) {
  const copy=JSON.parse(JSON.stringify(state));
  assert.ok(validateState(copy));
  return copy;
}

function arrive(state,id) {
  state.map.currentId=state.map.edges.find(edge=>edge.includes(id)).find(other=>other!==id);
  assert.ok(moveTo(state,id).ok);
}

function win(state) {
  assert.ok(completeBattle(state,{victory:true,hull:100}).ok);
  assert.ok(discardPendingLoot(state).ok);
}

function search(state) {
  let result=investigate(state);
  if(result.event) {
    const choice=result.event.choices.find(item=>!item.disabledReason&&!item.battle);
    result=investigate(state,state.map.currentId,choice.id);
  }
  assert.ok(result.ok && result.receipt);
  if(state.pendingLoot.length)assert.ok(discardPendingLoot(state).ok);
}

test('expanded gate selection limits travel from the actual arrival gate and keeps the same route under custom pressure',()=>{
  for(const sectorSize of [30,50,80]) {
    const config=normalizeCampaignConfig({sectorSize});
    for(const seed of [3,17,42,68,172,541])for(const sector of [1,2,10]) {
      const map=generateMap(seed,sector,config);
      const entry=sector===1?map.originId:map.nodes.find(n=>n.targetSector===sector-1).id;
      const exit=map.nodes.find(n=>n.targetSector===sector+1||n.finalBoss);
      const hops=findRoute(map,exit.id,entry).length-1;
      assert.ok(hops>=2 && hops<=Math.floor(config.pressure.graceSteps/3),`${sectorSize} nodes, seed ${seed}, sector ${sector}: ${hops}`);
      if(sector===2)assert.ok(findRoute(map,entry,map.originId).length<=3);
      if(seed===17)assert.deepEqual(generateMap(seed,sector,{sectorSize,pressure:{preset:'custom',graceSteps:1,intervalSteps:2}}),map);
    }
  }
});

test('patrol and survey modes coexist in all nine combinations, with ports, gates and the finale reserved',()=>{
  const state=createGame(42,{sectorSize:80});
  const modes=new Set();
  for(const node of state.map.nodes){
    if(['station','gate'].includes(node.type))continue;
    modes.add(getPatrolInfo(state,node).mode+'/'+getInvestigationInfo(state,node).mode);
  }
  for(const patrol of ['none','once','repeat'])for(const site of ['none','once','repeat'])assert.ok(modes.has(patrol+'/'+site));
  const core=generateMap(state.seed,10,state);
  for(const node of core.nodes.filter(n=>n.finalBoss||['station','gate'].includes(n.type))){
    assert.equal(getPatrolInfo(state,node).eligible,false);
    assert.equal(getInvestigationInfo(state,node).eligible,false);
  }
  assert.deepEqual(reload(state).map,state.map);
});

test('escaping a single patrol permits a retry, while clearing it leaves a renewable salvage site',()=>{
  let state=createGame(42,{sectorSize:30,pressure:{preset:'off'}});
  const id=state.map.nodes.find(n=>n.type==='combat'&&n.patrolMode==='once'&&n.investigationMode==='repeat').id;
  arrive(state,id);
  assert.ok(state.encounter);
  assert.equal(investigate(state).ok,false);
  assert.ok(completeBattle(state,{escaped:true,hull:80}).ok);
  assert.ok(getPatrolInfo(state).ready);
  arrive(state,id);
  assert.ok(state.encounter);
  win(state);
  assert.ok(getPatrolInfo(state).exhausted);
  assert.ok(getInvestigationInfo(state).ready);
  search(state);
  state=reload(state);
  assert.equal(getInvestigationInfo(state).remainingDays,3);
  state.day+=2;
  arrive(state,id);
  assert.equal(state.encounter,null);
  assert.ok(getPatrolInfo(state).exhausted);
  assert.ok(getInvestigationInfo(state).ready);
  search(state);
});

test('one-time salvage cannot be paid twice even after the patrol comes back',()=>{
  let state=createGame(42,{sectorSize:30,pressure:{preset:'off'}});
  const id=state.map.nodes.find(n=>n.type==='combat'&&n.patrolMode==='repeat'&&n.investigationMode==='once').id;
  arrive(state,id);
  win(state);
  search(state);
  assert.equal(getPatrolInfo(state).remainingDays,3);
  assert.ok(getInvestigationInfo(state).exhausted);
  state=reload(state);
  arrive(state,id);
  assert.equal(state.encounter,null);
  assert.equal(getPatrolInfo(state).remainingDays,2);
  assert.ok(getPatrolInfo(state,undefined,state.day+2).ready);
  state.day++;
  arrive(state,id);
  assert.ok(state.encounter);
  win(state);
  const before=structuredClone(state);
  assert.equal(investigate(state).ok,false);
  assert.deepEqual(state,before);
});

test('a beacon ambush and an occupation battle neither consume nor reset an ordinary patrol',()=>{
  for(const occupied of [false,true]){
    const state=createGame(42,{pressure:{preset:occupied?'custom':'off',graceSteps:1,intervalSteps:1}});
    if(occupied){state.npcs.steps=100;state.day=101;}
    const node=state.map.nodes.find(n=>n.id==='n3');
    node.patrolMode='once';
    arrive(state,node.id);
    assert.equal(!!state.encounter.occupation,occupied);
    const firstSeed=state.encounter.seed;
    win(state);
    const patrol=getPatrolInfo(state);
    assert.equal(patrol.ready,occupied);
    assert.ok(investigate(state).encounter.investigation);
    assert.notEqual(state.encounter.seed,firstSeed);
    const restored=reload(state);
    win(restored);
    assert.deepEqual(getPatrolInfo(restored),patrol);
    assert.equal(getInvestigationInfo(restored).remainingDays,3);
  }
});

test('legacy charts retain their patrol and survey timers, and malformed mode pairs are rejected',()=>{
  const state=createGame(42);
  for(const node of state.map.nodes){delete node.patrolMode;delete node.investigationMode;}
  state.day=9;
  Object.assign(state.map.nodes[2],{visited:true,cleared:true,lastActivityDay:7});
  state.map.nodes[1].lastInvestigationDay=8;
  const restored=reload(state);
  assert.equal(getPatrolInfo(restored,restored.map.nodes[2]).remainingDays,1);
  assert.equal(getInvestigationInfo(restored,restored.map.nodes[1]).remainingDays,2);
  for(const [index,changes] of [[0,{patrolMode:'once',investigationMode:'once'}],[2,{patrolMode:'bad'}],[1,{investigationMode:'bad'}]]){
    const invalid=createGame(42);
    Object.assign(invalid.map.nodes[index],changes);
    assert.equal(validateState(invalid),false);
  }
});
