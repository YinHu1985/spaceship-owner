import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/game.js';
import {canFitCargo,packCargo,validCargoLayout} from '../src/cargo.js';
import {getCommercialNpcs} from '../src/npcs.js';

const module=(id,type='ai_basic',cargoX=0,cargoY=0)=>({id,type,x:null,y:null,cargoX,cargoY,rotation:0,upgradeLevel:0,statBonuses:{},mode:G.defaultItemMode(type)});
const singles=(width,height,prefix='single')=>Array.from({length:width*height},(_,i)=>module(`${prefix}-${i}`,'ai_basic',i%width,Math.floor(i/width)));
const fillOwned=s=>{
  const size=G.getCargoSize(s);
  assert.deepEqual(size,{width:8,height:8});
  s.items=s.items.filter(i=>i.x!==null).concat(singles(size.width,size.height));
};
function fillShop(s,npcId,width=8,height=6){const stock=G.getShop(s,npcId);stock.splice(0,stock.length,...singles(width,height,'stock-full').map(i=>({...i,price:360})));return G.getShop(s,npcId);}
const snapshot=s=>JSON.stringify(s);

test('cargo footprints use real irregular cells, preserve holes, and rotate within fixed dimensions',()=>{
  const size={width:3,height:2},items=[module('corner','ai_basic',1,0),module('edge','ai_basic',2,1)],reactor=module('reactor','reactor');
  assert.equal(canFitCargo(items,size,reactor,0,0,0),true,'a reactor L may surround an occupied empty corner');
  assert.equal(canFitCargo(items,size,reactor,0,0,1),false);
  assert.equal(canFitCargo(items,size,reactor,-1,0,0),false);
  assert.equal(canFitCargo(items,size,reactor,2,0,0),false);
  const rail=module('rail','railgun');
  assert.deepEqual(packCargo([rail],{width:3,height:2}),[{id:'rail',cargoX:0,cargoY:0,rotation:1}]);
  assert.equal(packCargo([rail],{width:6,height:1}),null);
  assert.equal(packCargo([module('stale','cannon_red')],size),null);
  assert.deepEqual(reactor,module('reactor','reactor'),'planning leaves original instances untouched');
});

test('a full hold rejects direct discard and allows unloading into space freed by a sale',()=>{
  const s=G.createGame(41),weapon=s.items.find(i=>i.type==='beam');fillOwned(s);
  const before=snapshot(s);assert.equal(G.toCargo(s,weapon.id).ok,false);assert.equal(snapshot(s),before);
  assert.equal(G.placeCargoItem(s,'single-0',1,0,0).ok,false);assert.equal(snapshot(s),before);
  for(const id of ['single-0',weapon.id]){
    assert.equal(G.discardItem(s,id).ok,false);
    assert.equal(snapshot(s),before);
  }
  assert.ok(G.transact(s,{sellIds:['single-0','single-8','single-16']}).ok);
  assert.equal(G.placeCargoItem(s,weapon.id,0,0,0).ok,true);assert.equal(weapon.x,null);assert.equal(weapon.cargoX,0);assert.ok(G.computeStats(s).weapons.every(w=>w.id!==weapon.id));
  assert.equal(G.placeCargoItem(s,weapon.id,0,0,1).ok,false);assert.equal(weapon.rotation,0);
  const unloaded=snapshot(s);
  assert.equal(G.discardItem(s,weapon.id).ok,false);assert.equal(snapshot(s),unloaded);
  assert.equal(G.validateState(s),true);
});

test('trade rejects installed items and lack of player space without spending, allocating IDs or changing either inventory',()=>{
  const s=G.createGame(17);s.credits=50000;const shop=G.getShop(s),offer=shop.find(i=>i.type==='beam');
  assert.equal(G.quoteTrade(s,{sellIds:[s.items[0].id]}).ok,false);assert.match(G.transact(s,{sellIds:[s.items[0].id]}).message,/已安装/);
  fillOwned(s);const before=snapshot(s),quote=G.quoteTrade(s,{buyIds:[offer.id]});
  assert.equal(quote.ok,false);assert.equal(quote.buyTotal,offer.price);assert.match(quote.message,/我方货仓没有足够空间/);
  assert.equal(G.transact(s,{buyIds:[offer.id]}).ok,false);assert.equal(snapshot(s),before);
  assert.equal(G.transact(s,{buyIds:[offer.id],sellIds:['single-0']}).ok,false);assert.equal(snapshot(s),before,'one free square cannot hold a two-cell gun');
  const swap=G.transact(s,{buyIds:[offer.id],sellIds:['single-0','single-8','single-16']});assert.equal(swap.ok,true);
  assert.equal(swap.bought[0].cargoX,0);assert.equal(swap.bought[0].cargoY,0);assert.equal(G.validateState(s),true);
});

test('a full shop keeps buying and permanently removes goods it cannot display',()=>{
  const s=G.createGame(3),stock=fillShop(s,'standard',8,10),cargo=G.getCargoItems(s)[0],credits=s.credits;
  const quote=G.quoteTrade(s,{sellIds:[cargo.id]});assert.equal(quote.ok,true);assert.deepEqual(quote.discardedByShop,[cargo.id]);
  const result=G.transact(s,{sellIds:[cargo.id]});assert.equal(result.ok,true);assert.equal(s.credits,credits+result.sellTotal);
  assert.equal(stock.length,80);assert.ok(!stock.some(i=>i.id===cargo.id));assert.ok(!s.items.some(i=>i.id===cargo.id));
  assert.equal(G.validateState(s),true);assert.equal(G.getShop(s).length,80);assert.ok(!G.getShop(s).some(i=>i.id===cargo.id));
});

test('a full adventurer rejects incoming goods, but simultaneous outgoing goods free capacity on both sides',()=>{
  const s=G.createGame(7),npc=getCommercialNpcs(s).find(n=>n.kind==='traveler');s.credits=50000;fillOwned(s);const shop=fillShop(s,npc.id),before=snapshot(s);
  const refusal=G.transact(s,{npcId:npc.id,sellIds:['single-0']});assert.equal(refusal.ok,false);assert.match(refusal.message,/对方货仓没有足够空间/);assert.match(refusal.message,/卖给商店/);assert.equal(snapshot(s),before);
  const swap=G.transact(s,{npcId:npc.id,buyIds:[shop[0].id],sellIds:['single-0']});assert.equal(swap.ok,true);
  assert.equal(G.getCargoItems(s).length,64);assert.equal(shop.length,48);assert.ok(shop.some(i=>i.id==='single-0'));assert.equal(G.validateState(s),true);
});

test('rewards wait for explicit collection, survive reload, preserve customization and cannot be claimed twice',()=>{
  const s=G.createGame(22);assert.equal(G.moveTo(s,'n2').ok,true);const count=s.items.length;
  const win=G.completeBattle(s,{victory:true,hull:100,kills:5,bosses:1});assert.equal(win.ok,true);assert.equal(win.loot.length,1);assert.equal(s.items.length,count);assert.equal(s.pendingLoot.length,1);
  assert.equal(G.completeBattle(s,{victory:true,hull:100,kills:5,bosses:1}).ok,false);
  const item=s.pendingLoot[0];item.upgradeLevel=2;item.statBonuses={};
  const restored=JSON.parse(JSON.stringify(s));assert.equal(G.validateState(restored),true);assert.deepEqual(restored.pendingLoot,s.pendingLoot);
  assert.match(G.moveTo(restored,'n0').message,/待收取/);assert.equal(G.newSector(restored).ok,false);
  const collected=G.collectLoot(restored,item.id);assert.equal(collected.ok,true);assert.equal(collected.item.id,item.id);assert.equal(collected.item.upgradeLevel,2);assert.equal(restored.pendingLoot.length,0);
  assert.equal(G.collectLoot(restored,item.id).ok,false);assert.equal(G.validateState(restored),true);
});

test('a full reward window never force-adds items, and discarded pending goods cannot reappear',()=>{
  const s=G.createGame(4);fillOwned(s);const reward={...module('reward','armor'),cargoX:null,cargoY:null};s.pendingLoot=[reward];
  const before=snapshot(s);assert.equal(G.collectLoot(s,reward.id).ok,false);assert.equal(snapshot(s),before);
  assert.equal(G.collectLoot(s,reward.id,{x:0,y:0,rotation:0}).ok,false);assert.equal(snapshot(s),before);
  assert.equal(G.discardPendingLoot(s,['unknown']).ok,false);assert.equal(snapshot(s),before);
  assert.equal(G.discardPendingLoot(s,[reward.id,'single-0']).ok,false);assert.equal(snapshot(s),before);
  assert.equal(G.discardItem(s,'single-0').ok,false);assert.equal(snapshot(s),before);
  assert.equal(G.discardItem(s,reward.id).ok,false);assert.equal(snapshot(s),before);
  assert.equal(G.discardPendingLoot(s).ok,true);assert.equal(s.pendingLoot.length,0);assert.equal(G.collectLoot(s,reward.id).ok,false);assert.equal(G.validateState(s),true);
});

test('legacy unlimited cargo migrates without deleting instances and the migration is idempotent',()=>{
  const s=G.createGame(6);delete s.cargo;delete s.pendingLoot;
  for(const item of s.items){delete item.cargoX;delete item.cargoY;}
  for(let i=0;i<70;i++)s.items.push({...module(`legacy-${i}`),cargoX:undefined,cargoY:undefined,upgradeLevel:i%3});
  const owned=new Map(s.items.map(i=>[i.id,structuredClone(i)]));assert.equal(G.validateState(s),true);assert.ok(s.pendingLoot.length>0);
  assert.equal(s.items.length+s.pendingLoot.length,owned.size);assert.ok(validCargoLayout(G.getCargoItems(s),G.getCargoSize(s)));
  for(const item of [...s.items,...s.pendingLoot]){assert.equal(item.upgradeLevel,owned.get(item.id).upgradeLevel);assert.deepEqual(item.statBonuses,owned.get(item.id).statBonuses);}
  const before=snapshot(s);assert.equal(G.validateState(s),true);assert.equal(snapshot(s),before);
  const broken=structuredClone(s);broken.pendingLoot[0].id=broken.items[0].id;assert.equal(G.validateState(broken),false);
  const overlap=G.createGame(2),cargo=G.getCargoItems(overlap);cargo[1].cargoX=cargo[0].cargoX;cargo[1].cargoY=cargo[0].cargoY;assert.equal(G.validateState(overlap),false);
});

test('collection and every cargo mutation remain unavailable during active combat',()=>{
  const s=G.createGame(5),item=G.getCargoItems(s)[0];G.moveTo(s,'n2');s.encounter.phase='combat';s.pendingLoot=[{...module('waiting'),cargoX:null,cargoY:null}];const before=snapshot(s);
  for(const action of [()=>G.toCargo(s,s.items[0].id),()=>G.placeCargoItem(s,item.id,0,3),()=>G.autoArrangeCargo(s),()=>G.discardItem(s,item.id),()=>G.collectLoot(s,'waiting'),()=>G.discardPendingLoot(s)])assert.equal(action().ok,false);
  assert.equal(snapshot(s),before);
});

test('travel, repairs and rescue leave dormant fuel untouched and out of income',()=>{
  const s=G.createGame(42);s.map.currentId='n1';s.fuel=3;
  const check=result=>{
    assert.equal(result.ok,true,result.message);
    assert.equal(s.fuel,3);
    assert.equal(Object.hasOwn(result.income||{},'fuel'),false);
  };
  check(G.moveTo(s,'n0'));
  s.hull=80;assert.equal(G.repair(s).ok,false);
  check(G.setDocked(s,true));check(G.repair(s));
  check(G.setDocked(s,false));
  check(G.moveTo(s,'n2'));
  check(G.completeBattle(s,{victory:false}));
});

test('salvage income comes from investigating a site after arrival',()=>{
  const salvage=G.createGame(42),arrival=G.moveTo(salvage,'n1');
  assert.equal(arrival.ok,true);assert.ok(!arrival.income?.credits&&!arrival.income?.scrap);
  const gain=G.investigate(salvage);
  assert.equal(gain.ok,true);assert.ok(gain.income.credits>0);assert.ok(gain.income.scrap>0);
});
