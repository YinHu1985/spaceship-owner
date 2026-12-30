import test from 'node:test';
import assert from 'node:assert/strict';
import { startCombat, DEFAULT_COMBAT_PACE } from '../src/combat.js';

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

const durable={maxHull:100000,shield:100000,energy:100,regen:0,speed:4.2,aiLevel:2,armorReduction:1000,shieldReduction:1000,antiAirReduction:1000,weapons:[]};

function pressureSample(difficulty,seconds=12){return withBattleEnvironment(({canvas,frame})=>{
  const battle=startCombat(canvas,{stats:durable,hull:100000,encounter:{seed:42,danger:3,difficulty,supplyRun:false,majorBoss:false}});
  const firstVolleys={},dartTimes=[];let previousDartShots=0,maxHostile=0,maxPatrol=0,early=null;
  for(let i=0;i<seconds*60;i++){
    frame();const s=battle.snapshot();
    if(i===239)early=s.enemyActivity;
    maxHostile=Math.max(maxHostile,s.projectiles.hostile);
    maxPatrol=Math.max(maxPatrol,s.enemies.filter(e=>!e.boss&&!e.supply).length);
    for(const e of s.enemies)if(e.volleys===1)firstVolleys[e.modelId]=Math.max(firstVolleys[e.modelId]||0,e.shots);
    const dart=s.enemies.find(e=>e.modelId==='dart');
    if(dart&&dart.shots>previousDartShots){if(dartTimes.length<2)dartTimes.push(s.elapsed);previousDartShots=dart.shots;}
  }
  const result={activity:battle.snapshot().enemyActivity,firstVolleys,dartInterval:dartTimes[1]-dartTimes[0],early,maxHostile,maxPatrol};battle.destroy();return result;
});}

test('regional difficulty adds ships and earlier waves at the same local threat, beyond numerical enemy scaling',()=>{
  const low=pressureSample(1),medium=pressureSample(5),high=pressureSample(10);
  assert.ok(low.early.waves<high.early.waves,'high difficulty brings the next formation sooner');
  assert.ok(low.activity.spawned<medium.activity.spawned&&medium.activity.spawned<high.activity.spawned,'each sampled tier adds actual enemy hulls');
  assert.ok(low.activity.shots<medium.activity.shots&&medium.activity.shots<high.activity.shots,'higher difficulty creates more actual projectiles');
  assert.ok(low.dartInterval>medium.dartInterval&&medium.dartInterval>high.dartInterval,'even a single-shot interceptor fires more frequently');
});

test('regional difficulty widens patrol salvos while preserving the single heavy-cannon role',()=>{
  const samples=[1,5,10].map(d=>pressureSample(d));
  assert.deepEqual(samples.map(s=>s.firstVolleys.gunship),[2,3,4]);
  assert.deepEqual(samples.map(s=>s.firstVolleys.bomber),[2,3,4]);
  assert.deepEqual(samples.map(s=>s.firstVolleys.suppressor),[5,7,11]);
  assert.deepEqual(samples.map(s=>s.firstVolleys.skimmer),[1,3,3]);
  assert.deepEqual(samples.map(s=>s.firstVolleys.lancer),[1,1,1]);
});

test('highest-difficulty pressure stays bounded without eliminating the major-cannon warning window',()=>withBattleEnvironment(({canvas,frame})=>{
  const battle=startCombat(canvas,{stats:durable,hull:100000,encounter:{seed:42,danger:5,difficulty:10,bossCount:2,majorBoss:true,supplyRun:false}});
  let maxHostile=0,maxPatrol=0,previousPhase=null,lockedAt=null,sawLock=false;
  for(let i=0;i<80*60;i++){
    frame();const s=battle.snapshot();maxHostile=Math.max(maxHostile,s.projectiles.hostile);maxPatrol=Math.max(maxPatrol,s.enemies.filter(e=>!e.boss&&!e.supply).length);
    if(s.boss?.attackPhase==='locked'&&previousPhase!=='locked')lockedAt=s.elapsed;
    if(s.boss?.attackPhase==='firing'&&previousPhase==='locked'){assert.ok(s.elapsed-lockedAt>=1-1e-8);sawLock=true;}
    previousPhase=s.boss?.attackPhase;
  }
  assert.ok(sawLock);assert.ok(maxHostile>30);assert.ok(maxHostile<=160);assert.ok(maxPatrol<=26);battle.destroy();
}));

test('test-autopilot mode defaults off and switches live without changing resources, pause, weapons or acceleration',()=>withBattleEnvironment(({canvas,frame})=>{
  const weapon={id:'manual',attackType:'beam',damage:10,interval:20,energyCost:5,mode:'manual'};
  const battle=startCombat(canvas,{stats:{...durable,weapons:[weapon]},hull:100000,autopilot:true,simulationSpeed:4});
  assert.equal(battle.snapshot().testAutopilot,false);
  battle.manualFire(weapon.id);frame();battle.pause();
  const before=battle.snapshot();assert.equal(battle.setTestAutopilot(true),true);
  const after=battle.snapshot();assert.equal(after.testAutopilot,true);
  for(const field of ['hull','shield','energy','simTick','paused','autopilot','speedMultiplier','weaponStatus','shotsFired','projectiles'])assert.deepEqual(after[field],before[field],field);
  assert.equal(battle.setTestAutopilot('true'),false,'only an explicit boolean enables the test pilot');
  battle.resume();frame();assert.ok(battle.snapshot().simTick>before.simTick);battle.destroy();
}));
