import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/voyage.js';
import { makeItemInstance } from '../src/item-instances.js';
import { canPlace, isCellAvailable } from '../src/ship-layout.js';
import { hullDimensions, hullRows, enemyHullDimensions, FLEET_CARGO, MAX_GRID_LEVEL, shipBaySize, canExpandCell } from '../src/ship-config.js';
import { getCargoSize } from '../src/cargo.js';
import { placeItem } from '../src/inventory.js';
import { upgrade } from '../src/shipyard.js';
import { validateState } from '../src/save-state.js';

test('the fleet cargo hold stays independent of all individual main bay purchases',()=>{
  assert.deepEqual(FLEET_CARGO,{width:8,height:8,usable:64});
  assert.equal(MAX_GRID_LEVEL,3);
  assert.ok(Object.isFrozen(FLEET_CARGO));
  assert.deepEqual(hullDimensions(),{main:{width:8,height:5,usable:28},cargo:FLEET_CARGO});
  for(const level of [-1,4,.5,'0',null,NaN])assert.equal(hullDimensions('spinal',level),null);
  const state=createGame(73);
  state.credits=100000;state.scrap=10000;state.fleet.parts.spinal=20;
  const before=structuredClone(state.cargo);
  let count=28;
  for(let index=63;index>=0;index--){
    if(!canExpandCell(state.ship,index))continue;
    assert.equal(upgrade(state,'grid',index).ok,true);
    assert.equal(shipBaySize(state.ship).usable,++count);
    assert.equal(state.ship.gridHeight,8,'opening a stern cell leaves empty rows locked');
    assert.deepEqual(state.cargo,before);
    assert.deepEqual(getCargoSize(state),{width:8,height:8});
    assert.ok(validateState(structuredClone(state)));
  }
  assert.equal(count,52);
  const snapshot=structuredClone(state);
  assert.equal(upgrade(state,'grid').ok,false);
  assert.deepEqual(state,snapshot);
});

test('rotated irregular modules may surround a disabled cell without occupying it',()=>{
  const state=createGame(73);
  const item=makeItemInstance('reactor',{id:'edge-reactor',cargoX:0,cargoY:0});
  state.items=[item];
  assert.equal(isCellAvailable(state,6,4),false);
  assert.equal(canPlace(state,item,5,3,0),false);
  const before=structuredClone(state);
  assert.equal(placeItem(state,item.id,5,3,0).ok,false);
  assert.deepEqual(state,before);
  assert.equal(placeItem(state,item.id,5,3,1).ok,true);
  assert.ok(validateState(state));
});

test('oversized opponent bays do not raise the player upgrade or import limit',()=>{
  const state=createGame(73);
  assert.equal(hullRows('spinal',5),null);
  assert.equal(hullDimensions('spinal',5),null);
  const {main}=enemyHullDimensions('spinal',5);
  assert.equal(main.usable,68);
  state.ship.gridHeight=main.height;
  state.ship.upgrades.grid=5;
  assert.equal(isCellAvailable(state,3,main.height-1),false);
  state.ship.enemyBay=true;
  assert.equal(isCellAvailable(state,3,main.height-1),true);
  assert.equal(validateState(state),false);
  const forged=createGame(73);
  forged.ship.enemyBay=true;
  assert.equal(validateState(forged),false);
});

test('a mismatched hull outline, cargo size or module over a missing cell fails import',()=>{
  const state=createGame(73);
  for(const change of [
    s=>{s.ship.gridHeight++;},s=>{s.ship.gridWidth++;},
    s=>{s.cargo.height++;},s=>{s.cargo.width--;},
    s=>{Object.assign(s.items.find(i=>i.type==='ai_basic'),{x:2,y:0});},
  ]){
    const broken=structuredClone(state);
    change(broken);
    assert.equal(validateState(broken),false);
  }
});
