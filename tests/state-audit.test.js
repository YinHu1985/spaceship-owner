import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/game.js';

test('null entries in optional history and merchant caches do not reject an otherwise valid save',()=>{
  const state=G.createGame(43);
  G.getShop(state);state.credits=9876;state.hull=83;
  const stock=structuredClone(state.shops),owned=structuredClone(state.items),map=structuredClone(state.map);
  state.log=[null];state.shops.broken=[null];
  const previousStorage=globalThis.localStorage,values=new Map();
  globalThis.localStorage={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)};
  try{
    assert.equal(G.saveGame(state),true);
    const restored=G.loadGame();
    assert.ok(restored,'invalid optional entries are discarded, preserving the campaign');
    assert.deepEqual(restored.log,[]);assert.deepEqual(restored.shops,stock);
    assert.deepEqual(restored.items,owned);assert.deepEqual(restored.map,map);
    assert.equal(restored.credits,9876);assert.equal(restored.hull,83);
    assert.equal(G.saveGame(restored),true);assert.deepEqual(G.loadGame(),restored);
  }finally{
    if(previousStorage===undefined)delete globalThis.localStorage;
    else globalThis.localStorage=previousStorage;
  }
});

test('a full legacy reward queue defers the AI gift instead of marking an unreceived grant complete',()=>{
  const state=G.createGame(42);
  state.items=state.items.filter(item=>G.CATALOG[item.type].category!=='ai');
  delete state.aiModuleGrant;
  state.pendingLoot=Array.from({length:5000},(_,index)=>({
    id:`waiting-${index}`,type:'armor',x:null,y:null,cargoX:null,cargoY:null,
    rotation:0,upgradeLevel:0,statBonuses:{},mode:'on',
  }));
  const nextId=state.nextId;
  assert.equal(G.validateState(state),true);
  assert.equal(state.pendingLoot.length,5000);
  assert.equal(state.aiModuleGrant,false);
  assert.equal(state.nextId,nextId,'a deferred grant does not allocate or lose an instance');
  assert.equal(G.discardPendingLoot(state,['waiting-0']).ok,true);
  const restored=JSON.parse(JSON.stringify(state));
  assert.equal(G.validateState(restored),true);
  assert.equal(restored.aiModuleGrant,true);
  assert.equal(restored.pendingLoot.length,5000);
  const gifts=restored.pendingLoot.filter(item=>item.type==='ai_basic');
  assert.equal(gifts.length,1);
  assert.equal(restored.nextId,nextId+1);
  const once=JSON.stringify(restored);
  assert.equal(G.validateState(restored),true);
  assert.equal(JSON.stringify(restored),once,'subsequent loads do not duplicate the now received gift');
});
