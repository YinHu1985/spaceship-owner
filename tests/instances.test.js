import test from 'node:test';
import assert from 'node:assert/strict';
import {CATALOG,createGame,resolveItem,computeStats,getShop,transact,toCargo,validateState,saveGame,loadGame} from '../src/game.js';
import {makeItemInstance,createOwnedItem} from '../src/item-instances.js';

const module=(id,type,x,y,statBonuses={})=>({id,type,x,y,rotation:0,upgradeLevel:0,statBonuses});
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,`${actual} versus ${expected}`);

test('the item factory copies customization independently while assigning explicit identity and placement',()=>{
  const source={id:'source',type:'beam_uv',x:3,y:4,cargoX:2,cargoY:3,rotation:2,price:999,
    upgradeLevel:2,statBonuses:{beam:3},enhancements:{power:2,cooldown:1},mode:'manual',untradeable:false,protected:true};
  const before=structuredClone(source);
  const stock=makeItemInstance('beam_uv',{id:'stock',source,cargoX:1,cargoY:2,rotation:1});
  assert.equal(stock.id,'stock');assert.equal(stock.type,'beam_uv');assert.equal(stock.rotation,1);
  assert.deepEqual([stock.x,stock.y,stock.cargoX,stock.cargoY],[null,null,1,2]);assert.equal(Object.hasOwn(stock,'price'),false);
  assert.equal(stock.mode,'manual');assert.equal(stock.upgradeLevel,2);assert.equal(stock.untradeable,false);assert.equal(stock.protected,true);
  assert.deepEqual(resolveItem(stock).stats,resolveItem(source).stats);assert.deepEqual(source,before);
  stock.statBonuses.beam=7;stock.enhancements.power=5;
  assert.deepEqual(source,before);
});

test('owned creation allocates unique IDs without sharing defaults and preserves template protections',()=>{
  const owner={seed:42,nextId:1},a=createOwnedItem(owner,'beam',1,2),b=createOwnedItem(owner,'beam');
  assert.equal(a.id,'i-42-1');assert.equal(b.id,'i-42-2');assert.equal(owner.nextId,3);
  assert.deepEqual([a.x,a.y,a.cargoX,a.cargoY,a.rotation],[1,2,null,null,0]);
  assert.deepEqual([b.x,b.y,b.cargoX,b.cargoY,b.rotation],[null,null,null,null,0]);
  assert.equal(a.mode,'auto');a.enhancements.power=1;a.statBonuses.beam=2;
  assert.deepEqual(b.enhancements,{});assert.deepEqual(b.statBonuses,{});
  const gift=makeItemInstance('siegebeam',{id:'gift',source:{untradeable:false,protected:false}});
  assert.equal(gift.mode,'manual');assert.equal(gift.untradeable,true);assert.equal(gift.protected,true);
  const raw=createOwnedItem(owner,'refit_core');assert.equal(raw.mode,'off');assert.deepEqual(raw.enhancements,{});
});

test('failed instance construction cannot consume IDs or mutate the customization source',()=>{
  const owner={seed:42,nextId:1};
  for(const [type,source]of [['missing',{}],['beam',{enhancements:{power:6}}],['beam',{statBonuses:null}],['beam',{upgradeLevel:null}],['siegebeam',{enhancements:{power:1}}]]){
    const before=structuredClone(source);
    assert.throws(()=>createOwnedItem(owner,type,null,null,0,source),TypeError);
    assert.equal(owner.nextId,1);assert.deepEqual(source,before);
  }
  owner.nextId=Number.MAX_SAFE_INTEGER;
  assert.throws(()=>createOwnedItem(owner,'beam'),RangeError);assert.equal(owner.nextId,Number.MAX_SAFE_INTEGER);
});

test('each weapon instance resolves its own upgrade and bonuses without changing siblings or templates',()=>{
  const s=createGame(42),first=s.items.find(i=>i.type==='beam');s.items=s.items.filter(i=>i.type!=='ai_basic');
  first.upgradeLevel=1;first.statBonuses={beam:2};s.items.push(module('second-beam','beam',6,0));
  const stats=computeStats(s),weapons=stats.weapons.filter(w=>w.attackType==='beam');
  assert.equal(weapons.length,2);assert.equal(stats.weaponCount,3);
  close(weapons.find(w=>w.id===first.id).damage,15.6);assert.equal(weapons.find(w=>w.id==='second-beam').damage,10);
  close(stats.beam,25.6);close(stats.fireEnergyPerSecond,8);
  for(const weapon of weapons){assert.equal(weapon.interval,.2);assert.equal(weapon.energyCost,.55);}
  assert.equal(CATALOG.beam.stats.beam,10);assert.equal(resolveItem(s.items.at(-1)).stats.beam,10);
  const resolved=resolveItem(first);resolved.stats.beam=999;resolved.statBonuses.beam=500;assert.equal(first.statBonuses.beam,2);assert.equal(CATALOG.beam.stats.beam,10);
  const customShield=resolveItem({...module('shield-description','shield',null,null,{shieldReduction:6}),upgradeLevel:1});assert.equal(customShield.stats.shield,77);assert.equal(customShield.stats.shieldReduction,11);
  toCargo(s,first.id);assert.equal(computeStats(s).beam,10);assert.equal(computeStats(s).weapons.filter(w=>w.attackType==='beam').length,1);
});

test('defense pools add capacities and compute fixed reductions by capacity weighting',()=>{
  for(const [type,capacity,reduction,base]of [['armor','armor','armorReduction',45],['shield','shield','shieldReduction',70]]){
    const s=createGame(1),baseReduction=CATALOG[type].stats[reduction];
    s.items=[module('high',type,1,1,{[capacity]:100-base,[reduction]:8-baseReduction})];
    const high=computeStats(s);assert.equal(high[capacity],100);assert.equal(high[reduction],8);
    s.items.push(module('low',type,5,4,{[capacity]:100-base,...(baseReduction<2?{[reduction]:2-baseReduction}:{})}));
    const mixed=computeStats(s);assert.equal(mixed[capacity],200);close(mixed[reduction],(8+baseReduction)/2);
    if(type==='armor')assert.equal(mixed.maxHull,320);
  }
});

test('adjacency adds defense capacity before weighting, without adding another fixed reduction',()=>{
  const s=createGame(1);
  s.items=[module('high','shield',1,1,{shield:30,shieldReduction:6}),module('low','shield',5,4,{shield:30}),module('power','reactor',3,1)];
  const stats=computeStats(s);assert.equal(stats.shield,220);close(stats.shieldReduction,(120*11+100*5)/220);
  s.items=[module('high','pointdefense',1,1,{antiAir:11,antiAirReduction:5}),module('low','pointdefense',5,4,{antiAir:11}),module('scan','scanner',3,1)];
  // A legacy +11 on the old 22-point gun retains its +50% contribution.
  const air=computeStats(s);assert.equal(air.antiAir,12.9);close(air.antiAirReduction,(6.9*8+6*3)/12.9);
  close(air.interceptDps,12.9*13);
  assert.equal(s.items[0].statBonuses.antiAir,11);
});

test('legacy point defense rolls and permanent bonuses retain their relative fire-rate benefits',()=>{
  for(const [type,old] of [['pointdefense',22],['pointdefense_short',12],['pointdefense_far',18],['pointdefense_burst',33]]){
    const base=CATALOG[type].stats;
    const item={type,statBonuses:{antiAir:old/2},upgradeLevel:2,enhancements:{capacity:1},
      affixes:{capacity:.5,guard:.5,interceptSaving:.5,reach:.5}};
    const snapshot=structuredClone(item);
    const {stats,affixes}=resolveItem(item);
    close(stats.antiAir,Math.round(base.antiAir*(1.2+.5)*1.2*1.08*1e4)/1e4);
    close(stats.interceptRange,base.interceptRange+18);
    close(stats.interceptPower,base.interceptPower);
    close(stats.interceptEnergyCost,base.interceptEnergyCost*.85);
    close(stats.antiAirReduction,base.antiAirReduction+1.5);
    assert.deepEqual(affixes,item.affixes);
    assert.deepEqual(item,snapshot);
  }
});

test('legacy defaults migrate independently and invalid instance customization is rejected',()=>{
  const s=createGame(9);for(const item of s.items){delete item.upgradeLevel;delete item.statBonuses;}
  const ids=s.items.map(item=>item.id);assert.equal(validateState(s),true);assert.deepEqual(s.items.map(item=>item.id),ids);
  assert.ok(s.items.every(i=>i.upgradeLevel===0&&Object.keys(i.statBonuses).length===0));
  assert.notStrictEqual(s.items[0].statBonuses,s.items[1].statBonuses);
  for(const change of [i=>i.upgradeLevel=11,i=>i.upgradeLevel=-1,i=>i.upgradeLevel=.5,i=>i.statBonuses=null,i=>i.statBonuses={beam:Infinity},i=>i.statBonuses={beam:-1},i=>i.statBonuses={beam:10001},i=>i.statBonuses={hacked:100},i=>i.statBonuses={aiLevel:3},i=>i.statBonuses={shield:5}]){
    const broken=createGame(1);change(broken.items[0]);assert.equal(validateState(broken),false);assert.equal(resolveItem(broken.items[0]),null);
  }
});

test('buy, sell, repurchase and save preserve customized instances while assigning new purchase IDs',()=>{
  const s=createGame(2);s.credits=10000;
  const stock=getShop(s),offer=stock.find(i=>i.type==='beam');offer.upgradeLevel=2;offer.statBonuses={beam:3};
  const first=transact(s,{buyIds:[offer.id]});assert.equal(first.ok,true);
  const owned=first.bought[0];assert.notEqual(owned.id,offer.id);assert.equal(owned.upgradeLevel,2);assert.deepEqual(owned.statBonuses,{beam:3});close(resolveItem(owned).stats.beam,15);
  owned.statBonuses.beam=4;assert.equal(offer.statBonuses.beam,3);
  const sale=transact(s,{sellIds:[owned.id]});assert.equal(sale.ok,true);assert.equal(sale.sellTotal,Math.floor(resolveItem(owned).price*.6));
  const offered=getShop(s).find(i=>i.id===owned.id);assert.deepEqual(offered.statBonuses,{beam:4});
  const second=transact(s,{buyIds:[offered.id]});assert.equal(second.ok,true);assert.notEqual(second.bought[0].id,owned.id);assert.deepEqual(second.bought[0].statBonuses,{beam:4});
  const values=new Map();globalThis.localStorage={setItem:(k,v)=>values.set(k,v),getItem:k=>values.get(k)};
  saveGame(s);const loaded=loadGame();assert.ok(loaded);assert.deepEqual(loaded.items.find(i=>i.id===second.bought[0].id),second.bought[0]);delete globalThis.localStorage;
});

test('legacy NPC stock migration respects finite cargo instead of a fixed item-count limit',()=>{
  const s=createGame(1),stock=getShop(s);stock.splice(0,stock.length);
  for(let i=0;i<90;i++)stock.push({...module(`stock-extra-${i}`,'ai_basic',null,null),price:360});
  const owned=structuredClone(s.items),credits=s.credits;
  assert.equal(validateState(s),true);assert.equal(getShop(s).length,80);
  assert.deepEqual(s.items,owned);assert.equal(s.credits,credits);
  const cargo=s.items.find(i=>i.x===null),sale=transact(s,{sellIds:[cargo.id]});
  assert.equal(sale.ok,true);assert.deepEqual(sale.discardedByShop,[cargo.id]);assert.equal(getShop(s).length,80);
});
