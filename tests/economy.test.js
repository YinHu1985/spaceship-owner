import test from 'node:test';
import assert from 'node:assert/strict';
import {CATALOG,RARITIES,createGame,getShop,transact,validateState,saveGame,loadGame} from '../src/game.js';
import {getCommercialNpcs,getNpc} from '../src/npcs.js';

const cacheKey=(npcId)=>`1:n0:1:npc:${npcId}`;
const item=(id,type,price)=>({id,type,price,x:null,y:null,rotation:0});

test('all catalog prices declare the exact six-tier multiplier, including single-tier special modules',()=>{
  const multipliers=[1,2,4,20,100,1000];
  for(const definition of Object.values(CATALOG)){
    const multiplier=multipliers[RARITIES[definition.rarity].order];
    assert.equal(definition.priceMultiplier,multiplier);
    assert.equal(definition.price,definition.whiteBasePrice*multiplier,definition.name);
  }
  assert.deepEqual(['beam','beam_green','beam_blue','beam_purple','beam_orange','beam_red'].map(type=>CATALOG[type].price),[290,580,1160,5800,29000,290000]);
  assert.deepEqual(['scanner','repairbot','prism','ai_basic','ai_tactical','ai_advanced'].map(type=>CATALOG[type].price),[420,1120,3800,360,1680,15200]);
});

test('legacy blackmarket API addresses the fourth normal adventurer without a separate surcharge',()=>{
  for(let seed=0;seed<100;seed++){
    const s=createGame(seed),roster=getCommercialNpcs(s);
    assert.equal(roster.filter(n=>n.kind==='standard').length,1);
    assert.equal(roster.filter(n=>n.kind==='traveler').length,4);
    assert.ok(roster.every(n=>n.kind!=='blackmarket'));
    assert.strictEqual(getShop(s,'blackmarket'),getShop(s,roster[4].id));
    assert.strictEqual(getShop(s,'traveler'),getShop(s,roster[1].id));
    for(const npc of roster.slice(1))for(const stock of getShop(s,npc.id).filter(item=>!CATALOG[item.type].cargoOnly)){
      const base=CATALOG[stock.type].price;
      assert.ok(stock.price>=Math.round(base*.78)&&stock.price<=Math.round(base*1.06));
      assert.ok(stock.price>Math.floor(base*.6),'immediate resale never exceeds the purchase quote');
    }
  }
});

test('v3 broker inventory migrates to the fourth adventurer with exact item IDs and depleted stock preserved',()=>{
  const s=createGame(4),roster=getCommercialNpcs(s);
  s.shopCatalogVersion=3;s.credits=50000;
  const oldBrokerId='npc-lti3k6-1-1g1ms3-1-vesper';
  s.shops={
    [cacheKey(roster[0].id)]:[],
    [cacheKey(oldBrokerId)]:[item('old-broker-ai','ai_advanced',897),item('old-broker-green','beam_green',582)],
    [cacheKey(roster[1].id)]:[item('old-first-prism','prism',180)],
    [cacheKey(roster[2].id)]:[],
    [cacheKey(roster[3].id)]:[item('old-third-armor','armor',156)],
  };
  const owned=structuredClone(s.items),resources={credits:s.credits,scrap:s.scrap,fuel:s.fuel,hull:s.hull};
  assert.equal(validateState(s),true);assert.equal(s.shopCatalogVersion,5);
  assert.deepEqual(s.items,owned);for(const key of Object.keys(resources))assert.equal(s[key],resources[key]);
  const equipment=npcId=>getShop(s,npcId).filter(item=>!CATALOG[item.type].cargoOnly);
  assert.deepEqual(equipment(roster[0].id),[]);assert.deepEqual(equipment(roster[2].id),[]);
  assert.deepEqual(equipment(roster[4].id).map(i=>i.id),['old-broker-ai','old-broker-green']);
  assert.deepEqual(equipment(roster[1].id).map(i=>i.id),['old-first-prism']);
  assert.deepEqual(equipment(roster[3].id).map(i=>i.id),['old-third-armor']);
  assert.equal(Object.hasOwn(s.shops,cacheKey(oldBrokerId)),false);
  assert.equal(getNpc(s,oldBrokerId),null);assert.deepEqual(getShop(s,oldBrokerId),[]);
  const stock=structuredClone(s.shops);assert.equal(validateState(s),true);assert.deepEqual(s.shops,stock,'migration is idempotent');
  const values=new Map();globalThis.localStorage={setItem:(k,v)=>values.set(k,v),getItem:k=>values.get(k)};
  saveGame(s);assert.deepEqual(loadGame(),s);delete globalThis.localStorage;
});

test('old kind caches remain distinct and repricing prevents buying a cached bargain for immediate resale profit',()=>{
  const s=createGame(42);s.credits=100000;s.shopCatalogVersion=2;
  s.shops={'1:n0:1:standard':[], '1:n0:1:blackmarket':[item('legacy-black-core','ai_advanced',897)], '1:n0:1:traveler':[item('legacy-traveler-prism','prism',180)]};
  assert.equal(validateState(s),true);
  const black=getShop(s,'blackmarket').filter(i=>!CATALOG[i.type].cargoOnly),traveler=getShop(s,'traveler').filter(i=>!CATALOG[i.type].cargoOnly);
  assert.deepEqual(black.map(i=>i.id),['legacy-black-core']);assert.deepEqual(traveler.map(i=>i.id),['legacy-traveler-prism']);
  assert.ok(black[0].price>=Math.round(CATALOG.ai_advanced.price*.78));
  assert.ok(traveler[0].price>=Math.round(CATALOG.prism.price*.78));
  const expected=black[0].price;black[0].price=1;
  assert.equal(getShop(s,'blackmarket')[0].price,expected,'stale low quotes are recomputed even on an already upgraded save');
  const credits=s.credits;
  const purchase=transact(s,{kind:'blackmarket',buyIds:[black[0].id]});assert.equal(purchase.ok,true);
  assert.equal(transact(s,{kind:'blackmarket',sellIds:[purchase.bought[0].id]}).ok,true);
  assert.ok(s.credits<credits);assert.ok(!getShop(s,'blackmarket').some(i=>i.id==='legacy-black-core'));
  assert.ok(getShop(s,'blackmarket').some(i=>i.id===purchase.bought[0].id),'sold instance remains available for repurchase');
  assert.equal(validateState(s),true);assert.ok(!getShop(s,'blackmarket').some(i=>i.id==='legacy-black-core'));
  assert.equal(getShop(s,'traveler').filter(i=>!CATALOG[i.type].cargoOnly).length,1,'the separate first adventurer was not consumed');
});

test('a newer canonical sold-out cache takes precedence over an obsolete alias cache',()=>{
  const s=createGame(42),fourth=getCommercialNpcs(s)[4];s.shopCatalogVersion=3;
  s.shops={[cacheKey(fourth.id)]:[], '1:n0:1:blackmarket':[item('obsolete-offer','prism',190)]};
  assert.equal(validateState(s),true);assert.deepEqual(getShop(s,'blackmarket').filter(i=>!CATALOG[i.type].cargoOnly),[]);
  assert.equal(Object.hasOwn(s.shops,'1:n0:1:blackmarket'),false);
});
