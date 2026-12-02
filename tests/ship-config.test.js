import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/game.js';
import {configurationDimensions} from '../src/ship-config.js';

const snapshot=state=>JSON.stringify(state);
const copy=state=>JSON.parse(snapshot(state));
const fixture=(type='ai_basic',x=1,y=1,rotation=0)=>({id:'config-module',type,x,y,cargoX:null,cargoY:null,rotation,upgradeLevel:2,statBonuses:{},enhancements:{},mode:G.defaultItemMode(type)});
const alone=(type,x,y,rotation)=>{const state=G.createGame(73);state.items=[fixture(type,x,y,rotation)];state.weaponBindings.q=null;return state;};

test('three configurations trade exactly sixteen base cells between main and cargo bays',()=>{
  const state=G.createGame(73),before=snapshot(state);
  assert.equal(state.ship.configuration,'balanced');
  for(const [key,main,cargo]of [['balanced',52,48],['freight',36,64],['combat',68,32]]){
    const info=G.getConfigurationInfo(state,key);
    assert.equal(info.key,key);assert.equal(info.main.usable,main);assert.equal(info.cargo.usable,cargo);assert.equal(main+cargo,100);
    assert.equal(info.main.width,8);assert.equal(info.cargo.width,8);
    assert.equal(info.current,key==='balanced');
    for(let level=0;level<=3;level++)assert.equal(configurationDimensions(key,level).main.usable+info.cargo.usable,100+8*level);
  }
  assert.equal(snapshot(state),before,'preview is read only');
  assert.equal(G.getConfigurationInfo(state,'__proto__').ok,false);
  assert.equal(configurationDimensions('combat',4),null);
});

test('shrinking the main bay refuses without repacking, dropping, charging, or partially switching',()=>{
  const state=G.createGame(73),before=snapshot(state),thruster=state.items.find(i=>i.type==='thruster');
  const info=G.getConfigurationInfo(state,'freight');
  assert.equal(info.ok,false);assert.ok(info.blockedItems.some(i=>i.id===thruster.id&&i.storage==='main'));assert.match(info.reason,/主仓/);
  assert.equal(G.switchConfiguration(state,'freight').ok,false);assert.equal(snapshot(state),before);
  assert.equal(G.toCargo(state,thruster.id).ok,true);
  const items=snapshot(state.items),stats=G.computeStats(state),credits=state.credits,scrap=state.scrap,hull=state.hull;
  assert.equal(G.switchConfiguration(state,'freight').ok,true);
  assert.equal(state.ship.gridHeight,5);assert.deepEqual(G.getCargoSize(state),{width:8,height:8});
  assert.equal(snapshot(state.items),items);assert.deepEqual(G.computeStats(state),stats);assert.equal(state.credits,credits);assert.equal(state.scrap,scrap);assert.equal(state.hull,hull);
  assert.equal(G.validateState(copy(state)),true);
});

test('a newly disabled corner blocks only occupied cells, respecting rotated irregular holes',()=>{
  const state=alone('ai_basic',0,4),before=snapshot(state);
  assert.equal(G.isCellAvailable(state,0,4),true);
  assert.equal(G.switchConfiguration(state,'freight').ok,false);assert.equal(snapshot(state),before);
  assert.equal(G.placeItem(state,'config-module',1,4).ok,true);assert.equal(G.switchConfiguration(state,'freight').ok,true);
  assert.equal(G.isCellAvailable(state,0,4),false);
  const touching=alone('reactor',6,3,0),hole=alone('reactor',6,3,1);
  assert.equal(G.switchConfiguration(touching,'freight').ok,false,'occupied lower-right tile would be disabled');
  assert.equal(G.switchConfiguration(hole,'freight').ok,true,'empty lower-right corner is not counted as occupied');
});

test('cargo shrink requires the player to relocate exact coordinates even when total area would fit',()=>{
  const state=alone('ai_basic',1,1);assert.equal(G.switchConfiguration(state,'freight').ok,true);
  const item=state.items[0];assert.equal(G.placeCargoItem(state,item.id,7,7,0).ok,true);
  const before=snapshot(state),info=G.getConfigurationInfo(state,'balanced');
  assert.equal(info.ok,false);assert.deepEqual(info.blockedItems.map(i=>[i.id,i.storage]),[[item.id,'cargo']]);
  assert.match(info.reason,/货仓/);assert.equal(G.switchConfiguration(state,'balanced').ok,false);assert.equal(snapshot(state),before);
  assert.equal(G.placeCargoItem(state,item.id,0,0,0).ok,true);
  const owned=structuredClone(item);
  assert.equal(G.switchConfiguration(state,'balanced').ok,true);assert.deepEqual(item,owned);
  assert.equal(G.switchConfiguration(state,'combat').ok,true);assert.deepEqual(item,owned);
  assert.deepEqual(G.getCargoSize(state),{width:8,height:4});assert.equal(G.validateState(copy(state)),true);
});

test('switching configurations preserves all expansion levels and subsequent upgrades use the selected base',()=>{
  const state=alone('ai_basic',1,1);state.credits=100000;state.scrap=10000;
  assert.equal(G.upgrade(state,'grid').ok,true);assert.equal(state.ship.gridHeight,8);
  assert.equal(G.switchConfiguration(state,'freight').ok,true);assert.equal(state.ship.gridHeight,6);assert.equal(state.ship.upgrades.grid,1);
  assert.equal(G.upgrade(state,'grid').ok,true);assert.equal(state.ship.gridHeight,7);
  assert.equal(G.switchConfiguration(state,'combat').ok,true);assert.equal(state.ship.gridHeight,11);
  assert.equal(G.upgrade(state,'grid').ok,true);assert.equal(state.ship.gridHeight,12);
  assert.equal(G.validateState(copy(state)),true);
  assert.equal(G.upgrade(state,'grid').ok,false);
  assert.equal(G.switchConfiguration(state,'balanced').ok,true);assert.equal(state.ship.gridHeight,10);
  assert.equal(G.validateState(copy(state)),true);
});

test('configuration changes require a station and resolved loot or encounter',()=>{
  for(const change of [s=>{s.map.currentId='n1';},s=>{G.moveTo(s,'n2');},s=>{s.pendingLoot=[{...fixture(),id:'pending-config',x:null,y:null}];}]){
    const state=alone('ai_basic',1,1);change(state);const before=snapshot(state);
    assert.equal(G.getConfigurationInfo(state,'combat').ok,false);assert.equal(G.switchConfiguration(state,'combat').ok,false);assert.equal(snapshot(state),before);
  }
  const state=alone('ai_basic',1,1),before=snapshot(state);
  assert.equal(G.switchConfiguration(state,'unknown').ok,false);assert.equal(snapshot(state),before);
  assert.equal(G.switchConfiguration(state,'balanced').ok,true);assert.equal(snapshot(state),before,'selecting current configuration is a no-op');
});

test('old saves migrate to balanced and configured dimensions survive export/import without relaxing validation',()=>{
  const old=G.createGame(73);delete old.ship.configuration;const owned=snapshot(old.items);
  assert.equal(G.validateState(old),true);assert.equal(old.ship.configuration,'balanced');assert.equal(snapshot(old.items),owned);
  const state=alone('ai_basic',1,1);G.switchConfiguration(state,'combat');const current=copy(state);
  assert.equal(G.validateState(current),true);assert.equal(snapshot(current),snapshot(state));
  for(const mutate of [s=>{s.ship.configuration='unknown';},s=>{s.ship.gridHeight=7;},s=>{s.cargo.height=6;},s=>{delete s.ship.configuration;},s=>{s.ship.configuration='freight';}]){
    const bad=copy(state);mutate(bad);assert.equal(G.validateState(bad),false);
  }
});
