import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/game.js';
import {normalizeItemInstance} from '../src/equipment.js';
import {getRefitInfo,enhanceItem,dismantleItem,materialCounts,MATERIAL_TYPES} from '../src/refit.js';

function addItem(state,type,enhancements={}){
  const item={id:`i-${state.seed}-${state.nextId++}`,type,x:null,y:null,cargoX:null,cargoY:null,rotation:0,upgradeLevel:0,statBonuses:{},enhancements:{...enhancements},mode:G.defaultItemMode(type)};
  state.items.push(item);return item;
}
function fixture(type='beam',seed=42){
  const state=G.createGame(seed);state.items=[];state.weaponBindings={q:null,e:null,r:null,t:null};
  const item=addItem(state,type);G.autoArrangeCargo(state);return {state,item};
}
function supply(state,costs){for(const cost of costs)for(let i=0;i<cost.count;i++)addItem(state,cost.type);assert.equal(G.autoArrangeCargo(state).ok,true);}

test('all 78 numeric variants have bounded recipes; five distinct raw materials each occupy one cargo cell',()=>{
  assert.equal(MATERIAL_TYPES.length,5);
  for(const type of MATERIAL_TYPES){assert.deepEqual(G.CATALOG[type].shape,[[0,0]]);assert.equal(G.CATALOG[type].category,'material');assert.equal(G.CATALOG[type].cargoOnly,true);assert.ok(!G.COMMODITY_TYPES.includes(type));}
  for(const family of G.NUMERIC_FAMILIES)for(const rarity of Object.keys(G.RARITIES)){
    const type=rarity==='white'?family:`${family}_${rarity}`,{state,item}=fixture(type),info=getRefitInfo(state,item.id);
    assert.equal(info.eligible,true,type);assert.ok(info.tracks.length,type);
    for(const track of info.tracks){
      assert.ok(track.changes.length,`${type}/${track.id}`);
      assert.ok(track.costs.every(cost=>MATERIAL_TYPES.includes(cost.type)&&cost.count>=1));
      item.enhancements[track.id]=4;
      const last=getRefitInfo(state,item.id).tracks.find(t=>t.id===track.id);
      assert.ok(last.costs.reduce((sum,c)=>sum+c.count,0)<=13,'last upgrade recipe fits even a small cargo bay');
      item.enhancements={};
    }
  }
});

test('enhancing consumes exactly the named physical materials atomically, never a sibling or pending loot',()=>{
  const {state,item}=fixture('beam'),sibling=addItem(state,'beam');G.autoArrangeCargo(state);
  const option=getRefitInfo(state,item.id).tracks.find(t=>t.id==='power');
  let before=JSON.stringify(state);assert.equal(enhanceItem(state,item.id,'power').ok,false);assert.equal(JSON.stringify(state),before);
  supply(state,option.costs);const extra=addItem(state,'refit_weave');G.autoArrangeCargo(state);
  const cargoBefore=structuredClone(item),result=enhanceItem(state,item.id,'power');assert.equal(result.ok,true);
  assert.equal(result.consumed.length,option.costs.reduce((sum,c)=>sum+c.count,0));
  assert.ok(state.items.includes(extra));assert.deepEqual(item.enhancements,{power:1});assert.deepEqual(sibling.enhancements,{});
  for(const key of ['id','type','x','y','cargoX','cargoY','rotation','upgradeLevel'])assert.equal(item[key],cargoBefore[key]);
  assert.equal(G.resolveItem(item).stats.beam,19.44);assert.equal(G.resolveItem(sibling).stats.beam,18);assert.equal(G.CATALOG.beam.stats.beam,18);
  assert.equal(G.validateState(state),true);
});

test('weapon power, cooldown and efficiency previews feed actual installed weapon damage and power draw',()=>{
  const {state,item}=fixture('beam_blue');
  for(const track of ['power','cooldown','efficiency']){
    const option=getRefitInfo(state,item.id).tracks.find(t=>t.id===track);supply(state,option.costs);
    const before=G.resolveItem(item),result=enhanceItem(state,item.id,track);assert.equal(result.ok,true);
    assert.deepEqual(G.resolveItem(item),option.after);
    if(track==='power'){assert.ok(result.after.stats.beam>before.stats.beam);assert.ok(result.after.weapon.energyCost>before.weapon.energyCost);}
    if(track==='cooldown'){assert.ok(result.after.weapon.interval<before.weapon.interval);assert.ok(result.after.weapon.energyCost/result.after.weapon.interval>before.weapon.energyCost/before.weapon.interval);}
    if(track==='efficiency')assert.ok(result.after.weapon.energyCost<before.weapon.energyCost);
  }
  assert.equal(G.placeItem(state,item.id,1,1).ok,true);
  const resolved=G.resolveItem(item),stats=G.computeStats(state),weapon=stats.weapons[0];
  assert.equal(weapon.damage,resolved.stats.beam);assert.equal(weapon.interval,resolved.weapon.interval);assert.equal(weapon.energyCost,resolved.weapon.energyCost);
  assert.equal(stats.fireEnergyPerSecond,Math.round(weapon.energyCost/weapon.interval*10000)/10000);
  assert.equal(resolved.enhancementLevel,3);
});

test('enhancement limits and instance validation prevent invalid tracks, levels and special-module upgrades',()=>{
  for(const type of ['scanner','prism','repairbot','ai_basic','emp','emp_red','siegebeam',...MATERIAL_TYPES,'ore_titanium']){
    const {state,item}=fixture(type),before=JSON.stringify(state),info=getRefitInfo(state,item.id);
    assert.equal(info.eligible,false,type);assert.equal(info.tracks.length,0);assert.equal(enhanceItem(state,item.id,'power').ok,false);assert.equal(JSON.stringify(state),before);
    assert.equal(normalizeItemInstance({...item,enhancements:{power:1}}),false);
  }
  const {state,item}=fixture('cannon');item.enhancements={power:5,cooldown:5,efficiency:5};
  const before=JSON.stringify(state);assert.equal(enhanceItem(state,item.id,'power').ok,false);assert.equal(JSON.stringify(state),before);
  const resolved=G.resolveItem(item);assert.equal(resolved.weapon.interval,.24);assert.equal(resolved.weapon.energyCost,.8);assert.equal(resolved.stats.kinetic,18.2);
  for(const invalid of [{power:6},{power:-1},{power:.5},{capacity:1},{power:NaN},null,[]])assert.equal(normalizeItemInstance({...item,enhancements:invalid}),false);
});

test('defense and propulsion refinements alter the intended instance stats and preserve weighted protection',()=>{
  const {state,item}=fixture('armor_blue');item.enhancements={capacity:2,protection:3};
  const base=G.CATALOG.armor_blue.stats,upgraded=G.resolveItem(item);
  assert.equal(upgraded.stats.armor,base.armor*1.2);assert.equal(upgraded.stats.armorReduction,5.9);
  assert.ok(G.placeItem(state,item.id,1,1).ok);
  const low=addItem(state,'armor');assert.ok(G.placeItem(state,low.id,4,2).ok);
  assert.equal(G.computeStats(state).armorReduction,(upgraded.stats.armor*5.9+45*2)/(upgraded.stats.armor+45));
  for(const [type,track,key,factor]of [['battery','capacity','energy',1.5],['reactor','output','regen',1.4],['thruster','thrust','speed',1.3],['pointdefense','capacity','antiAir',1.4]]){
    const def=G.resolveItem({type,enhancements:{[track]:5}});assert.equal(def.stats[key],Math.round(G.CATALOG[type].stats[key]*factor*10000)/10000);
  }
});

test('dismantle rolls are reproducible, visible even on zero recovery, and never silently insert or drop materials',()=>{
  let zero=false,full=false;
  for(let seed=0;seed<60&&(!zero||!full);seed++){
    const {state,item}=fixture('beam',seed),copy=structuredClone(state),possible=getRefitInfo(state,item.id).dismantle.yields;
    const a=dismantleItem(state,item.id),b=dismantleItem(copy,item.id);assert.deepEqual(a,b);assert.equal(a.ok,true);assert.equal(a.receipt,true);
    assert.equal(state.items.length,0);assert.deepEqual(state.pendingLoot,a.materials);assert.deepEqual(materialCounts(state),Object.fromEntries(MATERIAL_TYPES.map(t=>[t,0])));
    for(const row of a.yields){const rule=possible.find(p=>p.type===row.type);assert.ok(row.count>=rule.min&&row.count<=rule.max);}
    if(!a.materials.length){zero=true;assert.match(a.message,/未回收/);}else {full=true;assert.match(a.message,/请选择装入货仓/);}
    assert.equal(G.validateState(state),true);assert.equal(dismantleItem(state,item.id).ok,false);
  }
  assert.ok(zero);assert.ok(full);
});

test('freed cells accept stacks of dismantled materials, with overflow preserved for later',()=>{
  let checked=false;
  for(let seed=0;seed<30&&!checked;seed++){
    const {state,item}=fixture('beam_orange',seed);for(let i=0;i<G.FLEET_CARGO.usable-3;i++)addItem(state,'ai_basic');assert.equal(G.autoArrangeCargo(state).ok,true);
    const result=dismantleItem(state,item.id);assert.equal(result.ok,true);
    if(result.yields.length<2||result.yields[0].count<2)continue;
    assert.deepEqual(result.materials.map(({type,quantity})=>({type,count:quantity})),result.yields);
    for(let i=0;i<2;i++)addItem(state,'ai_basic');
    assert.ok(G.autoArrangeCargo(state).ok);
    for(const [i,material] of result.materials.entries())assert.equal(G.collectLoot(state,material.id).ok,i===0);
    assert.equal(materialCounts(state)[result.yields[0].type],result.yields[0].count);
    assert.deepEqual(state.pendingLoot,result.materials.slice(1));
    assert.equal(G.validateState(state),true);
    checked=true;
  }
  assert.ok(checked);
});

test('workshop refuses installed equipment, encounters, pending loot and protected items without consuming anything',()=>{
  for(const mode of ['installed','encounter','pending','protected']){
    const {state,item}=fixture(mode==='protected'?'siegebeam':'cannon');
    if(mode==='installed')assert.ok(G.placeItem(state,item.id,1,1).ok);
    if(mode==='encounter')state.encounter={nodeId:'n0'};
    if(mode==='pending')state.pendingLoot=[{id:'pending',type:'refit_conductor',x:null,y:null}];
    const before=JSON.stringify(state);assert.equal(enhanceItem(state,item.id,'power').ok,false);assert.equal(dismantleItem(state,item.id).ok,false);assert.equal(JSON.stringify(state),before);
  }
});

test('customized items retain separate enhancement objects through sale, repurchase and saved state',()=>{
  const {state,item}=fixture('cannon');item.enhancements={power:2,efficiency:1};state.credits=100000;
  const before=G.resolveItem(item);assert.equal(G.transact(state,{sellIds:[item.id]}).ok,true);
  const offer=G.getShop(state).find(i=>i.id===item.id);assert.deepEqual(offer.enhancements,item.enhancements);assert.notStrictEqual(offer.enhancements,item.enhancements);
  const purchase=G.transact(state,{buyIds:[offer.id]});assert.equal(purchase.ok,true);const bought=purchase.bought[0];
  assert.deepEqual(bought.enhancements,item.enhancements);assert.notStrictEqual(bought.enhancements,offer.enhancements);assert.equal(G.resolveItem(bought).stats.kinetic,before.stats.kinetic);
  const loaded=JSON.parse(JSON.stringify(state));assert.equal(G.validateState(loaded),true);assert.deepEqual(loaded.items.find(i=>i.id===bought.id),bought);
});

test('refit cannot mint resale profit and dismantling expected/maximum material value stays below purchase cost',()=>{
  for(const [type,base]of Object.entries(G.CATALOG)){
    if(base.cargoOnly||base.untradeable)continue;
    const {state,item}=fixture(type),info=getRefitInfo(state,item.id);
    const value=info.dismantle.yields.reduce((sum,row)=>sum+row.max*G.CATALOG[row.type].price*.6,0);
    assert.ok(value<base.price*.78,`${type}: ${value} vs ${base.price*.78}`);
    for(const track of info.tracks)item.enhancements[track.id]=5;
    assert.equal(G.resolveItem(item).price,base.price,'refit adds combat utility, not artificial resale value');
  }
});
