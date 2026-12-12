import test from 'node:test';
import assert from 'node:assert/strict';
import { investigate } from '../src/investigation.js';
import { createGame,moveTo,validateState,saveGame,loadGame } from '../src/game.js';
import { CELESTIAL_TYPES,getCelestialBody } from '../src/celestial-art.js';

test('new combat and anomaly encounters inherit the actual map star',()=>{
  const observed=new Set();let ambushes=0;
  for(let seed=0;seed<150;seed++){
    for(const nodeId of ['n2','n3']){
      const state=createGame(seed),node=state.map.nodes.find(node=>node.id===nodeId);
      assert.equal(moveTo(state,nodeId).ok,true);
      if(node.type==='anomaly') investigate(state);
      if(!state.encounter)continue;
      const stellarType=getCelestialBody(state,node).id;
      assert.deepEqual(state.encounter.sceneContext,{stellarType,nodeType:node.type,lootProfile:node.lootProfile});
      observed.add(stellarType);
      if(node.type==='anomaly')ambushes++;
    }
  }
  assert.deepEqual([...observed].sort(),CELESTIAL_TYPES.map(type=>type.id).sort());
  assert.ok(ambushes>0);
});

test('legacy and imported encounter environments are rebuilt from the map, including black holes',()=>{
  let state;
  for(let seed=0;seed<150;seed++){
    const candidate=createGame(seed);moveTo(candidate,'n2');
    if(candidate.encounter.sceneContext.stellarType==='black-hole'){state=candidate;break;}
  }
  assert.ok(state,'fixture covers an actual black-hole star');
  const expected={stellarType:'black-hole',nodeType:'combat',lootProfile:state.map.nodes.find(node=>node.id===state.encounter.nodeId).lootProfile};
  const encounter=structuredClone(state.encounter);
  for(const imported of [undefined,null,'yellow-star',{stellarType:'yellow-star',nodeType:'station',surface:'land'}]){
    const restored=structuredClone(state);
    if(imported===undefined)delete restored.encounter.sceneContext;
    else restored.encounter.sceneContext=imported;
    assert.equal(validateState(restored),true);
    assert.deepEqual(restored.encounter.sceneContext,expected);
    assert.deepEqual(restored.encounter,{...encounter,sceneContext:expected},'seed and battle progress stay intact');
  }
  const previousStorage=globalThis.localStorage,values=new Map();
  globalThis.localStorage={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)};
  try{
    delete state.encounter.sceneContext;
    assert.equal(saveGame(state),true);
    const restored=loadGame();
    assert.deepEqual(restored.encounter.sceneContext,expected);
    assert.equal(saveGame(restored),true);
    assert.deepEqual(loadGame(),restored,'normal save round trips preserve the resolved environment');
  }finally{
    if(previousStorage===undefined)delete globalThis.localStorage;
    else globalThis.localStorage=previousStorage;
  }
});
