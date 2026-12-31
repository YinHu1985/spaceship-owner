import { advanceWorldTime } from '../src/campaign-operations.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { investigate } from '../src/investigation.js';
import {CATALOG,COMMODITY_TYPES,createGame,getStationSpecialties,getTradePrice,getShop,transact,canPlace,placeItem,computeStats,moveTo,completeBattle,validateState,autoArrangeCargo,discardPendingLoot} from '../src/game.js';
import {getCommercialNpcs,getNpcRecord,npcStockKey,NPC_REFRESH_STEPS} from '../src/npcs.js';
import {validCargoLayout,SHOP_CARGO} from '../src/cargo.js';
import {getCommodityPrice,getCommodityMarketRelation} from '../src/location-profiles.js';

function travel(state,target){
  const queue=[[state.map.currentId]],seen=new Set(queue[0]);let path;
  while(queue.length){const candidate=queue.shift(),tail=candidate.at(-1);if(tail===target){path=candidate;break;}for(const [a,b]of state.map.edges){const next=a===tail?b:b===tail?a:null;if(next&&!seen.has(next)){seen.add(next);queue.push([...candidate,next]);}}}
  assert.ok(path);
  for(const id of path.slice(1)){assert.equal(moveTo(state,id).ok,true);if(state.encounter)assert.equal(completeBattle(state,{victory:true,hull:state.hull,kills:0,bosses:1}).ok,true);discardPendingLoot(state);}
}

test('sixteen independently stored trade goods have fixed base prices and cannot be equipped',()=>{
  assert.deepEqual(COMMODITY_TYPES.map(type=>CATALOG[type].price),[1200,4500,12000,36000,1600,6000,16000,48000,1400,9000,24000,30000,2000,7500,18000,40000]);
  const s=createGame(1);
  s.items=[];
  const before=computeStats(s);
  // Test in an empty 3 × 2 space so the irregular hull cannot be the rejection reason.
  assert.ok(canPlace(s,'armor',2,2)&&canPlace(s,'shield',2,2));
  for(const [i,type]of COMMODITY_TYPES.entries()){
    const def=CATALOG[type];assert.equal(def.category,'commodity');assert.equal(def.cargoOnly,true);assert.equal(def.rarity,i%4===0?'blue':i%4===3||type==='helium3'?'orange':'purple');
    const item={id:`goods-${i}`,type,x:null,y:null,rotation:0,upgradeLevel:0,statBonuses:{}};s.items.push(item);
    assert.equal(canPlace(s,item,2,2),false);assert.equal(placeItem(s,item.id,2,2).ok,false);
  }
  assert.deepEqual(computeStats(s),before);assert.equal(autoArrangeCargo(s).ok,true);assert.equal(validateState(s),true);
  Object.assign(s.items.at(-1),{x:2,y:2,cargoX:null,cargoY:null});assert.equal(validateState(s),false);
});

test('each commodity merchant stocks all four specialty lines and a batch of one import, with independent IDs',()=>{
  for(let seed=0;seed<30;seed++){
    const s=createGame(seed),stations=s.map.nodes.filter(n=>n.type==='station'),sets=new Set();
    for(const station of stations){
      s.map.currentId=station.id;const special=getStationSpecialties(s);assert.equal(special.length,4);sets.add([...special].sort().join(','));
      const goods=getShop(s,'commodity'),imports=goods.filter(i=>!special.includes(i.type));
      assert.ok(goods.length>special.length);
      assert.ok(goods.every(i=>CATALOG[i.type].category==='commodity'));
      assert.ok(validCargoLayout(goods,SHOP_CARGO));
      assert.equal(new Set(goods.map(i=>i.id)).size,goods.length);
      for(const type of special)assert.ok(goods.some(i=>i.type===type));
      assert.ok(imports.length>=2);assert.equal(new Set(imports.map(i=>i.type)).size,1);
      for(const item of goods)assert.equal(item.price,getCommodityPrice(station,item.type));
    }
    assert.equal(sets.size,3);
  }
});

test('all NPCs in a city share commodity quotes, so same-city buying and reselling loses money',()=>{
  const s=createGame(12);s.credits=100000;
  for(const station of s.map.nodes.filter(n=>n.type==='station')){
    s.map.currentId=station.id;const roster=getCommercialNpcs(s),special=getStationSpecialties(s);
    for(const type of COMMODITY_TYPES){
      const expected=getCommodityPrice(station,type),bid=getCommodityPrice(station,type,'sell');
      for(const npc of roster){assert.equal(getTradePrice(s,type,'buy',npc.id),expected);assert.equal(getTradePrice(s,type,'sell',npc.id),bid);}
    }
    const merchant=roster.find(n=>n.stockRule==='commodity');
    const offer=getShop(s,merchant.id).find(i=>special.includes(i.type)),before=s.credits;
    const bought=transact(s,{npcId:merchant.id,buyIds:[offer.id]});assert.equal(bought.ok,true);
    const sale=transact(s,{npcId:roster[0].id,sellIds:[bought.bought[0].id]});
    assert.equal(sale.ok,true);assert.ok(s.credits<before);
    assert.deepEqual(sale.discardedByShop,[bought.bought[0].id]);
    assert.ok(getShop(s,roster[0].id).every(i=>CATALOG[i.type].category!=='commodity'));
  }
});

test('a real bidirectional route supports export profit and return travel',()=>{
  const s=createGame(42);s.credits=100000;
  const source=s.map.currentId,type=getStationSpecialties(s)[0],destination=s.map.nodes.find(n=>n.type==='station'&&getCommodityMarketRelation(n,type)==='demand');
  assert.ok(destination);
  const offer=getShop(s,'commodity').find(i=>i.type===type),purchase=transact(s,{npcId:'commodity',buyIds:[offer.id]});assert.equal(purchase.ok,true);assert.equal(purchase.buyTotal,getCommodityPrice(s.map.nodes[0],type));
  travel(s,destination.id);
  const sale=transact(s,{npcId:'commodity',sellIds:[purchase.bought[0].id]});assert.equal(sale.ok,true);assert.equal(sale.sellTotal,getCommodityPrice(destination,type,'sell'));assert.ok(sale.sellTotal>purchase.buyTotal);
  travel(s,source);assert.equal(s.map.currentId,source);assert.equal(validateState(s),true);
});

test('batch purchases and exchange proceeds persist per shop until its next travel refresh',()=>{
  const state=createGame(42,{pressure:{preset:'off'}});
  const [equipment,merchant]=getCommercialNpcs(state);
  const initial=structuredClone(getShop(state,equipment.id));
  const stock=getShop(state,merchant.id),initialCount=stock.length;
  const batch=stock.filter(i=>i.type==='helium3').slice(0,5);
  assert.equal(batch.length,5);
  const sale=state.items.find(item=>item.type==='missile');
  assert.ok(batch.every(item=>item.type===batch[0].type));
  state.credits=500000;
  const result=transact(state,{npcId:merchant.id,buyIds:batch.map(i=>i.id),sellIds:[sale.id]});
  assert.equal(result.ok,true);
  assert.equal(result.buyTotal,batch.length*batch[0].price);
  assert.equal(new Set(result.bought.map(i=>i.id)).size,batch.length);
  assert.deepEqual(result.discardedByShop,[sale.id]);
  const saved=structuredClone(state);
  assert.ok(validateState(saved));
  assert.equal(getNpcRecord(saved,merchant.id).credits,merchant.credits+result.net);
  assert.equal(getNpcRecord(saved,equipment.id).credits,equipment.credits);
  assert.deepEqual(getShop(saved,equipment.id),initial);
  assert.equal(getShop(saved,merchant.id).length,initialCount-batch.length);
  for(let i=1;i<NPC_REFRESH_STEPS;i++){advanceWorldTime(saved);}
  assert.equal(getShop(saved,merchant.id).length,initialCount-batch.length);
  advanceWorldTime(saved);
  assert.ok(getShop(saved,merchant.id).filter(item=>item.type==='helium3').length>=5);
  assert.equal(getNpcRecord(saved,merchant.id).credits,merchant.credits);
});

test('legacy mixed stores retain sold-out equipment, funds and refresh clocks when the goods counter opens',()=>{
  const state=createGame(42),[owner,merchant]=getCommercialNpcs(state);
  const shop=getShop(state,owner.id);
  shop.shift();
  const remaining=structuredClone(shop);
  shop.push(...getShop(state,merchant.id).slice(0,3));
  for(const record of Object.values(state.npcs.records)){
    if(record.stockRule==='commodity'){
      delete state.shops[npcStockKey(record)];
      delete state.npcs.records[record.id];
    }else delete record.stockRule;
  }
  const record=getNpcRecord(state,owner.id);
  record.credits=1234567;
  state.day=6;state.shopCatalogVersion=5;
  assert.ok(validateState(state));
  const [restored,goods]=getCommercialNpcs(state);
  assert.equal(restored.id,owner.id);
  assert.equal(restored.credits,1234567);
  assert.equal(restored.refreshInSteps,NPC_REFRESH_STEPS-5);
  assert.deepEqual(getShop(state,owner.id),remaining);
  assert.ok(getStationSpecialties(state).every(type=>getShop(state,goods.id).some(item=>item.type===type)));
  assert.ok(validateState(state));
  getNpcRecord(state,owner.id).stockRule='commodity';
  assert.equal(validateState(state),false,'a merchant cannot swap to the other shop identity');
});

test('salvage and patrols refresh after three travel days without resetting exploration',()=>{
  const s=createGame(42),go=id=>{discardPendingLoot(s);return moveTo(s,id);};go('n1');assert.ok(investigate(s).ok);const salvage=s.map.nodes.find(n=>n.id==='n1');assert.equal(salvage.lastInvestigationDay,2);
  go('n0');const before=s.credits;go('n1');assert.equal(investigate(s).ok,false);assert.equal(s.credits,before);assert.equal(salvage.lastInvestigationDay,2);
  go('n0');go('n1');assert.equal(s.credits,before);assert.ok(investigate(s).ok);assert.ok(s.credits>before);assert.equal(salvage.lastInvestigationDay,6);assert.equal(salvage.visited,true);
  go('n0');go('n2');assert.ok(s.encounter);completeBattle(s,{victory:true,hull:120,kills:0,bosses:1});
  const patrol=s.map.nodes.find(n=>n.id==='n2'),clearedDay=patrol.lastActivityDay;go('n0');go('n2');assert.equal(s.encounter,null);
  go('n0');go('n2');assert.ok(s.encounter);assert.ok(patrol.lastActivityDay>=clearedDay+3);
});
