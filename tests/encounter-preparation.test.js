import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/domain.js';
import { getEncounterPlan } from '../src/encounter-plan.js';
import { isLoadoutLocked } from '../src/encounter-state.js';
import { previewLoadout, suggestedPlacement } from '../src/loadout-preview.js';
import { createSaveRepository } from '../src/platform/save-storage.js';
import { getRefitInfo } from '../src/refit.js';
import { createOwnedItem } from '../src/item-instances.js';

function fixture(seed=42,expanded=false) {
  const state=G.createGame(seed);
  if(expanded){
    for(const index of [32,33,38,39,42,43,44,45])assert.ok(G.upgrade(state,'grid',index).ok);
  }
  assert.equal(G.moveTo(state,'n2').ok,true);
  assert.equal(state.encounter.phase,'preparation');
  return state;
}

test('preparation permits cargo, rotation and installation while preserving the encounter and travel resources',()=>{
  const state=fixture(42,true),contact=structuredClone(state.encounter),plan=getEncounterPlan(contact);
  const resources=[state.credits,state.scrap,state.fuel,state.day,state.map.currentId];
  const beam=state.items.find(item=>item.type==='beam'),original={x:beam.x,y:beam.y,rotation:beam.rotation};
  assert.equal(isLoadoutLocked(state),false);
  assert.equal(previewLoadout(state,beam.id,{remove:true}).ok,true);
  assert.equal(G.toCargo(state,beam.id).ok,true);
  assert.equal(G.autoArrangeCargo(state).ok,true);
  assert.equal(G.setItemMode(state,beam.id,'manual').ok,true);
  const rotated=suggestedPlacement(state,beam.id,1);
  assert.ok(rotated);
  assert.equal(G.placeItem(state,beam.id,rotated.x,rotated.y,1).ok,true);
  assert.equal(beam.rotation,1);
  assert.equal(G.placeItem(state,beam.id,original.x,original.y,original.rotation).ok,true);
  const missile=state.items.find(item=>item.type==='missile'),position=suggestedPlacement(state,missile.id,0);
  assert.ok(position);
  const before=structuredClone(state);
  assert.equal(previewLoadout(state,missile.id,position).ok,true);
  assert.deepEqual(state,before,'preview stays read-only even with a pending contact');
  assert.equal(G.placeItem(state,missile.id,position.x,position.y,0).ok,true);
  assert.ok(G.computeStats(state).weapons.some(weapon=>weapon.id===missile.id));
  assert.deepEqual(state.encounter,contact);
  assert.deepEqual(getEncounterPlan(state.encounter),plan);
  assert.deepEqual([state.credits,state.scrap,state.fuel,state.day,state.map.currentId],resources);
});

test('preparation can free space but cannot discard protected gear or bypass travel, commerce and workshop restrictions',()=>{
  const state=fixture(),armor=state.items.find(item=>item.type==='armor');
  const gift=createOwnedItem(state,'emp',6,1,0,{protected:true});
  state.items.push(gift);
  const before=structuredClone(state);
  assert.equal(G.moveTo(state,'n0').ok,false);
  assert.equal(G.transact(state,{sellIds:[armor.id]}).ok,false);
  assert.equal(G.upgrade(state,'grid',32).ok,false);
  assert.equal(G.upgrade(state,'cargo',8).ok,false);
  assert.equal(G.buyShip(state,'phase').ok,false);
  assert.equal(G.repair(state).ok,false);
  assert.equal(getRefitInfo(state,armor.id).dismantle.ok,false);
  assert.equal(G.discardItem(state,gift.id).ok,false);
  assert.deepEqual(state,before);
  assert.equal(G.discardItem(state,armor.id).ok,true);
  assert.ok(!state.items.some(item=>item.id===armor.id));
  assert.equal(state.encounter.phase,'preparation');
});

test('combat phase locks positions, cargo and discard while installed operating modes remain available',()=>{
  const state=fixture(),beam=state.items.find(item=>item.type==='beam'),cargo=G.getCargoItems(state)[0];
  state.encounter.phase='combat';const before=structuredClone(state);
  for(const action of [()=>G.toCargo(state,beam.id),()=>G.placeItem(state,beam.id,beam.x,beam.y,1),
    ()=>G.placeCargoItem(state,cargo.id,0,3),()=>G.autoArrangeCargo(state),()=>G.discardItem(state,cargo.id),
    ()=>G.setItemMode(state,cargo.id,'off')])assert.equal(action().ok,false);
  assert.equal(previewLoadout(state,beam.id,{remove:true}).ok,false);
  assert.deepEqual(state,before);
  assert.equal(G.setItemMode(state,beam.id,'manual').ok,true);
});

test('saving any role preserves preflight intel and loadout, with running battles reloaded into preparation',()=>{
  for(const battleType of ['balanced','swarm','fortified'])for(const phase of ['preparation','combat']) {
    const state=fixture();Object.assign(state.encounter,{battleType,phase});
    const plan=getEncounterPlan(state.encounter),before=structuredClone(state),data=new Map();
    const repository=createSaveRepository({setItem:(key,value)=>data.set(key,value),getItem:key=>data.get(key)});
    assert.equal(repository.save(state),true);
    const restored=repository.load();assert.ok(restored);
    assert.equal(restored.encounter.phase,'preparation');
    assert.deepEqual(getEncounterPlan(restored.encounter),plan);
    assert.deepEqual(restored.items,state.items);
    assert.deepEqual(state,before,'serialization does not unlock the live battlefield');
  }
});

test('invalid encounter roles and phases are rejected; a failed escape cannot be retried by changing equipment',()=>{
  for(const field of ['battleType','phase']) {
    const state=fixture();state.encounter[field]='unexpected';assert.equal(G.validateState(state),false);
  }
  const state=fixture();
  for(let seed=1;seed<1000;seed++) {
    state.encounter.seed=seed;
    if(G.escapeEncounter(structuredClone(state)).ok===false)break;
  }
  assert.equal(G.escapeEncounter(state).ok,false);
  assert.equal(state.encounter.escapeAttempted,true);
  const beam=state.items.find(item=>item.type==='beam');
  G.setItemMode(state,beam.id,'manual');const before=structuredClone(state);
  assert.equal(G.escapeEncounter(state).ok,false);
  assert.deepEqual(state,before);
});
