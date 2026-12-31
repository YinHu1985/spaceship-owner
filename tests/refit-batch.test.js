import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/domain.js';
import { createOwnedItem } from '../src/item-instances.js';
import { getStoredMaterials, storeSpecialItem } from '../src/special-storage.js';
import { MAX_MATERIAL_QUANTITY } from '../src/material-stacks.js';
import { canDismantle, dismantleItem, dismantleItems, getBatchDismantleInfo } from '../src/refit.js';

function fixture(...types){
  const state=G.createGame(42);
  const items=types.map(type=>createOwnedItem(state,type));
  state.items.push(...items);
  assert.ok(G.autoArrangeCargo(state,items.map(item=>item.id)).ok);
  return {state,items,ids:items.map(item=>item.id)};
}

function rejected(state,ids){
  const before=structuredClone(state);
  const info=getBatchDismantleInfo(state,ids);
  assert.equal(info.ok,false);
  assert.ok(info.reason);
  assert.deepEqual(info.yields,[]);
  assert.deepEqual(dismantleItems(state,ids),{ok:false,message:info.reason});
  assert.deepEqual(state,before);
}

test('batch preview sums original instance rolls and commits one special stack per material',()=>{
  const {state,items,ids}=fixture('beam_red','beam_red','magnetic','scanner');
  items[0].enhancements={power:3};
  items[2].affixes={power:1,pierce:.5};
  const before=structuredClone(state),expected=new Map();
  for(const id of ids){
    const single=dismantleItem(structuredClone(state),id);
    assert.equal(single.dismantled,id);
    for(const {type,count} of single.yields)expected.set(type,(expected.get(type)||0)+count);
  }
  const info=getBatchDismantleInfo(state,ids);
  assert.ok(info.ok);
  items.forEach((item,i)=>assert.strictEqual(info.items[i],item));
  assert.deepEqual(info.yields,Array.from(expected,([type,count])=>({type,count})));
  assert.deepEqual(getBatchDismantleInfo(state,[...ids].reverse()).yields,info.yields);
  assert.deepEqual(state,before);

  const result=dismantleItems(state,ids);
  assert.ok(result.ok);
  assert.equal(result.receipt,undefined);
  assert.deepEqual(result.dismantled,ids);
  assert.deepEqual(result.yields,info.yields);
  assert.deepEqual(state.pendingLoot,[]);
  assert.deepEqual(result.materials.map(({type,quantity})=>({type,count:quantity})),info.yields);
  assert.deepEqual(getStoredMaterials(state),result.materials);
  assert.equal(state.nextId,before.nextId+expected.size);
  assert.equal(state.log.length,before.log.length+1);
  assert.deepEqual(state.items,before.items.filter(item=>!ids.includes(item.id)));
  assert.ok(G.validateState(structuredClone(state)));
  rejected(state,ids);
});

test('batch recovery merges existing special stacks without using any new IDs',()=>{
  const {state,ids}=fixture('beam_red','beam_red','magnetic');
  const expected=getBatchDismantleInfo(state,ids).yields;
  const stacks=expected.map(({type})=>createOwnedItem(state,type,null,null,0,{quantity:7}));
  for(const stack of stacks)assert.ok(storeSpecialItem(state,stack).ok);
  state.nextId=Number.MAX_SAFE_INTEGER;
  const before=structuredClone(state);
  const info=getBatchDismantleInfo(state,ids);
  assert.ok(info.ok);
  assert.deepEqual(info.yields,expected);
  assert.deepEqual(state,before);
  const result=dismantleItems(state,ids);
  assert.ok(result.ok);
  assert.deepEqual(result.yields,expected);
  assert.equal(result.materials.length,stacks.length);
  for(const stack of stacks){
    assert.ok(getStoredMaterials(state).includes(stack)&&result.materials.includes(stack));
    const original=getStoredMaterials(before).find(item=>item.id===stack.id);
    const recovered=expected.find(row=>row.type===stack.type).count;
    assert.deepEqual(stack,{...original,quantity:7+recovered});
  }
  assert.equal(state.nextId,before.nextId);
  assert.deepEqual(state.pendingLoot,[]);
  assert.ok(G.validateState(state));
});

test('batch dismantling frees both cells in a full hold',()=>{
  const {state,ids,items}=fixture('ai_basic','ai_basic');
  const used=G.getCargoItems(state).reduce((sum,item)=>sum+G.getShape(item.type).length,0);
  for(let i=used;i<G.FLEET_CARGO.usable;i++)state.items.push(createOwnedItem(state,'prism'));
  assert.ok(G.autoArrangeCargo(state).ok);
  const before=structuredClone(state);
  assert.ok(items.every(item=>canDismantle(state,item)));
  const info=getBatchDismantleInfo(state,ids);
  assert.ok(info.ok);
  assert.ok(info.yields.length>0&&info.yields.length<=ids.length);
  assert.deepEqual(state,before);
  const result=dismantleItems(state,ids);
  assert.ok(result.ok);
  assert.deepEqual(result.materials.map(({type,quantity})=>({type,count:quantity})),info.yields);
  assert.deepEqual(state.items,before.items.filter(item=>!ids.includes(item.id)));
  assert.deepEqual(getStoredMaterials(state),result.materials);
  assert.deepEqual(state.pendingLoot,[]);
  assert.ok(G.validateState(state));
});

test('storage overflow in the final material blocks the entire batch before any earlier deposits',()=>{
  const {state,ids}=fixture('beam_red','beam_red','magnetic');
  const {yields}=getBatchDismantleInfo(state,ids);
  assert.ok(yields.length>1);
  const last=yields.at(-1);
  const stack=createOwnedItem(state,last.type,null,null,0,{quantity:MAX_MATERIAL_QUANTITY-last.count+1});
  assert.ok(storeSpecialItem(state,stack).ok);
  rejected(state,ids);
  stack.quantity--;
  assert.ok(dismantleItems(state,ids).ok);
  assert.equal(stack.quantity,MAX_MATERIAL_QUANTITY);
  assert.ok(G.validateState(state));
});

test('a repeated, stale or ineligible selection rejects the whole operation without consuming a valid sibling',()=>{
  const {state,items:[gun,protectedGun,locked,...others]}=fixture('beam','cannon','armor','refit_core','ore_titanium','siegebeam');
  protectedGun.protected=true;
  locked.untradeable=true;
  assert.ok(canDismantle(state,gun));
  assert.equal(canDismantle(state,{...gun,id:'missing'}),false);
  for(const invalid of [protectedGun,locked,...others,state.items.find(item=>item.x!==null)]){
    assert.equal(canDismantle(state,invalid),false);
    rejected(state,[gun.id,invalid.id]);
  }
  for(const ids of [null,gun.id,[],[gun.id,gun.id],[gun.id,'missing']])rejected(state,ids);
  state.encounter={phase:'preparation'};
  assert.equal(canDismantle(state,gun),false);
  rejected(state,[gun.id]);
  state.encounter=null;
  state.pendingLoot=[createOwnedItem(state,'battery')];
  assert.equal(canDismantle(state,gun),false);
  rejected(state,[gun.id]);
});

test('validation repeats at commit and reserves only the merged output ID count',()=>{
  const {state,ids,items}=fixture('beam_red','beam_red','magnetic');
  const slots=getBatchDismantleInfo(state,ids).yields.length;
  assert.ok(slots>1);
  items[1].protected=true;
  rejected(state,ids);
  items[1].protected=false;
  state.nextId=Number.MAX_SAFE_INTEGER-slots+1;
  rejected(state,ids);
  state.nextId--;
  assert.ok(dismantleItems(state,ids).ok);
  assert.equal(state.nextId,Number.MAX_SAFE_INTEGER);
});

test('zero recovery still dismantles every selected weapon and clears dormant bindings across ships',()=>{
  const state=G.createGame(42);
  state.credits=50000;state.scrap=500;state.fleet.parts.guardian=12;
  const reserve=G.buyShip(state,'guardian').shipId;
  const records=[state,state.fleet.ships.find(entry=>entry.ship.id===reserve)];
  const ids=records.map((record,index)=>{
    const gun=record.items.find(item=>item.type==='beam');
    // Fixed physical IDs with no recovery for this seed.
    gun.id=['dry-1','dry-3'][index];
    assert.ok(G.runShipCommand(state,record.ship.id,G.bindWeapon,'q',gun.id).ok);
    assert.ok(G.runShipCommand(state,record.ship.id,G.toCargo,gun.id).ok);
    assert.equal(record.weaponBindings.q,gun.id);
    return gun.id;
  });
  const nextId=state.nextId;
  assert.deepEqual(getBatchDismantleInfo(state,ids).yields,[]);
  const result=dismantleItems(state,ids);
  assert.ok(result.ok);
  assert.equal(result.receipt,undefined);
  assert.match(result.message,/未回收/);
  assert.equal(state.nextId,nextId);
  assert.deepEqual(state.pendingLoot,[]);
  assert.ok(!state.items.some(item=>ids.includes(item.id)));
  assert.ok(records.every(record=>record.weaponBindings.q===null));
  assert.ok(G.validateState(state));
});
