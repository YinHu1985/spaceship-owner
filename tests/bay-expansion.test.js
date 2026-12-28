import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/domain.js';
import { createOwnedItem } from '../src/item-instances.js';
import { renderHangar } from '../src/ui/views/hangar.js';
import { renderUpgrade } from '../src/ui/views/dialogs.js';
import { renderTradePage } from '../src/ui/views/commerce.js';
import { getCommercialNpcs } from '../src/npcs.js';

const copy=state=>JSON.parse(JSON.stringify(state));
function denied(state,key,index){
  const before=copy(state);
  assert.equal(G.upgrade(state,key,index).ok,false);
  assert.deepEqual(copy(state),before);
}

test('one arbitrary hull cell unlocks only that coordinate, allows fitting there and survives reload',()=>{
  const s=G.createGame(12),prior=G.shipBayRows(s.ship);
  s.scrap=0;s.fleet.parts.spinal=0;
  assert.ok(G.upgrade(s,'grid',59).ok);
  assert.equal(G.shipBaySize(s.ship).usable,29);
  assert.equal(s.ship.gridHeight,8);
  for(let n=0;n<64;n++){
    const x=n%8,y=Math.floor(n/8);
    assert.equal(G.isCellAvailable(s,x,y),n===59||prior[y]?.[x]==='#');
  }
  const item=createOwnedItem(s,'ai_basic');
  s.items.push(item);
  assert.ok(G.placeItem(s,item.id,3,7).ok);
  assert.ok(G.validateState(copy(s)));
  for(const index of [undefined,0,3,59,-1,64,32.5,'32'])denied(s,'grid',index);
  for(const cells of [[3,59],[59,59],[59,-1],[60],[59,100],true,null,{}]){
    const bad=copy(s);
    bad.ship.expandedCells=cells;
    assert.equal(G.validateState(bad),false);
  }
});

test('partial and complete legacy hull tiers keep every paid cell, even on a reserve',()=>{
  const state=G.createGame(26);
  state.credits=50000;state.scrap=500;state.fleet.parts.guardian=10;
  const id=G.buyShip(state,'guardian').shipId;
  const reserve=state.fleet.ships[0].ship;
  for(const grid of [1,2,3]){
    const old=copy(state);
    for(const ship of [old.ship,old.fleet.ships[0].ship]){
      ship.upgrades.grid=grid;
      ship.gridHeight=G.hullDimensions(ship.hullType,grid).main.height;
    }
    assert.ok(G.validateState(old));
    for(const ship of [old.ship,old.fleet.ships[0].ship]){
      assert.deepEqual(G.shipBayRows(ship),G.hullRows(ship.hullType,grid));
      const info=G.getUpgradeInfo(G.getShipLoadout(old,ship.id),'grid');
      assert.equal(info.credits,60+grid*8*10);
      assert.equal(info.maxed,grid===3);
      const index=Array.from({length:80},(_,i)=>i).find(n=>G.canExpandCell(ship,n));
      assert.equal(G.runShipCommand(old,ship.id,G.upgrade,'grid',index).ok,grid<3);
      assert.equal(G.shipBaySize(ship).usable,28+grid*8+(grid<3?1:0));
      assert.ok(G.validateState(copy(old)));
    }
  }
  assert.ok(G.runShipCommand(state,id,G.upgrade,'grid',9).ok);
  assert.deepEqual(reserve.expandedCells,[9]);
  assert.equal(G.shipBaySize(state.ship).usable,28);
  assert.ok(G.pilotShip(state,id).ok);
  assert.deepEqual(state.ship.expandedCells,[9]);
  const forged=copy(state);
  forged.fleet.ships[0].ship.expandedCells=[3];
  assert.equal(G.validateState(forged),false);
});

test('shared rows add eight real cargo cells, preserve holdings, climb in price and obey the packing limit',()=>{
  const state=G.createGame(73);
  state.credits=50000;state.scrap=500;state.fleet.parts.guardian=10;
  const id=G.buyShip(state,'guardian').shipId;
  const items=copy(state.items);
  for(let row=8;row<G.MAX_CARGO_ROWS;row++){
    const before=state.credits;
    assert.ok(G.runShipCommand(state,id,G.upgrade,'cargo',row).ok);
    assert.equal(state.credits,before-400-200*(row-8));
    assert.deepEqual(G.getCargoSize(state),{width:8,height:row+1});
    assert.deepEqual(copy(state.items),items);
    assert.ok(G.validateState(copy(state)));
    denied(state,'cargo',row);
  }
  assert.equal(G.getUpgradeInfo(state,'cargo').maxed,true);
  denied(state,'cargo',G.MAX_CARGO_ROWS);
  const item=createOwnedItem(state,'refit_actuator');
  state.items.push(item);
  assert.ok(G.placeCargoItem(state,item.id,7,15).ok);
  assert.ok(G.pilotShip(state,id).ok);
  assert.equal(G.getCargoSize(state).height,16);
  assert.equal(G.shipBaySize(state.ship).usable,28);
  assert.ok(G.validateState(copy(state)));
  const npcId=getCommercialNpcs(state)[0].id;
  const html=renderTradePage({state,stats:G.computeStats(state),ui:{page:'trade',npcId,facility:'shop',buy:[],sell:[]}});
  assert.match(html,/id="own-trade-grid"[^>]*data-rows="16"/);
  for(const height of [8,16.5,17]){
    const forged=copy(state);forged.cargo.height=height;
    assert.equal(G.validateState(forged),false);
  }
});

test('bay purchases require docking, no pending loot and enough credits, without charging on refusal',()=>{
  for(const change of [
    s=>G.setDocked(s,false),s=>s.credits=59,s=>s.pendingLoot.push(createOwnedItem(s,'beam')),s=>s.encounter={phase:'combat'},
  ]){
    const state=G.createGame(29);
    change(state);
    denied(state,'grid',32);
    denied(state,'cargo',8);
    for(const key of ['grid','cargo']){
      const preview=renderUpgrade({state,key,index:32});
      assert.match(preview,/data-action="buy-upgrade"[^>]*disabled/);
    }
  }
  const state=G.createGame(29);
  G.setDocked(state,false);
  const html=renderHangar({state,ui:{page:'hangar',selected:null},stats:G.computeStats(state)});
  for(const key of ['grid','cargo'])assert.match(html,new RegExp('data-key="'+key+'"[^>]*disabled'));
});
