import test from 'node:test';
import assert from 'node:assert/strict';
import {CATALOG,COMMODITY_TYPES,createGame,getStationSpecialties,getTradePrice,getShop,transact,canPlace,placeItem,computeStats,moveTo,completeBattle,validateState,autoArrangeCargo,discardPendingLoot} from '../src/game.js';
import {getCommercialNpcs} from '../src/npcs.js';

function travel(state,target){
  const queue=[[state.map.currentId]],seen=new Set(queue[0]);let path;
  while(queue.length){const candidate=queue.shift(),tail=candidate.at(-1);if(tail===target){path=candidate;break;}for(const [a,b]of state.map.edges){const next=a===tail?b:b===tail?a:null;if(next&&!seen.has(next)){seen.add(next);queue.push([...candidate,next]);}}}
  assert.ok(path);
  for(const id of path.slice(1)){assert.equal(moveTo(state,id).ok,true);if(state.encounter)assert.equal(completeBattle(state,{victory:true,hull:state.hull,kills:0,bosses:1}).ok,true);discardPendingLoot(state);}
}

test('six independently stored trade goods have fixed prices and cannot be equipped',()=>{
  assert.deepEqual(COMMODITY_TYPES.map(type=>CATALOG[type].price),[4500,6000,7500,30000,24000,40000]);
  const s=createGame(1),before=computeStats(s);
  for(const [i,type]of COMMODITY_TYPES.entries()){
    const def=CATALOG[type];assert.equal(def.category,'commodity');assert.equal(def.cargoOnly,true);assert.equal(def.rarity,i<3?'purple':'orange');
    const item={id:`goods-${i}`,type,x:null,y:null,rotation:0,upgradeLevel:0,statBonuses:{}};s.items.push(item);
    assert.equal(canPlace(s,item,6,1),false);assert.equal(placeItem(s,item.id,6,1).ok,false);
  }
  assert.deepEqual(computeStats(s),before);assert.equal(autoArrangeCargo(s).ok,true);assert.equal(validateState(s),true);
  s.items.at(-1).x=6;s.items.at(-1).y=1;assert.equal(validateState(s),false);
});

test('three cities specialize differently and suppliers guarantee two local goods plus one import',()=>{
  for(let seed=0;seed<30;seed++){
    const s=createGame(seed),stations=s.map.nodes.filter(n=>n.type==='station'),sets=new Set();
    for(const station of stations){
      s.map.currentId=station.id;const special=getStationSpecialties(s);assert.ok(special.length>=1&&special.length<=2);sets.add([...special].sort().join(','));
      const goods=getShop(s).filter(i=>CATALOG[i.type].cargoOnly);assert.equal(goods.length,3);assert.equal(goods.filter(i=>special.includes(i.type)).length,2);assert.equal(goods.filter(i=>!special.includes(i.type)).length,1);
      for(const item of goods)assert.equal(item.price,CATALOG[item.type].price*(special.includes(item.type)?.5:1));
    }
    assert.equal(sets.size,3);
  }
});

test('all NPCs in a city share commodity quotes, so same-city buying and reselling loses money',()=>{
  const s=createGame(12);s.credits=100000;
  for(const station of s.map.nodes.filter(n=>n.type==='station')){
    s.map.currentId=station.id;const roster=getCommercialNpcs(s),special=getStationSpecialties(s);
    for(const type of COMMODITY_TYPES){
      const expected=CATALOG[type].price*(special.includes(type)?.5:1);
      for(const npc of roster){assert.equal(getTradePrice(s,type,'buy',npc.id),expected);assert.equal(getTradePrice(s,type,'sell',npc.id),Math.floor(expected*.6));}
    }
    const offer=getShop(s,roster[0].id).find(i=>CATALOG[i.type].cargoOnly),before=s.credits;
    const bought=transact(s,{npcId:roster[0].id,buyIds:[offer.id]});assert.equal(bought.ok,true);
    assert.equal(transact(s,{npcId:roster[3].id,sellIds:[bought.bought[0].id]}).ok,true);assert.ok(s.credits<before);
  }
});

test('a real bidirectional route supports export profit and return travel',()=>{
  const s=createGame(42);s.credits=100000;
  const source=s.map.currentId,type=getStationSpecialties(s)[0],destination=s.map.nodes.find(n=>n.type==='station'&&!getStationSpecialties(s,n.id).includes(type));
  assert.ok(destination);
  const offer=getShop(s).find(i=>i.type===type),purchase=transact(s,{buyIds:[offer.id]});assert.equal(purchase.ok,true);assert.equal(purchase.buyTotal,CATALOG[type].price*.5);
  travel(s,destination.id);
  const sale=transact(s,{sellIds:[purchase.bought[0].id]});assert.equal(sale.ok,true);assert.equal(sale.sellTotal,CATALOG[type].price*.6);assert.ok(sale.sellTotal>purchase.buyTotal);
  travel(s,source);assert.equal(s.map.currentId,source);assert.equal(validateState(s),true);
});

test('old sold-out equipment stocks receive commodities only once and same-day reopen never restocks them',()=>{
  const s=createGame(5);s.shopCatalogVersion=4;s.credits=100000;
  const supplier=getCommercialNpcs(s)[0],key=`${s.sector}:${s.map.currentId}:${s.day}:npc:${supplier.id}`;s.shops={[key]:[]};
  assert.equal(validateState(s),true);assert.equal(s.shopCatalogVersion,5);
  const stock=getShop(s);assert.equal(stock.length,3);assert.ok(stock.every(i=>CATALOG[i.type].cargoOnly));
  assert.equal(transact(s,{buyIds:stock.map(i=>i.id)}).ok,true);assert.deepEqual(getShop(s),[]);
  assert.equal(validateState(s),true);assert.deepEqual(getShop(s),[]);
});

test('salvage and patrols refresh after three travel days without resetting exploration',()=>{
  const s=createGame(42),go=id=>{discardPendingLoot(s);return moveTo(s,id);};go('n1');const salvage=s.map.nodes.find(n=>n.id==='n1');assert.equal(salvage.lastActivityDay,2);
  go('n0');const before=s.credits;go('n1');assert.equal(s.credits,before);assert.equal(salvage.lastActivityDay,2);
  go('n0');go('n1');assert.ok(s.credits>before);assert.equal(salvage.lastActivityDay,6);assert.equal(salvage.visited,true);
  go('n0');go('n2');assert.ok(s.encounter);completeBattle(s,{victory:true,hull:120,kills:0,bosses:1});
  const patrol=s.map.nodes.find(n=>n.id==='n2'),clearedDay=patrol.lastActivityDay;go('n0');go('n2');assert.equal(s.encounter,null);
  go('n0');go('n2');assert.ok(s.encounter);assert.ok(patrol.lastActivityDay>=clearedDay+3);
});
