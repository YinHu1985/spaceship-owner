import test from 'node:test';
import assert from 'node:assert/strict';
import { startCombat } from '../src/combat.js';
import { getEnemyRank } from '../src/enemy-types.js';
import { getDifficultyInfo } from '../src/campaign.js';

const starter = { maxHull: 120, beam: 21.6, kinetic: 13, missile: 0, energy: 100, regen: 13, shield: 70, shieldReduction: 2, armorReduction: 0, antiAirReduction: 0, speed: 4.2, armor: 0, antiAir: 0,
  weapons: [{ id: 'beam-1', type: 'beam', family: 'beam', attackType: 'beam', damage: 21.6, interval: .25, energyCost: 1.05 },
    { id: 'cannon-1', type: 'cannon', family: 'cannon', attackType: 'kinetic', damage: 13, interval: .32, energyCost: .8 }] };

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
  const frame = (milliseconds = 1000 / 60) => { const next = scheduled; scheduled = null; clock += milliseconds; next?.(clock); };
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


const durable={...starter,maxHull:100000,shield:0,energy:0,regen:0,armorReduction:10000,antiAirReduction:10000,weapons:[]};
const finalEncounter={seed:582,danger:5,difficulty:10,sector:20,finalBoss:true,supplyRun:false};
const blast={id:'test-emp',attackType:'beam',behavior:'emp',damage:180,interval:60,energyCost:0,mode:'manual'};

test('encounter difficulty controls hull, attack paint and reduction independently of campaign sector index',()=>withBattleEnvironment(({canvas,advance})=>{
  const run=sector=>{const battle=startCombat(canvas,{stats:durable,hull:100000,encounter:{seed:43,danger:3,difficulty:7,sector,majorBoss:true,supplyRun:false}});advance(19);const s=battle.snapshot();battle.destroy();return s;};
  const old=run(7),long=run(14);
  assert.equal(old.enemyScale,getDifficultyInfo(7).enemyScale);assert.equal(long.enemyScale,old.enemyScale);
  assert.deepEqual(long.enemies,old.enemies);assert.equal(long.boss.rank,getEnemyRank(7,3).index);
  assert.equal(long.difficulty,7);assert.equal(long.sector,14);
}));

test('final guardian appears early only at the final encounter and cannot be won by surviving its timer',()=>withBattleEnvironment(({canvas,advance})=>{
  let result;
  const battle=startCombat(canvas,{stats:durable,hull:100000,encounter:finalEncounter,onComplete:r=>{result=r;}});
  advance(9);const s=battle.snapshot();assert.equal(s.boss.modelId,'warden');assert.equal(s.boss.final,true);
  assert.equal(s.boss.combatPhase,1);assert.ok(s.boss.armorReduction>0&&s.boss.antiAirReduction>0);
  advance(65);assert.equal(result,undefined);assert.equal(battle.snapshot().finalBossDefeated,false);
  assert.equal(battle.snapshot().boss.modelId,'warden');assert.ok(battle.snapshot().progress<1);battle.destroy();
  const normal=startCombat(canvas,{stats:durable,hull:100000,encounter:{...finalEncounter,finalBoss:false,majorBoss:true}});
  advance(18);assert.equal(normal.snapshot().boss.modelId,'siege');assert.equal(normal.snapshot().boss.final,false);normal.destroy();
}));

test('EMP interrupts the guardian, half-hull overload adds bounded side fans only after its locked beam',()=>withBattleEnvironment(({canvas,advance,frame})=>{
  const battle=startCombat(canvas,{stats:durable,hull:100000,encounter:finalEncounter});
  advance(9);const boss=battle.snapshot().boss;
  const damage=boss.shield+boss.shieldReduction+boss.maxHull*.55;
  battle.updateLoadout({...durable,weapons:[{...blast,damage}]});assert.equal(battle.manualFire(blast.id).ok,true);
  assert.equal(battle.snapshot().boss.attackPhase,'cooling');assert.equal(battle.snapshot().projectiles.hostile,0);
  frame();assert.equal(battle.snapshot().boss.combatPhase,2);
  let sawLocked=false,sawFiring=false,sawFan=false,lockedX=null,maxHostile=0;
  for(let i=0;i<15*60;i++){
    frame();const s=battle.snapshot();maxHostile=Math.max(maxHostile,s.projectiles.hostile);
    if(!sawFan&&s.boss.attackPhase==='locked'){sawLocked=true;lockedX=s.hazards[0].x;assert.equal(s.projectiles.hostile,0);}
    if(!sawFan&&s.boss.attackPhase==='firing'){sawFiring=true;assert.equal(s.hazards[0].x,lockedX);assert.equal(s.projectiles.hostile,0);}
    if(sawFiring&&s.boss.attackPhase==='cooling'&&s.projectiles.hostile>0)sawFan=true;
  }
  assert.ok(sawLocked&&sawFiring&&sawFan);assert.ok(maxHostile<=12,'six-shot battery waves remain bounded, even across two cooling phases');
  battle.destroy();
}));

function finalReplay(multiplier,fps){return withBattleEnvironment(({canvas,frame})=>{
  let result;const events=[];
  const weapon={id:'wide-beam',attackType:'beam',behavior:'sustained',damage:500,interval:3,energyCost:0,mode:'auto',duration:3,tickInterval:.15,width:1000};
  const battle=startCombat(canvas,{stats:{...durable,aiLevel:3,weapons:[weapon]},hull:100000,encounter:finalEncounter,autopilot:true,simulationSpeed:multiplier,onComplete:r=>{result=r;},onSound:e=>events.push(e)});
  for(let i=0;i<50*fps/multiplier&&!result;i++)frame(1000/fps);
  const snapshot=battle.snapshot();delete snapshot.speedMultiplier;battle.destroy();return {result,snapshot,events};
});}
test('destroying the final guardian ends the encounter without a fixed waiting timer and replays identically at 1x/2x/4x',()=>{
  const baseline=finalReplay(1,60);assert.equal(baseline.result?.victory,true);assert.equal(baseline.result.finalBossDefeated,true);
  assert.equal(baseline.result.bosses,1);assert.ok(baseline.snapshot.elapsed<25,'a strong ship finishes after killing the guardian, not at the old timer');
  for(const [multiplier,fps]of [[2,30],[4,60]])assert.deepEqual(finalReplay(multiplier,fps),baseline);
});
