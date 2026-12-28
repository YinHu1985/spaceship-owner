import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/game.js';
import {normalizeItemInstance} from '../src/equipment.js';
import {MAX_MATERIAL_QUANTITY} from '../src/material-stacks.js';
import {getRefitInfo,getBatchDismantleInfo,enhanceItem,dismantleItem,materialCounts,MATERIAL_TYPES} from '../src/refit.js';

function addItem(state,type,enhancements={}){
  const item={id:`i-${state.seed}-${state.nextId++}`,type,x:null,y:null,cargoX:null,cargoY:null,rotation:0,upgradeLevel:0,statBonuses:{},enhancements:{...enhancements},mode:G.defaultItemMode(type)};
  state.items.push(item);return item;
}
function fixture(type='beam',seed=42){
  const state=G.createGame(seed);state.items=[];state.weaponBindings={q:null,e:null,r:null,t:null};
  const item=addItem(state,type);G.autoArrangeCargo(state);return {state,item};
}
function supply(state,costs){for(const cost of costs)for(let i=0;i<cost.count;i++)addItem(state,cost.type);assert.equal(G.autoArrangeCargo(state).ok,true);}
function fillCargo(state){
  const used=G.getCargoItems(state).reduce((sum,item)=>sum+G.getShape(item.type).length,0);
  for(let i=used;i<G.FLEET_CARGO.usable;i++)addItem(state,'ai_basic');
  assert.ok(G.autoArrangeCargo(state).ok);
}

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

test('single dismantling deposits the exact seeded yield directly in cargo, including zero recovery',()=>{
  let zero=false,full=false;
  for(let seed=0;seed<60&&(!zero||!full);seed++){
    const {state,item}=fixture('beam',seed),copy=structuredClone(state),possible=getRefitInfo(state,item.id).dismantle.yields;
    const a=dismantleItem(state,item.id),b=dismantleItem(copy,item.id);
    assert.deepEqual(a,b);assert.ok(a.ok);assert.equal(a.receipt,undefined);
    assert.deepEqual(state.pendingLoot,[]);
    assert.deepEqual(G.getCargoItems(state),a.materials);
    assert.deepEqual(a.materials.map(({type,quantity})=>({type,count:quantity})),a.yields);
    const counts=materialCounts(state);
    for(const row of a.yields){
      const rule=possible.find(p=>p.type===row.type);
      assert.ok(row.count>=rule.min&&row.count<=rule.max);
      assert.equal(counts[row.type],row.count);
    }
    if(!a.materials.length){zero=true;assert.match(a.message,/未回收/);}
    else{full=true;assert.match(a.message,/已自动放入货仓/);}
    assert.equal(G.validateState(state),true);assert.equal(dismantleItem(state,item.id).ok,false);
  }
  assert.ok(zero);assert.ok(full);
});

test('a full hold reuses the dismantled module footprint without moving other cargo',()=>{
  const {state,item}=fixture('beam_red');
  fillCargo(state);
  const others=structuredClone(state.items.filter(i=>i!==item));
  const result=dismantleItem(state,item.id);
  assert.ok(result.ok);
  assert.equal(result.materials.length,3);
  assert.deepEqual(state.items.filter(i=>!result.materials.includes(i)),others);
  assert.deepEqual(state.pendingLoot,[]);
  assert.ok(G.validateState(state));
});

test('compact modules prioritize cores then primary material and preserve the preview even in a full hold',()=>{
  // For this seed all candidate material rolls succeed on the first item.
  for(const [type,expected] of [
    ['ai_basic',['refit_conductor']],
    ['prism',['refit_core']],
    ['capacitor_red',['refit_core','refit_conductor']],
  ]){
    const {state,item}=fixture(type,1);
    const preview=getBatchDismantleInfo(state,[item.id]);
    assert.deepEqual(preview.yields.map(row=>row.type),expected);
    fillCargo(state);
    const result=dismantleItem(state,item.id);
    assert.ok(result.ok);
    assert.deepEqual(result.yields,preview.yields);
    const cells=G.getShape(item.type,item.rotation).map(([x,y])=>[item.cargoX+x,item.cargoY+y]);
    for(const material of result.materials)assert.ok(cells.some(([x,y])=>x===material.cargoX&&y===material.cargoY));
    assert.deepEqual(state.pendingLoot,[]);
    assert.ok(G.validateState(state));
  }
});

test('single dismantling prefers compatible stacks and preserves protected or full stacks',()=>{
  for(const props of [{},{protected:true},{quantity:MAX_MATERIAL_QUANTITY}]){
    const {state,item}=fixture('scanner');
    const stack=Object.assign(addItem(state,'refit_conductor'),props);
    fillCargo(state);
    const nextId=state.nextId,original=structuredClone(stack);
    const result=dismantleItem(state,item.id);
    assert.ok(result.ok);
    assert.deepEqual(result.yields,[{type:'refit_conductor',count:3},{type:'refit_actuator',count:1}]);
    const compatible=!props.protected&&props.quantity!==MAX_MATERIAL_QUANTITY;
    assert.equal(result.materials.includes(stack),compatible);
    assert.deepEqual(stack,compatible?{...original,quantity:4}:original);
    assert.equal(state.nextId,nextId+(compatible?1:2));
    assert.deepEqual(state.pendingLoot,[]);
    assert.ok(G.validateState(state));
  }
});

test('partial merges fill a near-limit stack and allocate only the remainder, atomically',()=>{
  const {state,item}=fixture('scanner');
  const stack=addItem(state,'refit_conductor');
  stack.quantity=MAX_MATERIAL_QUANTITY-1;
  fillCargo(state);
  const nextId=state.nextId;
  state.nextId=Number.MAX_SAFE_INTEGER-1;
  const before=structuredClone(state);
  assert.equal(dismantleItem(state,item.id).ok,false);
  assert.deepEqual(state,before);

  state.nextId=nextId;
  const result=dismantleItem(state,item.id);
  assert.ok(result.ok);
  assert.equal(stack.quantity,MAX_MATERIAL_QUANTITY);
  assert.equal(state.nextId,nextId+2);
  assert.equal(result.yields.find(row=>row.type===stack.type).count,3);
  assert.ok(result.materials.includes(stack));
  const overflow=result.materials.find(i=>i!==stack&&i.type===stack.type);
  assert.equal(overflow.quantity,2);
  assert.ok(state.items.includes(overflow));
  assert.deepEqual(state.pendingLoot,[]);
  assert.ok(G.validateState(state));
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
