import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, validateState, autoArrangeCargo, collectLoot, FLEET_CARGO } from '../src/domain.js';
import { createOwnedItem, makeItemInstance } from '../src/item-instances.js';
import { getTradePrice, getTradeUnitPrice, getTradeView, quoteTrade, transact, getShop } from '../src/commerce.js';
import { MAX_MATERIAL_QUANTITY } from '../src/material-stacks.js';
import { getStoredMaterials, storeSpecialItem } from '../src/special-storage.js';
import { getNpcRecord } from '../src/npcs.js';

function material(state, quantity, type='refit_optics') {
  return createOwnedItem(state, type, null, null, 0, {quantity});
}
function store(state, quantity, type) {
  const receipt = storeSpecialItem(state, material(state, quantity, type));
  assert.ok(receipt.ok, receipt.message);
  return receipt.item;
}
function assertRejected(state, selection, message) {
  const before = structuredClone(state);
  const quote = quoteTrade(state, selection);
  assert.equal(quote.ok, false);
  assert.match(quote.message, message);
  const result = transact(state, selection);
  assert.equal(result.ok, false);
  assert.equal(result.message, quote.message);
  assert.deepEqual(state, before);
}

test('each sale draws its own quantity from cargo or storage and creates distinct buyback lots', () => {
  const state = createGame(31), stored = store(state,36), cargo = material(state,7);
  state.credits = 10000;
  state.items.push(cargo);
  assert.ok(autoArrangeCargo(state,[cargo.id]).ok);
  getShop(state).splice(0);
  const before = structuredClone(state);
  const selection = {sellIds:[stored.id,cargo.id],sellQuantities:{[stored.id]:12,[cargo.id]:3}};
  const {own, quote} = getTradeView(state, selection);
  assert.equal(own.includes(stored), false);
  assert.equal(own.includes(cargo), true);
  assert.equal(getTradeUnitPrice(state,stored,'sell'), 36);
  assert.equal(getTradePrice(state,stored,'sell'), 36*36);
  assert.equal(quote.sellTotal, 15*36);
  assert.deepEqual(state,before);
  const result = transact(state,selection);
  assert.ok(result.ok,result.message);
  assert.match(result.message,/售出 15 件/);
  assert.equal(state.credits,before.credits+15*36);
  assert.equal(stored.quantity,24);
  assert.deepEqual(cargo,{...before.items.find(i=>i.id===cargo.id),quantity:4});
  const loaded = structuredClone(state);
  assert.ok(validateState(loaded));
  const offers = getShop(loaded);
  assert.deepEqual(offers.map(i=>i.quantity).sort((a,b)=>a-b),[3,12]);
  assert.ok(offers.every(i=>!selection.sellIds.includes(i.id) && i.price===i.quantity*60));
  const buyback = transact(loaded,{buyIds:offers.map(i=>i.id)});
  assert.ok(buyback.ok,buyback.message);
  assert.equal(buyback.buyTotal,15*60);
  assert.equal(buyback.bought.length,1);
  assert.equal(buyback.bought[0].id,stored.id);
  assert.equal(getStoredMaterials(loaded)[0].quantity,39);
  assert.equal(loaded.items.find(i=>i.id===cargo.id).quantity,4);
  assert.ok(validateState(loaded));
});

test('only a whole cargo stack frees a cell for purchases, and ship parts are never for sale',()=>{
  const state = createGame(31), stored = store(state,4), cargo = material(state,4);
  const part = material(state,2,'hull_part_spinal');
  state.items = [cargo,part,...Array.from({length:FLEET_CARGO.usable-2},()=>createOwnedItem(state,'ai_basic'))];
  assert.ok(autoArrangeCargo(state,[cargo.id,part.id]).ok);
  const single = getShop(state).find(i=>i.type==='ai_basic');
  assertRejected(state,{sellIds:[part.id],sellQuantities:{[part.id]:1}},/零件/);
  assertRejected(state,{buyIds:[single.id],sellIds:[stored.id]},/我方货仓/);
  assertRejected(state,{buyIds:[single.id],sellIds:[cargo.id],sellQuantities:{[cargo.id]:3}},/我方货仓/);
  const result = transact(state,{buyIds:[single.id],sellIds:[cargo.id],sellQuantities:{[cargo.id]:4}});
  assert.ok(result.ok,result.message);
  assert.equal(state.items.length,FLEET_CARGO.usable);
  assert.equal(getShop(state).find(i=>i.id===cargo.id).quantity,4);
  assert.ok(validateState(state));
});

test('sorting in the trade window never merges into or out of a partially staged stack',()=>{
  const state=createGame(31), stored=store(state,12), cargo=material(state,7), third=material(state,2,'refit_core');
  state.pendingLoot=[cargo,third];
  for(const item of [cargo,third])assert.ok(collectLoot(state,item.id,{destination:'cargo'}).ok);
  for(const stack of [stored,cargo]){
    const offer={sellIds:[stack.id],sellQuantities:{[stack.id]:3}};
    const before=quoteTrade(state,offer);
    assert.ok(before.ok);
    assert.ok(autoArrangeCargo(state,offer.sellIds).ok);
    assert.deepEqual(quoteTrade(state,offer),before);
    assert.equal(stored.quantity,12);
    assert.equal(cargo.quantity,7);
    assert.ok(state.items.includes(cargo));
    assert.ok(getStoredMaterials(state).includes(third));
  }
  assert.ok(autoArrangeCargo(state).ok);
  assert.equal(stored.quantity,19);
  assert.equal(state.items.includes(cargo),false);
  assert.ok(validateState(state));
});

test('invalid, stale or unaffordable partial sales cannot change stock, funds, IDs or quantities',()=>{
  const state = createGame(31), stored = store(state,5);
  const request = {sellIds:[stored.id]};
  for (const value of [0,-1,6,1.1,NaN,Infinity,'1',null]) {
    assertRejected(state,{...request,sellQuantities:{[stored.id]:value}},/出售数量/);
  }
  for (const sellQuantities of [null,[],new Map(),{other:1}]) {
    assertRejected(state,{...request,sellQuantities},/出售数量/);
  }
  const selection = {...request,sellQuantities:{[stored.id]:3}};
  const record = getNpcRecord(state,quoteTrade(state,selection).npcId);
  record.credits = 100;
  assertRejected(state,selection,/对方资金不足/);
  record.credits = 1000;
  state.credits = 1e12;
  assertRejected(state,selection,/信用点.*上限/);
  state.credits = 100;
  state.nextId = Number.MAX_SAFE_INTEGER;
  assertRejected(state,selection,/物品实例/);
  assert.ok(transact(state,request).ok);
  assert.equal(getStoredMaterials(state).length,0);
  assertRejected(state,selection,/已变化/);
});

test('multiple incoming stacks use one storage slot and reserve capacity after simultaneous sales',()=>{
  const state = createGame(31), shop = getShop(state);
  const offers = ['first','second'].map(id=>makeItemInstance('refit_optics',{id,source:{quantity:2}}));
  shop.splice(0,shop.length,...offers);
  const buyIds = offers.map(i=>i.id);
  const saved = structuredClone(state);
  const first = transact(saved,{buyIds});
  assert.ok(first.ok);
  assert.equal(first.bought.length,1);
  assert.equal(first.bought[0].quantity,4);
  assert.equal(saved.nextId,state.nextId+1);
  assert.ok(validateState(saved));
  const stack = store(state,MAX_MATERIAL_QUANTITY-2);
  assertRejected(state,{buyIds},/上限/);
  const result = transact(state,{buyIds,sellIds:[stack.id],sellQuantities:{[stack.id]:2}});
  assert.ok(result.ok,result.message);
  assert.equal(stack.quantity,MAX_MATERIAL_QUANTITY);
  assert.equal(getShop(state)[0].quantity,2);
  assert.ok(validateState(state));
});

test('an overflow sale disposes only the selected quantity and needs no new ID',()=>{
  const state = createGame(31), stack = store(state,22);
  state.nextId = Number.MAX_SAFE_INTEGER;
  // A commodity counter does not put ordinary materials on its shelves.
  const sale = transact(state,{npcId:'commodity',sellIds:[stack.id],sellQuantities:{[stack.id]:3}});
  assert.ok(sale.ok,sale.message);
  assert.deepEqual(sale.discardedByShop,[stack.id]);
  assert.match(sale.message,/回收处理 3 件/);
  assert.equal(stack.quantity,19);
  assert.equal(state.nextId,Number.MAX_SAFE_INTEGER);
  assert.ok(validateState(state));
});

test('large material sales remain buyable after a save even when the lot price exceeds the old stock limit',()=>{
  const state=createGame(31), stack=store(state,MAX_MATERIAL_QUANTITY), units=2_000_000_000;
  const selection={sellIds:[stack.id], sellQuantities:{[stack.id]:units}};
  getShop(state).splice(0);
  getNpcRecord(state,quoteTrade(state,selection).npcId).credits=5e11;
  const result=transact(state,selection);
  assert.ok(result.ok,result.message);
  assert.equal(result.sellTotal,units*36);
  assert.equal(stack.quantity,MAX_MATERIAL_QUANTITY-units);
  const loaded=JSON.parse(JSON.stringify(state));
  assert.ok(validateState(loaded));
  const [lot]=getShop(loaded);
  assert.equal(lot.quantity,units);
  assert.equal(lot.price,units*60);
  loaded.credits=lot.price;
  assert.ok(transact(loaded,{buyIds:[lot.id]}).ok);
  assert.equal(getStoredMaterials(loaded)[0].quantity,MAX_MATERIAL_QUANTITY);
  assert.ok(validateState(loaded));
});
