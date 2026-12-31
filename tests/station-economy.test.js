import { worldSteps } from '../src/world-clock.js';
import { advanceWorldTime } from '../src/campaign-operations.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG, COMMODITY_TYPES } from '../src/catalog.js';
import { createGame, moveTo, newSector, completeBattle } from '../src/voyage.js';
import { validateState } from '../src/save-state.js';
import { generateWorld } from '../src/world.js';
import { getStationSpecialties, getStationDemandGoods, getTradePrice, transact } from '../src/commerce.js';
import { getCommercialNpcs, getNpcRecord, npcBaseCredits, NPC_REFRESH_STEPS } from '../src/npcs.js';
import { STATION_TYPES, LOOT_PROFILES, COMMODITY_CATEGORIES, getCommodityPrice, commodityCategory, getCommodityMarketRelation, getStationProfile, getLootProfile } from '../src/location-profiles.js';
import { createOwnedItem } from '../src/item-instances.js';
import { autoArrangeCargo, discardPendingLoot } from '../src/inventory.js';

test('four industrial identities form a complete export chain without importing their own specialties',()=>{
  const types=Object.keys(STATION_TYPES),allGoods=new Set();
  assert.equal(types.length,4);
  for(let i=0;i<types.length;i++){
    const node={type:'station',stationType:types[i]},next={type:'station',stationType:types[(i+1)%types.length]};
    const profile=getStationProfile(node);
    for(const commodity of profile.specialties){
      allGoods.add(commodity);
      assert.equal(getCommodityMarketRelation(node,commodity),'supply');
      assert.equal(getCommodityMarketRelation(next,commodity),'demand');
      assert.ok(!profile.demandCategories.includes(commodityCategory(commodity)));
    }
  }
  assert.deepEqual([...allGoods].sort(),[...COMMODITY_TYPES].sort());
  assert.deepEqual(Object.values(COMMODITY_CATEGORIES).flatMap(category=>category.types).sort(),[...COMMODITY_TYPES].sort());
  assert.equal(commodityCategory('refit_core'),null,'workshop materials are not wholesale commodities');
  assert.equal(getStationProfile({type:'combat',stationType:'mining'}),null);
});

function pathLengths(map){
  const d=new Map([['n0',0]]),queue=['n0'];
  for(let i=0;i<queue.length;i++)for(const [a,b]of map.edges){const next=a===queue[i]?b:b===queue[i]?a:null;if(next&&!d.has(next)){d.set(next,d.get(queue[i])+1);queue.push(next);}}
  return d;
}
test('the nearest second port is a high-demand export destination at every supported map scale',()=>{
  for(const config of [{mode:'sectors',sectorCount:10,sectorSize:15},{mode:'sectors',sectorCount:5,sectorSize:30},{mode:'single',sectorCount:1,sectorSize:50}])for(let seed=0;seed<16;seed++){
    const map=generateWorld(seed,1,config),d=pathLengths(map);
    const ports=map.nodes.filter(node=>node.type==='station').sort((a,b)=>d.get(a.id)-d.get(b.id)||a.id.localeCompare(b.id));
    assert.equal(ports[0].id,'n0');
    for(const type of ports[0].specialties)assert.equal(getCommodityMarketRelation(ports[1],type),'demand');
    if(config.sectorSize===15)assert.equal(d.get(ports[1].id),2);
  }
});

test('a real voyage uses one world seed across first generation and an adjacent sector',()=>{
  for(let seed=0;seed<20;seed++){
    const state=createGame(seed,{pressure:{preset:'off'}}),home=state.map;
    assert.deepEqual(home.nodes.map(node=>node.stationType),generateWorld(state.seed,1,state).nodes.map(node=>node.stationType));
    const gate=home.nodes.find(node=>node.type==='gate'&&node.targetSector===2),queue=[[home.currentId]],seen=new Set([home.currentId]);
    let path;
    for(let i=0;i<queue.length;i++){
      const route=queue[i],tail=route.at(-1);
      if(tail===gate.id){path=route;break;}
      for(const [a,b]of home.edges){const next=a===tail?b:b===tail?a:null;if(next&&!seen.has(next)){seen.add(next);queue.push([...route,next]);}}
    }
    assert.ok(path);
    for(const nodeId of path.slice(1)){
      const moved=moveTo(state,nodeId);assert.equal(moved.ok,true,moved.message);
      if(state.encounter)assert.equal(completeBattle(state,{victory:true,hull:120,kills:20,bosses:2}).ok,true);
      discardPendingLoot(state);
    }
    assert.equal(newSector(state).ok,true);assert.equal(state.sector,2);
    const ports=[...home.nodes,...state.map.nodes].filter(node=>node.type==='station');
    assert.equal(new Set(ports.map(node=>node.stationType)).size,4);
    assert.deepEqual([...new Set(ports.flatMap(node=>node.specialties))].sort(),[...COMMODITY_TYPES].sort());
  }
});

test('all local NPCs share the same supply-demand spread and reads leave prices and funds untouched',()=>{
  const state=createGame(79),node=state.map.nodes[0];
  for(const stationType of Object.keys(STATION_TYPES)){
    node.stationType=stationType;
    const before=JSON.stringify(state),roster=getCommercialNpcs(state);
    assert.deepEqual(getStationSpecialties(state),[...STATION_TYPES[stationType].specialties]);
    const preferred=STATION_TYPES[stationType].demandCategories.flatMap(category=>COMMODITY_CATEGORIES[category].types);
    assert.ok(preferred.every(type=>getStationDemandGoods(state).includes(type)));
    assert.deepEqual(getStationDemandGoods(state),STATION_TYPES[stationType].demandGoods);
    for(const type of COMMODITY_TYPES){
      const expectedBuy=getCommodityPrice(node,type),expectedSell=getCommodityPrice(node,type,'sell');
      for(const npc of roster){
        const buy=getTradePrice(state,type,'buy',npc.id),sell=getTradePrice(state,type,'sell',npc.id);
        assert.equal(buy,expectedBuy);
        assert.equal(sell,expectedSell);
        assert.ok(sell<buy,'same-port flipping never produces profit');
      }
    }
    assert.equal(JSON.stringify(state),before);
    assert.equal(getTradePrice(state,'refit_core','buy'),CATALOG.refit_core.price);
  }
});

test('a low-level station owner pays for a full fleet hold of high-demand orange goods',()=>{
  const state=createGame(19),node=state.map.nodes[0];
  node.stationType='mining';node.specialties=[...STATION_TYPES.mining.specialties];
  state.items=state.items.filter(item=>item.x!==null);
  const cargo=Array.from({length:32},()=>createOwnedItem(state,'quantum_processor'));
  assert.equal(cargo.length*CATALOG.quantum_processor.shape.length,64);
  state.items.push(...cargo);assert.equal(autoArrangeCargo(state).ok,true);
  const owner=getCommercialNpcs(state).find(n=>n.stockRule==='commodity'),record=getNpcRecord(state,owner.id),before=state.credits;
  assert.equal(record.level,1);assert.equal(record.credits,2000000);
  const result=transact(state,{npcId:owner.id,sellIds:cargo.map(item=>item.id)});
  assert.equal(result.ok,true);assert.equal(result.sellTotal,cargo.length*getCommodityPrice(node,'quantum_processor','sell'));
  assert.equal(state.credits-before,result.sellTotal);
  assert.equal(record.credits,2000000-result.sellTotal);
  for(let i=0;i<NPC_REFRESH_STEPS;i++){advanceWorldTime(state);}
  assert.equal(record.credits,2000000,'regular travel refresh replenishes the fixed station procurement budget');
  assert.equal(npcBaseCredits({kind:'traveler',level:1}),12000);
  assert.equal(npcBaseCredits({kind:'traveler',level:10}),76800);
});

test('wilderness recovery identities are deterministic and independent of encounter mechanics',()=>{
  const observed=new Map(['combat','salvage','anomaly'].map(type=>[type,new Set()]));
  for(let seed=0;seed<40;seed++){
    const map=generateWorld(seed);
    for(const node of map.nodes)if(observed.has(node.type)){
      assert.ok(Object.hasOwn(LOOT_PROFILES,node.lootProfile));
      assert.ok(getLootProfile(node).name&&getLootProfile(node).summary);
      observed.get(node.type).add(node.lootProfile);
      assert.equal(node.lootProfile,generateWorld(seed).nodes.find(other=>other.id===node.id).lootProfile);
    }
  }
  for(const profiles of observed.values())assert.equal(profiles.size,4);
});

test('occupied ports deny every NPC and retain inventories and funds until this visit is secured',()=>{
  const state=createGame(79,{pressure:{preset:'custom',graceSteps:1,intervalSteps:1}}),owner=getCommercialNpcs(state)[0];
  const item=state.items.find(item=>item.type==='missile'),record=getNpcRecord(state,owner.id),funds=record.credits;
  state.day=4;
  const before=JSON.stringify(state);
  assert.deepEqual(getCommercialNpcs(state),[]);
  const blocked=transact(state,{npcId:owner.id,sellIds:[item.id]});
  assert.equal(blocked.ok,false);assert.match(blocked.message,/AI 封锁/);assert.equal(JSON.stringify(state),before);
  state.campaign.occupationClearance={mapId:state.map.mapId,nodeId:state.map.currentId,step:worldSteps(state)};
  assert.equal(getCommercialNpcs(state).length,6);
  assert.equal(transact(state,{npcId:owner.id,sellIds:[item.id]}).ok,true);
  assert.equal(record.credits,funds-CATALOG.missile.price*.6);
  state.day++;
  assert.deepEqual(getCommercialNpcs(state),[],'clearance only lasts for the secured visit');
  state.campaign.finalBossDefeated=true;
  assert.equal(getCommercialNpcs(state).length,6);
  assert.equal(record.credits,funds-CATALOG.missile.price*.6,'liberation does not reset the money pool');
  state.campaign.emergencyShelter=true;
  assert.deepEqual(getCommercialNpcs(state),[],'emergency rescue does not bypass port control');
});

test('benchmark routes trade return on capital against profit per cell, even for two orange energy goods', () => {
  const port = stationType => ({type:'station',stationType});
  const route = (type, destination) => {
    const buy = getCommodityPrice(port('energy'), type);
    const sell = getCommodityPrice(port(destination), type, 'sell');
    const margin = sell - buy;
    return [buy, sell, Math.round(margin * 100 / buy), margin / CATALOG[type].shape.length];
  };
  assert.deepEqual(route('helium3', 'research'), [9600,19200,100,2400]);
  assert.deepEqual(route('helium3', 'industrial'), [9600,21120,120,2880]);
  assert.deepEqual(route('antimatter_catalyst', 'research'), [18000,27000,50,4500]);
  assert.deepEqual(route('antimatter_catalyst', 'industrial'), [18000,21000,17,1500]);
  assert.equal(getCommodityMarketRelation(port('industrial'),'helium3'),'demand');
  assert.equal(getCommodityMarketRelation(port('industrial'),'antimatter_catalyst'),'ordinary');
  assert.equal(getCommodityPrice(port('mining'),'antimatter_catalyst','sell'),15000,'a poor route can lose money');
});

test('per-good station prices survive travel, restock and import and leave a safe intra-port spread', () => {
  const state = createGame(371,{mode:'single',sectorSize:120,pressure:{preset:'off'}});
  const ports = state.map.nodes.filter(node=>node.type==='station');
  const list = map => map.nodes.filter(n=>n.type==='station').map(n=>COMMODITY_TYPES.flatMap(t=>
    [getCommodityPrice(n,t),getCommodityPrice(n,t,'sell')]));
  const initial = list(state.map);
  for (const [i,port] of ports.entries()) {
    const base = {type:'station',stationType:port.stationType};
    for (const [j,type] of COMMODITY_TYPES.entries()) {
      const buy=initial[i][2*j],sell=initial[i][2*j+1];
      const limit = CATALOG[type].price * .03;
      assert.ok(buy > sell && sell > 0);
      assert.ok(Math.abs(buy - getCommodityPrice(base,type)) <= limit);
      assert.ok(Math.abs(sell - getCommodityPrice(base,type,'sell')) <= limit);
    }
  }
  for (const stationType of Object.keys(STATION_TYPES)) {
    const matching = initial.filter((_,i)=>ports[i].stationType===stationType);
    assert.ok(new Set(matching.map(row=>row.join(','))).size > 1);
  }
  for(let i=0;i<NPC_REFRESH_STEPS;i++){advanceWorldTime(state);}
  assert.deepEqual(list(state.map),initial);
  const saved = JSON.parse(JSON.stringify(state));
  saved.map.nodes[0].marketSeed = -100;
  assert.equal(validateState(saved),true);
  assert.deepEqual(list(saved.map),initial);
  assert.deepEqual(list(generateWorld(state.seed,1,state)),initial);
});
