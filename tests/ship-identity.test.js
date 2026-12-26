import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/game.js';
import {normalizeShipIdentity, SHIP_COLORS} from '../src/ship-identity.js';

const hulls=Object.keys(G.HULL_TYPES);
const copy=value=>JSON.parse(JSON.stringify(value));
const installed=item=>Number.isInteger(item.x)&&Number.isInteger(item.y);

test('new ships retain their own bay shape and the same starter modules and cargo',()=>{
  const baseline=G.createGame(814);
  for(const hullType of hulls){
    const state=G.createGame(814,undefined,{hullType,color:'red',name:'试航'});
    assert.equal(state.ship.hullType,hullType);
    assert.deepEqual(G.getCargoSize(state),{width:8,height:8});
    assert.deepEqual(state.items.map(item=>[item.id,item.type]),baseline.items.map(item=>[item.id,item.type]));
    assert.equal(state.items.filter(installed).length,7);
    assert.equal(state.items.filter(item=>!installed(item)).length,2);
    for(const item of state.items){
      assert.equal(installed(item)
        ?G.canPlace(state,item,item.x,item.y,item.rotation)
        :G.canPlaceCargo(state,item,item.cargoX,item.cargoY,item.rotation),true,`${hullType}: ${item.type}`);
    }
    assert.equal(G.validateState(copy(state)),true,hullType);
  }
});

test('spinal is the default hull without an extra inventory weapon or a reserved shortcut',()=>{
  const state=G.createGame(814);
  assert.equal(state.ship.hullType,'spinal');
  assert.equal(G.computeStats(state).hullType,'spinal');
  assert.ok(!state.items.some(item=>item.type==='siegebeam'));
  assert.deepEqual(state.weaponBindings,{q:null,e:null,r:null,t:null});
});

test('new ship names remove control characters, trim whitespace and preserve whole Unicode characters',()=>{
  assert.deepEqual(normalizeShipIdentity({color:'red',name:' \t试\u0000航\u202e\n '}),{hullType:'spinal',color:'red',name:'试航'});
  assert.equal(normalizeShipIdentity({name:'\u0000 \n\u2067'}).name,'游隼');
  const name='🚀'.repeat(20),normalized=normalizeShipIdentity({name}).name;
  assert.equal(normalized,'🚀'.repeat(16));assert.equal(Array.from(normalized).length,16);
  const state=G.createGame(814,undefined,{name});assert.equal(state.ship.name,normalized);
  assert.deepEqual(normalizeShipIdentity({color:'bad',name:null}),{hullType:'spinal',color:'teal',name:'游隼'});
});

test('chosen names and paint survive both local saves and JSON import for all hull types',()=>{
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),values=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{setItem:(key,value)=>values.set(key,value),getItem:key=>values.get(key)}});
  try{
    for(const hullType of hulls)for(const color of Object.keys(SHIP_COLORS)){
      const state=G.createGame(814,undefined,{hullType,color,name:'远航🚀'});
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
  for(const hullType of hulls){
    const baseline=G.createGame(814,undefined,{hullType}),stats=G.computeStats(baseline);
    for(const color of Object.keys(SHIP_COLORS)){
      const state=G.createGame(814,undefined,{hullType,color,name:'自定义舰船'});
      assert.deepEqual(G.computeStats(state),stats);assert.deepEqual(state.items,baseline.items);assert.deepEqual(state.map,baseline.map);
    }
  }
});
