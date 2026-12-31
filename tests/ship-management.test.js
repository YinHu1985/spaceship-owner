import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/domain.js';
import { createOwnedItem } from '../src/item-instances.js';
import { dismantleItem } from '../src/refit.js';

function setup() {
  const state=G.createGame(98);
  state.credits=50000;state.scrap=500;
  state.fleet.parts.guardian=12;state.fleet.parts.phase=12;
  const wing=G.buyShip(state,'guardian').shipId;
  const reserve=G.buyShip(state,'phase').shipId;
  assert.ok(G.toggleEscort(state,wing).ok);
  const record=id=>state.fleet.ships.find(entry=>entry.ship.id===id);
  const run=(id,command,...args)=>G.runShipCommand(state,id,command,...args);
  return {state,active:state.ship.id,wing,reserve,record,run};
}

function checkSave(state) {
  const next=JSON.parse(JSON.stringify(state));
  assert.ok(G.validateState(next));
  assert.deepEqual(next.fleet,state.fleet,'the importer should not need to repair any crew or shortcut');
  assert.deepEqual(next.items,state.items);
  assert.deepEqual(next.weaponBindings,state.weaponBindings);
  const all=[...state.items,...state.fleet.ships.flatMap(s=>s.items)];
  assert.equal(new Set(all.map(i=>i.id)).size,all.length);
}

function freeSlot(view,item) {
  for(let rotation=0;rotation<4;rotation++){
    for(let y=0;y<view.ship.gridHeight;y++)for(let x=0;x<view.ship.gridWidth;x++){
      if(G.canPlace(view,item,x,y,rotation))return [x,y,rotation];
    }
  }
  assert.fail('No valid space for '+item.type);
}

test('inspection sees one real set of installed modules and the shared hold without changing the pilot',()=>{
  const {state,active,wing,reserve,record}=setup();
  const before=structuredClone(state);
  for(const id of [active,null,undefined])assert.strictEqual(G.getShipLoadout(state,id),state);
  for(const id of ['unknown','',false,0,{},[wing]])assert.equal(G.getShipLoadout(state,id),null);
  for(const id of [wing,reserve]){
    const view=G.getShipLoadout(state,id);
    assert.strictEqual(view.ship,record(id).ship);
    assert.strictEqual(view.weaponBindings,record(id).weaponBindings);
    assert.strictEqual(view.cargo,state.cargo);
    assert.deepEqual(G.computeStats(view),G.computeStats(record(id)));
    assert.equal(view.items.length,record(id).items.length+G.getCargoItems(state).length);
    for(const item of [...record(id).items,...G.getCargoItems(state)])assert.ok(view.items.includes(item));
    assert.ok(state.items.every(i=>i.x===null||!view.items.includes(i)));
  }
  assert.deepEqual(state,before);
});

test('one launcher moves across all three ships through shared cargo, keeping only the current owner’s binding',()=>{
  const {state,active,wing,reserve,record,run}=setup();
  const rocket=state.items.find(i=>i.type==='missile');
  const activeShip=state.ship,roster=state.fleet.wingIds;
  const install=id=>run(id,G.placeItem,rocket.id,...freeSlot(G.getShipLoadout(state,id),rocket));
  assert.ok(install(active).ok);
  assert.ok(run(active,G.bindWeapon,'q',rocket.id).ok);
  assert.ok(run(active,G.toCargo,rocket.id).ok);
  assert.equal(state.weaponBindings.q,rocket.id);
  assert.ok(install(wing).ok);
  assert.equal(state.weaponBindings.q,null);
  assert.ok(record(wing).items.includes(rocket));
  assert.ok(!state.items.includes(rocket));
  assert.ok(run(wing,G.bindWeapon,'e',rocket.id).ok);
  assert.equal(rocket.mode,'manual');
  assert.ok(run(wing,G.placeCargoItem,rocket.id,6,6,0).ok);
  assert.deepEqual([rocket.x,rocket.y,rocket.cargoX,rocket.cargoY],[null,null,6,6]);
  assert.ok(state.items.includes(rocket));
  assert.equal(record(wing).weaponBindings.e,rocket.id);
  assert.ok(run(reserve,G.autoArrangeCargo).ok);
  checkSave(state);
  assert.ok(install(wing).ok);
  assert.equal(record(wing).weaponBindings.e,rocket.id,'reinstalling on the same ship restores its shortcut');
  assert.ok(run(wing,G.toCargo,rocket.id).ok);
  assert.ok(install(reserve).ok);
  assert.equal(record(wing).weaponBindings.e,null);
  assert.ok(run(reserve,G.bindWeapon,'t',rocket.id).ok);
  assert.ok(run(reserve,G.toCargo,rocket.id).ok);
  assert.ok(install(active).ok);
  assert.equal(record(reserve).weaponBindings.t,null);
  assert.ok(state.items.includes(rocket));
  assert.strictEqual(state.ship,activeShip);
  assert.strictEqual(state.fleet.wingIds,roster);
  assert.deepEqual(roster,[wing]);
  checkSave(state);
});

test('a reserve upgrade and armor changes affect its own hull, global costs and capped campaign log',()=>{
  const {state,wing,reserve,record,run}=setup();
  const other=structuredClone(record(wing)),flagship=structuredClone(state.ship),flagHull=state.hull;
  const armor=state.items.find(i=>i.type==='armor'),target=record(reserve);
  const view=()=>G.getShipLoadout(state,reserve);
  const funds=[state.credits,state.scrap,state.fleet.parts.phase];
  const cost=G.upgradeCost(view(),'hull');
  assert.ok(run(reserve,G.upgrade,'hull').ok);
  assert.deepEqual([state.credits,state.scrap,state.fleet.parts.phase],
    [funds[0]-cost.credits,funds[1],funds[2]-cost.parts]);
  assert.equal(target.hull,155);
  assert.equal(target.ship.upgrades.hull,1);
  assert.ok(run(reserve,G.upgrade,'grid',2).ok);
  assert.deepEqual(target.ship.expandedCells,[2]);
  assert.equal(target.ship.gridHeight,G.hullDimensions('phase',1).main.height);
  const position=freeSlot(view(),armor);
  for(let i=0;i<32;i++)assert.ok(run(reserve,G.placeItem,armor.id,...position).ok);
  assert.equal(state.log.length,30);
  assert.match(state.log[0].message,/安装/);
  assert.strictEqual(target.items.find(i=>i.id===armor.id),armor);
  assert.equal(target.hull,G.computeStats(view()).maxHull);
  assert.equal(target.hull,200);
  assert.ok(run(reserve,G.setItemMode,armor.id,'off').ok);
  assert.equal(target.hull,155);
  assert.ok(run(reserve,G.setItemMode,armor.id,'on').ok);
  target.hull=G.computeStats(view()).maxHull;
  assert.ok(run(reserve,G.toCargo,armor.id).ok);
  assert.equal(target.hull,155);
  assert.ok(state.items.includes(armor));
  assert.deepEqual(state.ship,flagship);
  assert.equal(state.hull,flagHull);
  assert.deepEqual(other,record(wing));
  checkSave(state);
});

test('two ships of one class share salvage but keep independent guns, upgrades and damage',()=>{
  const {state,wing,record,run}=setup();
  const twin=G.buyShip(state,'guardian').shipId;
  const escortBefore=structuredClone(record(wing));
  const parts=state.fleet.parts.guardian;
  const target=record(twin),gun=target.items.find(i=>i.type==='beam');
  target.hull=47;
  assert.ok(run(twin,G.upgrade,'hull').ok);
  assert.equal(target.hull,82);
  assert.equal(state.fleet.parts.guardian,parts-1);
  assert.ok(run(twin,G.bindWeapon,'q',gun.id).ok);
  assert.equal(target.weaponBindings.q,gun.id);
  assert.equal(run(wing,G.toCargo,gun.id).ok,false);
  assert.deepEqual(record(wing),escortBefore);
  assert.deepEqual(state.fleet.wingIds,[wing]);
  checkSave(state);
});

test('reserve upgrades use the fleet ledger before cargo and remove exhausted stacks from the campaign',()=>{
  const {state,reserve,run}=setup();
  const parts=createOwnedItem(state,'hull_part_phase',null,null,0,{quantity:3});
  state.pendingLoot.push(parts);
  assert.ok(G.collectLoot(state,parts.id,{destination:'cargo'}).ok);
  state.fleet.parts.phase=1;
  const otherItems=structuredClone(state.items.filter(item=>item!==parts));
  const info=()=>G.getUpgradeInfo(G.getShipLoadout(state,reserve),'hull');
  assert.equal(info().ownedParts,4);
  assert.ok(run(reserve,G.upgrade,'hull').ok);
  assert.equal(state.fleet.parts.phase,0);
  assert.equal(parts.quantity,3);
  assert.ok(run(reserve,G.upgrade,'hull').ok);
  assert.equal(parts.quantity,2);
  assert.equal(info().parts,2);
  assert.ok(run(reserve,G.upgrade,'hull').ok);
  assert.equal(info().ownedParts,0);
  assert.deepEqual(state.items,otherItems);
  const after=structuredClone(state);
  assert.equal(run(reserve,G.upgrade,'hull').ok,false);
  assert.deepEqual(state,after);
  checkSave(state);
});

test('a sale, dismantling or loot buffer discard clears the gun shortcut on its original ship',()=>{
  for(const action of ['buffer','sell','dismantle']){
    const {state,wing,record,run}=setup();
    const gun=record(wing).items.find(i=>i.type==='beam');
    assert.ok(run(wing,G.bindWeapon,'r',gun.id).ok);
    assert.ok(run(wing,G.toCargo,gun.id).ok);
    assert.equal(record(wing).weaponBindings.r,gun.id);
    if(action==='sell')assert.ok(G.transact(state,{sellIds:[gun.id]}).ok);
    else if(action==='dismantle')assert.ok(dismantleItem(state,gun.id).ok);
    else {
      assert.ok(G.moveToLootBuffer(state,gun.id).ok);
      assert.equal(record(wing).weaponBindings.r,gun.id);
      assert.ok(G.discardPendingLoot(state,[gun.id]).ok);
    }
    assert.equal(record(wing).weaponBindings.r,null);
    assert.ok(!state.items.includes(gun));
    checkSave(state);
  }
});

test('rejected ship discards preserve installed and shared equipment and their bindings',()=>{
  const {state,active,wing,reserve,record,run}=setup();
  const gun=state.items.find(i=>i.type==='beam');
  assert.ok(run(active,G.bindWeapon,'r',gun.id).ok);
  assert.ok(run(active,G.toCargo,gun.id).ok);
  const drone=record(wing).items.find(i=>i.type==='drone_pair');
  assert.ok(run(wing,G.bindWeapon,'t',drone.id).ok);
  const before=structuredClone(state);
  for(const shipId of [active,wing,reserve]){
    for(const item of [gun,drone]){
      assert.equal(run(shipId,G.discardItem,item.id).ok,false);
      assert.deepEqual(state,before);
    }
  }
  checkSave(state);
});

test('an invalid target, unsupported command, failed payment and full hold leave the entire campaign untouched',()=>{
  const {state,active,wing,reserve,record,run}=setup();
  const gun=record(wing).items.find(i=>i.type==='beam');
  assert.ok(run(wing,G.bindWeapon,'q',gun.id).ok);
  state.credits=0;
  for(let y=0;y<8;y++)for(let x=0;x<8;x++){
    if(!G.canPlaceCargo(state,'ai_basic',x,y))continue;
    const item=createOwnedItem(state,'ai_basic');
    Object.assign(item,{cargoX:x,cargoY:y});
    state.items.push(item);
  }
  const before=structuredClone(state);
  for(const args of [
    ['missing',G.toCargo,gun.id],[wing,G.placeItem,gun.id,-1,0],[reserve,G.toCargo,gun.id],
    [wing,G.bindWeapon,'q',state.items[0].id],[wing,G.upgrade,'hull'],[wing,G.toCargo,gun.id],
    [wing,G.placeCargoItem,gun.id,0,0],[active,G.pilotShip,reserve],[wing,G.toggleEscort,reserve],
    [wing,()=>assert.fail('arbitrary callbacks must never execute')],
  ]){
    assert.equal(run(...args).ok,false);
    assert.deepEqual(state,before);
  }
  checkSave(state);
});

test('preparation allows active ships only and combat locks every non-flagship command',()=>{
  const {state,active,wing,reserve,record,run}=setup();
  const gun=id=>G.getShipLoadout(state,id).items.find(i=>i.type==='beam');
  assert.ok(G.moveTo(state,'n2').ok);
  assert.equal(state.encounter.phase,'preparation');
  assert.ok(run(active,G.setItemMode,gun(active).id,'manual').ok);
  assert.ok(run(wing,G.bindWeapon,'q',gun(wing).id).ok);
  assert.ok(run(wing,G.toCargo,gun(wing).id).ok);
  const cargoGun=G.getCargoItems(state).find(i=>i.id===record(wing).weaponBindings.q);
  assert.ok(run(wing,G.placeItem,cargoGun.id,...freeSlot(G.getShipLoadout(state,wing),cargoGun)).ok);
  assert.equal(run(wing,G.upgrade,'hull').ok,false);
  const before=structuredClone(state);
  assert.equal(run(reserve,G.setItemMode,gun(reserve).id,'manual').ok,false);
  assert.equal(run(reserve,G.bindWeapon,'q',gun(reserve).id).ok,false);
  assert.deepEqual(state,before);
  checkSave(state);
  for(const phase of ['combat','unknown']){
    state.encounter.phase=phase;
    const locked=structuredClone(state);
    for(const id of [wing,reserve]){
      assert.equal(run(id,G.bindWeapon,'q',null).ok,false);
      assert.equal(run(id,G.setItemMode,gun(id).id,'off').ok,false);
      assert.equal(run(id,G.toCargo,gun(id).id).ok,false);
    }
    assert.equal(run(active,G.toCargo,gun(active).id).ok,false);
    assert.deepEqual(state,locked);
  }
  state.encounter.phase='combat';
  assert.ok(run(active,G.setItemMode,gun(active).id,'off').ok);
  assert.equal(gun(active).mode,'off');
  assert.deepEqual(state.fleet.wingIds,[wing]);
});
