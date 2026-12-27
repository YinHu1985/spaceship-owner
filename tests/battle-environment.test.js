import test from 'node:test';
import assert from 'node:assert/strict';
import {createBattleEnvironment,getSurfacePatch,getSurfacePatches,drawBattleEnvironment} from '../src/battle-environment.js';
import {drawFlybyLayers} from '../src/battle-parallax.js';
import { COMBAT_HEIGHT as H } from '../src/combat-world.js';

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
      for(const patch of patches){assert.ok(patch.y<H+100&&patch.y+patch.height>-100);assert.deepEqual(patch,getSurfacePatch(environment,patch.index,elapsed));}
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

function renderAt(environment,t,stars=[],quality=true){
  const {ctx,commands}=recordingContext();
  drawBattleEnvironment(ctx,environment,t,{stars,quality});
  return commands;
}

test('stars at three depths advance at distinct rates without overtaking a station deck',()=>{
  const stars=[{x:121.25,y:100,z:.35},{x:311.25,y:100,z:.7},{x:512.25,y:100,z:.93}];
  for(const env of [createBattleEnvironment({seed:7}),findSurface('station')]){
    const start=renderAt(env,0,stars),later=renderAt(env,1,stars);
    const position=(frame,x)=>frame.find(([name,xx])=>name==='fillRect' && xx===x)[2];
    const [far,middle,near]=stars.map(({x})=>position(later,x)-position(start,x));
    assert.ok(far>0 && middle>far && near>middle);
    if(env.surface)assert.ok(near<env.scrollSpeed);
    assert.deepEqual(renderAt(env,0,stars),start,'rewinding or pausing requires no scroll history');
  }
});

test('planetary scenes use water parallax instead of stars and retain the same ground anchors on low quality',()=>{
  for(const env of [findSurface('ocean'),findSurface('land')]){
    const stars=[{x:42,y:91,z:.6}],t=10;
    const detailed=renderAt(env,t,stars);
    assert.deepEqual(detailed,renderAt(env,t,[]));
    const simple=renderAt(env,t,stars,false);
    assert.ok(simple.length<detailed.length);
    for(const patch of getSurfacePatches(env,t)){
      for(const frame of [simple,detailed]){
        assert.ok(frame.some(([name,x,y])=>name==='translate' && x===patch.x && y===patch.y));
      }
    }
    // Sample a cloud's centre before a wrap. Its velocity differs from the hardstand's.
    const c=env.clouds[0];
    const current=frame=>frame.find(([name,x])=>name==='translate' && x===c.x)[2];
    const speed=current(renderAt(env,.1))-current(renderAt(env,0));
    assert.ok(speed>0 && speed<env.scrollSpeed*.1);
  }
});

test('the magnetic field has no abrupt jump when the simulation crosses 36 seconds',()=>{
  const env={...scene(9,'pulsar'),surface:null};
  const field=t=>renderAt(env,t).find(([name])=>name==='ellipse')[2];
  assert.ok(Math.abs(field(36)-field(36-1/60))<1);
});

test('decorative banks overtake the ground continuously, including on low quality and across a row boundary',()=>{
  for(const surface of [null,'station','land','ocean']){
    const env=findSurface(surface);
    const banks=(t,quality)=>{
      const {ctx,commands}=recordingContext();
      drawFlybyLayers(ctx,env,t,quality,[]);
      return commands.filter(([op])=>op==='translate');
    };
    const crossing=(352-env.seed%352)/432;
    for(const quality of [true,false]){
      const before=banks(crossing-.05,quality);
      const after=banks(crossing+.05,quality);
      const visible=before.filter(([,x,y])=>y>0 && y<H-50);
      const speeds=visible.map(([,x,y])=>{
        const next=after.find(([,xx,yy])=>x===xx && yy>y && yy-y<50);
        assert.ok(next,'a bank keeps its position when the wrapped row changes');
        return Math.round((next[2]-y)*10);
      });
      assert.ok(speeds.includes(9*env.scrollSpeed));
      if(quality)assert.ok(speeds.includes(3.5*env.scrollSpeed));
      assert.deepEqual(before,banks(crossing-.05,quality));
    }
  }
});

test('fast star trails pass above orbital scenery and never appear over the ocean',()=>{
  const stars=[{x:40,y:180,z:.94}];
  function streak(env,t){
    const {ctx,commands}=recordingContext();
    drawFlybyLayers(ctx,env,t,false,stars);
    return commands.find(([op,x,y,w,h])=>op==='fillRect' && h>20);
  }
  for(const surface of [null,'station']){
    const env=findSurface(surface);
    assert.ok(Math.abs(streak(env,.25)[2]-streak(env,0)[2]-160)<1e-8);
  }
  assert.equal(streak(findSurface('ocean'),0),undefined);
});

test('cloud texture is baked once and reused across camera movement and quality switches',()=>{
  const env=findSurface('land'), {ctx,commands}=recordingContext();
  let bakes=0;
  const paint={
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    putImageData({data}){
      bakes++;
      assert.ok(data.some((value,i)=>i%4===3 && value>120));
    },
  };
  ctx.canvas={ownerDocument:{createElement:()=>({getContext:()=>paint})}};
  for(const t of [0,.4,.4,1,25]) drawBattleEnvironment(ctx,env,t,{quality:t!==1});
  const sheets=commands.filter(([op])=>op==='drawImage').map(([,sheet])=>sheet);
  assert.ok(sheets.length>=5);
  assert.equal(new Set(sheets).size,1);
  if(typeof OffscreenCanvas!=='function')assert.equal(bakes,1);
});

test('high-detail ground sheets follow exact patch anchors, reuse paint and expire out of view',()=>{
  for(const surface of ['station','land','ocean']){
    const env=findSurface(surface),{ctx,commands}=recordingContext(),textures=new Set();
    ctx.canvas={ownerDocument:{createElement(){
      const {ctx:layer,stack}=recordingContext();
      let lights=0;
      layer.canvas=ctx.canvas;
      layer.createImageData=(w,h)=>({data:new Uint8ClampedArray(w*h*4)});
      layer.createPattern=texture=>{textures.add(texture);return {};};
      layer.createLinearGradient=()=>({addColorStop(){lights++;}});
      return {getContext:()=>layer,stack,get lights(){return lights;}};
    }}};
    function frame(t,quality=true){
      commands.length=0;
      drawBattleEnvironment(ctx,env,t,{quality});
      const sheets=commands.filter(call=>call[0]==='drawImage' && call.length===4);
      const patches=quality?getSurfacePatches(env,t):[];
      assert.equal(sheets.length,patches.length);
      for(const [i,[,sheet,x,y]] of sheets.entries()){
        const patch=patches[i];
        assert.equal(x+(sheet.width-patch.width)/2,patch.x);
        assert.equal(y+(sheet.height-patch.height)/2,patch.y);
        assert.equal(sheet.stack.length,0);
        assert.ok(sheet.lights>0);
      }
      return sheets.map(([,sheet])=>sheet);
    }
    const [first]=frame(12),lights=first.lights;
    assert.equal(frame(12.5)[0],first);
    frame(12.5,false);
    assert.equal(frame(12.5)[0],first);
    assert.equal(first.lights,lights,'no repaint after scrolling or quality changes');
    for(let t=30;t<120;t+=10)frame(t);
    assert.notEqual(frame(12)[0],first,'evict old sheets during long battles');
    assert.equal(textures.size,surface==='station'?0:1,'one shared relief texture for all islands');
  }
});
