import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/domain.js';
import { createOwnedItem } from '../src/item-instances.js';
import { MAX_MATERIAL_QUANTITY } from '../src/material-stacks.js';
import { renderSpecialStorage } from '../src/ui/views/special-storage.js';
import { renderLoot } from '../src/ui/views/dialogs.js';

const receipt=(state,type,quantity=1)=>{
  const item=createOwnedItem(state,type,null,null,0,{quantity});
  state.pendingLoot.push(item);
  return item;
};
function reload(state){
  const s=JSON.parse(JSON.stringify(state));
  assert.ok(G.validateState(s));
  return s;
}
function unchanged(state,operation){
  const before=structuredClone(state);
  assert.equal(operation().ok,false);
  assert.deepEqual(state,before);
}

test('the shelf reflects the catalog, including empty slots, without changing old cargo on load',()=>{
  const state=G.createGame(42);
  delete state.storedMaterials;
  const legacy=receipt(state,'refit_core',7);
  assert.ok(G.collectLoot(state,legacy.id,{x:7,y:7}).ok);
  const loaded=reload(state);
  assert.deepEqual(loaded.storedMaterials,[]);
  assert.deepEqual(G.getCargoItems(loaded).find(i=>i.id===legacy.id),legacy);
  assert.equal(G.specialQuantity(loaded,'hull_part_spinal'),2);
  const all=G.SPECIAL_STORAGE_GROUPS.flatMap(group=>group.types);
  assert.deepEqual(all,Object.keys(G.CATALOG).filter(type=>G.CATALOG[type].storageGroup));
  const markup=renderSpecialStorage(loaded,{});
  for(const type of all)assert.ok(markup.includes('data-type="'+type+'"'));
  assert.equal((markup.match(/class="storage-slot/g)||[]).length,all.length);
  assert.ok(G.autoArrangeCargo(loaded).ok);
  assert.equal(G.specialQuantity(reload(loaded),legacy.type),7);
  assert.equal(loaded.storedMaterials[0].id,legacy.id);
  assert.equal(loaded.items.some(i=>i.id===legacy.id),false);
});

test('loot routes can be mixed and changed without crediting a part twice',()=>{
  let state=G.createGame(7);
  const parts=receipt(state,'hull_part_guardian',11),more=receipt(state,parts.type,4);
  const mat=receipt(state,'refit_core',8);
  const gun=createOwnedItem(state,'beam');
  state.pendingLoot.push(gun);
  const markup=renderLoot({state,ui:{lootSelected:parts.id},selected:parts});
  assert.match(markup,/data-destination="special"/);
  assert.match(markup,/data-destination="cargo"/);
  assert.doesNotMatch(renderLoot({state,ui:{lootSelected:gun.id},selected:gun}),/data-destination="special"/);
  unchanged(state,()=>G.collectLoot(state,gun.id,{destination:'special'}));
  assert.ok(G.collectLoot(state,parts.id,{destination:'cargo'}).ok);
  assert.equal(state.fleet.parts.guardian,0);
  assert.equal(G.countHullParts(state,'guardian'),11);
  assert.ok(G.moveToLootBuffer(state,parts.id).ok);
  assert.equal(G.countHullParts(state,'guardian'),0);
  assert.ok(G.collectLoot(state,parts.id,{destination:'special'}).ok);
  assert.ok(G.collectLoot(state,more.id,{x:7,y:7}).ok);
  assert.equal(state.fleet.parts.guardian,11);
  assert.equal(G.countHullParts(state,'guardian'),15);
  state=reload(state);
  const result=G.collectAllLoot(state);
  assert.deepEqual([result.special,result.cargo,result.skipped],[8,1,0]);
  assert.equal(G.specialQuantity(state,mat.type),8);
  assert.equal(state.pendingLoot.length,0);
  assert.ok(G.getCargoItems(state).some(i=>i.id===gun.id));
  assert.ok(G.autoArrangeCargo(state).ok);
  assert.equal(state.fleet.parts.guardian,15);
  assert.equal(G.countHullParts(reload(state),'guardian'),15);
  unchanged(state,()=>G.depositSpecial(state,more.id));
  unchanged(state,()=>G.collectLoot(state,more.id));
});

test('partial and whole withdrawals conserve units, merge into ordinary cargo and respect locks',()=>{
  for(const type of ['hull_part_assault','refit_optics']){
    let s=G.createGame(112);
    const large=receipt(s,type,MAX_MATERIAL_QUANTITY);
    assert.ok(G.collectLoot(s,large.id).ok);
    const extra=receipt(s,type,2);
    unchanged(s,()=>G.collectLoot(s,extra.id));
    assert.ok(G.collectLoot(s,extra.id,{destination:'cargo'}).ok);
    assert.ok(G.autoArrangeCargo(s).ok);
    assert.equal(s.items.find(i=>i.id===extra.id).quantity,2);
    s=reload(s);
    for(const n of [0,-1,1.5,NaN,MAX_MATERIAL_QUANTITY+1])unchanged(s,()=>G.withdrawSpecial(s,type,n));
    s.encounter={phase:'combat'};
    unchanged(s,()=>G.withdrawSpecial(s,type,2));
    unchanged(s,()=>G.depositSpecial(s,extra.id));
    s.encounter=null;
    const serial=s.nextId;
    assert.equal(G.withdrawSpecial(s,type,10).item.id,extra.id);
    assert.equal(s.nextId,serial);
    assert.equal(s.items.find(i=>i.id===extra.id).quantity,12);
    const rest=G.withdrawSpecial(s,type);
    assert.equal(rest.item.quantity,MAX_MATERIAL_QUANTITY-10);
    assert.notEqual(rest.item.id,extra.id);
    assert.equal(G.specialQuantity(s,type),0);
    assert.ok(G.depositSpecial(s,rest.item.id).ok);
    const split=G.withdrawSpecial(s,type,MAX_MATERIAL_QUANTITY-11);
    assert.ok(split.ok);
    assert.equal(G.specialQuantity(reload(s),type),1);
    assert.notEqual(split.item.id,rest.item.id);
    assert.equal(G.getCargoItems(s).filter(i=>i.type===type).reduce((n,i)=>n+i.quantity,0),MAX_MATERIAL_QUANTITY+1);
  }
});

test('a full hold never blocks automatic storage and failed withdrawals preserve stacks and IDs',()=>{
  const s=G.createGame(47);
  s.items=Array.from({length:64},()=>createOwnedItem(s,'ai_basic'));
  assert.ok(G.autoArrangeCargo(s).ok);
  const spare=createOwnedItem(s,'beam');
  s.pendingLoot.push(spare);
  const parts=receipt(s,'hull_part_carrier',5),material=receipt(s,'refit_singularity',2);
  const result=G.collectAllLoot(s);
  assert.deepEqual([result.special,result.cargo,result.skipped],[7,0,1]);
  assert.deepEqual(s.pendingLoot,[spare]);
  unchanged(s,()=>G.withdrawSpecial(s,parts.type));
  unchanged(s,()=>G.withdrawSpecial(s,material.type,1));
  s.items.pop();
  s.nextId=Number.MAX_SAFE_INTEGER;
  unchanged(s,()=>G.withdrawSpecial(s,parts.type,3));
  unchanged(s,()=>G.withdrawSpecial(s,material.type,1));
  assert.equal(G.withdrawSpecial(s,material.type).item.id,material.id);
  assert.ok(G.validateState(s));
});

test('failed repacks and invalid save imports cannot duplicate or displace special items',()=>{
  const s=G.createGame(13);
  const material=receipt(s,'refit_weave',50);
  assert.ok(G.collectLoot(s,material.id).ok);
  const extra=receipt(s,material.type,2);
  assert.ok(G.collectLoot(s,extra.id,{destination:'cargo'}).ok);
  for(const mutate of [
    (s,i)=>s.storedMaterials.push({...i,id:'bad'}),
    (s,i)=>i.type='hull_part_energy',
    (s,i)=>i.type='ai_basic',
    (s,i)=>i.id=s.items[0].id,
    (s,i)=>i.cargoX=1,
    (s,i)=>i.quantity=1e12+1,
    (s,i)=>i.quantity=0,
    (s,i)=>i.shipment='sealed',
    s=>s.storedMaterials={},
  ]){
    const corrupt=structuredClone(s);
    mutate(corrupt,corrupt.storedMaterials[0]);
    assert.equal(G.validateState(corrupt),false);
  }
  s.items.push(...Array.from({length:64},()=>createOwnedItem(s,'ai_basic')));
  unchanged(s,()=>G.autoArrangeCargo(s));
});
