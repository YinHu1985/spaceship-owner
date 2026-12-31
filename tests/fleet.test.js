import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/domain.js';
import { createOwnedItem } from '../src/item-instances.js';
import { createSaveRepository } from '../src/platform/save-storage.js';
import { SALVAGE_HULLS, rollHullParts } from '../src/fleet-rules.js';
import { ENEMY_HULL_TYPES } from '../src/enemy-types.js';

function fleet(types=['carrier','phase']){
  const state=G.createGame(42);
  state.credits=50000;
  for(const key of types){
    state.fleet.parts[key]+=3;
    const result=G.buyShip(state,key);
    assert.ok(result.ok,result.message);
    if(state.fleet.wingIds.length<2)assert.ok(G.toggleEscort(state,result.shipId).ok);
  }
  return state;
}

test('purchases, hull and navigation upgrades charge only the matching parts and reject shortages atomically',()=>{
  const s=fleet([]);
  assert.equal(s.fleet.parts.spinal,2);
  s.fleet.parts.carrier=80;
  const offer=G.getShipOffer(s,'assault');
  assert.equal(offer.scrap,undefined);
  assert.equal(s.scrap,0);
  const before=structuredClone(s);
  assert.equal(G.buyShip(s,'assault').ok,false);
  assert.deepEqual(s,before);
  s.fleet.parts.assault=offer.parts;
  assert.ok(G.buyShip(s,'assault').ok);
  assert.equal(s.fleet.parts.assault,0);
  assert.equal(s.credits,before.credits-offer.credits);
  assert.equal(s.scrap,before.scrap);
  assert.equal(s.fleet.ships[0].items.length,offer.moduleCount);
  assert.equal(s.fleet.parts.carrier,80);
  for(const key of ['hull','scanner']){
    s.fleet.parts.spinal=0;
    const snapshot=structuredClone(s);
    assert.equal(G.upgrade(s,key).ok,false);
    assert.deepEqual(s,snapshot);
    const prices=[1,1,2,2,3];
    s.fleet.parts.spinal=prices.reduce((a,b)=>a+b);
    for(const price of prices){
      assert.equal(G.getUpgradeInfo(s,key).parts,price);
      assert.ok(G.upgrade(s,key).ok);
      assert.equal(s.scrap,0);
    }
    assert.equal(s.fleet.parts.spinal,0);
    assert.equal(G.upgrade(s,key).ok,false);
    assert.deepEqual(s.cargo,{width:8,height:8,version:1});
  }
  assert.equal(s.fleet.parts.carrier,80);
  assert.ok(G.validateState(s));
});

test('full fleet cargo survives commissioning, swapping a pilot with an escort, retiring and deploying a replacement',()=>{
  const s=fleet(['energy','phase','spinal']);
  s.items=s.items.filter(item=>item.x!==null);
  for(let y=0;y<8;y++)for(let x=0;x<8;x++){
    const item=createOwnedItem(s,'ai_basic');item.cargoX=x;item.cargoY=y;
    s.items.push(item);
  }
  const hold=s.cargo,items=G.getCargoItems(s),primary=s.ship.id;
  const [a,b,c]=s.fleet.ships.map(v=>v.ship.id);
  assert.equal(G.toggleEscort(s,c).ok,false);
  assert.equal(G.toggleEscort(s,primary).ok,false);
  assert.ok(G.pilotShip(s,b).ok);
  assert.deepEqual(s.fleet.wingIds,[a,primary]);
  assert.ok(G.toggleEscort(s,a).ok);
  assert.ok(G.toggleEscort(s,c).ok);
  assert.ok(G.pilotShip(s,a).ok);
  assert.deepEqual(G.getBattleEscorts(s).map(v=>v.ship.id),[primary,c]);
  s.fleet.parts.phase+=3;
  assert.ok(G.buyShip(s,'phase').ok);
  assert.equal(s.cargo,hold);
  assert.deepEqual(G.getCargoItems(s),items);
  assert.ok(G.getCargoItems(s).every((i,index)=>i===items[index]));
  let stored;
  const repo=createSaveRepository({setItem(_,value){stored=value;},getItem(){return stored;}});
  assert.ok(repo.save(s));
  const loaded=repo.load();
  assert.ok(loaded);
  assert.deepEqual(loaded.fleet,s.fleet);
  assert.deepEqual(G.getCargoItems(loaded),items);
});

test('load checks fleet, item and ship identities, parts, hull damage, size and formation membership',()=>{
  const original=fleet(['carrier','carrier','assault']);
  for(const corrupt of [
    s=>s.fleet.ships[0].items[0].id=s.items[0].id,
    s=>s.fleet.ships[1].ship.id=s.ship.id,
    s=>s.fleet.ships[0].items.push(G.getCargoItems(s)[0]),
    s=>s.fleet.ships[0].ship.gridHeight++,
    s=>s.fleet.ships[0].hull=0,
    s=>s.fleet.parts.phase=-1,
    s=>s.fleet.wingIds.push('ship-4'),
    s=>s.fleet.wingIds[1]=s.fleet.wingIds[0],
    s=>s.fleet.wingIds[1]=s.ship.id,
    s=>s.fleet.wingIds[0]='ship-24',
    s=>s.cargo.height=6,
  ]){
    const state=structuredClone(original);
    corrupt(state);
    assert.equal(G.validateState(state),false,String(corrupt));
  }
});

test('every hull has deterministic but non-guaranteed sources, with commander model and part type in sync',()=>{
  assert.deepEqual(new Set(Object.values(SALVAGE_HULLS)),new Set(Object.keys(G.HULL_TYPES)));
  for(const [modelId,type] of Object.entries(SALVAGE_HULLS)){
    if(ENEMY_HULL_TYPES[modelId])assert.equal(type,ENEMY_HULL_TYPES[modelId]);
    let hits=0;
    for(let id=1;id<=150;id++){
      const enemy={id,modelId,boss:!!ENEMY_HULL_TYPES[modelId]};
      const result=rollHullParts(21,enemy,'weapon');
      assert.deepEqual(result,rollHullParts(21,enemy,'weapon'));
      assert.equal(rollHullParts(21,enemy,'exhaustion'),null);
      if(!result)continue;
      hits++;
      assert.equal(result.type,type);
      assert.ok(result.count>0);
    }
    assert.ok(hits>0&&hits<150,modelId);
  }
});

test('only victory queues parts for collection, and a disabled escort keeps its equipment',()=>{
  for(const victory of [true,false]){
    const s=fleet(),[a,b]=s.fleet.ships,modules=structuredClone(b.items);
    assert.ok(G.moveTo(s,'n2').ok);
    const result={victory,hull:85,kills:6,bosses:1,hullParts:{carrier:2,phase:1,foo:3,energy:-1},
      escorts:[{shipId:b.ship.id,hull:0},{shipId:a.ship.id,hull:51}]};
    const receipt=G.completeBattle(s,result);
    assert.ok(receipt.ok);
    assert.equal(s.fleet.parts.carrier,0);
    assert.equal(s.fleet.parts.phase,0);
    const parts=s.pendingLoot.filter(item=>G.CATALOG[item.type].hullPart);
    assert.deepEqual(parts.map(item=>[item.type,item.quantity]),victory?[['hull_part_carrier',2],['hull_part_phase',1]]:[]);
    assert.ok(G.validateState(structuredClone(s)));
    for(const item of parts)assert.ok(G.collectLoot(s,item.id).ok);
    assert.equal(s.fleet.parts.carrier,victory?2:0);
    assert.equal(s.fleet.parts.phase,victory?1:0);
    assert.equal(s.fleet.parts.energy,0);
    assert.equal(s.fleet.parts.foo,undefined);
    assert.equal(a.hull,51);
    assert.equal(b.hull,1);
    assert.deepEqual(b.items,modules);
    assert.deepEqual(s.fleet.wingIds,[a.ship.id]);
    const before=structuredClone(s);
    assert.equal(G.completeBattle(s,result).ok,false);
    assert.deepEqual(s,before);
    assert.ok(G.validateState(s));
    if(!victory){
      assert.ok(G.repairShip(s,b.ship.id).ok);
      assert.equal(b.hull,G.computeStats(b).maxHull);
      assert.equal(a.hull,51);
    }
  }
});

test('fleet purchases charge dedicated parts before spending only the remainder from cargo',()=>{
  const state=fleet([]);
  state.fleet.parts.carrier=1;
  const parts=createOwnedItem(state,'hull_part_carrier',null,null,0,{quantity:3});
  state.pendingLoot.push(parts);
  assert.ok(G.collectLoot(state,parts.id,{destination:'cargo'}).ok);
  const before=structuredClone(state);
  assert.equal(G.getShipOffer(state,'carrier').ownedParts,4);
  assert.deepEqual(state,before);
  assert.ok(G.buyShip(state,'carrier').ok);
  assert.equal(state.fleet.parts.carrier,0);
  assert.equal(parts.quantity,1);
  assert.ok(state.items.includes(parts));
  assert.equal(G.getShipOffer(state,'carrier').ownedParts,1);
  const after=structuredClone(state);
  assert.equal(G.buyShip(state,'carrier').ok,false);
  assert.deepEqual(state,after);
  assert.ok(G.validateState(state));
});

test('retreat commits current per-ship health once on escape, never on a failed attempt',()=>{
  const s=fleet();
  G.moveTo(s,'n2');
  const flight={hull:80,escorts:[{shipId:s.fleet.wingIds[0],hull:12},{shipId:s.fleet.wingIds[1],hull:0}]};
  const outcomes=new Set();
  for(let seed=1;seed<100&&outcomes.size<2;seed++){
    const next=structuredClone(s);
    next.encounter.seed=seed;
    const result=G.escapeEncounter(next,flight);
    outcomes.add(result.escaped);
    if(!result.escaped){assert.deepEqual(next.fleet,s.fleet);continue;}
    assert.equal(next.hull,80);
    assert.deepEqual(next.fleet.ships.map(e=>e.hull),[12,1]);
    assert.deepEqual(next.fleet.wingIds,s.fleet.wingIds.slice(0,1));
  }
  assert.equal(outcomes.size,2);
});
