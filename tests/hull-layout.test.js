import test from 'node:test';
import assert from 'node:assert/strict';
import { HULL_TYPES } from '../src/hull-types.js';
import { HULL_BAYS, FLEET_CARGO, hullDimensions, hullRows } from '../src/ship-config.js';
import { canPlace, isCellAvailable } from '../src/ship-layout.js';
import { computeStats } from '../src/ship-stats.js';
import { starterLayout } from '../src/starter-layout.js';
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

test('factory placements keep the same starter equipment, adjacent bonuses and cargo on every hull',()=>{
  const reference=createGame(96);
  const installed=state=>state.items.filter(i=>i.x!==null);
  const cargo=state=>state.items.filter(i=>i.x===null);
  const summary=state=>{
    const {totalDps,shield,regen,speed,energy,synergies}=computeStats(state);
    return {totalDps,shield,regen,speed,energy,links:synergies.map(s=>s.name).sort()};
  };
  for(const hullType of hulls){
    const state=createGame(96,undefined,{hullType});
    assert.deepEqual(installed(state).map(i=>[i.type,i.x,i.y,i.rotation]),starterLayout(hullType));
    assert.deepEqual(installed(state).map(i=>i.type),installed(reference).map(i=>i.type));
    assert.deepEqual(cargo(state),cargo(reference));
    assert.deepEqual(summary(state),summary(reference));
    assert.equal(computeStats(state).synergies.length,4);
    const missile=cargo(state).find(i=>i.type==='missile');
    assert.ok(hullRows(hullType).some((row,y)=>[...row].some((cell,x)=>canPlace(state,missile,x,y))),
      hullType+' leaves a 2 × 2 space for the spare missile launcher');
    assert.ok(installed(state).every(i=>canPlace(state,i,i.x,i.y)));
    assert.ok(validateState(structuredClone(state)),hullType);
  }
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
      assert.ok(upgrade(state,'grid').ok);
      assert.equal(state.ship.gridHeight,hullRows(hullType,level).length);
      assert.deepEqual(state.items,before);
      assert.ok(validateState(structuredClone(state)));
    }
  }
});
