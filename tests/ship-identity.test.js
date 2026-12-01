import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/game.js';
import {normalizeShipIdentity, SHIP_COLORS} from '../src/player-art.js';

const configurations=[['balanced',7,6],['freight',5,8],['combat',9,4]];
const copy=value=>JSON.parse(JSON.stringify(value));
const installed=item=>Number.isInteger(item.x)&&Number.isInteger(item.y);

test('new ships honor all three bay configurations without losing or overlapping starter modules',()=>{
  const baseline=G.createGame(814);
  for(const [configuration,mainHeight,cargoHeight]of configurations){
    const state=G.createGame(814,undefined,{configuration,color:'red',name:'试航'});
    assert.equal(state.ship.configuration,configuration);
    assert.equal(state.ship.gridWidth,8);assert.equal(state.ship.gridHeight,mainHeight);
    assert.deepEqual(G.getCargoSize(state),{width:8,height:cargoHeight});
    assert.deepEqual(state.items.map(item=>[item.id,item.type]),baseline.items.map(item=>[item.id,item.type]));
    assert.equal(state.items.filter(installed).length,8);
    assert.equal(state.items.filter(item=>!installed(item)).length,2);
    for(const item of state.items){
      assert.equal(installed(item)
        ?G.canPlace(state,item,item.x,item.y,item.rotation)
        :G.canPlaceCargo(state,item,item.cargoX,item.cargoY,item.rotation),true,`${configuration}: ${item.type}`);
    }
    assert.equal(G.validateState(copy(state)),true,configuration);
  }
});

test('every initial hull retains its installed unique red weapon and Q binding',()=>{
  for(const [configuration]of configurations){
    const state=G.createGame(814,undefined,{configuration}),gifts=state.items.filter(item=>item.type==='siegebeam');
    assert.equal(gifts.length,1);const gift=gifts[0];
    assert.ok(installed(gift));assert.equal(G.resolveItem(gift).rarity,'red');
    assert.equal(gift.untradeable,true);assert.equal(gift.protected,true);assert.equal(gift.mode,'manual');
    assert.equal(state.weaponBindings.q,gift.id);
    assert.ok(G.computeStats(state).weapons.some(weapon=>weapon.id===gift.id&&weapon.mode==='manual'));
  }
});

test('new ship names remove control characters, trim whitespace and preserve whole Unicode characters',()=>{
  assert.deepEqual(normalizeShipIdentity({configuration:'freight',color:'red',name:' \t试\u0000航\u202e\n '}),{configuration:'freight',color:'red',name:'试航'});
  assert.equal(normalizeShipIdentity({name:'\u0000 \n\u2067'}).name,'游隼');
  const name='🚀'.repeat(20),normalized=normalizeShipIdentity({name}).name;
  assert.equal(normalized,'🚀'.repeat(16));assert.equal(Array.from(normalized).length,16);
  const state=G.createGame(814,undefined,{name});assert.equal(state.ship.name,normalized);
  assert.deepEqual(normalizeShipIdentity({configuration:'bad',color:'bad',name:null}),{configuration:'balanced',color:'teal',name:'游隼'});
});

test('chosen names and paint survive both local saves and JSON import in every configuration',()=>{
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),values=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{setItem:(key,value)=>values.set(key,value),getItem:key=>values.get(key)}});
  try{
    for(const [configuration]of configurations)for(const color of Object.keys(SHIP_COLORS)){
      const state=G.createGame(814,undefined,{configuration,color,name:'远航🚀'});
      assert.equal(G.saveGame(state),true);
      const loaded=G.loadGame();assert.ok(loaded);assert.deepEqual(loaded.ship,state.ship);
      const imported=copy(state);assert.equal(G.validateState(imported),true);assert.deepEqual(imported.ship,state.ship);
      assert.deepEqual(imported.items,state.items);assert.deepEqual(imported.weaponBindings,state.weaponBindings);
    }
  }finally{if(descriptor)Object.defineProperty(globalThis,'localStorage',descriptor);else delete globalThis.localStorage;}
});

test('legacy saves receive default paint without truncating existing long names or changing modules',()=>{
  const state=G.createGame(814);delete state.ship.color;state.ship.name='旧航程舰名'.repeat(10);
  const before={name:state.ship.name,items:copy(state.items),bindings:copy(state.weaponBindings)};
  assert.ok(Array.from(before.name).length>16);
  assert.equal(G.validateState(state),true);assert.equal(state.ship.color,'teal');
  assert.equal(state.ship.name,before.name);assert.deepEqual(state.items,before.items);assert.deepEqual(state.weaponBindings,before.bindings);
  const once=JSON.stringify(state);assert.equal(G.validateState(state),true);assert.equal(JSON.stringify(state),once);
});

test('imports reject unsupported paint values instead of silently changing the requested identity',()=>{
  for(const color of ['unknown','#ff0000','__proto__','constructor',null,3,{},[]]){
    const state=G.createGame(814);state.ship.color=color;
    assert.equal(G.validateState(state),false,JSON.stringify(color));
  }
});

test('names and paint are cosmetic and preserve combat stats, modules and world generation',()=>{
  for(const [configuration]of configurations){
    const baseline=G.createGame(814,undefined,{configuration}),stats=G.computeStats(baseline);
    for(const color of Object.keys(SHIP_COLORS)){
      const state=G.createGame(814,undefined,{configuration,color,name:'自定义舰船'});
      assert.deepEqual(G.computeStats(state),stats);assert.deepEqual(state.items,baseline.items);assert.deepEqual(state.map,baseline.map);
    }
  }
});
