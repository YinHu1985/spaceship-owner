import test from 'node:test';
import assert from 'node:assert/strict';
import { HULL_TYPES } from '../src/hull-types.js';
import { HULL_BAYS, FLEET_CARGO, hullDimensions, hullRows } from '../src/ship-config.js';
import { canPlace, isCellAvailable } from '../src/ship-layout.js';
import { computeStats } from '../src/ship-stats.js';
import { starterLayout } from '../src/starter-layout.js';
import { buyShip } from '../src/fleet.js';
import { makeItemInstance } from '../src/item-instances.js';
import { createGame } from '../src/voyage.js';
import { upgrade } from '../src/shipyard.js';
import { validateState } from '../src/save-state.js';

const hulls=Object.keys(HULL_TYPES);

test('eight distinct bay outlines have equal usable area across all 32 hull and upgrade combinations',()=>{
  assert.deepEqual(Object.keys(HULL_BAYS).sort(),[...hulls].sort());
  for(let level=0;level<=3;level++){
    const outlines=new Set();
    for(const hullType of hulls){
      const rows=hullRows(hullType,level);
      const {main,cargo}=hullDimensions(hullType,level);
      const ship={hullType,gridWidth:main.width,gridHeight:main.height,upgrades:{grid:level}};
      assert.equal(rows.length,main.height);
      assert.equal(main.usable,28+level*8);
      assert.equal(cargo,FLEET_CARGO);
      let usable=0;
      for(const [y,row] of rows.entries()){
        assert.match(row,/^[.#]{8}$/);
        for(let x=0;x<8;x++){
          const allowed=row[x]==='#';
          assert.equal(isCellAvailable({ship},x,y),allowed);
          assert.equal(canPlace({ship,items:[]},'ai_basic',x,y),allowed);
          if(allowed)usable++;
        }
      }
      assert.equal(usable,main.usable);
      outlines.add(rows.join('/'));
      const next=level<3?hullRows(hullType,level+1):null;
      if(next)for(const [y,row] of rows.entries())for(let x=0;x<8;x++){
        if(row[x]==='#')assert.equal(next[y][x],'#',hullType+' retains occupied equipment cells');
      }
    }
    assert.equal(outlines.size,hulls.length);
  }
  for(const key of [null,{},['phase'],'constructor','__proto__','invalid']){
    assert.equal(hullDimensions(key),null);
    assert.equal(isCellAvailable({ship:{gridWidth:8,gridHeight:8,hullType:key}},3,2),false);
  }
});

test('each hull gets its own working armament, power and storage on a new voyage',()=>{
  const armaments={
    spinal:['beam','cannon'],assault:['magnetic','cannon'],interceptor:['cannon','missile'],
    guardian:['beam','drone_pair'],carrier:['drone_pair','drone_pair'],arsenal:['missile','missile','cannon'],
    phase:['beam','missile'],energy:['beam','beam'],
  };
  const installed=state=>state.items.filter(i=>i.x!==null);
  const cargo=state=>state.items.filter(i=>i.x===null);
  for(const hullType of hulls){
    const state=createGame(96,undefined,{hullType});
    assert.deepEqual(installed(state).map(i=>[i.type,i.x,i.y,i.rotation]),starterLayout(hullType));
    const stats=computeStats(state);
    assert.deepEqual(stats.weapons.map(w=>w.type),armaments[hullType]);
    assert.ok(stats.weapons.every(w=>w.mode==='auto' && w.damage>0));
    assert.ok(stats.energy>=88 && stats.regen>=5);
    assert.equal(stats.systemEnergyPerSecond,['interceptor','carrier'].includes(hullType)?.62:.5);
    if(hullType==='energy')assert.ok(stats.totalEnergyPerSecond<=stats.regen);
    else{
      assert.ok(stats.totalEnergyPerSecond>stats.regen);
      assert.ok(stats.energy/(stats.totalEnergyPerSecond-stats.regen)>38,hullType+' has enough opening endurance at full thrust');
    }
    assert.ok(stats.shield>=84 && stats.speed>=4.7 && stats.aiLevel>=2);
    for(const beam of stats.weapons.filter(w=>w.type==='beam')){
      assert.ok(stats.synergies.some(s=>s.targetId===beam.id && s.stat==='beam'));
    }
    assert.deepEqual(cargo(state).map(i=>i.type),['armor',hullType==='arsenal'?'beam':'missile']);
    if(hullType!=='arsenal'){
      assert.ok(hullRows(hullType).some((row,y)=>[...row].some((_,x)=>canPlace(state,'missile',x,y))),
        hullType+' leaves a 2 × 2 space for the spare missile launcher');
    }
    assert.ok(installed(state).every(i=>canPlace(state,i,i.x,i.y)));
    assert.ok(validateState(structuredClone(state)),hullType);
  }
});

test('shipyard purchases use the same fittings as registration and never duplicate loose spares',()=>{
  const state=createGame(96);
  state.credits=50000;state.scrap=500;
  const before=structuredClone(state.items);
  for(const hullType of hulls){
    state.fleet.parts[hullType]=3;
    assert.ok(buyShip(state,hullType).ok);
    const ship=state.fleet.ships.at(-1);
    assert.deepEqual(ship.items.map(i=>[i.type,i.x,i.y,i.rotation]),starterLayout(hullType));
    assert.equal(ship.hull,computeStats(ship).maxHull);
  }
  assert.deepEqual(state.items,before);
  assert.ok(validateState(structuredClone(state)));
});

test('example layouts demonstrate real physical equipment at any bay height',()=>{
  for(const hullType of hulls)for(let level=0;level<=3;level++){
    const {main}=hullDimensions(hullType,level);
    const ship={hullType,gridWidth:8,gridHeight:main.height,upgrades:{grid:level}};
    const items=HULL_BAYS[hullType].items.map(([type,x,y,rotation=0],i)=>
      makeItemInstance(type,{id:'demo-'+i,x,y:y<0?main.height+y:y,rotation}));
    for(const item of items)assert.ok(canPlace({ship,items},item,item.x,item.y),hullType+' / '+item.type);
    const {synergies}=computeStats({ship,items});
    if(hullType!=='phase')assert.ok(synergies.length>=2,hullType+' example activates both flanks');
  }
});

test('expanding each real ship retains all equipment and cargo in place',()=>{
  for(const hullType of hulls){
    const state=createGame(97,undefined,{hullType});
    const before=structuredClone(state.items);
    state.credits=100000;state.scrap=1000;state.fleet.parts[hullType]=20;
    for(let level=1;level<=3;level++){
      const previous=hullRows(hullType,level-1);
      for(const [y,row] of hullRows(hullType,level).entries())for(let x=0;x<8;x++){
        if(row[x]==='#'&&previous[y]?.[x]!=='#')assert.ok(upgrade(state,'grid',y*8+x).ok);
      }
      assert.equal(state.ship.gridHeight,hullRows(hullType,level).length);
      assert.deepEqual(state.items,before);
      assert.ok(validateState(structuredClone(state)));
    }
  }
});
