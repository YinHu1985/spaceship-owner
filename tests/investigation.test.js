import { worldSteps } from '../src/world-clock.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame, getInvestigationInfo, investigate, moveTo, validateState, completeBattle,
  discardPendingLoot, isLocationServiceAvailable, newSector,
} from '../src/domain.js';

const reload = state => {
  const copy = JSON.parse(JSON.stringify(state));
  assert.ok(validateState(copy));
  return copy;
};

test('unmarked, remote, locked and recovering sites cannot issue investigation rewards',()=>{
  const state=createGame(42);
  const inactive=state.map.nodes.find(n=>n.investigationSite===false);
  assert.ok(inactive);
  for(const id of [state.map.currentId,inactive.id]){
    state.map.currentId=id;
    const before=JSON.stringify(state);
    assert.equal(investigate(state).ok,false);
    assert.equal(investigate(state,'n1').ok,false);
    assert.equal(JSON.stringify(state),before);
  }
  state.map.currentId='n0';
  assert.ok(moveTo(state,'n1').ok);
  const {day}=state,steps=worldSteps(state);
  const reward=investigate(state);
  assert.equal(reward.loot.length,1);
  assert.ok(reward.income.credits>0&&reward.income.scrap>0);
  assert.equal(state.day,day);
  assert.equal(worldSteps(state),steps);
  assert.match(investigate(state).message,/入仓/);
  assert.equal(reload(state).pendingLoot[0].id,reward.loot[0].id);
  discardPendingLoot(state);
  const saved=reload(state);
  assert.equal(getInvestigationInfo(saved).remainingDays,3);
  assert.equal(investigate(saved).ok,false);
  for (const value of [day+1,-1,1.5,'2']){
    const invalid=structuredClone(saved);
    invalid.map.nodes.find(n=>n.id==='n1').lastInvestigationDay=value;
    assert.equal(validateState(invalid),false);
  }
});

test('choice events are stable across reloads, allow either option, and settle exactly once',()=>{
  for (const [seed,site] of [[40,'n1'],[2,'n3']]){
    const state=createGame(seed);
    moveTo(state,site);
    const before=JSON.stringify(state), {event}=investigate(state);
    assert.equal(event.choices.length,2);
    assert.equal(investigate(state,site,'unknown').ok,false);
    assert.equal(JSON.stringify(state),before);
    for(const option of event.choices){
      const copy=reload(state);
      assert.deepEqual(investigate(copy).event,event);
      const result=investigate(copy,site,option.id);
      assert.equal(result.ok,true);
      assert.equal(copy.scrap,state.scrap+(option.scrap||0));
      assert.equal(copy.credits,state.credits+(option.credits||0));
      assert.deepEqual(copy.pendingLoot.map(item=>item.type),option.items||[]);
      const settled=JSON.stringify(copy);
      assert.equal(investigate(copy,site,option.id).ok,false);
      assert.equal(JSON.stringify(copy),settled);
      assert.ok(validateState(copy));
    }
  }
});

test('occupation, investigation ambush and retreat retain independent access and cooldown across saves',()=>{
  let state=createGame(42,{pressure:{preset:'custom',graceSteps:1,intervalSteps:1}});
  state.day=101;
  moveTo(state,'n3');
  assert.ok(state.encounter.occupation);
  assert.equal(investigate(state).ok,false);
  completeBattle(state,{victory:true,hull:100});
  discardPendingLoot(state);
  assert.ok(getInvestigationInfo(state).ready);
  assert.ok(investigate(state).encounter.investigation);
  assert.equal(state.encounter.phase,'preparation');
  state.encounter.phase='combat';
  state=reload(state);
  assert.equal(state.encounter.phase,'preparation');
  assert.ok(completeBattle(state,{escaped:true,hull:85}).ok);
  assert.ok(isLocationServiceAvailable(state));
  assert.equal(getInvestigationInfo(state).remainingDays,3);
  assert.equal(investigate(state).ok,false);
  assert.ok(validateState(state));
});

test('a dormant balance remains unchanged on both jumps and investigation recovery spans sectors',()=>{
  let state=createGame(42);
  state.fuel=5;
  moveTo(state,'n1');investigate(state);discardPendingLoot(state);
  for (const target of [2,1]){
    state.map.currentId=state.map.nodes.find(n=>n.targetSector===target).id;
    const r=newSector(state);
    assert.equal(r.ok,true);
    assert.equal(r.income?.fuel,undefined);
    assert.equal(state.fuel,5);
    state=reload(state);
  }
  assert.equal(getInvestigationInfo(state,state.map.nodes.find(n=>n.id==='n1')).remainingDays,1);
});
