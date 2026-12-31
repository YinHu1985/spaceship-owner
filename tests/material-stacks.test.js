import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/domain.js';
import {createOwnedItem} from '../src/item-instances.js';
import {countUnits} from '../src/material-stacks.js';
import {materialCounts,overlimitAffix} from '../src/refit.js';
import {renderLoot,renderLootDiscard} from '../src/ui/views/dialogs.js';
import {renderCargoGrid} from '../src/cargo-ui.js';

function item(state,type='refit_conductor',quantity){
  return createOwnedItem(state,type,null,null,0,quantity?{quantity}:{});
}
function roundTrip(state){
  const restored=JSON.parse(JSON.stringify(state));
  assert.ok(G.validateState(restored));
  return restored;
}

test('full cargo accepts automatic storage and explicit merges, and failed manual placement keeps the loot',()=>{
  const state=G.createGame(3),stack=item(state,undefined,4);
  state.items=Array.from({length:G.FLEET_CARGO.usable-1},()=>item(state,'ai_basic'));
  assert.ok(G.autoArrangeCargo(state).ok);
  const pending=[item(state),item(state,undefined,6),item(state,'refit_optics')];
  state.pendingLoot=[stack,...pending];
  assert.ok(G.collectLoot(state,stack.id,{destination:'cargo'}).ok);
  assert.ok(G.collectLoot(state,pending[0].id).ok);
  assert.equal(G.collectLoot(state,pending[0].id).ok,false);
  assert.equal(G.specialQuantity(state,stack.type),1);
  assert.ok(G.collectLoot(state,pending[1].id,{x:stack.cargoX,y:stack.cargoY,rotation:0}).ok);
  assert.equal(stack.quantity,10);
  assert.equal(state.items.length,G.FLEET_CARGO.usable);
  const before=structuredClone(state);
  assert.equal(G.collectLoot(state,pending[2].id,{destination:'cargo'}).ok,false);
  assert.deepEqual(state,before);
  assert.ok(G.collectLoot(state,pending[2].id).ok);
  assert.equal(G.specialQuantity(state,'refit_optics'),1);
  assert.equal(materialCounts(roundTrip(state)).refit_conductor,11);
  assert.match(renderCargoGrid({items:state.items}),/cargo-quantity"[^>]*>×10</);
  assert.ok(G.autoArrangeCargo(state).ok);
  assert.equal(state.items.length,G.FLEET_CARGO.usable-1);
  assert.equal(G.specialQuantity(roundTrip(state),stack.type),11);
});

test('manually merged legacy stacks use one cell and overlimit deducts the exact recipe',()=>{
  const state=G.createGame(42),beam=item(state,'beam'),optics=item(state,'refit_optics',9);
  const conductor=item(state),other=item(state,undefined,4);
  beam.affixes={power:1,rate:.5};
  state.credits=2000;
  state.items=[beam,optics,conductor,item(state,'refit_core',4)];
  assert.ok(G.autoArrangeCargo(state).ok);
  assert.equal(state.items.length,1);
  assert.ok(G.withdrawSpecial(state,conductor.type).ok);
  state.pendingLoot=[other];
  assert.ok(G.collectLoot(state,other.id,{x:7,y:7,rotation:0}).ok);
  assert.equal(materialCounts(state).refit_conductor,5);
  assert.ok(G.placeCargoItem(state,other.id,conductor.cargoX,conductor.cargoY).ok);
  assert.equal(state.items.length,2);
  assert.equal(conductor.quantity,5);
  assert.ok(overlimitAffix(state,beam.id,'power').ok);
  assert.equal(conductor.quantity,1);assert.equal(optics.quantity,1);
  assert.equal(state.credits,500);
  assert.equal(materialCounts(state).refit_core,0);
  assert.equal(materialCounts(roundTrip(state)).refit_conductor,1);
  const before=structuredClone(state);
  assert.equal(overlimitAffix(state,beam.id,'power').ok,false);
  assert.deepEqual(state,before);
});

test('arranging from another ship stores matching stacks but preserves differently protected cargo',()=>{
  const state=G.createGame(98);
  state.credits=50000;state.scrap=500;state.fleet.parts.guardian=12;
  const ship=G.buyShip(state,'guardian');
  assert.ok(ship.ok);
  const units=[item(state),item(state),item(state,undefined,4),{...item(state),protected:true}];
  state.items.push(...units);
  assert.ok(G.runShipCommand(state,ship.shipId,G.autoArrangeCargo).ok);
  const loaded=roundTrip(state);
  const cargo=G.getCargoItems(loaded).filter(i=>i.type==='refit_conductor');
  assert.equal(cargo.length,1);
  assert.equal(cargo[0].id,units[3].id);
  assert.equal(cargo[0].protected,true);
  assert.equal(G.specialQuantity(loaded,'refit_conductor'),6);
  assert.equal(materialCounts(loaded).refit_conductor,7);
});

test('buffer preserves full stacks, custom gear and dormant bindings until explicit discard',()=>{
  let state=G.createGame(7);
  const gun=state.items.find(i=>i.type==='beam'&&i.x!==null);
  const stack=item(state,'refit_core',8);
  state.pendingLoot=[stack];
  assert.ok(G.collectLoot(state,stack.id,{destination:'cargo'}).ok);
  assert.ok(G.bindWeapon(state,'q',gun.id).ok);
  assert.equal(G.moveToLootBuffer(state,gun.id).ok,false);
  assert.ok(G.toCargo(state,gun.id).ok);
  const stored=renderLoot({state,ui:{selected:stack.id},selected:stack});
  assert.match(stored,/data-action="loot-buffer"/);
  assert.doesNotMatch(stored,/data-action="discard(?:-confirm)?"/);
  assert.match(stored,/data-loot-buffer/);
  for(const id of [gun.id,stack.id])assert.ok(G.moveToLootBuffer(state,id).ok);
  assert.equal(G.moveToLootBuffer(state,stack.id).ok,false);
  assert.equal(countUnits(state.pendingLoot),9);
  assert.match(renderLootDiscard(state),/暂存区的 9 件[^]*稳态晶核 ×8/);
  state=roundTrip(state);
  assert.equal(state.weaponBindings.q,gun.id);
  for(const id of [stack.id,gun.id])assert.ok(G.collectLoot(state,id).ok);
  assert.equal(materialCounts(state).refit_core,8);
  assert.equal(G.specialQuantity(state,stack.type),8);
  assert.equal(G.getCargoItems(state).some(i=>i.id===stack.id),false);
  assert.equal(state.weaponBindings.q,gun.id);
  assert.equal(state.pendingLoot.length,0);
  assert.ok(G.moveToLootBuffer(state,gun.id).ok);
  assert.ok(G.discardPendingLoot(state).ok);
  assert.equal(state.weaponBindings.q,null);
  assert.ok(G.validateState(state));
});

test('trading whole stacks preserves quantity and price, even when a buyback bypasses a full hold',()=>{
  const state=G.createGame(7),stack=item(state,'refit_conductor',5);
  const npcId='traveler';
  state.credits=10000;
  state.items.push(stack);
  assert.ok(G.autoArrangeCargo(state).ok);
  const sale=G.transact(state,{npcId,sellIds:[stack.id]});
  assert.ok(sale.ok,sale.message);
  assert.match(sale.message,/售出 5 件/);
  assert.equal(sale.sellTotal,5*24);
  const stock=G.getShop(state,npcId).find(i=>i.id===stack.id);
  assert.equal(stock.quantity,5);assert.equal(stock.price,5*40);
  const owned=item(state,stack.type,3);
  state.items=[owned,...Array.from({length:G.FLEET_CARGO.usable-1},()=>item(state,'ai_basic'))];
  assert.ok(G.autoArrangeCargo(state,[owned.id]).ok);
  const before=structuredClone(state),selection={npcId,buyIds:[stock.id]};
  assert.equal(G.quoteTrade(state,selection).buyTotal,5*40);
  assert.deepEqual(state,before);
  const result=G.transact(state,selection);
  assert.ok(result.ok,result.message);
  assert.match(result.message,/买入 5 件/);
  assert.equal(owned.quantity,3);
  assert.equal(result.bought[0],state.storedMaterials.find(i=>i.type===owned.type));
  assert.equal(result.bought[0].quantity,5);
  assert.equal(materialCounts(roundTrip(state)).refit_conductor,8);
  assert.equal(state.items.length,G.FLEET_CARGO.usable);
});

test('only stackable supplies can carry a positive integer quantity and a sealed shipment stays in cargo',()=>{
  for(const [type,quantity] of [['refit_optics',-1],['refit_core',0],['refit_weave',1.5],['beam',3],['refit_actuator',Number.MAX_SAFE_INTEGER],['hull_part_spinal',0]]){
    const state=G.createGame(3);
    state.pendingLoot=[{...item(state,type),quantity}];
    assert.equal(G.validateState(state),false);
  }
  const state=G.createGame(3);
  const job=G.getContractBoard(state).offers.find(o=>o.kind==='freight');
  assert.ok(G.acceptContract(state,job.id).ok);
  const before=structuredClone(state);
  assert.equal(G.moveToLootBuffer(state,state.items.find(i=>i.shipment).id).ok,false);
  assert.deepEqual(state,before);
});
