import test from 'node:test';
import assert from 'node:assert/strict';
import {CATALOG,createGame,resolveItem,computeStats,getShop,transact,toCargo,validateState,saveGame,loadGame} from '../src/game.js';

const module=(id,type,x,y,statBonuses={})=>({id,type,x,y,rotation:0,upgradeLevel:0,statBonuses});
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,`${actual} versus ${expected}`);

test('each weapon instance resolves its own upgrade and bonuses without changing siblings or templates',()=>{
  const s=createGame(42),first=s.items.find(i=>i.type==='beam');s.items=s.items.filter(i=>!['siegebeam','ai_basic'].includes(i.type));
  first.upgradeLevel=1;first.statBonuses={beam:2};s.items.push(module('second-beam','beam',6,0));
  const stats=computeStats(s),weapons=stats.weapons.filter(w=>w.attackType==='beam');
  assert.equal(weapons.length,2);assert.equal(stats.weaponCount,3);
  close(weapons.find(w=>w.id===first.id).damage,26.16);assert.equal(weapons.find(w=>w.id==='second-beam').damage,18);
  close(stats.beam,44.16);close(stats.fireEnergyPerSecond,10.9);
  for(const weapon of weapons){assert.equal(weapon.interval,.25);assert.equal(weapon.energyCost,1.05);}
  assert.equal(CATALOG.beam.stats.beam,18);assert.equal(resolveItem(s.items.at(-1)).stats.beam,18);
  const resolved=resolveItem(first);resolved.stats.beam=999;resolved.statBonuses.beam=500;assert.equal(first.statBonuses.beam,2);assert.equal(CATALOG.beam.stats.beam,18);
  const customShield=resolveItem({...module('shield-description','shield',null,null,{shieldReduction:6}),upgradeLevel:1});assert.match(customShield.description,/77/);assert.match(customShield.description,/减伤 8/);
  toCargo(s,first.id);assert.equal(computeStats(s).beam,18);assert.equal(computeStats(s).weapons.filter(w=>w.attackType==='beam').length,1);
});

test('defense pools add capacities and compute fixed reductions by capacity weighting',()=>{
  for(const [type,capacity,reduction,base]of [['armor','armor','armorReduction',45],['shield','shield','shieldReduction',70],['pointdefense','antiAir','antiAirReduction',22]]){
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
  const stats=computeStats(s);assert.equal(stats.shield,220);close(stats.shieldReduction,(120*8+100*2)/220);
  s.items=[module('high','pointdefense',1,1,{antiAir:78,antiAirReduction:5}),module('low','pointdefense',5,4,{antiAir:78}),module('scan','scanner',3,1)];
  const air=computeStats(s);assert.equal(air.antiAir,208);close(air.antiAirReduction,(108*8+100*3)/208);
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
  const owned=first.bought[0];assert.notEqual(owned.id,offer.id);assert.equal(owned.upgradeLevel,2);assert.deepEqual(owned.statBonuses,{beam:3});close(resolveItem(owned).stats.beam,24.6);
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
