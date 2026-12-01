import test from 'node:test';
import assert from 'node:assert/strict';
import {createBattleEnvironment,getSurfacePatch,getSurfacePatches,drawBattleEnvironment} from '../src/battle-environment.js';

const stellarTypes=['red-dwarf','orange-dwarf','yellow-star','blue-giant','red-giant','white-dwarf','binary','neutron-star','pulsar','black-hole','supernova'];
const scene=(seed,stellarType='yellow-star',extra={})=>createBattleEnvironment({seed,sceneContext:{stellarType,nodeType:'wild'},...extra});
function findSurface(surface){for(let seed=0;seed<200;seed++){const environment=scene(seed);if(environment.surface===surface)return environment;}throw Error(`No ${surface} scene`);}

test('scene choice is deterministic, contextual, and does not draw from global randomness',()=>{
  const original=Math.random;Math.random=()=>{throw Error('global RNG must not be used');};
  try{
    for(const stellarType of stellarTypes)for(let seed=0;seed<100;seed++)assert.deepEqual(scene(seed,stellarType),scene(seed,stellarType));
    assert.equal(createBattleEnvironment({seed:1}).surface,null);
    assert.equal(createBattleEnvironment({seed:1,finalBoss:true}).surface,null);
    assert.equal(scene(1,'unrecognized').surface,null);
    assert.notEqual(scene(1,'black-hole').palette.base,scene(1,'pulsar').palette.base);
  }finally{Math.random=original;}
});

test('hostile stellar environments never have ordinary land or sea; stable stars have all scene families',()=>{
  for(const stellarType of ['black-hole','neutron-star','pulsar','supernova','blue-giant','red-giant','white-dwarf']){
    const surfaces=new Set(Array.from({length:250},(_,seed)=>scene(seed,stellarType).surface));
    assert.deepEqual([...surfaces].sort(),[null,'station'].sort());
    assert.equal(scene(9,stellarType,{finalBoss:true}).surface,'station');
  }
  for(const stellarType of ['yellow-star','orange-dwarf','red-dwarf','binary']){
    assert.deepEqual([...new Set(Array.from({length:250},(_,seed)=>scene(seed,stellarType).surface))].sort(),[null,'station','land','ocean'].sort());
  }
});

test('surface patches have stable world identities, safe support, and advance with simulation time',()=>{
  for(const kind of ['station','land','ocean']){
    const environment=findSurface(kind),initial=getSurfacePatch(environment,3,30),later=getSurfacePatch(environment,3,31);
    assert.equal(later.id,initial.id);assert.equal(later.x,initial.x);assert.equal(later.y-initial.y,48);
    assert.equal(later.support.y-initial.support.y,48);assert.deepEqual(later.localSupport,initial.localSupport);
    assert.equal(getSurfacePatch(environment,3,Math.max(0,initial.entryTime)).y,-initial.height);
    for(let index=0;index<40;index++){
      const patch=getSurfacePatch(environment,index,10),support=patch.localSupport;
      assert.ok(support.x>=30&&support.y>=50);
      assert.ok(support.x+support.width<=patch.width-30&&support.y+support.height<=patch.height-50);
      assert.ok(support.width>=140&&support.height>=140,'room for a vehicle to move without crossing a coast or platform edge');
      assert.equal(patch.support.x,patch.x+support.x);assert.equal(patch.support.y,patch.y+support.y);
    }
    for(const elapsed of [0,1,10,30,120,1200,1000000]){
      const patches=getSurfacePatches(environment,elapsed);
      assert.ok(patches.length<=3,'bounded view rather than growing world geometry');
      if(elapsed>=2)assert.ok(patches.length>=1,'scenery follows a short opening approach');
      for(const patch of patches){assert.ok(patch.y<1000&&patch.y+patch.height>-100);assert.deepEqual(patch,getSurfacePatch(environment,patch.index,elapsed));}
    }
  }
  assert.deepEqual(getSurfacePatches(createBattleEnvironment(),40),[]);
  assert.equal(getSurfacePatch(findSurface('station'),-1,0),null);
});

function recordingContext(){
  const commands=[],stack=[],state={globalAlpha:1};
  const ctx=new Proxy(state,{get(target,key){
    if(key in target)return target[key];
    if(key==='save')return()=>stack.push({...target});
    if(key==='restore')return()=>{const previous=stack.pop();for(const name of Object.keys(target))delete target[name];Object.assign(target,previous);};
    if(key==='createRadialGradient')return()=>({addColorStop:()=>{}});
    return(...args)=>commands.push([key,...args]);
  },set(target,key,value){target[key]=value;return true;}});
  return {ctx,commands,stack};
}

test('background renders without mutating simulation or stars and keeps a bounded drawing budget',()=>{
  for(const surface of [null,'station','land','ocean'])for(const quality of [false,true]){
    const environment=surface?findSurface(surface):createBattleEnvironment({seed:3}),stars=[{x:20,y:180,z:.5}],before=structuredClone({environment,stars}),{ctx,commands,stack}=recordingContext();
    drawBattleEnvironment(ctx,environment,34,{quality,stars});
    assert.deepEqual({environment,stars},before);assert.equal(stack.length,0);assert.equal(ctx.globalAlpha,1);
    assert.ok(commands.some(([command])=>command==='fillRect'));
    assert.ok(commands.length<1500,'small fixed geometry budget, without per-pixel effects');
  }
});
