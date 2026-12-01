import test from 'node:test';
import assert from 'node:assert/strict';
import {CATALOG,RARITIES,NUMERIC_FAMILIES,createGame,computeStats,getShop,quoteTrade,transact,moveTo,completeBattle,validateState,saveGame,loadGame} from '../src/game.js';
import {getCommercialNpcs} from '../src/npcs.js';

const original={
  beam:[290,{beam:18},[[0,0],[0,1],[0,2]]],cannon:[230,{kinetic:13},[[0,0],[0,1],[0,2]]],railgun:[510,{kinetic:29},[[0,0],[0,1],[0,2],[0,3]]],
  missile:[360,{missile:20},[[0,0],[1,0],[0,1],[1,1]]],drone:[410,{missile:15},[[0,0],[1,0],[2,0],[1,1]]],battery:[180,{energy:100},[[0,0],[1,0],[0,1],[1,1]]],
  capacitor:[120,{energy:55},[[0,0],[0,1]]],reactor:[420,{regen:13},[[0,0],[0,1],[1,1]]],armor:[160,{armor:45,armorReduction:2},[[0,0],[1,0],[2,0]]],shield:[320,{shield:70,shieldReduction:2},[[0,0],[1,0],[0,1],[1,1]]],
  thruster:[240,{speed:1.8},[[0,0],[1,0],[0,1],[1,1]]],pointdefense:[350,{antiAir:22,antiAirReduction:3},[[0,0],[1,0],[1,1]]],booster:[390,{speed:2.6},[[0,0],[0,1],[0,2]]],
  scanner:[210,{scanner:1},[[0,0],[1,0]]],repairbot:[280,{repair:15},[[0,0],[0,1]]],prism:[190,{},[[0,0]]],ai_basic:[180,{aiLevel:2,aiDamageBonus:.08},[[0,0]]],ai_tactical:[420,{aiLevel:3,aiDamageBonus:.16},[[0,0],[0,1]]],ai_advanced:[760,{aiLevel:3,aiDamageBonus:.25},[[0,0],[0,1],[1,1]]],
};
test('all numeric module families have six distinct named increasing tiers',()=>{
  assert.equal(Object.keys(CATALOG).length,97);assert.equal(NUMERIC_FAMILIES.length,13);
  assert.deepEqual(Object.keys(RARITIES),['white','green','blue','purple','orange','red']);
  assert.equal(new Set(Object.values(CATALOG).map(d=>d.name)).size,97);
  for(const family of NUMERIC_FAMILIES){
    const variants=Object.values(CATALOG).filter(d=>d.family===family).sort((a,b)=>RARITIES[a.rarity].order-RARITIES[b.rarity].order);
    assert.equal(variants.length,6);
    for(let i=0;i<variants.length;i++){
      const def=variants[i];assert.equal(def.rarity,Object.keys(RARITIES)[i]);assert.equal(def.color,RARITIES[def.rarity].color);assert.ok(def.description);assert.doesNotMatch(def.name,/\bL\d\b|等级\s*\d/);
      assert.deepEqual(def.shape,CATALOG[family].shape);
      if(i){assert.ok(def.price>variants[i-1].price);for(const key of Object.keys(def.stats))assert.ok(def.stats[key]>variants[i-1].stats[key]);}
    }
  }
  for(const type of ['scanner','repairbot','prism','ai_basic','ai_tactical','ai_advanced'])assert.equal(Object.values(CATALOG).filter(d=>d.family===type).length,1);
});
test('legacy item IDs retain white-equivalent base prices, stats and occupied cells',()=>{
  for(const [type,[price,stats,shape]]of Object.entries(original)){
    assert.equal(CATALOG[type].whiteBasePrice,price,type);assert.equal(CATALOG[type].price,price*[1,2,4,20,100,1000][RARITIES[CATALOG[type].rarity].order],type);assert.deepEqual(CATALOG[type].stats,stats,type);assert.deepEqual(CATALOG[type].shape,shape,type);
  }
  const s=createGame(71);s.shopCatalogVersion=2;
  const items=structuredClone(s.items),resources={credits:s.credits,scrap:s.scrap,hull:s.hull,fuel:s.fuel};
  assert.equal(validateState(s),true);assert.deepEqual(s.items,items);
  for(const key of Object.keys(resources))assert.equal(s[key],resources[key]);
});
test('variant adjacency uses family relationships and proportional source stats',()=>{
  const s=createGame(5);s.items=s.items.filter(i=>!['siegebeam','ai_basic'].includes(i.type));s.weaponBindings.q=null;
  for(const item of s.items)if(['beam','battery','reactor','shield'].includes(item.type))item.type={beam:'beam_orange',battery:'battery_blue',reactor:'reactor_purple',shield:'shield_green'}[item.type];
  const stats=computeStats(s),round=n=>Math.round(n*10000)/10000;
  assert.equal(stats.beam,round(CATALOG.beam_orange.stats.beam*1.2));
  assert.equal(stats.regen,round(CATALOG.reactor_purple.stats.regen*1.25));
  assert.equal(stats.shield,round(CATALOG.shield_green.stats.shield*1.2));
  assert.equal(stats.speed,4.7);
  assert.ok(stats.synergies.some(s=>s.name==='闭环供电'));
  assert.equal(validateState(s),true);
});
test('standard traders cap stock at blue and guarantee AI modules plus a basic EMP',()=>{
  for(let seed=0;seed<80;seed++){
    const s=createGame(seed),npc=getCommercialNpcs(s).find(n=>n.kind==='standard'),stock=getShop(s,npc.id);
    assert.equal(stock.length,15);assert.ok(stock.filter(i=>!CATALOG[i.type].cargoOnly).every(i=>RARITIES[CATALOG[i.type].rarity].order<=2));
    for(const type of ['ai_basic','ai_tactical','emp'])assert.ok(stock.some(i=>i.type===type));
    assert.strictEqual(getShop(s,'standard'),stock);
  }
});
test('all four adventurers share rarity rates, orange is about one percent, red absent',()=>{
  const counts=Array.from({length:4},()=>({total:0,orange:0,purple:0}));
  for(let seed=0;seed<500;seed++){
    const s=createGame(seed);
    for(const [index,npc]of getCommercialNpcs(s).filter(n=>n.kind!=='standard').entries()){
      const stock=getShop(s,npc.id).filter(i=>!CATALOG[i.type].cargoOnly);assert.equal(stock.length,8);
      for(const item of stock){const rarity=CATALOG[item.type].rarity;assert.notEqual(rarity,'red');counts[index].total++;if(rarity==='orange')counts[index].orange++;if(rarity==='purple')counts[index].purple++;}
    }
  }
  for(const count of Object.values(counts)){
    assert.ok(count.orange/count.total>.005&&count.orange/count.total<.016,JSON.stringify(count));
    assert.ok(count.purple/count.total>.06&&count.purple/count.total<.12,JSON.stringify(count));
  }
});
test('NPC stock is deterministic, separate, and cannot refresh through aliases or unavailable NPC IDs',()=>{
  const s=createGame(6),copy=createGame(6),roster=getCommercialNpcs(s),supplier=roster[0],traveler=roster[1];
  assert.deepEqual(getShop(s,supplier.id),getShop(copy,supplier.id));
  const stock=getShop(s,supplier.id),buy=stock[0];s.credits=10000;
  assert.equal(transact(s,{npcId:supplier.id,buyIds:[buy.id]}).ok,true);
  assert.equal(getShop(s,'standard').some(i=>i.id===buy.id),false);
  getShop(s,traveler.id);assert.equal(getShop(s,supplier.id).some(i=>i.id===buy.id),false);
  const visitorStock=getShop(s,traveler.id);assert.notDeepEqual(visitorStock,getShop(s,roster[3].id));
  assert.strictEqual(getShop(s,'traveler'),visitorStock);
  const before=JSON.stringify(s.items),credits=s.credits;
  assert.equal(transact(s,{npcId:traveler.id,buyIds:[stock[0].id]}).ok,false);assert.equal(JSON.stringify(s.items),before);assert.equal(s.credits,credits);
  s.day++;assert.deepEqual(getShop(s,supplier.id),[]);assert.equal(transact(s,{npcId:supplier.id,sellIds:[s.items[0].id]}).ok,false);
  assert.equal(quoteTrade(s,{npcId:supplier.id}).ok,false);
  moveTo(s,'n2');assert.deepEqual(getShop(s,'standard'),[]);assert.deepEqual(getShop(s,traveler.id),[]);
});
test('legacy cache migration preserves depleted stocks and rejects illegal supplier/red offerings',()=>{
  const s=createGame(4);s.shopCatalogVersion=2;
  const entry=(id,type)=>({id,type,x:null,y:null,rotation:0,price:CATALOG[type].price});
  s.shops={'1:n0:1:standard':[], '1:n0:1:blackmarket':[entry('legacy-prism','prism'),entry('legacy-red','beam_red')], '1:n0:1:traveler':[entry('legacy-traveler','shield_orange')]};
  assert.equal(validateState(s),true);assert.equal(s.shopCatalogVersion,5);
  assert.deepEqual(getShop(s,'standard').filter(i=>!CATALOG[i.type].cargoOnly),[],'empty equipment stock remains sold out');
  assert.deepEqual(getShop(s,'blackmarket').filter(i=>!CATALOG[i.type].cargoOnly).map(i=>i.id),['legacy-prism']);
  assert.equal(getShop(s,'traveler')[0].type,'shield_orange');
  const supplier=getCommercialNpcs(s)[0],key=Object.keys(s.shops).find(k=>k.endsWith(supplier.id));
  s.shops[key].push(entry('illegal-purple','prism'),entry('legal-blue','beam_blue'));
  assert.equal(validateState(s),true);assert.deepEqual(getShop(s,'standard').filter(i=>!CATALOG[i.type].cargoOnly).map(i=>i.type),['beam_blue']);
  s.credits=10000;const buy=getShop(s,'standard').find(i=>i.type==='beam_blue');assert.equal(transact(s,{npcId:supplier.id,buyIds:[buy.id]}).ok,true);
  const values=new Map();globalThis.localStorage={setItem:(k,v)=>values.set(k,v),getItem:k=>values.get(k)};
  saveGame(s);const loaded=loadGame();assert.ok(loaded);assert.deepEqual(getShop(loaded,supplier.id).filter(i=>!CATALOG[i.type].cargoOnly),[]);
  delete globalThis.localStorage;
});
test('salvage and both patrol reward tiers never randomly award red modules',()=>{
  const battleRarities=new Set(),salvageRarities=new Set();
  for(let seed=0;seed<500;seed++){
    const salvage=createGame(seed),count=salvage.items.length;moveTo(salvage,'n1');
    for(const item of salvage.pendingLoot){salvageRarities.add(CATALOG[item.type].rarity);assert.ok(RARITIES[CATALOG[item.type].rarity].order<=2);}
    for(const danger of [1,3]){
      const s=createGame(seed);moveTo(s,'n2');s.encounter.danger=danger;
      const result=completeBattle(s,{victory:true,hull:80,kills:20,bosses:1});assert.equal(result.ok,true);
      for(const item of result.loot){const rarity=CATALOG[item.type].rarity;assert.notEqual(rarity,'red');battleRarities.add(rarity);}
    }
  }
  assert.ok(salvageRarities.has('blue'));assert.ok(battleRarities.has('purple'));assert.ok(battleRarities.has('orange'));
});
