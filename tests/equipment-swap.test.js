import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/domain.js';
import { createOwnedItem } from '../src/item-instances.js';
import { previewLoadout } from '../src/loadout-preview.js';

function stock(state,type) {
  const item=createOwnedItem(state,type);
  state.items.push(item);
  assert.ok(G.autoArrangeCargo(state).ok);
  return item;
}

test('only a higher installed armor capacity refills the hull, including reinstallation',()=>{
  const state=G.createGame(42);
  state.items=[];
  const armor=stock(state,'armor'),same=stock(state,'armor'),stronger=stock(state,'armor');
  stronger.affixes={capacity:.5};
  state.hull=70;
  assert.ok(G.placeItem(state,armor.id,1,1).ok);
  assert.equal(state.hull,165);
  state.hull=85;
  assert.ok(G.placeItem(state,armor.id,2,1,1).ok);
  assert.equal(state.hull,85);
  assert.ok(G.dropEquipment(state,same.id,2,1,1).ok);
  assert.equal(state.hull,85);
  assert.equal(G.dropEquipment(state,stronger.id,0,0).ok,false);
  assert.equal(state.hull,85);
  assert.ok(G.dropEquipment(state,stronger.id,2,1,1).ok);
  assert.equal(state.hull,174);
  assert.ok(G.dropEquipment(state,armor.id,2,1,1).ok);
  assert.equal(state.hull,165);
  state.hull=50;
  assert.ok(G.toCargo(state,armor.id).ok);
  assert.equal(state.hull,50);
  assert.ok(G.dropEquipment(state,armor.id,2,1,1).ok);
  assert.equal(state.hull,165);
});

test('a smaller cargo module replaces one installed item on the selected ship only',()=>{
  const state=G.createGame(42);
  state.credits=20000;state.scrap=500;state.fleet.parts.guardian=10;
  const id=G.buyShip(state,'guardian').shipId;
  const other=state.fleet.ships.find(s=>s.ship.id===id);
  const old=other.items.find(i=>i.type==='beam');
  const {x,y}=old, fresh=stock(state,'prism');
  const flagship=structuredClone(state.items.filter(i=>i.x!==null));
  assert.ok(!G.runShipCommand(state,id,G.placeItem,fresh.id,x,y).ok);
  const result=G.runShipCommand(state,id,G.dropEquipment,fresh.id,x,y);
  assert.equal(result.replacedId,old.id);
  assert.ok(other.items.includes(fresh)&&!other.items.includes(old));
  assert.ok(!state.items.includes(fresh)&&G.getCargoItems(state).includes(old));
  assert.deepEqual([fresh.x,fresh.y],[x,y]);
  assert.deepEqual(state.items.filter(i=>i.x!==null),flagship);
  assert.ok(G.validateState(state));
});

test('a larger module can replace a single smaller module when the rotated footprint fits',()=>{
  const state=G.createGame(42);
  const old=createOwnedItem(state,'prism',2,4);
  state.items=[old];
  const incoming=stock(state,'beam');
  const before=structuredClone(state);
  // A vertical beam extends past the stern. The last row has room across it.
  assert.equal(G.replacementPlan(state,incoming,2,4,0).ok,false);
  assert.equal(G.dropEquipment(state,incoming.id,2,4,0).ok,false);
  const plan=G.replacementPlan(state,incoming,2,4,1);
  assert.ok(plan.ok);
  assert.equal(plan.old.id,old.id);
  assert.deepEqual(state,before);
  const result=G.dropEquipment(state,incoming.id,2,4,1);
  assert.equal(result.replacedId,old.id);
  assert.deepEqual([incoming.x,incoming.y,incoming.rotation,incoming.cargoX,incoming.cargoY],[2,4,1,null,null]);
  assert.deepEqual(G.getCargoItems(state),[old]);
  assert.deepEqual([old.cargoX,old.cargoY],[plan.position.cargoX,plan.position.cargoY]);
  assert.ok(G.validateState(state));
});

test('a full hold rotates the displaced module to reuse the freed space or leaves both items untouched',()=>{
  const state=G.createGame(42),old=state.items.find(item=>item.type==='beam');
  const fresh=G.getCargoItems(state).find(item=>item.type==='armor');
  const {cargoX,cargoY}=fresh;
  for(let y=0;y<state.cargo.height;y++)for(let x=0;x<state.cargo.width;x++) {
    if(!G.canPlaceCargo(state,{type:'prism'},x,y))continue;
    const filler=createOwnedItem(state,'prism');
    state.items.push(Object.assign(filler,{cargoX:x,cargoY:y}));
  }
  const {x,y}=old;
  const small=G.getCargoItems(state).find(item=>item.type==='prism');
  const before=structuredClone(state);
  assert.equal(G.replacementPlan(state,small,x,y,0).ok,false);
  assert.match(G.dropEquipment(state,small.id,x,y).message,/货仓放不下/);
  // Only the horizontal three-cell slot vacated by the armor can take the beam.
  const plan=G.replacementPlan(state,fresh,x,y,1);
  assert.ok(plan.ok);
  assert.equal(plan.position.rotation%2,1);
  assert.deepEqual(state,before);
  assert.ok(G.dropEquipment(state,fresh.id,x,y,1).ok);
  assert.deepEqual([old.x,old.y,old.cargoX,old.cargoY],[null,null,cargoX,cargoY]);
  assert.equal(old.rotation,plan.position.rotation);
  assert.ok(G.validateState(state));
});

test('the starting beam and cannon exchange positions, keeping both weapon bindings and all cargo',()=>{
  const state=G.createGame(42);
  const beam=state.items.find(i=>i.type==='beam'),cannon=state.items.find(i=>i.type==='cannon');
  assert.ok(G.bindWeapon(state,'q',beam.id).ok);
  assert.ok(G.bindWeapon(state,'e',cannon.id).ok);
  const {x,y}=cannon,before=structuredClone(state);
  const origin=[beam.x,beam.y];
  const plan=G.replacementPlan(state,beam,x,y,0);
  assert.ok(plan?.ok);
  assert.equal(plan.old.id,cannon.id);
  assert.deepEqual([plan.position.x,plan.position.y],origin);
  const preview=previewLoadout(state,beam.id,{x,y,replacement:plan});
  assert.ok(preview.ok);
  assert.deepEqual(state,before);
  const result=G.runShipCommand(state,state.ship.id,G.dropEquipment,beam.id,x,y,0);
  assert.equal(result.replacedId,cannon.id);
  assert.match(result.message,/交换位置/);
  assert.deepEqual([beam.x,beam.y,cannon.x,cannon.y],[x,y,...origin]);
  assert.deepEqual(G.getCargoItems(state),G.getCargoItems(before));
  assert.deepEqual(preview.after,G.computeStats(state));
  const restored=structuredClone(state);
  assert.ok(G.validateState(restored));
  assert.deepEqual(restored.weaponBindings,before.weaponBindings);
});

test('a partly overlapping move swaps into the free origin even if the hold is full',()=>{
  const state=G.createGame(42);
  const beam=createOwnedItem(state,'beam_uv',3,1),old=createOwnedItem(state,'prism',3,4);
  const filler=Object.assign(createOwnedItem(state,'prism'),{cargoX:0,cargoY:0});
  state.cargo={width:1,height:1};
  state.items=[beam,old,filler];
  assert.equal(G.replacementPlan(state,beam,3,0,0),null,'a move through its own cells never ejects itself');
  assert.equal(G.dropEquipment(state,beam.id,3,2).replacedId,old.id);
  assert.deepEqual([beam.x,beam.y,old.x,old.y],[3,2,3,1]);
  assert.deepEqual(G.getCargoItems(state),[filler]);
});

test('an occupied return footprint falls back to cargo, or rejects the whole move if cargo is full',()=>{
  const state=G.createGame(42);
  const beam=createOwnedItem(state,'beam_uv',3,0),old=createOwnedItem(state,'thruster',3,3);
  // The old footprint would fit at (3,0) in an empty bay, but the new beam still uses (3,1).
  state.cargo={width:2,height:2};
  state.items=[beam,old,Object.assign(createOwnedItem(state,'prism'),{cargoX:0,cargoY:0})];
  const before=structuredClone(state);
  assert.match(G.dropEquipment(state,beam.id,3,1).message,/货仓放不下/);
  assert.deepEqual(state,before);
  state.items.pop();
  const plan=G.replacementPlan(state,beam,3,1,0);
  assert.ok(plan?.ok);
  const preview=previewLoadout(state,beam.id,{x:3,y:1,replacement:plan});
  assert.ok(preview.ok);
  assert.equal(G.dropEquipment(state,beam.id,3,1).replacedId,old.id);
  assert.deepEqual([beam.x,beam.y,old.x,old.y,old.cargoX,old.cargoY],[3,1,null,null,0,0]);
  assert.deepEqual(preview.after,G.computeStats(state));
});

test('a displaced module can rotate at the exact origin, but never moves to some other ship cell',()=>{
  const state=G.createGame(42);
  const prism=createOwnedItem(state,'prism',2,4),beam=createOwnedItem(state,'beam',3,0);
  state.items=[prism,beam];
  assert.ok(G.dropEquipment(state,prism.id,3,0).ok);
  assert.deepEqual([beam.x,beam.y,beam.rotation],[2,4,1]);
  assert.ok(G.validateState(state));
  assert.ok(G.dropEquipment(state,prism.id,5,4).ok);
  assert.ok(G.dropEquipment(state,prism.id,3,4).ok);
  assert.deepEqual(G.getCargoItems(state),[beam]);
  assert.equal(beam.x,null);
  assert.ok(G.validateState(state));
});

test('an exchange on a second ship keeps both modules aboard and leaves the flagship untouched',()=>{
  const state=G.createGame(42);
  state.credits=20000;state.scrap=500;state.fleet.parts.guardian=10;
  const id=G.buyShip(state,'guardian').shipId;
  const other=state.fleet.ships.find(s=>s.ship.id===id);
  const shield=other.items.find(i=>i.type==='shield'),battery=other.items.find(i=>i.type==='battery');
  const initial=structuredClone(state.items),ids=other.items.map(i=>i.id);
  const start=[shield.x,shield.y],end=[battery.x,battery.y];
  assert.ok(G.runShipCommand(state,id,G.dropEquipment,shield.id,...end).ok);
  assert.deepEqual([battery.x,battery.y,shield.x,shield.y],[...start,...end]);
  assert.deepEqual(other.items.map(i=>i.id),ids);
  assert.deepEqual(state.items,initial);
  assert.ok(G.validateState(state));
});

test('drag replacement rejects two targets, broken geometry and active combat',()=>{
  const state=G.createGame(42);
  const incoming=stock(state,'beam_uv'),small=stock(state,'prism');
  const before=structuredClone(state);
  assert.equal(G.replacementPlan(state,incoming,4,2,1).ok,false);
  assert.match(G.dropEquipment(state,incoming.id,4,2,1).message,/一件/);
  assert.match(G.dropEquipment(state,incoming.id,4,3).message,/可用舱格/);
  assert.deepEqual(state,before);
  state.encounter={phase:'combat'};
  assert.match(G.dropEquipment(state,small.id,4,2).message,/战斗期间/);
  assert.deepEqual(state.items,before.items);
});
