import test from 'node:test';
import assert from 'node:assert/strict';
import {CATALOG,createGame,computeStats,resolveItem,defaultItemMode,setItemMode,placeItem,toCargo,moveTo,getShop,transact,validateState,saveGame,loadGame} from '../src/game.js';

const byType=(state,type)=>state.items.find(item=>item.type===type);
const positions=state=>state.items.map(({id,x,y,rotation})=>({id,x,y,rotation}));
const module=(id,type,x,y,mode)=>({id,type,x,y,rotation:0,upgradeLevel:0,statBonuses:{},...(mode===undefined?{}:{mode})});

test('missing legacy modes default by category without changing instance identity or intrinsic stats',()=>{
  const state=createGame(101);
  state.items.push(module('legacy-goods','ore_titanium',null,null));
  assert.equal(toCargo(state,'legacy-goods').ok,true);
  const before=positions(state),credits=state.credits;
  for(const item of state.items)delete item.mode;
  assert.equal(resolveItem(byType(state,'beam')).mode,'auto');
  assert.equal(byType(state,'beam').mode,undefined,'resolving does not mutate an older instance');
  assert.equal(validateState(state),true);
  assert.deepEqual(positions(state),before);assert.equal(state.credits,credits);
  for(const item of state.items)assert.equal(item.mode,defaultItemMode(item.type));
  assert.equal(resolveItem('beam').mode,'auto');assert.equal(resolveItem('shield').mode,'on');assert.equal(resolveItem('ore_titanium').mode,'off');
  const beam=byType(state,'beam'),baseStats={...CATALOG.beam.stats};
  setItemMode(state,beam.id,'off');
  assert.deepEqual(resolveItem(beam).stats,baseStats);assert.deepEqual(CATALOG.beam.stats,baseStats);
});

test('disabled modules contribute no properties or adjacency, including defense weighting and AI',()=>{
  const state=createGame(102),battery=byType(state,'battery'),reactor=byType(state,'reactor');state.items=state.items.filter(i=>i.type!=='siegebeam');
  assert.equal(computeStats(state).beam,23.328);
  assert.equal(setItemMode(state,battery.id,'off').ok,true);
  let stats=computeStats(state);
  assert.equal(stats.beam,19.44);assert.equal(stats.energy,0);assert.equal(stats.regen,3.2);
  assert.ok(stats.synergies.every(s=>!s.ids.includes(battery.id)));
  setItemMode(state,reactor.id,'off');stats=computeStats(state);
  assert.equal(stats.regen,0);assert.equal(stats.shield,70);assert.ok(stats.synergies.every(s=>!s.ids.includes(reactor.id)));
  const ai=byType(state,'ai_basic');assert.equal(stats.aiLevel,2);
  setItemMode(state,ai.id,'off');assert.equal(computeStats(state).aiLevel,1);
  setItemMode(state,ai.id,'on');assert.equal(computeStats(state).aiLevel,2);
  state.items=[module('shield-high','shield_purple',1,1),module('shield-low','shield',5,4,'off')];
  stats=computeStats(state);assert.equal(stats.shield,CATALOG.shield_purple.stats.shield);assert.equal(stats.shieldReduction,8);
  setItemMode(state,'shield-high','off');stats=computeStats(state);assert.equal(stats.shield,0);assert.equal(stats.shieldReduction,0);
});

test('manual weapons remain active while off weapons retain stable descriptors without synergy',()=>{
  const state=createGame(103);state.items=state.items.filter(i=>!['siegebeam','ai_basic'].includes(i.type));const beam=byType(state,'beam'),initial=computeStats(state),ids=initial.weapons.map(w=>w.id);
  assert.equal(initial.installedWeaponCount,2);assert.equal(initial.autoWeaponCount,2);assert.equal(initial.manualWeaponCount,0);
  assert.equal(initial.fireEnergyPerSecond,6.7);
  assert.equal(setItemMode(state,beam.id,'manual').ok,true);
  let stats=computeStats(state);
  assert.equal(stats.beam,21.6);assert.equal(stats.weaponCount,2);assert.equal(stats.installedWeaponCount,2);
  assert.equal(stats.autoWeaponCount,1);assert.equal(stats.manualWeaponCount,1);assert.equal(stats.fireEnergyPerSecond,2.5);
  assert.equal(stats.weapons.find(w=>w.id===beam.id).damage,21.6);assert.equal(stats.weapons.find(w=>w.id===beam.id).mode,'manual');
  assert.ok(stats.synergies.some(s=>s.ids.includes(beam.id)));
  setItemMode(state,beam.id,'off');stats=computeStats(state);
  assert.equal(stats.beam,0);assert.equal(stats.weaponCount,1);assert.equal(stats.installedWeaponCount,2);assert.equal(stats.manualWeaponCount,0);
  assert.deepEqual(stats.weapons.map(w=>w.id),ids);
  assert.deepEqual(stats.weapons.find(w=>w.id===beam.id),{id:beam.id,type:'beam',family:'beam',mode:'off',attackType:'beam',damage:18,interval:.25,energyCost:1.05});
  assert.ok(stats.synergies.every(s=>!s.ids.includes(beam.id)));
  setItemMode(state,beam.id,'auto');assert.deepEqual(computeStats(state),initial);
});

test('all installed module categories can be disabled without retaining hidden stats or bonuses',()=>{
  const state=createGame(104);
  state.items=[module('beam','beam',1,0),module('battery','battery',2,1),module('reactor','reactor',2,3),module('shield','shield',4,3),module('thruster','thruster',3,5),module('ai','ai_basic',6,4),module('armor','armor',5,0),module('scanner','scanner',0,3),module('repair','repairbot',6,2)];
  for(const item of state.items)assert.equal(setItemMode(state,item.id,'off').ok,true);
  const stats=computeStats(state);
  for(const key of ['beam','kinetic','missile','energy','regen','shield','armor','antiAir','armorReduction','shieldReduction','antiAirReduction','scanner','repair','aiDamageBonus','weaponCount','autoWeaponCount','manualWeaponCount','fireEnergyPerSecond'])assert.equal(stats[key],0,key);
  assert.equal(stats.aiLevel,1);assert.equal(stats.maxHull,120);assert.equal(stats.speed,2.4);assert.deepEqual(stats.synergies,[]);assert.equal(stats.installedWeaponCount,1);
});

test('in-battle mode changes preserve positions and refuse cargo access or assembly changes',()=>{
  const state=createGame(105),beam=byType(state,'beam'),armor=byType(state,'armor');
  assert.equal(setItemMode(state,armor.id,'off').ok,true,'cargo can be configured before combat');
  assert.equal(moveTo(state,'n2').ok,true);assert.ok(state.encounter);
  state.encounter.phase='combat';
  const before=positions(state);
  assert.equal(setItemMode(state,beam.id,'manual').ok,true);
  assert.equal(setItemMode(state,byType(state,'shield').id,'off').ok,true);
  assert.equal(setItemMode(state,armor.id,'on').ok,false);assert.equal(armor.mode,'off');
  assert.equal(placeItem(state,beam.id,1,0,1).ok,false);assert.equal(toCargo(state,beam.id).ok,false);
  assert.deepEqual(positions(state),before);
  assert.equal(validateState(state),true);assert.equal(byType(state,'beam').mode,'manual');
});

test('armor power cycling can reduce current hull but never heals it',()=>{
  const state=createGame(106);state.items=[module('armor','armor',1,1)];state.hull=160;
  assert.equal(computeStats(state).maxHull,165);
  assert.equal(setItemMode(state,'armor','off').ok,true);assert.equal(state.hull,120);
  assert.equal(setItemMode(state,'armor','on').ok,true);assert.equal(state.hull,120);assert.equal(computeStats(state).maxHull,165);
  state.hull=75;setItemMode(state,'armor','off');setItemMode(state,'armor','on');assert.equal(state.hull,75);
});

test('invalid modes and commodity switches reject atomically, including imported instances',()=>{
  for(const [type,invalid]of [['beam','on'],['beam',null],['shield','manual'],['ai_basic','auto'],['ore_titanium','on']]){
    const state=createGame(107);state.items=[module('test-mode',type,null,null,invalid)];
    assert.equal(resolveItem(state.items[0]),null);assert.equal(validateState(state),false);
  }
  const state=createGame(108),beam=byType(state,'beam');state.items.push(module('goods','ore_titanium',null,null,'off'));
  const before=JSON.stringify(state);
  assert.equal(setItemMode(state,beam.id,'on').ok,false);assert.equal(setItemMode(state,'goods','off').ok,false);assert.equal(setItemMode(state,'unknown','off').ok,false);
  assert.equal(JSON.stringify(state),before);
});

test('buying, selling, repurchasing and reloading preserve modes with independent item IDs',()=>{
  const state=createGame(109);state.credits=10000;
  const offer=getShop(state).find(i=>i.type==='beam');offer.mode='manual';offer.upgradeLevel=1;offer.statBonuses={beam:2};
  const first=transact(state,{buyIds:[offer.id]});assert.equal(first.ok,true);
  const owned=first.bought[0];assert.notEqual(owned.id,offer.id);assert.equal(owned.mode,'manual');
  assert.equal(transact(state,{sellIds:[owned.id]}).ok,true);
  assert.equal(getShop(state).find(i=>i.id===owned.id).mode,'manual');
  const second=transact(state,{buyIds:[owned.id]});assert.equal(second.ok,true);assert.notEqual(second.bought[0].id,owned.id);assert.equal(second.bought[0].mode,'manual');
  assert.deepEqual(second.bought[0].statBonuses,{beam:2});
  const shield=byType(state,'shield');setItemMode(state,shield.id,'off');
  const store=new Map(),previousStorage=globalThis.localStorage;
  globalThis.localStorage={setItem:(k,v)=>store.set(k,v),getItem:k=>store.get(k)};
  try{assert.equal(saveGame(state),true);const loaded=loadGame();assert.ok(loaded);assert.equal(byType(loaded,'shield').mode,'off');assert.equal(loaded.items.find(i=>i.id===second.bought[0].id).mode,'manual');assert.deepEqual(computeStats(loaded),computeStats(state));}
  finally{if(previousStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=previousStorage;}
});
