import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/game.js';
import {normalizeItemInstance,rollAffixes} from '../src/equipment.js';
import {rng} from '../src/random.js';
import {MAX_MATERIAL_QUANTITY} from '../src/material-stacks.js';
import {createOwnedItem} from '../src/item-instances.js';
import {getStoredMaterials,storeSpecialItem} from '../src/special-storage.js';
import {getRefitInfo,getBatchDismantleInfo,rerollAffix,promoteItem,overlimitAffix,dismantleItem,materialCounts,MATERIAL_TYPES} from '../src/refit.js';

function addItem(state,type,enhancements={}){
  const item={id:`i-${state.seed}-${state.nextId++}`,type,x:null,y:null,cargoX:null,cargoY:null,rotation:0,upgradeLevel:0,statBonuses:{},enhancements:{...enhancements},mode:G.defaultItemMode(type)};
  state.items.push(item);return item;
}
function fixture(type='beam',seed=42,affixes={}){
  const state=G.createGame(seed);state.items=[];state.weaponBindings={q:null,e:null,r:null,t:null};
  const item=addItem(state,type);item.affixes=affixes;assert.ok(G.autoArrangeCargo(state,[item.id]).ok);return {state,item};
}
function supply(state,costs){
  for(const {type,count} of costs){
    if(type==='credits')state[type]=count;
    else assert.ok(storeSpecialItem(state,createOwnedItem(state,type,null,null,0,{quantity:count})).ok);
  }
}
const requirements=option=>Object.fromEntries(option.costs.map(({type,count})=>[type,count]));
const rerollPrices={green:50,blue:150,purple:450,orange:1000};
function rejected(state,action){
  const before=structuredClone(state),result=action();
  assert.equal(result.ok,false);
  assert.ok(result.message);
  assert.deepEqual(state,before);
}
function fillCargo(state){
  const used=G.getCargoItems(state).reduce((sum,item)=>sum+G.getShape(item.type).length,0);
  for(let i=used;i<G.FLEET_CARGO.usable;i++)addItem(state,'ai_basic');
  assert.ok(G.autoArrangeCargo(state,state.items.filter(i=>G.CATALOG[i.type].material).map(i=>i.id)).ok);
}

test('refit costs cover every affix-bearing family, including utility modules and mounts',()=>{
  assert.equal(MATERIAL_TYPES.length,6);
  for(const type of MATERIAL_TYPES){assert.deepEqual(G.CATALOG[type].shape,[[0,0]]);assert.equal(G.CATALOG[type].category,'material');assert.equal(G.CATALOG[type].cargoOnly,true);assert.ok(!G.COMMODITY_TYPES.includes(type));}
  const state=G.createGame(42);
  const variants=Object.entries(G.CATALOG).filter(([,def])=>def.affixPool?.length);
  for(const [type] of variants)for(const rarity of ['green','blue','purple','orange']){
    state.items=[];
    const item=addItem(state,type);
    item.affixes=rollAffixes(type,rng(type+rarity),{rarity});
    const info=getRefitInfo(state,item.id);
    assert.equal(info.item.rarity,rarity);
    assert.equal(info.eligible,true,type);
    assert.deepEqual(info.rerolls.map(row=>row.key),Object.keys(item.affixes));
    assert.deepEqual(info.overlimits.map(row=>row.key),Object.keys(item.affixes));
    for(const option of info.rerolls){
      assert.deepEqual(requirements(option),{credits:rerollPrices[rarity]});
      assert.equal(option.after,undefined);
      assert.ok(option.label);
    }
    for(const option of info.overlimits){
      assert.equal(option.after?.affixes[option.key],option.value===1?1.2:undefined);
      const materials=option.costs.filter(cost=>MATERIAL_TYPES.includes(cost.type));
      assert.equal(new Set(materials.map(cost=>cost.type)).size,3,type);
      assert.deepEqual(materials.map(cost=>cost.count),[8,4,4]);
      assert.equal(materials[2].type,['purple','orange'].includes(rarity)?'refit_singularity':'refit_core');
    }
    assert.equal(item.refit,undefined);
  }
});

test('dismantling keeps the material caps and core chances of the remaining colors',()=>{
  for(const [rarity,maxima,chance,core] of [
    ['white',[2,1],0],['green',[3,1],0],['blue',[4,2],0],
    ['purple',[6,3,1],.35,'refit_core'],['orange',[7,3,1],.35,'refit_singularity'],['red',[8,4],0],
  ]){
    const type=rarity==='red'?'beam_red':'beam_x';
    const {state,item}=fixture(type,42,rollAffixes(type,()=>.99,{rarity}));
    const {yields}=getRefitInfo(state,item.id).dismantle;
    assert.deepEqual(yields.map(row=>row.max),maxima,rarity);
    const rare=yields.filter(row=>['refit_core','refit_singularity'].includes(row.type));
    assert.deepEqual(rare.map(row=>[row.type,row.chance]),core?[[core,chance]]:[],rarity);
  }
});

test('rerolls draw every step directly, can repeat or decrease, and retain quality and appraisal',()=>{
  const {state,item}=fixture('beam',42,{power:.8,rate:.8});
  const initial=G.resolveItem(item),sibling=addItem(state,'beam');
  G.autoArrangeCargo(state);
  const copied=structuredClone(sibling),values=new Set();
  state.credits=250*rerollPrices.purple;state.scrap=7;
  const saved=structuredClone(state);
  let repeated=false;
  for(let rollCount=1;rollCount<=250;rollCount++){
    const option=getRefitInfo(state,item.id).rerolls[0];
    assert.equal(option.max,1);
    assert.equal(option.steps,20);
    const result=rerollAffix(state,item.id,'power');
    assert.ok(result.ok);
    if(rollCount===1)assert.deepEqual(result,rerollAffix(saved,item.id,'power'));
    const {after}=result;
    const effect=Number((35*after.affixes.power).toFixed(4));
    const change=after.affixes.power===option.value?'不变':after.affixes.power>option.value?'提升':'降低';
    assert.equal(result.message,`${after.name} · 重铸后威力 +${effect}%，词条效果${change}。`);
    assert.equal(state.log[0].message,result.message);
    assert.deepEqual(after.refit,{baseRarity:'purple',baseScore:1.6,rollCount,promoted:false,overlimit:null});
    assert.equal(after.price,initial.price);
    assert.equal(after.rarity,'purple');
    assert.equal(after.affixes.rate,.8);
    assert.deepEqual(G.resolveItem(item),after);
    repeated||=after.affixes.power===option.value;
    values.add(after.affixes.power);
  }
  assert.equal(repeated,true);
  assert.deepEqual(values,new Set(Array.from({length:20},(_,i)=>(i+1)/20)));
  assert.deepEqual(sibling,copied);
  assert.equal(state.credits,0);assert.equal(state.scrap,7);
  rejected(state,()=>rerollAffix(state,item.id,'power'));
  assert.ok(G.validateState(state));
  state.credits=rerollPrices.purple;
  item.refit.rollCount=Number.MAX_SAFE_INTEGER;
  assert.equal(getRefitInfo(state,item.id).rerolls[0].ok,false);
  rejected(state,()=>rerollAffix(state,item.id,'power'));
});

test('reroll limits subtract only other rolls, retain old off-grid values and reject unavoidable repeats',()=>{
  for(const [affixes,max,ok] of [
    [{power:.8,rate:.8,efficiency:.3},.9,true],
    [{power:.8,rate:.83,efficiency:.31},.85,true],
    [{power:.05,rate:.7},.05,false],
    [{power:.04,rate:.7},.05,true],
    [{power:.03,rate:.72},0,false],
  ]){
    const {state,item}=fixture('beam',42,affixes);
    const option=getRefitInfo(state,item.id).rerolls[0];
    assert.equal(option.max,max);assert.equal(option.ok,ok);
    rejected(state,()=>rerollAffix(state,item.id,'__proto__'));
    if(!ok){rejected(state,()=>rerollAffix(state,item.id,'power'));continue;}
    const {after}=rerollAffix(state,item.id,'power');
    assert.ok(after.affixes.power<=max&&after.affixes.power>=.05);
    assert.equal(after.affixes.power*20,Math.floor(after.affixes.power*20));
    assert.deepEqual(after.affixes,{...affixes,power:after.affixes.power});
    assert.ok(after.affixScore<=after.affixCap);
    assert.ok(G.validateState(state));
  }
});

test('promotion raises only the quality cap by one grade and can be purchased just once',()=>{
  for(const [affixes,target,cap,primary,core] of [
    [{power:.7},'blue',1.5,2,null],
    [{power:.8,rate:.65},'purple',2,4,'refit_core'],
    [{power:.8,rate:.8,efficiency:.3},'orange',2.5,6,'refit_singularity'],
  ]){
    const {state,item}=fixture('beam',42,affixes),before=G.resolveItem(item);
    const {promotion}=getRefitInfo(state,item.id);
    assert.equal(promotion.nextRarity,target);
    assert.equal(promotion.rerollCredits,rerollPrices[target]);
    assert.deepEqual(requirements(promotion),{refit_optics:primary,...(core?{[core]:1}:{})});
    assert.equal(promotion.ok,false);
    supply(state,promotion.costs);
    const extra=createOwnedItem(state,'refit_weave');
    assert.ok(storeSpecialItem(state,extra).ok);
    state.scrap=0;
    const optics=getStoredMaterials(state).find(i=>i.type==='refit_optics');
    optics.quantity--;
    rejected(state,()=>promoteItem(state,item.id));
    optics.quantity++;
    const result=promoteItem(state,item.id);
    assert.ok(result.ok);
    assert.deepEqual(result.after,promotion.after);
    assert.equal(result.consumed.length,primary+(core?1:0));
    assert.deepEqual(state.items,[item]);
    assert.deepEqual(getStoredMaterials(state),[extra]);
    assert.equal(state.scrap,0);
    assert.equal(result.after.rarity,target);
    assert.equal(result.after.affixCap,cap);
    assert.equal(result.after.price,before.price);
    assert.deepEqual(result.after.stats,before.stats);
    assert.deepEqual(result.after.affixes,before.affixes);
    assert.deepEqual(item.refit,{baseRarity:before.rarity,baseScore:before.affixScore,rollCount:0,promoted:true,overlimit:null});
    assert.match(getRefitInfo(state,item.id).promotion.reason,/只能升品一次/);
    rejected(state,()=>promoteItem(state,item.id));
    assert.equal(getRefitInfo(state,item.id).rerolls[0].max,1);
    state.credits=rerollPrices[target]-1;
    rejected(state,()=>rerollAffix(state,item.id,'power'));
    state.credits++;
    assert.equal(rerollAffix(state,item.id,'power').after.rarity,target);
    assert.equal(state.credits,0);
    assert.equal(state.scrap,0);
    assert.ok(G.validateState(state));
  }
  for(const affixes of [{power:.9,rate:.9},{power:1,rate:1,efficiency:.5},{power:.8}]){
    const {state,item}=fixture('beam',42,affixes);
    const {promotion}=getRefitInfo(state,item.id);
    assert.equal(promotion.after,null);
    supply(state,promotion.costs);
    rejected(state,()=>promoteItem(state,item.id));
  }
});

test('both dismantling paths use the promoted grade and can recover at most one matching core',()=>{
  for(const [affixes,core,other] of [
    [{power:.65,rate:.55},'refit_core','refit_singularity'],
    [{power:.8,rate:.6,efficiency:.3},'refit_singularity','refit_core'],
  ]){
    const recovered=new Set();
    for(let seed=1;seed<=40;seed++){
      const {state,item}=fixture('beam',seed,affixes);
      const before=getRefitInfo(state,item.id);
      const coreDrop=rows=>rows.find(row=>row.type===core);
      assert.equal(coreDrop(before.dismantle.yields),undefined);
      assert.equal(coreDrop(getBatchDismantleInfo(state,[item.id]).yields),undefined);
      assert.equal(requirements(before.promotion)[core],1);
      supply(state,before.promotion.costs);
      const stack=getStoredMaterials(state).find(i=>i.type===core);
      stack.type=other;
      rejected(state,()=>promoteItem(state,item.id));
      stack.type=core;
      assert.ok(promoteItem(state,item.id).ok);
      assert.equal(materialCounts(state)[core],0);
      const {yields}=getRefitInfo(state,item.id).dismantle;
      assert.ok(!yields.some(row=>row.type===other));
      const {min,max,chance}=coreDrop(yields);
      assert.deepEqual([min,max,chance],[1,1,.35]);
      const batch=getBatchDismantleInfo(state,[item.id]);
      const single=dismantleItem(state,item.id);
      assert.ok(single.ok);
      assert.deepEqual(single.yields,batch.yields);
      recovered.add(materialCounts(state)[core]);
    }
    assert.deepEqual(recovered,new Set([0,1]));
  }
});

test('blue to purple promotion immediately switches the required overlimit core',()=>{
  const {state,item}=fixture('beam',42,{power:1,rate:.25});
  const blue=getRefitInfo(state,item.id);
  supply(state,blue.promotion.costs);
  supply(state,blue.overlimits[0].costs);
  assert.equal(materialCounts(state).refit_core,5);
  assert.ok(promoteItem(state,item.id).ok);
  const purple=getRefitInfo(state,item.id);
  assert.equal(purple.item.rarity,'purple');
  assert.equal(materialCounts(state).refit_core,4);
  assert.equal(purple.overlimits[0].reason,'奇点晶核不足。');
  rejected(state,()=>overlimitAffix(state,item.id,'power'));
  supply(state,[{type:'refit_singularity',count:4}]);
  assert.ok(overlimitAffix(state,item.id,'power').ok);
  assert.equal(materialCounts(state).refit_core,4);
  assert.equal(materialCounts(state).refit_singularity,0);
  assert.equal(item.affixes.power,1.2);
});

test('overlimit breaks the total cap once, changes the installed weapon, and still allows dismantling',()=>{
  const {state,item}=fixture('beam',42,{power:1,rate:1,efficiency:.5}),before=G.resolveItem(item);
  const choice=getRefitInfo(state,item.id).overlimits[0];
  assert.deepEqual(requirements(choice),{credits:1500,refit_optics:8,refit_conductor:4,refit_singularity:4});
  supply(state,choice.costs);
  rejected(state,()=>overlimitAffix(state,item.id,'efficiency'));
  const core=getStoredMaterials(state).find(i=>i.type==='refit_singularity');
  core.quantity--;
  rejected(state,()=>overlimitAffix(state,item.id,'power'));
  core.quantity++;
  const result=overlimitAffix(state,item.id,'power');
  assert.ok(result.ok);
  assert.equal(result.message,`${before.name} · 超限后威力 +42%，无法再次改造。`);
  assert.equal(state.log[0].message,result.message);
  assert.deepEqual(result.after,choice.after);
  assert.deepEqual(item.affixes,{power:1.2,rate:1,efficiency:.5});
  assert.equal(item.refit.overlimit,'power');
  assert.equal(result.after.affixScore,2.7);
  assert.equal(result.after.rarity,'orange');
  assert.equal(result.after.price,before.price);
  assert.ok(result.after.stats.beam>before.stats.beam);
  assert.equal(result.consumed.length,16);
  assert.equal(state.credits,0);
  assert.deepEqual(state.items,[item]);
  supply(state,choice.costs);
  state.scrap=100;
  rejected(state,()=>rerollAffix(state,item.id,'rate'));
  rejected(state,()=>promoteItem(state,item.id));
  rejected(state,()=>overlimitAffix(state,item.id,'rate'));
  assert.ok(G.placeItem(state,item.id,1,1).ok);
  const stats=G.computeStats(state),weapon=stats.weapons[0];
  assert.equal(weapon.damage,result.after.stats.beam);assert.equal(weapon.interval,result.after.weapon.interval);
  assert.equal(weapon.energyCost,result.after.weapon.energyCost);
  assert.equal(stats.fireEnergyPerSecond,Math.round(weapon.energyCost/weapon.interval*10000)/10000);
  assert.ok(G.toCargo(state,item.id).ok);
  assert.ok(G.validateState(state));
  assert.ok(dismantleItem(state,item.id).ok);
});

test('white, special and cargo items cannot be refitted, old enhancement levels remain read-only',()=>{
  for(const type of ['scanner','prism','repairbot','ai_basic','emp','emp_blast','beam_charge','linked_fire','siegebeam','beam_red',...MATERIAL_TYPES,'ore_titanium']){
    const {state,item}=fixture(type),info=getRefitInfo(state,item.id);
    assert.equal(info.eligible,false,type);assert.equal(info.rerolls.length,0);assert.equal(info.overlimits.length,0);
    rejected(state,()=>rerollAffix(state,item.id,'power'));
    rejected(state,()=>overlimitAffix(state,item.id,'power'));
    rejected(state,()=>promoteItem(state,item.id));
    if(type!=='beam_red')assert.equal(normalizeItemInstance({...item,enhancements:{power:1}}),false);
  }
  const {item}=fixture('cannon');item.enhancements={power:5,cooldown:5,efficiency:5};
  const resolved=G.resolveItem(item);assert.equal(resolved.weapon.interval,.24);assert.equal(resolved.weapon.energyCost,.8);assert.equal(resolved.stats.kinetic,18.2);
  for(const invalid of [{power:6},{power:-1},{power:.5},{capacity:1},{power:NaN},null,[]])assert.equal(normalizeItemInstance({...item,enhancements:invalid}),false);
});

test('defense and propulsion refinements alter the intended instance stats and preserve weighted protection',()=>{
  const {state,item}=fixture('armor',42,{guard:.5,crossGuard:.4});item.enhancements={capacity:2,protection:3};
  const base=G.CATALOG.armor.stats,upgraded=G.resolveItem(item);
  assert.equal(upgraded.stats.armor,base.armor*1.2);assert.equal(upgraded.stats.armorReduction,6.49);
  assert.equal(upgraded.stats.armorBeamReduction,.8);
  assert.ok(G.placeItem(state,item.id,1,1).ok);
  const low=addItem(state,'armor');assert.ok(G.placeItem(state,low.id,4,2).ok);
  const stats=G.computeStats(state),total=upgraded.stats.armor+base.armor;
  assert.equal(stats.armorReduction,(upgraded.stats.armor*upgraded.stats.armorReduction+base.armor*base.armorReduction)/total);
  assert.equal(stats.armorBeamReduction,upgraded.stats.armor*.8/total);
  for(const [type,track,key,factor]of [['battery','capacity','energy',1.5],['reactor','output','regen',1.4],['thruster','thrust','speed',1.3],['pointdefense','capacity','antiAir',1.4]]){
    const def=G.resolveItem({type,enhancements:{[track]:5}});assert.equal(def.stats[key],Math.round(G.CATALOG[type].stats[key]*factor*10000)/10000);
  }
});

test('overlimit combines both stocks, spends dedicated storage first and refuses an incomplete recipe atomically',()=>{
  const {state,item}=fixture('beam',42,{power:1,rate:.5});
  const store=(type,quantity)=>{
    const stack=createOwnedItem(state,type,null,null,0,{quantity});
    assert.ok(storeSpecialItem(state,stack).ok);
    return stack;
  };
  const optics=store('refit_optics',5),conductor=store('refit_conductor',6);
  const extra=addItem(state,'refit_optics'),spare=addItem(state,'refit_conductor');
  extra.quantity=4;
  assert.ok(G.autoArrangeCargo(state,[extra.id,spare.id]).ok);
  state.credits=1500;
  assert.equal(materialCounts(state).refit_optics,9);
  assert.equal(materialCounts(state).refit_conductor,7);
  rejected(state,()=>overlimitAffix(state,item.id,'power'));
  const core=store('refit_core',4);
  const result=overlimitAffix(state,item.id,'power');
  assert.ok(result.ok,result.message);
  assert.equal(state.credits,0);
  assert.deepEqual(getStoredMaterials(state),[conductor]);
  assert.equal(conductor.quantity,2);
  assert.ok(state.items.includes(extra)&&state.items.includes(spare));
  assert.equal(extra.quantity,1);
  assert.equal(spare.quantity,undefined);
  assert.deepEqual(result.consumed,[...Array(5).fill(optics.id),...Array(3).fill(extra.id),...Array(4).fill(conductor.id),...Array(4).fill(core.id)]);
  assert.ok(G.validateState(state));
});

test('single dismantling deposits the exact seeded yield in dedicated storage, including zero recovery',()=>{
  let zero=false,full=false;
  for(let seed=0;seed<60&&(!zero||!full);seed++){
    const {state,item}=fixture('beam',seed),copy=structuredClone(state),possible=getRefitInfo(state,item.id).dismantle.yields;
    const a=dismantleItem(state,item.id),b=dismantleItem(copy,item.id);
    assert.deepEqual(a,b);assert.ok(a.ok);assert.equal(a.receipt,undefined);
    assert.deepEqual(state.pendingLoot,[]);
    assert.deepEqual(G.getCargoItems(state),[]);
    assert.deepEqual(getStoredMaterials(state),a.materials);
    assert.deepEqual(a.materials.map(({type,quantity})=>({type,count:quantity})),a.yields);
    const counts=materialCounts(state);
    for(const row of a.yields){
      const rule=possible.find(p=>p.type===row.type);
      assert.ok(row.count>=rule.min&&row.count<=rule.max);
      assert.equal(counts[row.type],row.count);
    }
    if(!a.materials.length){zero=true;assert.match(a.message,/未回收/);}
    else{full=true;assert.match(a.message,/已自动放入专用收纳/);}
    assert.equal(G.validateState(state),true);assert.equal(dismantleItem(state,item.id).ok,false);
  }
  assert.ok(zero);assert.ok(full);
});

test('a full hold frees the dismantled module footprint without moving other cargo',()=>{
  const {state,item}=fixture('beam_red');
  fillCargo(state);
  const others=structuredClone(state.items.filter(i=>i!==item));
  const result=dismantleItem(state,item.id);
  assert.ok(result.ok);
  assert.equal(result.materials.length,2);
  assert.ok(result.materials.every(i=>['refit_optics','refit_conductor'].includes(i.type)));
  assert.deepEqual(state.items,others);
  assert.deepEqual(getStoredMaterials(state),result.materials);
  assert.deepEqual(state.pendingLoot,[]);
  assert.ok(G.validateState(state));
});

test('compact modules prioritize cores then primary material and preserve the preview even in a full hold',()=>{
  // For this seed all candidate material rolls succeed on the first item.
  for(const [type,affixes,expected] of [
    ['ai_basic',{},['refit_conductor']],
    ['prism',{focus:1,lens:1,focusSpeed:.5},['refit_singularity']],
    ['capacitor',{capacity:1,output:1,supply:.5},['refit_singularity','refit_conductor']],
  ]){
    const {state,item}=fixture(type,1,affixes);
    const preview=getBatchDismantleInfo(state,[item.id]);
    assert.deepEqual(preview.yields.map(row=>row.type),expected);
    fillCargo(state);
    const result=dismantleItem(state,item.id);
    assert.ok(result.ok);
    assert.deepEqual(result.yields,preview.yields);
    assert.deepEqual(getStoredMaterials(state),result.materials);
    for(const material of result.materials)assert.deepEqual([material.cargoX,material.cargoY],[null,null]);
    assert.deepEqual(state.pendingLoot,[]);
    assert.ok(G.validateState(state));
  }
});

test('single dismantling leaves regular cargo stacks untouched including protected and full stacks',()=>{
  for(const props of [{},{protected:true},{quantity:MAX_MATERIAL_QUANTITY}]){
    const {state,item}=fixture('scanner',42,{scanDamage:.4});
    const stack=Object.assign(addItem(state,'refit_conductor'),props);
    fillCargo(state);
    const nextId=state.nextId,original=structuredClone(stack);
    const result=dismantleItem(state,item.id);
    assert.ok(result.ok);
    assert.deepEqual(result.yields,[{type:'refit_conductor',count:3},{type:'refit_optics',count:1}]);
    assert.ok(!result.materials.includes(stack));
    assert.deepEqual(stack,original);
    assert.deepEqual(getStoredMaterials(state),result.materials);
    assert.equal(state.nextId,nextId+2);
    assert.deepEqual(state.pendingLoot,[]);
    assert.ok(G.validateState(state));
  }
});

test('single dismantling reserves only new dedicated stacks and rejects overflow without consuming the module',()=>{
  const {state,item}=fixture('scanner',42,{scanDamage:.4});
  const stack=createOwnedItem(state,'refit_conductor',null,null,0,{quantity:MAX_MATERIAL_QUANTITY-1});
  assert.ok(storeSpecialItem(state,stack).ok);
  fillCargo(state);
  rejected(state,()=>dismantleItem(state,item.id));
  stack.quantity=MAX_MATERIAL_QUANTITY-3;
  state.nextId=Number.MAX_SAFE_INTEGER;
  rejected(state,()=>dismantleItem(state,item.id));
  state.nextId--;
  const result=dismantleItem(state,item.id);
  assert.ok(result.ok);
  assert.equal(stack.quantity,MAX_MATERIAL_QUANTITY);
  assert.equal(state.nextId,Number.MAX_SAFE_INTEGER);
  assert.equal(result.yields.find(row=>row.type===stack.type).count,3);
  assert.ok(result.materials.includes(stack));
  assert.deepEqual(getStoredMaterials(state),result.materials);
  assert.deepEqual(state.pendingLoot,[]);
  assert.ok(G.validateState(state));
});

test('workshop refuses installed equipment, encounters, pending loot and protected items without consuming anything',()=>{
  for(const mode of ['installed','encounter','pending','protected']){
    const {state,item}=fixture(mode==='protected'?'siegebeam':'cannon',42,mode==='protected'?{}:{power:1,rate:.4});
    if(mode==='installed')assert.ok(G.placeItem(state,item.id,1,1).ok);
    if(mode==='encounter')state.encounter={nodeId:'n0'};
    if(mode==='pending')state.pendingLoot=[{id:'pending',type:'refit_conductor',x:null,y:null}];
    rejected(state,()=>rerollAffix(state,item.id,'power'));
    rejected(state,()=>dismantleItem(state,item.id));
  }
});

test('customized items retain separate enhancement objects through sale, repurchase and saved state',()=>{
  const {state,item}=fixture('cannon',42,{power:1,rate:.35});item.enhancements={power:2,efficiency:1};
  assert.ok(rerollAffix(state,item.id,'rate').ok);
  supply(state,getRefitInfo(state,item.id).promotion.costs);
  assert.ok(promoteItem(state,item.id).ok);
  supply(state,getRefitInfo(state,item.id).overlimits[0].costs);
  assert.ok(overlimitAffix(state,item.id,'power').ok);
  state.credits=100000;
  const before=G.resolveItem(item);assert.equal(G.transact(state,{sellIds:[item.id]}).ok,true);
  const offer=G.getShop(state).find(i=>i.id===item.id);assert.deepEqual(offer.enhancements,item.enhancements);assert.notStrictEqual(offer.enhancements,item.enhancements);
  const purchase=G.transact(state,{buyIds:[offer.id]});assert.equal(purchase.ok,true);const bought=purchase.bought[0];
  assert.deepEqual(bought.enhancements,item.enhancements);assert.notStrictEqual(bought.enhancements,offer.enhancements);assert.equal(G.resolveItem(bought).stats.kinetic,before.stats.kinetic);
  assert.deepEqual(offer.refit,item.refit);assert.notStrictEqual(offer.refit,item.refit);
  assert.deepEqual(bought.refit,item.refit);assert.notStrictEqual(bought.refit,offer.refit);
  assert.equal(getRefitInfo(state,bought.id).eligible,false);
  const loaded=JSON.parse(JSON.stringify(state));assert.equal(G.validateState(loaded),true);assert.deepEqual(loaded.items.find(i=>i.id===bought.id),bought);
});

test('dismantling and refitting cannot mint resale profit, including the cheapest roll of each grade',()=>{
  const state=G.createGame(51);
  for(const [type,base]of Object.entries(G.CATALOG)){
    if(base.cargoOnly||base.untradeable)continue;
    for(const rarity of base.rarity==='red'?['red']:Object.keys(G.RARITIES).slice(0,-1)){
      state.items=[];
      const item=addItem(state,type);
      item.affixes=rollAffixes(type,()=>0,{rarity});
      const info=getRefitInfo(state,item.id);
      const value=info.dismantle.yields.reduce((sum,row)=>sum+row.max*G.CATALOG[row.type].price*.6,0);
      assert.ok(value>0 && value<info.item.price*.78,`${type} ${rarity}: ${value} vs ${info.item.price*.78}`);
      if(info.eligible){
        state.scrap=0;state.credits=rerollPrices[rarity];
        const choice=getRefitInfo(state,item.id).rerolls.find(o=>o.ok);
        assert.ok(rerollAffix(state,item.id,choice.key).ok);
      }
      assert.equal(G.resolveItem(item).price,info.item.price,'refit adds combat utility, not artificial resale value');
    }
  }
});
