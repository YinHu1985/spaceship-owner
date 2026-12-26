import test from 'node:test';
import assert from 'node:assert/strict';
import { startCombat, DEFAULT_COMBAT_PACE } from '../src/combat.js';
import { COMBAT_WIDTH as W, COMBAT_HEIGHT as H } from '../src/combat-world.js';
import { createBattleEnvironment, getSurfacePatch } from '../src/battle-environment.js';
import { planAutopilot } from '../src/autopilot.js';

const sceneContext = {stellarType:'yellow-star',nodeType:'combat'};
const durable = {maxHull:1000000,energy:10000,regen:100,shield:0,speed:300,aiLevel:2,weapons:[]};
const encounter = {seed:0,danger:2,difficulty:4,supplyRun:false,sceneContext};
function withBattleEnvironment(run) {
  const previous = new Map(['window', 'document', 'requestAnimationFrame', 'cancelAnimationFrame', 'ResizeObserver', 'performance'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const noop = () => {};
  const listeners = { window: new Map(), document: new Map(), canvas: new Map() };
  const events = kind => ({ addEventListener: (key, fn) => listeners[kind].set(key, fn), removeEventListener: key => listeners[kind].delete(key) });
  let scheduled = null;
  let clock = 0;
  const bounds = { width: 600, height: 700, left: 0, top: 0 };
  const context = new Proxy({}, { get: (o, key) => key === 'createRadialGradient' ? () => ({ addColorStop: noop }) : o[key] ?? noop, set: (o, key, value) => { o[key] = value; return true; } });
  const canvas = { ...events('canvas'), style: {}, getContext: () => context, getBoundingClientRect: () => bounds, setAttribute: noop, focus: noop, setPointerCapture: noop };
  Object.defineProperties(globalThis, {
    window: { configurable: true, writable: true, value: { ...events('window'), devicePixelRatio: 2 } },
    document: { configurable: true, writable: true, value: { ...events('document'), hidden: false } },
    performance: { configurable: true, writable: true, value: { now: () => clock } },
    requestAnimationFrame: { configurable: true, writable: true, value: fn => { scheduled = fn; return 1; } },
    cancelAnimationFrame: { configurable: true, writable: true, value: () => { scheduled = null; } },
    ResizeObserver: { configurable: true, writable: true, value: undefined },
  });
  const frame = (milliseconds = 1000 / 60) => { const next = scheduled; scheduled = null; clock += milliseconds / DEFAULT_COMBAT_PACE; next?.(clock); };
  const advance = seconds => { for (let i = 0; i < seconds * 60; i++) frame(); };
  const fire = (kind, event, data = {}) => listeners[kind].get(event)?.({ preventDefault: noop, target: canvas, ...data });
  try { return run({ canvas, listeners, frame, advance, fire, bounds, scheduled: () => scheduled }); }
  finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
}


test('surface defenders stay attached to driveable ground while vehicles travel sideways; aircraft remain the main force', () => withBattleEnvironment(({canvas,frame}) => {
  for (const seed of [0,1,9]) {
    const en={...encounter,seed,difficulty:8,survivalBoss:false},env=createBattleEnvironment(en);
    assert.ok(env.surface);
    const battle=startCombat(canvas,{stats:durable,hull:durable.maxHull,encounter:en});
    const previous=new Map(),seen=new Set();let crawlerTravel=0,chargedShots=0;
    for(let i=0;i<42*60;i++){
      frame();const state=battle.snapshot();
      assert.ok(state.enemyActivity.surfaceSpawned<=6);
      assert.ok(state.enemyActivity.surfaceSpawned*5<=state.enemyActivity.spawned);
      const ground=state.enemies.filter(e=>e.surface);assert.ok(ground.length<=3);
      for(const e of ground){
        seen.add(e.modelId);
        const patch=getSurfacePatch(env,e.patchIndex,state.elapsed),b=patch.support;
        assert.ok(Math.abs(e.y-patch.y-e.localY)<1e-8);
        assert.ok(Math.abs(e.x-patch.x-e.localX)<1e-8);
        assert.ok(e.x-23>=b.x-1e-8&&e.x+23<=b.x+b.width+1e-8,'entire unit stays on supported ground');
        assert.ok(e.y-23>=b.y&&e.y+23<=b.y+b.height);
        const key=e.patchIndex+e.modelId,p=previous.get(key);
        if(p){
          assert.ok(Math.abs(e.y-p.y-env.scrollSpeed/60)<1e-8);
          if(e.modelId==='turret')assert.equal(e.x,p.x);
          else crawlerTravel+=Math.abs(e.x-p.x);
          if(e.shots>p.shots){assert.ok(p.charge>.9,'ground fire always has a readable charge warning');chargedShots++;}
        }
        previous.set(key,e);
      }
    }
    assert.deepEqual([...seen].sort(),['crawler','turret']);assert.ok(crawlerTravel>80);assert.ok(chargedShots>0);
    battle.destroy();
  }
}));

test('space-only encounters add no surface units', () => withBattleEnvironment(({canvas,advance})=>{
  for(const en of [{...encounter,seed:2},{...encounter,sceneContext:undefined}]){
    const battle=startCombat(canvas,{stats:durable,hull:durable.maxHull,encounter:en});advance(34);
    assert.equal(battle.snapshot().scene.surface,null);
    assert.equal(battle.snapshot().enemyActivity.surfaceSpawned,0);
    battle.destroy();
  }
}));

test('surface targets take ordinary beam, kinetic and missile fire as well as EMP and sustained attacks',()=>withBattleEnvironment(({canvas,advance,frame,fire,bounds})=>{
  for(const attack of ['beam','kinetic','missile','emp','sustained']){
    const weapon={id:'test-gun',attackType:['emp','sustained'].includes(attack)?'beam':attack,damage:100000,interval:1,energyCost:0,mode:'manual',...(['emp','sustained'].includes(attack)?{behavior:attack,width:200}:{} )};
    const battle=startCombat(canvas,{stats:{...durable,speed:10000,weapons:[weapon]},hull:durable.maxHull,encounter});
    advance(7);const e=battle.snapshot().enemies.find(e=>e.surface);assert.ok(e);
    const scale=Math.min(bounds.width/W,bounds.height/H);
    const offsetX=(bounds.width-W*scale)/2,offsetY=(bounds.height-H*scale)/2;
    // Approach just behind the turret so no aircraft can absorb the test shot.
    fire('canvas','pointerdown',{pointerId:1,clientX:offsetX+e.x*scale,clientY:offsetY+(e.y+65)*scale});advance(.1);
    fire('canvas','pointerup',{pointerId:1});
    assert.ok(battle.snapshot().enemies.some(t=>t.surface),'flying over ground does not ram it');
    assert.equal(battle.manualFire('test-gun').ok,true);advance(.5);
    assert.ok(!battle.snapshot().enemies.some(t=>t.surface&&t.patchIndex===e.patchIndex),attack+' destroys a ground target');
    battle.destroy();
  }
}));

function replay(fps,multiplier,lowQuality){return withBattleEnvironment(({canvas,frame})=>{
  const battle=startCombat(canvas,{stats:durable,hull:durable.maxHull,encounter:{...encounter,difficulty:8},autopilot:true,simulationSpeed:multiplier});
  if(lowQuality)battle.setQuality(false);
  for(let i=0;i<24*fps/multiplier;i++)frame(1000/fps);
  const state=battle.snapshot();battle.destroy();delete state.speedMultiplier;return state;
});}
test('terrain and ground combat are identical at 60/120fps, 1×/4× and low quality',()=>{
  const baseline=replay(60,1,false);
  assert.ok(baseline.enemyActivity.surfaceSpawned>0);
  assert.deepEqual(replay(120,1,false),baseline);
  assert.deepEqual(replay(60,4,true),baseline);
});

test('all pilots can fly over ground bodies and still react to their projectiles',()=>{
  const player={x:W/2,y:H-150,hull:100,energy:100},ground={x:W/2,y:H-122,r:23,hp:100,modelId:'turret',surface:true};
  for(const level of [1,2,3]){
    const args={level,player,speed:300,width:W,height:H};
    const plain=planAutopilot(args),overGround=planAutopilot({...args,enemies:[ground]});
    assert.equal(overGround.x,plain.x);assert.equal(overGround.y,plain.y);
    const shot=planAutopilot({...args,enemies:[ground],bullets:[{x:W/2,y:H-200,vx:0,vy:240,r:4,type:'kinetic'}]});
    assert.notEqual(shot.x,overGround.x);
  }
});

test('low-threat ground defenders enter with the scenery instead of appearing on visible ground',()=>withBattleEnvironment(({canvas,frame})=>{
  const battle=startCombat(canvas,{stats:durable,hull:durable.maxHull,encounter:{...encounter,seed:1,danger:1,difficulty:1}});
  const seen=new Set();
  for(let i=0;i<38*60;i++){
    frame();for(const e of battle.snapshot().enemies.filter(e=>e.surface)){
      const key=e.patchIndex+e.modelId;if(seen.has(key))continue;
      assert.ok(e.y+23<0,'new ground units begin entirely offscreen');seen.add(key);
    }
  }
  assert.ok(seen.size>=2);battle.destroy();
}));
