import test from 'node:test';
import assert from 'node:assert/strict';
import { startCombat, DEFAULT_COMBAT_PACE } from '../src/combat.js';
import { createGame, computeStats, setItemMode } from '../src/game.js';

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

const emp={id:'emp-test',attackType:'beam',behavior:'emp',damage:180,interval:60,energyCost:0,mode:'manual'};
const siegebeam={id:'beam-test',attackType:'beam',behavior:'sustained',damage:30,interval:45,energyCost:0,mode:'manual',duration:3,tickInterval:.15,width:1000};
const invulnerable={...starter,maxHull:100000,shield:0,energy:0,regen:0,armorReduction:10000,shieldReduction:10000,antiAirReduction:10000,weapons:[]};

test('EMP clears existing hostile shots and visible patrols once, without removing Bosses or resetting cooldown',()=>withBattleEnvironment(({canvas,advance})=>{
  const stats={...invulnerable,weapons:[emp]},battle=startCombat(canvas,{stats,hull:100000,encounter:{seed:4,danger:1,supplyRun:false,majorBoss:true}});
  advance(18);
  // Formation breathing spaces are intentional; wait for a real clearable volley.
  for(let tick=0;tick<8*60&&!(battle.snapshot().boss&&battle.snapshot().projectiles.hostile>0);tick++)advance(1/60);
  const before=battle.snapshot(),boss=before.boss;
  assert.ok(boss&&before.projectiles.hostile>0);
  const visible=before.enemies.filter(e=>{const r=e.special?22:17;return !e.boss&&e.y>=-r&&e.y<=900+r&&e.x>=-r&&e.x<=720+r;}).length;
  assert.equal(battle.manualFire(emp.id).ok,true);
  const after=battle.snapshot();
  assert.equal(after.projectiles.hostile,0);
  assert.equal(after.kills-before.kills,visible);
  assert.equal(after.boss.modelId,'siege');assert.equal(after.boss.attackPhase,'cooling');
  assert.ok(after.boss.hull+after.boss.shield<boss.hull+boss.shield);
  assert.equal(after.weaponStatus[0].cooldownRemaining,60);
  assert.equal(battle.manualFire(emp.id).ok,false);
  battle.updateLoadout({...stats,weapons:[{...emp,mode:'off'}]});
  battle.updateLoadout(stats);
  assert.equal(battle.snapshot().weaponStatus[0].cooldownRemaining,60);
  assert.equal(battle.snapshot().weaponStatus[0].shots,1);
  assert.equal(battle.snapshot().energy,0);
  battle.destroy();
}));

test('sustained beam applies separate fixed-reduction ticks, stops after duration, and keeps cooldown across mode changes',()=>withBattleEnvironment(({canvas,advance})=>{
  const stats={...invulnerable,weapons:[siegebeam]},sounds=[];
  const battle=startCombat(canvas,{stats,hull:100000,encounter:{seed:4,danger:1,majorBoss:true,supplyRun:false},onSound:e=>sounds.push(e)});
  advance(19);
  const before=battle.snapshot().boss;
  assert.equal(before.attackPhase,'charging');
  assert.equal(battle.manualFire(siegebeam.id).ok,true);
  advance(.45);
  const after=battle.snapshot().boss;
  const expected=(30-before.shieldReduction)*3;
  assert.ok(Math.abs((before.hull+before.shield)-(after.hull+after.shield)-expected)<1e-6,'three independent hits each subtract shield reduction');
  assert.equal(sounds.filter(e=>e.type==='weapon'&&e.behavior==='sustained').length,1,'continuous ticks do not produce a sound per hit');
  assert.equal(battle.snapshot().weaponStatus[0].activeRemaining,2.55);
  const cooldown=battle.snapshot().weaponStatus[0].cooldownRemaining;
  battle.updateLoadout({...stats,weapons:[{...siegebeam,mode:'off'}]});
  assert.equal(battle.snapshot().weaponStatus[0].activeRemaining,0);
  battle.updateLoadout(stats);
  assert.equal(battle.snapshot().weaponStatus[0].activeRemaining,0,'switching back on does not resume or restart beam');
  assert.equal(battle.snapshot().weaponStatus[0].cooldownRemaining,cooldown);
  advance(3);
  assert.equal(battle.snapshot().weaponStatus[0].shots,1);
  battle.destroy();
}));

test('special weapons ignore a full friendly projectile budget but retain pause and cooldown guards',()=>withBattleEnvironment(({canvas,frame})=>{
  const swarm=Array.from({length:240},(_,i)=>({id:`w-${i}`,attackType:'kinetic',damage:1,energyCost:0,interval:100,mode:'auto'}));
  const battle=startCombat(canvas,{stats:{...invulnerable,weapons:[...swarm,emp,siegebeam]},hull:100000});
  frame();assert.equal(battle.snapshot().projectiles.friendly,240);
  battle.pause();assert.equal(battle.manualFire(emp.id).ok,false);battle.resume();
  assert.equal(battle.manualFire(emp.id).ok,true);
  assert.equal(battle.manualFire(siegebeam.id).ok,true);
  assert.equal(battle.snapshot().projectiles.friendly,240);
  battle.destroy();
}));

test('supply carrier drops one visible item crate, pickup reports it once, and EMP deaths use the same loot path',()=>withBattleEnvironment(({canvas,advance})=>{
  const sounds=[],battle=startCombat(canvas,{stats:{...invulnerable,weapons:[emp]},hull:100000,encounter:{seed:9,supplyRun:true,majorBoss:false},onSound:e=>sounds.push(e)});
  advance(13);
  assert.equal(battle.snapshot().enemies.filter(e=>e.supply).length,1);
  battle.manualFire(emp.id);
  const crates=battle.snapshot().pickups.filter(p=>p.type==='equipment');assert.equal(crates.length,1);
  assert.equal(battle.snapshot().recoveredDrops.length,0);
  assert.ok(sounds.some(e=>e.type==='hit'&&e.weaponId===emp.id&&e.damage>0));
  const received=()=>sounds.filter(e=>e.type==='recovery'&&e.pickupType==='equipment').map(e=>e.itemType);
  assert.deepEqual(received(),[]);
  advance(6);
  assert.deepEqual(battle.snapshot().recoveredDrops,[crates[0].itemType]);
  assert.deepEqual(received(),[crates[0].itemType]);
  advance(8);assert.equal(battle.snapshot().recoveredDrops.length,1);
  battle.destroy();
}));

test('uncollected supply carrier cannot grant equipment merely by leaving the screen',()=>withBattleEnvironment(({canvas,advance,fire})=>{
  const battle=startCombat(canvas,{stats:invulnerable,hull:100000,encounter:{seed:9,supplyRun:true,majorBoss:false}});
  fire('window','keydown',{key:'a'});advance(2);fire('window','keyup',{key:'a'});
  advance(23);
  assert.equal(battle.snapshot().enemies.filter(e=>e.supply).length,0);
  assert.deepEqual(battle.snapshot().recoveredDrops,[]);
  assert.equal(battle.snapshot().pickups.filter(p=>p.type==='equipment').length,0);
  battle.destroy();
}));

test('major Boss warns, locks, fires, then opens a cooling window; baseline AI reacts to its visible locked lane',()=>withBattleEnvironment(({canvas,frame})=>{
  const battle=startCombat(canvas,{stats:{...invulnerable,shieldReduction:0},hull:100000,encounter:{seed:19,majorBoss:true,supplyRun:false},autopilot:true});
  const phases=new Set();let lockedX=null,firedX=null,avoidance=false;
  for(let i=0;i<28*60;i++){
    frame();const s=battle.snapshot();if(!s.boss)continue;
    phases.add(s.boss.attackPhase);
    if(s.boss.attackPhase==='locked'&&lockedX===null)lockedX=s.hazards[0].x;
    if(s.boss.attackPhase==='firing'&&firedX===null)firedX=s.hazards[0].x;
    avoidance ||= s.aiDecision.includes('轴炮航道');
  }
  assert.ok(['charging','locked','firing','cooling'].every(p=>phases.has(p)));
  assert.equal(firedX,lockedX,'the announced lane stays fixed through firing');
  assert.ok(avoidance,'baseline autopilot sees and reacts to the same lane as the player');
  battle.destroy();
}));

function specialReplay(multiplier,fps){return withBattleEnvironment(({canvas,frame})=>{
  let result;const sounds=[];
  const stats={...invulnerable,aiLevel:3,weapons:[{...siegebeam,mode:'auto',damage:220,interval:10},{...emp,mode:'manual',interval:20}]};
  const battle=startCombat(canvas,{stats,hull:100000,encounter:{seed:19,danger:3,bossCount:1,majorBoss:true,supplyRun:true},autopilot:true,simulationSpeed:multiplier,onComplete:r=>{result=r;},onSound:e=>sounds.push(e)});
  let fired=false;
  for(let i=0;i<70*fps/multiplier&&!result;i++){
    if(!fired&&battle.snapshot().simTick>=900){battle.manualFire(emp.id);fired=true;}
    frame(1000/fps);
  }
  const snapshot=battle.snapshot();delete snapshot.speedMultiplier;battle.destroy();return{result,snapshot,sounds};
});}
test('major Boss, continuous beam, EMP and equipment recovery remain deterministic at 1x/2x/4x',()=>{
  const first=specialReplay(1,60);assert.equal(first.result?.victory,true);
  for(const [speed,fps]of [[2,30],[4,60]])assert.deepEqual(specialReplay(speed,fps),first);
});


test('automatic self-charging specials cannot be starved by energy arbitration or a full projectile budget',()=>withBattleEnvironment(({canvas,frame})=>{
  const waiting={id:'waiting',attackType:'kinetic',damage:10,interval:1,energyCost:1,mode:'auto'};
  const stats={...invulnerable,energy:2,regen:.1,weapons:[waiting,{...emp,mode:'auto'}]};
  const battle=startCombat(canvas,{stats:{...stats,weapons:[]},hull:100000});
  battle.updateLoadout({...stats,energy:0,weapons:[]});battle.updateLoadout(stats);
  frame();
  assert.equal(battle.snapshot().weaponStatus.find(w=>w.id==='waiting').shots,0);
  assert.equal(battle.snapshot().weaponStatus.find(w=>w.id===emp.id).shots,1);
  battle.destroy();
  const swarm=Array.from({length:240},(_,i)=>({...waiting,id:`swarm-${i}`,energyCost:0,interval:1}));
  const full=startCombat(canvas,{stats:{...invulnerable,weapons:swarm},hull:100000});
  frame();assert.equal(full.snapshot().projectiles.friendly,240);
  full.updateLoadout({...invulnerable,weapons:[...swarm,{...siegebeam,mode:'auto'}]});
  frame();assert.equal(full.snapshot().weaponStatus.find(w=>w.id===siegebeam.id).shots,1);
  full.destroy();
}));

test('minor Boss telemetry has no major attack phase and fast autopilot never reenters a firing beam lane',()=>withBattleEnvironment(({canvas,advance,frame})=>{
  const minor=startCombat(canvas,{stats:invulnerable,hull:100000,encounter:{seed:4,supplyRun:false,majorBoss:false}});
  advance(18);
  assert.equal(minor.snapshot().boss.attackPhase,null);
  assert.equal(minor.snapshot().enemies.find(e=>e.boss).attackPhase,null);
  minor.destroy();
  const major=startCombat(canvas,{stats:{...invulnerable,speed:1400,aiLevel:1},hull:100000,encounter:{seed:4,supplyRun:false,majorBoss:true},autopilot:true});
  let firingSamples=0;
  for(let i=0;i<40*60;i++){
    frame();const s=major.snapshot();
    for(const lane of s.hazards.filter(h=>h.phase==='firing')){
      firingSamples++;
      assert.ok(Math.abs(s.player.x-lane.x)>=lane.width/2+12,'once outside, fast alignment cannot cross the active lane between AI decisions');
    }
  }
  assert.ok(firingSamples>100);
  major.destroy();
}));
