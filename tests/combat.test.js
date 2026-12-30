import test from 'node:test';
import assert from 'node:assert/strict';
import { startCombat, DEFAULT_COMBAT_PACE } from '../src/combat.js';
import { COMBAT_WIDTH as W, COMBAT_HEIGHT as H } from '../src/combat-world.js';
import { createEnemyLoadout, hostilePower } from '../src/enemy-loadouts.js';
import { ENEMY_MODELS } from '../src/enemy-types.js';
import { createGame, computeStats, setItemMode } from '../src/game.js';

const starter = { maxHull: 120, beam: 21.6, kinetic: 13, missile: 0, energy: 100, regen: 13, shield: 70, shieldReduction: 2, armorReduction: 0, antiAirReduction: 0, speed: 4.2, armor: 0, antiAir: 0,
  weapons: [{ id: 'beam-1', type: 'beam', family: 'beam', attackType: 'beam', damage: 21.6, interval: .25, energyCost: 1.05 },
    { id: 'cannon-1', type: 'cannon', family: 'cannon', attackType: 'kinetic', damage: 13, interval: .32, energyCost: .8 }] };

function withBattleEnvironment(run) {
  const previous = new Map(['window', 'document', 'requestAnimationFrame', 'cancelAnimationFrame', 'ResizeObserver', 'performance'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const noop = () => {};
  const listeners = { window: new Map(), document: new Map(), canvas: new Map(), pad: new Map() };
  const events = kind => ({ addEventListener: (key, fn) => listeners[kind].set(key, fn), removeEventListener: key => listeners[kind].delete(key) });
  let scheduled = null;
  let clock = 0;
  const bounds = { width: 600, height: 700, left: 0, top: 0 };
  const context = new Proxy({}, { get: (o, key) => key === 'createRadialGradient' ? () => ({ addColorStop: noop }) : o[key] ?? noop, set: (o, key, value) => { o[key] = value; return true; } });
  const canvas = { ...events('canvas'), style: {}, getContext: () => context, getBoundingClientRect: () => bounds, setAttribute: noop, focus: noop, setPointerCapture: noop };
  const pad = {
    ...events('pad'), captured:null, tracking:false,
    style:{ setProperty(key,value){ this[key]=value; } },
    classList:{ toggle(name,enabled){ pad[name]=enabled; } },
    getBoundingClientRect:()=>({left:16,top:132,width:180,height:200}),
    setPointerCapture(id){ this.captured=id; },
    hasPointerCapture(id){ return this.captured===id; },
    releasePointerCapture(){ this.captured=null; },
  };
  Object.defineProperties(globalThis, {
    window: { configurable: true, writable: true, value: { ...events('window'), devicePixelRatio: 2 } },
    document: { configurable: true, writable: true, value: { ...events('document'), hidden: false } },
    performance: { configurable: true, writable: true, value: { now: () => clock } },
    requestAnimationFrame: { configurable: true, writable: true, value: fn => { scheduled = fn; return 1; } },
    cancelAnimationFrame: { configurable: true, writable: true, value: () => { scheduled = null; } },
    ResizeObserver: { configurable: true, writable: true, value: undefined },
  });
  const wallFrame = (milliseconds = 1000 / 60) => { const next = scheduled; scheduled = null; clock += milliseconds; next?.(clock); };
  // Most rule checks address an exact simulation tick. Use wallFrame to test real-time pacing.
  const frame = (milliseconds = 1000 / 60) => wallFrame(milliseconds / DEFAULT_COMBAT_PACE);
  const advance = seconds => { for (let i = 0; i < seconds * 60; i++) frame(); };
  const fire = (kind, event, data = {}) => listeners[kind].get(event)?.({ preventDefault: noop, target: canvas, currentTarget:kind==='pad'?pad:canvas, ...data });
  try { return run({ canvas, pad, listeners, frame, wallFrame, advance, fire, bounds, scheduled: () => scheduled }); }
  finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
}

test('modal input lock prevents P, Escape, canvas gestures and API resume from running a paused battle', () => withBattleEnvironment(({ canvas, fire, frame }) => {
  let blocked = false;
  const battle = startCombat(canvas, { stats: starter, hull: 120, autopilot: true, isInputBlocked: () => blocked });
  frame(); battle.pause(); blocked = true;
  const before = battle.snapshot();
  for (const key of ['p', 'Escape', 'd']) fire('window', 'keydown', { key });
  fire('canvas', 'pointerdown', { pointerId: 1, clientX: 200, clientY: 200 });
  battle.resume(); frame();
  assert.deepEqual(battle.snapshot(), before);
  blocked = false;
  assert.equal(battle.snapshot().paused, true, 'closing a report alone does not resume combat');
  battle.resume(); frame();
  assert.ok(battle.snapshot().simTick > before.simTick);
  battle.destroy();
}));

test('1 and 2 command only the matching escort without taking over the flagship or changing speed',()=>withBattleEnvironment(({canvas,fire})=>{
  let blocked=false;
  const escorts=['guardian','phase'].map(hullType=>({
    ship:{id:'ship-'+hullType,hullType},hull:120,stats:{...starter,hullType,aiLevel:2},
  }));
  const battle=startCombat(canvas,{stats:{...starter,hullType:'energy',aiLevel:2},hull:120,escorts,
    autopilot:true,simulationSpeed:4,isInputBlocked:()=>blocked});
  const press=(key,options={})=>fire('window','keydown',{key,...options});
  const active=()=>battle.snapshot().escorts.map(e=>e.ability.active);
  assert.equal(battle.setEscortAbilityMode(1,'manual').ok,true);
  assert.equal(battle.snapshot().escorts[1].abilityMode,'manual');
  blocked=true;press('1');blocked=false;
  battle.pause();press('1');
  assert.equal(battle.setManualEscortPolicy('independent').ok,true);
  assert.equal(battle.snapshot().manualEscortPolicy,'independent');
  battle.resume();
  for(const options of [{target:{tagName:'INPUT'}},{ctrlKey:true},{altKey:true},{isComposing:true},{repeat:true}])press('2',options);
  assert.deepEqual(active(),[false,false]);
  press('2');press('2',{repeat:true});
  assert.deepEqual(active(),[false,true]);
  assert.equal(battle.snapshot().escorts[1].ability.charges,1);
  press('1');
  assert.deepEqual(active(),[true,true]);
  const snapshot=battle.snapshot();
  assert.equal(snapshot.ability.active,false);
  assert.equal(snapshot.autopilot,true);
  assert.equal(snapshot.speedMultiplier,4);
  assert.equal(snapshot.escorts[0].abilityMode,'auto');
  assert.equal(battle.activateEscortAbility(0).ok,false,'respect cooldown');
  battle.destroy();
}));

test('manual weapons fire once per accepted click without queues, automatic fire or AI takeover', () => withBattleEnvironment(({ canvas, frame }) => {
  const weapons = [
    { ...starter.weapons[0], mode: 'manual' },
    { ...starter.weapons[1], mode: 'off' },
  ];
  let hud;
  const battle = startCombat(canvas, { stats: { ...starter, weapons, aiLevel: 2, regen: 0 }, hull: 120, autopilot: true, simulationSpeed: 4, onUpdate: s => { hud = s; } });
  assert.equal(battle.snapshot().weaponStatus[0].canFire, true);
  assert.equal(battle.manualFire('cannon-1').ok, false);
  assert.equal(battle.manualFire('beam-1').ok, true);
  assert.equal(hud.shotsFired[0].shots, 1, 'manual shot refreshes the HUD immediately');
  assert.equal(hud.projectiles.friendly, 1);
  assert.equal(hud.energy, 98.95);
  assert.equal(hud.autopilot, true);
  assert.equal(hud.speedMultiplier, 4);
  for (let i = 0; i < 10; i++) assert.equal(battle.manualFire('beam-1').ok, false);
  for (let i = 0; i < 40; i++) frame(1000 / 240);
  assert.equal(battle.snapshot().simTick, 40);
  assert.deepEqual(battle.snapshot().shotsFired.map(w => w.shots), [1, 0], 'rejected requests never become a later queued shot');
  assert.equal(battle.manualFire('beam-1').ok, true);
  assert.equal(battle.snapshot().shotsFired[0].shots, 2);
  assert.equal(battle.snapshot().autopilot, true);
  assert.equal(battle.snapshot().speedMultiplier, 4);
  battle.destroy();
}));

test('off/auto/manual loadout updates preserve cooldowns, projectile state and permanent weapon history', () => withBattleEnvironment(({ canvas, frame }) => {
  const stats = { ...starter, regen: 0, weapons: [{ ...starter.weapons[0], mode: 'auto' }] };
  const battle = startCombat(canvas, { stats, hull: 120 });
  frame();
  const fired = battle.snapshot();
  const change = mode => battle.updateLoadout({ ...stats, weapons: stats.weapons.map(w => ({ ...w, mode })) });
  assert.equal(change('off').ok, true);
  assert.equal(change('manual').ok, true);
  assert.equal(battle.snapshot().weaponStatus[0].cooldownRemaining, .25);
  assert.equal(battle.snapshot().energy, fired.energy);
  assert.deepEqual(battle.snapshot().projectiles, fired.projectiles);
  assert.equal(battle.manualFire('beam-1').ok, false);
  for (let i = 0; i < 14; i++) frame();
  assert.equal(battle.manualFire('beam-1').ok, false);
  frame();
  assert.equal(battle.manualFire('beam-1').ok, true);
  assert.equal(battle.updateLoadout({ ...stats, weapons: [] }).ok, true);
  assert.equal(change('manual').ok, true);
  assert.equal(battle.snapshot().weaponStatus[0].shots, 2);
  assert.equal(battle.snapshot().weaponStatus[0].cooldownRemaining, .25);
  assert.equal(battle.manualFire('beam-1').ok, false, 'temporarily absent weapons cannot acquire a fresh cooldown');
  battle.destroy();
}));

test('live capacities clamp on shrink, never refill on expansion, and recharge uses the current reactor state', () => withBattleEnvironment(({ canvas, advance }) => {
  const stats = { ...starter, weapons: [{ ...starter.weapons[0], mode: 'manual' }], regen: 0 };
  const battle = startCombat(canvas, { stats, hull: 100 });
  battle.manualFire('beam-1');
  const large = { ...stats, maxHull: 200, shield: 140, energy: 200 };
  assert.equal(battle.updateLoadout(large).ok, true);
  assert.deepEqual([battle.snapshot().hull, battle.snapshot().shield, battle.snapshot().energy], [100, 70, 98.95]);
  battle.updateLoadout({ ...large, maxHull: 60, shield: 30, energy: 20 });
  assert.deepEqual([battle.snapshot().hull, battle.snapshot().shield, battle.snapshot().energy], [60, 30, 20]);
  battle.updateLoadout(large);
  assert.deepEqual([battle.snapshot().hull, battle.snapshot().shield, battle.snapshot().energy], [60, 30, 20]);
  battle.updateLoadout({ ...large, shield: 0, energy: 0 });
  battle.updateLoadout(large);
  assert.deepEqual([battle.snapshot().shield, battle.snapshot().energy], [0, 0]);
  advance(.5);
  assert.equal(battle.snapshot().energy, 0);
  battle.updateLoadout({ ...large, regen: 7 });
  advance(.5);
  assert.ok(Math.abs(battle.snapshot().energy - 3.5) < 1e-8);
  const snapshot = battle.snapshot();
  assert.deepEqual([snapshot.maxHull, snapshot.maxShield, snapshot.maxEnergy, snapshot.liveStats.regen], [200, 140, 200, 7]);
  snapshot.liveStats.regen = 999;
  assert.equal(battle.snapshot().liveStats.regen, 7, 'snapshot data must not provide mutable access to the simulation');
  battle.destroy();
}));

test('removing AI modules preserves baseline autopilot and acceleration; manual input still takes over', () => withBattleEnvironment(({ canvas, frame, fire }) => {
  const stats = { ...starter, weapons: [], aiLevel: 2 };
  const battle = startCombat(canvas, { stats, hull: 120, autopilot: true, simulationSpeed: 4 });
  frame();
  battle.updateLoadout({ ...stats, aiLevel: 0, speed: 0 });
  assert.equal(battle.snapshot().autopilot, true);
  assert.equal(battle.snapshot().speedMultiplier, 4);
  assert.equal(battle.snapshot().aiLevel, 1);
  fire('window', 'keydown', { key: 'd' });
  const before=battle.snapshot().player;frame();
  assert.equal(battle.snapshot().autopilot,false);
  assert.ok(Math.abs(battle.snapshot().player.x-before.x-160/60)<1e-8);
  fire('window','keyup',{key:'d'});
  battle.updateLoadout({...stats,aiLevel:3});
  assert.equal(battle.snapshot().autopilot,false);
  assert.equal(battle.setAutopilot(true),true);
  assert.equal(battle.setSpeed(4),4);
  battle.destroy();
}));

test('real equipment modes integrate with the live combat controller without restoring capacity or weapon cooldowns', () => withBattleEnvironment(({ canvas, frame }) => {
  const state = createGame(42), beam = state.items.find(i => i.type === 'beam'), battery = state.items.find(i => i.type === 'battery'), ai = state.items.find(i => i.type === 'ai_basic');
  const battle = startCombat(canvas, { stats: computeStats(state), hull: state.hull, autopilot: true, simulationSpeed: 4 });
  frame(1000 / 240);
  assert.equal(battle.snapshot().weaponStatus.find(w=>w.id===beam.id).shots,0,'no target in range');
  for(let i=0;i<300&&!battle.snapshot().weaponStatus.find(w=>w.id===beam.id).shots;i++)frame(1000/240);
  const first = battle.snapshot().weaponStatus.find(w => w.id === beam.id);
  assert.equal(first.shots, 1);
  assert.equal(setItemMode(state, beam.id, 'off').ok, true);
  assert.equal(battle.updateLoadout(computeStats(state)).ok, true);
  assert.equal(battle.snapshot().weaponStatus.find(w => w.id === beam.id).mode, 'off');
  assert.equal(setItemMode(state, beam.id, 'manual').ok, true);
  battle.updateLoadout(computeStats(state));
  assert.equal(battle.manualFire(beam.id).ok, false);
  assert.equal(battle.snapshot().weaponStatus.find(w => w.id === beam.id).cooldownRemaining, first.cooldownRemaining);
  setItemMode(state, battery.id, 'off'); battle.updateLoadout(computeStats(state));
  assert.equal(battle.snapshot().maxEnergy, 0); assert.equal(battle.snapshot().energy, 0);
  setItemMode(state, battery.id, 'on'); battle.updateLoadout(computeStats(state));
  assert.equal(battle.snapshot().maxEnergy, 100); assert.equal(battle.snapshot().energy, 0);
  setItemMode(state, ai.id, 'off'); battle.updateLoadout(computeStats(state));
  assert.equal(battle.snapshot().aiLevel, 1); assert.equal(battle.snapshot().autopilot, true); assert.equal(battle.snapshot().speedMultiplier, 4);
  battle.destroy();
}));

test('paused loadout changes work without shooting, and destroyed controllers reject all equipment actions', () => withBattleEnvironment(({ canvas, advance }) => {
  const stats = { ...starter, weapons: [{ ...starter.weapons[0], mode: 'manual' }] };
  const battle = startCombat(canvas, { stats, hull: 120 });
  battle.pause();
  const before = battle.snapshot();
  assert.equal(battle.manualFire('beam-1').ok, false);
  assert.equal(battle.updateLoadout({ ...stats, weapons: [{ ...stats.weapons[0], mode: 'auto' }] }).ok, true);
  advance(1);
  assert.equal(battle.snapshot().simTick, before.simTick);
  assert.equal(battle.snapshot().energy, before.energy);
  assert.equal(battle.snapshot().paused, true);
  assert.equal(battle.snapshot().shotsFired[0].shots, 0);
  battle.destroy();
  const after = battle.snapshot();
  assert.equal(battle.manualFire('beam-1').ok, false);
  assert.equal(battle.updateLoadout(stats).ok, false);
  assert.deepEqual(battle.snapshot(), after);
}));

test('manual fire rejects insufficient capacity, insufficient energy and full projectile budgets without spending or queuing', () => withBattleEnvironment(({ canvas, frame, advance }) => {
  const manual = { ...starter.weapons[0], mode: 'manual', energyCost: 1 };
  const stats = { ...starter, weapons: [manual], energy: .5, regen: 0 };
  const battle = startCombat(canvas, { stats, hull: 120 });
  assert.match(battle.manualFire(manual.id).message, /容量/);
  battle.updateLoadout({ ...stats, energy: 1000 });
  assert.match(battle.manualFire(manual.id).message, /能量/);
  battle.updateLoadout({ ...stats, energy: 1000, regen: 1 });
  advance(1);
  assert.equal(battle.snapshot().shotsFired[0].shots, 0);
  assert.equal(battle.manualFire(manual.id).ok, true);
  battle.destroy();

  const crowd = Array.from({ length: 240 }, (_, index) => ({ ...manual, id: `crowd-${index}`, mode: 'auto', energyCost: .1 }));
  const full = startCombat(canvas, { stats: { ...starter, weapons: [...crowd, manual], energy: 1000, regen: 0 }, hull: 120 });
  frame();
  const before = full.snapshot();
  assert.equal(before.projectiles.friendly, 240);
  assert.match(full.manualFire(manual.id).message, /弹体/);
  assert.equal(full.snapshot().energy, before.energy);
  assert.equal(full.snapshot().shotsFired.at(-1).shots, 0);
  assert.equal(full.snapshot().weaponStatus.at(-1).canFire, false);
  full.destroy();
}));

test('combat keyboard shortcuts ignore editable fields and preserve native button Enter/Space activation', () => withBattleEnvironment(({ canvas, frame, fire }) => {
  const battle = startCombat(canvas, { stats: { ...starter, aiLevel: 2 }, hull: 120, autopilot: true, simulationSpeed: 4 });
  let prevented = 0;
  for (const target of [{ tagName: 'INPUT' }, { tagName: 'TEXTAREA' }, { tagName: 'SELECT' }, { isContentEditable: true }]) {
    for (const key of ['ArrowRight', 'd', ' ', 'p', 'Escape']) fire('window', 'keydown', { key, target, preventDefault: () => { prevented++; } });
  }
  for (const target of [{ tagName: 'BUTTON' }, { tagName: 'SPAN', closest: selector => selector.includes('button') ? { tagName: 'BUTTON' } : null }]) {
    for (const key of [' ', 'Enter']) fire('window', 'keydown', { key, target, preventDefault: () => { prevented++; } });
  }
  frame();
  assert.equal(prevented, 0);
  assert.equal(battle.snapshot().autopilot, true);
  assert.equal(battle.snapshot().speedMultiplier, 4);
  assert.equal(battle.snapshot().paused, false);
  battle.destroy();
}));

test('browser modifier shortcuts and IME composition do not take flight controls or pause the battle', () => withBattleEnvironment(({canvas,fire}) => {
  const battle=startCombat(canvas,{stats:{...starter,weapons:[]},hull:120,autopilot:true,simulationSpeed:4});
  let prevented=0;
  for(const modifier of ['ctrlKey','metaKey','altKey','isComposing'])for(const key of ['s','a','p','Escape']){
    fire('window','keydown',{key,[modifier]:true,preventDefault:()=>{prevented++;}});
  }
  assert.equal(prevented,0,'browser and text-composition commands retain their default behavior');
  assert.equal(battle.snapshot().autopilot,true);
  assert.equal(battle.snapshot().speedMultiplier,4);
  assert.equal(battle.snapshot().paused,false);
  battle.destroy();
}));

test('touch flight keeps its first pointer until release and ignores secondary mouse buttons', () => withBattleEnvironment(({canvas,fire,frame,bounds}) => {
  bounds.width=W;bounds.height=H;
  const battle=startCombat(canvas,{stats:{...starter,weapons:[]},hull:120,autopilot:true});
  fire('canvas','pointerdown',{pointerId:9,button:2,clientX:W-70,clientY:H-120});
  assert.equal(battle.snapshot().autopilot,true,'opening a context menu must not take over flight');
  fire('canvas','pointerdown',{pointerId:1,isPrimary:true,button:0,clientX:100,clientY:H-120});
  fire('canvas','pointerdown',{pointerId:2,isPrimary:false,button:0,clientX:W-70,clientY:H-120});
  const before=battle.snapshot().player;frame();
  assert.ok(battle.snapshot().player.x<before.x,'a second finger cannot steal the held flight target');
  fire('canvas','pointerup',{pointerId:2});
  const first=battle.snapshot().player;frame();assert.ok(battle.snapshot().player.x<first.x);
  fire('canvas','pointerup',{pointerId:1});
  const stopped=battle.snapshot().player;frame();assert.deepEqual(battle.snapshot().player,stopped);
  battle.destroy();
}));

test('landscape pad takes over without jumping and scales relative thumb motion against the visible battlefield', () => withBattleEnvironment(({canvas,pad,fire,frame,advance,bounds}) => {
  Object.assign(bounds,{left:240,width:350,height:360}); // 288 × 360 after letterboxing
  const battle=startCombat(canvas,{flightPad:pad,stats:starter,hull:120,autopilot:true,simulationSpeed:4});
  const start=battle.snapshot().player;
  // A second touch can steer if the first thumb is pressing a weapon button.
  fire('pad','pointerdown',{pointerId:2,pointerType:'touch',isPrimary:false,clientX:60,clientY:220});
  frame();
  assert.deepEqual(battle.snapshot().player,start);
  assert.equal(battle.snapshot().autopilot,false);
  assert.equal(battle.snapshot().speedMultiplier,1);
  assert.equal(pad.captured,2);
  assert.equal(pad.tracking,true);
  assert.equal(pad.style['--pad-x'],'44px');
  assert.equal(pad.style['--pad-y'],'88px');
  fire('canvas','pointerdown',{pointerId:3,clientX:265,clientY:45});
  fire('pad','pointermove',{pointerId:2,clientX:80,clientY:210});
  frame();
  assert.ok(battle.snapshot().player.x>start.x && battle.snapshot().player.x<start.x+6,'normal flight speed still applies');
  advance(.5);
  const moved=battle.snapshot().player;
  assert.equal(moved.x,start.x+81);
  assert.equal(moved.y,start.y-40.5);
  fire('pad','pointerup',{pointerId:2});
  assert.equal(pad.captured,null);
  assert.equal(pad.tracking,false);
  fire('pad','pointerdown',{pointerId:4,clientX:175,clientY:305});
  frame();
  assert.deepEqual(battle.snapshot().player,moved,'a fresh touch establishes a new reference');
  fire('pad','pointerup',{pointerId:4});
  fire('canvas','pointerdown',{pointerId:5,clientX:268,clientY:88});
  frame();
  assert.ok(battle.snapshot().player.x<moved.x,'the canvas keeps its absolute-coordinate control');
  battle.destroy();
}));

test('landscape pad reverses immediately when the pilot lags behind a swipe or has reached the edge', () => withBattleEnvironment(({canvas,pad,fire,frame,advance,bounds}) => {
  Object.assign(bounds,{width:288,height:360});
  const battle=startCombat(canvas,{flightPad:pad,stats:starter,hull:120});
  const drag=x=>fire('pad','pointermove',{pointerId:3,clientX:x,clientY:188});
  fire('pad','pointerdown',{pointerId:3,clientX:70,clientY:188});
  drag(180);frame();
  const turning=battle.snapshot().player.x;
  drag(176);frame();
  assert.ok(battle.snapshot().player.x<turning);
  drag(340);advance(2);
  assert.equal(battle.snapshot().player.x,W-32);
  assert.equal(pad.style['--pad-x'],'180px');
  drag(338);frame();
  assert.ok(battle.snapshot().player.x<W-32,'edge overshoot does not accumulate');
  battle.destroy();
}));

test('flight pad capture is cleared on interruptions and cannot unpause, steer through a modal or survive disposal', () => withBattleEnvironment(({canvas,pad,fire,frame,bounds,listeners}) => {
  let blocked=true;
  const battle=startCombat(canvas,{flightPad:pad,stats:starter,hull:120,isInputBlocked:()=>blocked});
  const press=()=>fire('pad','pointerdown',{pointerId:7,clientX:100,clientY:180});
  const move=()=>fire('pad','pointermove',{pointerId:7,clientX:42,clientY:186});
  press();assert.equal(pad.captured,null);
  blocked=false;
  for(const interrupt of [
    ()=>fire('pad','pointercancel',{pointerId:7}),
    ()=>fire('pad','lostpointercapture',{pointerId:7}),
    ()=>{bounds.height=328;fire('window','resize');},
    ()=>battle.pause(),
    ()=>fire('window','blur'),
    ()=>{battle.setAutopilot(true);battle.setAutopilot(false);},
  ]){
    press();move();frame();assert.equal(pad.captured,7);
    interrupt();
    assert.equal(pad.captured,null);
    assert.equal(pad.tracking,false);
    if (battle.snapshot().paused) {
      press();assert.equal(battle.snapshot().paused,true);
      battle.resume();
    }
    const stopped=battle.snapshot().player;
    move();frame();assert.deepEqual(battle.snapshot().player,stopped);
  }
  press();battle.destroy();
  assert.equal(pad.captured,null);
  assert.equal(pad.tracking,false);
  assert.equal(listeners.pad.size,0);
}));

test('lost pointer capture, pause and controller disposal release a held flight command', () => withBattleEnvironment(({canvas,fire,frame,bounds}) => {
  bounds.width=W;bounds.height=H;
  const captures=new Set();canvas.setPointerCapture=id=>captures.add(id);canvas.hasPointerCapture=id=>captures.has(id);canvas.releasePointerCapture=id=>captures.delete(id);
  const battle=startCombat(canvas,{stats:{...starter,weapons:[]},hull:120});
  const press=id=>fire('canvas','pointerdown',{pointerId:id,button:0,clientX:100,clientY:H-120});
  press(1);frame();fire('canvas','lostpointercapture',{pointerId:1});
  const stopped=battle.snapshot().player;frame();assert.deepEqual(battle.snapshot().player,stopped);
  assert.equal(captures.size,0);
  press(2);battle.pause();assert.equal(captures.size,0);
  battle.resume();fire('canvas','pointermove',{pointerId:2,clientX:W-70,clientY:H-120});
  frame();assert.deepEqual(battle.snapshot().player,stopped,'a stale held pointer cannot resume steering after pause');
  press(3);battle.setAutopilot(true);assert.equal(captures.size,0);
  press(4);battle.destroy();assert.equal(captures.size,0);
}));

test('WASD, arrows and pause shortcuts still work while an equipment button or its child has focus', () => withBattleEnvironment(({ canvas, frame, fire }) => {
  const battle = startCombat(canvas, { stats: { ...starter, aiLevel: 2 }, hull: 120, autopilot: true, simulationSpeed: 4 });
  const button = { tagName: 'BUTTON' }, child = { tagName: 'SPAN', closest: selector => selector.includes('button') ? button : null };
  let prevented = 0;
  const press = (key, target) => fire('window', 'keydown', { key, target, repeat: false, preventDefault: () => { prevented++; } });
  const initial = battle.snapshot().player;
  press('d', button);
  frame();
  assert.equal(battle.snapshot().autopilot, false); assert.equal(battle.snapshot().speedMultiplier, 1);
  assert.ok(battle.snapshot().player.x > initial.x);
  fire('window', 'keyup', { key: 'd', target: button });
  const moved = battle.snapshot().player;
  press('ArrowLeft', child);
  frame();
  assert.ok(battle.snapshot().player.x < moved.x);
  fire('window', 'keyup', { key: 'ArrowLeft', target: child });
  press('p', button); assert.equal(battle.snapshot().paused, true);
  press('Escape', child); assert.equal(battle.snapshot().paused, false);
  assert.equal(prevented, 4);
  battle.destroy();
}));

test('same-type weapon instances fire separately, pay energy separately and keep independent cooldowns', () => withBattleEnvironment(({ canvas, frame }) => {
  const weapons = [
    { id: 'fast', attackType: 'kinetic', damage: 20, interval: .25, energyCost: 1 },
    { id: 'slow-a', attackType: 'kinetic', damage: 10, interval: .5, energyCost: 2 },
    { id: 'slow-b', attackType: 'kinetic', damage: 10, interval: .5, energyCost: 2 },
  ];
  const battle = startCombat(canvas, { stats: { ...starter, weapons, kinetic: 99999, regen: 0 }, hull: 120 });
  frame();
  assert.deepEqual(battle.snapshot().shotsFired, [{ id: 'fast', shots: 1 }, { id: 'slow-a', shots: 1 }, { id: 'slow-b', shots: 1 }]);
  assert.equal(battle.snapshot().projectiles.friendly, 3, 'one logical projectile per weapon, never one aggregate projectile');
  assert.equal(battle.snapshot().energy, 95);
  for (let i = 0; i < 15; i++) frame();
  assert.deepEqual(battle.snapshot().shotsFired.map(w => w.shots), [2, 1, 1]);
  assert.equal(battle.snapshot().energy, 94);
  for (let i = 0; i < 15; i++) frame();
  assert.deepEqual(battle.snapshot().shotsFired.map(w => w.shots), [3, 2, 2]);
  assert.equal(battle.snapshot().energy, 89);
  battle.destroy();
}));

test('beam double cores and guided fire each produce exactly one logical projectile per installed weapon', () => withBattleEnvironment(({ canvas, frame }) => {
  const weapons = [
    { id: 'beam', attackType: 'beam', damage: 20, interval: .25, energyCost: 1.05 },
    { id: 'missile', attackType: 'missile', damage: 20, interval: 1.15, energyCost: 4 },
  ];
  const battle = startCombat(canvas, { stats: { ...starter, weapons, regen: 0 }, hull: 120 });
  frame();
  assert.equal(battle.snapshot().projectiles.friendly, 2);
  assert.ok(Math.abs(battle.snapshot().energy - 94.95) < 1e-8);
  battle.destroy();
}));

test('energy arbitration eventually fires a waiting missile despite rapid-fire guns', () => withBattleEnvironment(({ canvas, advance }) => {
  const weapons = [
    { id: 'gun', attackType: 'kinetic', damage: 10, interval: .1, energyCost: 1 },
    { id: 'missile', attackType: 'missile', damage: 20, interval: 1.15, energyCost: 4 },
  ];
  const battle = startCombat(canvas, { stats: { ...starter, weapons, energy: 4, regen: 2 }, hull: 120 });
  advance(.6);
  assert.equal(battle.snapshot().shotsFired.find(w => w.id === 'missile').shots, 1);
  assert.equal(battle.snapshot().shotsFired.find(w => w.id === 'gun').shots, 1);
  assert.ok(battle.snapshot().energy >= 0 && battle.snapshot().energy < .3);
  battle.destroy();
}));

test('projectile budgets bound dense loadouts and deferred shots consume no energy', () => withBattleEnvironment(({ canvas, frame }) => {
  const weapons = Array.from({ length: 500 }, (_, id) => ({ id: `gun-${id}`, attackType: 'kinetic', damage: 1, interval: .1, energyCost: .1 }));
  const battle = startCombat(canvas, { stats: { ...starter, weapons, energy: 1000, regen: 0 }, hull: 120 });
  frame();
  const first = battle.snapshot();
  assert.equal(first.projectiles.friendly, 240);
  assert.equal(first.shotsFired.reduce((total, w) => total + w.shots, 0), 240);
  assert.ok(Math.abs(first.energy - 976) < 1e-7);
  frame();
  assert.equal(battle.snapshot().projectiles.friendly, 240);
  assert.equal(battle.snapshot().energy, first.energy);
  battle.destroy();
}));

test('aggregate HUD firepower cannot create shots without weapon instances', () => withBattleEnvironment(({ canvas, advance }) => {
  const battle = startCombat(canvas, { stats: { ...starter, weapons: [], beam: 1000, kinetic: 1000, missile: 1000 }, hull: 120 });
  advance(.6);
  assert.deepEqual(battle.snapshot().shotsFired, []);
  assert.equal(battle.snapshot().projectiles.friendly, 0);
  assert.equal(battle.snapshot().energy, starter.energy);
  battle.destroy();
}));

test('multiple boss projectiles hitting in the same simulation tick all damage the player', () => withBattleEnvironment(({ canvas, frame, fire, bounds }) => {
  bounds.width = W; bounds.height = H;
  const battle = startCombat(canvas, { stats: { ...starter, weapons: [], maxHull: 100000, shield: 0 }, hull: 100000, encounter: { seed: 42, danger: 1 } });
  fire('canvas', 'pointerdown', { pointerId: 1, clientX: W/2, clientY: 200 });
  let previous = battle.snapshot(), simultaneous = 0, simultaneousDamage = 0, rawDamage = 0;
  for (let i = 0; i < 26 * 60; i++) {
    if (previous.boss) fire('canvas', 'pointermove', { pointerId: 1, clientX: previous.boss.x, clientY: previous.boss.y + 55 });
    frame();
    const next = battle.snapshot();
    const hits = next.incomingHits - previous.incomingHits;
    if (hits > simultaneous) { simultaneous = hits; simultaneousDamage = previous.hull - next.hull; rawDamage = next.incomingDamage - previous.incomingDamage; }
    previous = next;
  }
  battle.destroy();
  assert.ok(simultaneous >= 3, `point-blank boss salvo should land at least three impacts in one tick; got ${simultaneous}`);
  assert.ok(Math.abs(simultaneousDamage-rawDamage)<1e-8, 'without defenses, every simultaneous impact must subtract its full damage');
}));

test('live defense updates protect against the existing battlefield immediately and disabling them restores damage', () => withBattleEnvironment(({ canvas, frame, fire, bounds }) => {
  bounds.width = W; bounds.height = H;
  // This oversized field shield can fully recharge between consecutive hits.
  const shieldDamage = snapshot => snapshot.report.incoming.reduce((sum,row) => sum + row.shieldDamage, 0);
  const stats = { ...starter, weapons: [], maxHull: 100000, shield: 10000, armorReduction: 0, shieldReduction: 0, antiAirReduction: 0 };
  const battle = startCombat(canvas, { stats, hull: 100000, encounter: { seed: 42, danger: 1 } });
  fire('canvas', 'pointerdown', { pointerId: 1, clientX: W/2, clientY: 200 });
  function followTo(tick) {
    while (battle.snapshot().simTick < tick) {
      const { boss } = battle.snapshot();
      if (boss) fire('canvas', 'pointermove', { pointerId: 1, clientX: boss.x, clientY: boss.y + 55 });
      frame();
    }
    return battle.snapshot();
  }
  const before = followTo(1200);
  battle.updateLoadout({ ...stats, armorReduction: 100, shieldReduction: 100, antiAirReduction: 100 });
  const protectedShip = followTo(1440);
  assert.ok(protectedShip.incomingHits > before.incomingHits);
  assert.equal(shieldDamage(protectedShip), shieldDamage(before));
  assert.equal(protectedShip.hull, before.hull);
  battle.updateLoadout(stats);
  const exposedShip = followTo(1560);
  assert.ok(exposedShip.incomingHits > protectedShip.incomingHits);
  assert.ok(shieldDamage(exposedShip) > shieldDamage(protectedShip));
  battle.destroy();
}));

test('combat pauses simulation, resumes, respects low quality and releases every event listener', () => withBattleEnvironment(({ canvas, listeners, advance, fire, scheduled }) => {
  let hud;
  const battle = startCombat(canvas, { stats: starter, hull: 120, encounter: { seed: 42, danger: 1, bossCount: 1 }, onUpdate: data => { hud = data; } });
  assert.equal(canvas.width, 1200);
  advance(1);
  battle.pause();
  const pausedAt = hud.elapsed;
  advance(2);
  assert.equal(hud.elapsed, pausedAt);
  assert.equal(hud.paused, true);
  battle.resume();
  advance(1);
  assert.ok(hud.elapsed > pausedAt + .8);
  fire('window', 'keydown', { key: 'p', repeat: false });
  assert.equal(hud.paused, true);
  fire('window', 'keydown', { key: 'p', repeat: false });
  assert.equal(hud.paused, false);
  document.hidden = true;
  fire('document', 'visibilitychange');
  assert.equal(hud.paused, true);
  document.hidden = false;
  fire('document', 'visibilitychange');
  assert.equal(hud.paused, true, 'returning to the tab should require deliberate resume');
  battle.setQuality('low');
  assert.equal(canvas.width, 600);
  battle.destroy();
  battle.destroy();
  assert.equal(scheduled(), null);
  for (const group of Object.values(listeners)) assert.equal(group.size, 0);
}));

for (const seed of [1, 42]) {
  test(`starter ship can win a one-boss encounter by weaving, seed ${seed}`, () => withBattleEnvironment(({ canvas, frame, fire }) => {
    let result, hud;
    const battle = startCombat(canvas, { stats: starter, hull: 120, encounter: { seed, danger: 1, bossCount: 1 }, onUpdate: data => { hud = data; }, onComplete: data => { result = data; } });
    fire('canvas', 'pointerdown', { pointerId: 1, clientX: 300, clientY: 610 });
    for (let i = 0; i < 100 * 60 && !result; i++) {
      fire('canvas', 'pointermove', { pointerId: 1, clientX: 300 + Math.sin(i / 60 * .7) * 210, clientY: 610 });
      frame();
    }
    battle.destroy();
    assert.ok(result?.victory, 'starter loadout must be able to clear a nearby patrol');
    assert.equal(result.bosses, 1);
    assert.ok(result.hull > 0 && result.hull <= starter.maxHull);
    assert.ok(result.kills > 10);
    assert.ok(hud.elapsed >= 39 && hud.elapsed < 80);
    assert.ok(hud.energy >= 0 && hud.energy <= starter.energy);
  }));
}

test('two-boss encounters settle only after both bosses are defeated', () => withBattleEnvironment(({ canvas, frame }) => {
  let result;
  let completions = 0;
  const battle = startCombat(canvas, { stats: { ...starter, maxHull: 9999 }, hull: 9999, encounter: { seed: 42, danger: 1, bossCount: 2 }, onComplete: data => { result = data; completions++; } });
  for (let i = 0; i < 150 * 60 && !result; i++) frame();
  assert.equal(result?.victory, true);
  assert.equal(result.bosses, 2);
  for (let i = 0; i < 120; i++) frame();
  assert.equal(completions, 1);
  battle.destroy();
}));

test('an unpowered ship cannot fire and damage eventually produces one defeat', () => withBattleEnvironment(({ canvas, frame, advance }) => {
  let hud, result;
  let completions = 0;
  const battle = startCombat(canvas, { stats: { ...starter, energy: 0, regen: 0, shield: 0 }, hull: 1, encounter: { seed: 42, danger: 1, bossCount: 1 }, onUpdate: data => { hud = data; }, onComplete: data => { result = data; completions++; } });
  advance(1);
  assert.equal(hud.energy, 0);
  assert.equal(hud.kills, 0);
  for (let i = 0; i < 60 * 60 && !result; i++) frame();
  assert.equal(result?.victory, false);
  assert.equal(result.hull, 0);
  assert.equal(result.kills, 0);
  const settled = battle.snapshot();
  assert.equal(battle.manualFire('beam-1').ok, false);
  assert.equal(battle.updateLoadout(starter).ok, false);
  assert.deepEqual(battle.snapshot(), settled);
  advance(2);
  assert.equal(completions, 1);
  battle.destroy();
}));


function replayAuto({ frameTimes = [1000 / 60], multiplier = 1, quality = 'high', mutateViewport = false, pause = false, aiLevel = 2, seed = 42, danger = 1, bossCount = 1, sector = 1, testAutopilot = false } = {}) {
  return withBattleEnvironment(({ canvas, frame, fire, bounds }) => {
    let result;
    let frameIndex = 0;
    const battle = startCombat(canvas, { stats: { ...starter, aiLevel }, hull: 120, encounter: { seed, danger, bossCount, sector }, autopilot: true, testAutopilot, simulationSpeed: multiplier, onComplete: data => { result = data; } });
    battle.setQuality(quality);
    const trace = [];
    const advanceWall = seconds => {
      let remaining = seconds * 1000;
      while (remaining > 1e-7) {
        const dt = Math.min(remaining, frameTimes[frameIndex++ % frameTimes.length]);
        frame(dt);
        remaining -= dt;
      }
    };
    for (let checkpoint = 0; checkpoint < 90 && !result; checkpoint++) {
      advanceWall(2 / multiplier);
      const s = battle.snapshot();
      trace.push({ simTick: s.simTick, hull: s.hull, shield: s.shield, energy: s.energy, kills: s.kills, bosses: s.bosses, player: s.player, aiDecision: s.aiDecision, boss: s.boss });
      if (mutateViewport && checkpoint % 3 === 0) {
        bounds.width = checkpoint % 2 ? 1300 : 320;
        bounds.height = checkpoint % 2 ? 500 : 1100;
        fire('window', 'resize');
        battle.setQuality(checkpoint % 2 ? 'low' : 'high');
      }
      if (pause && checkpoint === 2) {
        battle.pause();
        const before = battle.snapshot().simTick;
        advanceWall(2.3);
        assert.equal(battle.snapshot().simTick, before);
        battle.resume();
      }
    }
    const final = battle.snapshot();
    battle.destroy();
    assert.ok(result, `AI ${aiLevel} encounter must settle within 180 simulated seconds`);
    return { result, trace, finalTick: final.simTick };
  });
}

test('full autopilot replay is identical across FPS, 1/2/4×, quality, resizing and pause', () => {
  const baseline = replayAuto();
  for (const variant of [
    { frameTimes: [1000 / 30], multiplier: 2, quality: 'low' },
    { frameTimes: [1000 / 144], multiplier: 4, mutateViewport: true },
    { frameTimes: [11, 29, 7, 43, 18], multiplier: 4, quality: 'low', mutateViewport: true, pause: true },
  ]) assert.deepEqual(replayAuto(variant), baseline);
});

function replayControlledLoadout({ frameTimes = [1000 / 60], multiplier = 1 } = {}) {
  return withBattleEnvironment(({ canvas, frame }) => {
    let live = { ...starter, aiLevel: 3, weapons: starter.weapons.map(w => ({ ...w, mode: 'auto' })) }, frameIndex = 0;
    const battle = startCombat(canvas, { stats: live, hull: 120, encounter: { seed: 42, danger: 1 }, autopilot: true, simulationSpeed: multiplier });
    const results = [], trace = [];
    function advanceWall(milliseconds) {
      let remaining = milliseconds;
      while (remaining > 1e-7) { const dt = Math.min(remaining, frameTimes[frameIndex++ % frameTimes.length]); frame(dt); remaining -= dt; }
    }
    function update(patch, modes) {
      live = { ...live, ...patch, weapons: modes ? live.weapons.map((w, index) => ({ ...w, mode: modes[index] })) : live.weapons };
      results.push(battle.updateLoadout(live));
    }
    const actions = [
      [1, () => { update({}, ['manual', 'auto']); results.push(battle.manualFire('beam-1')); }],
      [16, () => results.push(battle.manualFire('beam-1'))],
      [60, () => update({ energy: 40, shield: 0 })],
      [90, () => results.push(battle.manualFire('beam-1'))],
      [180, () => update({}, ['off', 'off'])],
      [240, () => { update({ energy: 100, shield: 70 }, ['manual', 'auto']); results.push(battle.manualFire('beam-1')); }],
      [400, () => update({ shield: 0, maxHull: 80, armorReduction: 12, antiAirReduction: 10, regen: 7 })],
      [600, () => { update({ aiLevel: 0, regen: 0 }); results.push(battle.manualFire('beam-1')); }],
      [720, () => { update({ aiLevel: 3, maxHull: 120, shield: 70, regen: 13 }); battle.setAutopilot(true); battle.setSpeed(multiplier); }],
      [900, () => { battle.pause(); update({}, ['auto', 'manual']); results.push(battle.manualFire('cannon-1')); advanceWall(371); battle.resume(); }],
      [960, () => results.push(battle.manualFire('cannon-1'))],
      [1200, () => {}],
    ];
    for (const [tick, action] of actions) {
      advanceWall((tick - battle.snapshot().simTick) * 1000 / 60 / battle.snapshot().speedMultiplier);
      assert.equal(battle.snapshot().simTick, tick, 'operations occur at the exact same simulation tick in every replay');
      action();
      const s = battle.snapshot();
      trace.push({ tick: s.simTick, hull: s.hull, shield: s.shield, energy: s.energy, player: s.player, kills: s.kills, boss: s.boss,
        projectiles: s.projectiles, weaponStatus: s.weaponStatus, loadoutVersion: s.loadoutVersion, liveStats: s.liveStats });
    }
    battle.destroy();
    return { results, trace };
  });
}

test('same-tick equipment switches and manual clicks replay identically across frame rates and 1/2/4×', () => {
  const baseline = replayControlledLoadout();
  assert.ok(baseline.results.some(r => r.ok) && baseline.results.some(r => !r.ok));
  for (const variant of [{ frameTimes: [1000 / 30], multiplier: 2 }, { frameTimes: [1000 / 144], multiplier: 4 }, { frameTimes: [11, 29, 7, 43, 18], multiplier: 4 }]) {
    assert.deepEqual(replayControlledLoadout(variant), baseline);
  }
});

for (const level of [1, 2, 3]) {
  test(`AI tier ${level} completes a visible patrol without exceeding the ship movement limit`, () => withBattleEnvironment(({ canvas, frame }) => {
    let result;
    const battle = startCombat(canvas, { stats: { ...starter, aiLevel: level }, hull: 120, encounter: { seed: 42, danger: 1, bossCount: 1 }, autopilot: true, onComplete: data => { result = data; } });
    let previous = battle.snapshot();
    for (let i = 0; i < 180 * 60 && !result; i++) {
      frame();
      const next = battle.snapshot();
      const moved = Math.hypot(next.player.x - previous.player.x, next.player.y - previous.player.y);
      assert.ok(moved <= (160 + starter.speed * 24) / 60 + 1e-7, 'AI uses the ordinary movement speed');
      assert.ok(next.player.x >= 32 && next.player.x <= W-32 && next.player.y >= 55 && next.player.y <= H-45);
      previous = next;
    }
    assert.equal(result?.victory, true, 'each tier can complete the introductory patrol');
    assert.match(battle.snapshot().aiDecision, /辅助驾驶|战术规避|预测规划/);
    assert.ok(battle.snapshot().simTick > 600, 'the player watches a real battle, not an instant outcome');
    battle.destroy();
  }));
}

test('baseline automation needs no AI module; manual keyboard or pointer input immediately cancels time acceleration', () => withBattleEnvironment(({ canvas, frame, fire }) => {
  const noAi = startCombat(canvas, { stats: starter, hull: 120, autopilot: true, simulationSpeed: 4 });
  assert.equal(noAi.snapshot().autopilot, true);
  assert.equal(noAi.snapshot().speedMultiplier, 4);
  assert.equal(noAi.setAutopilot(true), true);
  assert.equal(noAi.setSpeed(4), 4);
  noAi.destroy();
  const battle = startCombat(canvas, { stats: { ...starter, aiLevel: 2 }, hull: 120, autopilot: true, simulationSpeed: 4 });
  assert.equal(battle.snapshot().speedMultiplier, 4);
  fire('window', 'keydown', { key: 'd' });
  assert.equal(battle.snapshot().autopilot, false);
  assert.equal(battle.snapshot().speedMultiplier, 1);
  const x = battle.snapshot().player.x;
  frame();
  assert.ok(battle.snapshot().player.x > x);
  assert.equal(battle.setSpeed(4), 1);
  assert.equal(battle.setAutopilot(true), true);
  assert.equal(battle.setSpeed(4), 4);
  fire('canvas', 'pointerdown', { pointerId: 1, clientX: 300, clientY: 610 });
  assert.equal(battle.snapshot().autopilot, false);
  assert.equal(battle.snapshot().speedMultiplier, 1);
  battle.setAutopilot(true);
  assert.equal(battle.setSpeed(100), 1);
  assert.equal(battle.setSpeed(2), 2);
  battle.setAutopilot(false);
  assert.equal(battle.snapshot().speedMultiplier, 1);
  battle.destroy();
}));

test('normal combat advances 12% faster in real time at every playback speed', () => {
  for (const speed of [1, 2, 4]) withBattleEnvironment(({canvas, wallFrame}) => {
    const battle = startCombat(canvas, { stats:starter, hull:120, autopilot:speed > 1, simulationSpeed:speed });
    for (let i=0; i<100; i++) wallFrame();
    assert.equal(battle.snapshot().simTick, 112 * speed);
    battle.destroy();
  });
});

test('4× simulation keeps HUD notifications near ten per wall-clock second and bounds stalled frames', () => withBattleEnvironment(({ canvas, wallFrame }) => {
  let updates = 0;
  const battle = startCombat(canvas, { stats: { ...starter, aiLevel: 2 }, hull: 120, autopilot: true, simulationSpeed: 4, onUpdate: () => { updates++; } });
  for (let i = 0; i < 60; i++) wallFrame();
  assert.equal(battle.snapshot().simTick, Math.floor(240 * DEFAULT_COMBAT_PACE));
  assert.ok(updates <= 12, `received ${updates} updates`);
  const before = battle.snapshot().simTick;
  wallFrame(5000);
  assert.ok(battle.snapshot().simTick - before <= 32);
  battle.destroy();
}));

test('letterboxed pointer input maps to identical world positions in wide and tall viewports', () => {
  function moveInViewport(width, height) {
    return withBattleEnvironment(({ canvas, bounds, fire, advance }) => {
      bounds.width = width; bounds.height = height;
      const battle = startCombat(canvas, { stats: starter, hull: 120, encounter: { seed: 42 } });
      const scale = Math.min(width / W, height / H);
      const clientX = (width - W * scale) / 2 + 500 * scale;
      const clientY = (height - H * scale) / 2 + 780 * scale;
      fire('canvas', 'pointerdown', { pointerId: 1, clientX, clientY });
      advance(1);
      const position = battle.snapshot().player;
      battle.destroy();
      return position;
    });
  }
  const wide = moveInViewport(1400, 600);
  const tall = moveInViewport(320, 1100);
  assert.ok(Math.abs(wide.x - tall.x) < 1e-7 && Math.abs(wide.y - tall.y) < 1e-7);
  assert.ok(Math.abs(wide.x - 500) < 1e-7);
  assert.ok(Math.abs(wide.y - 780) < 1e-7);
});

function observeSector(sector, { enemyScale, seed = 42 } = {}) {
  return withBattleEnvironment(({ canvas, frame }) => {
    const stats = { ...starter, maxHull: 100000, shield: 0, armorReduction: 0, shieldReduction: 0, antiAirReduction: 0, weapons: [] };
    const battle = startCombat(canvas, { stats, hull: stats.maxHull, encounter: { seed, danger: 1, bossCount: 1, sector, enemyScale } });
    let firstHit;
    for (let tick = 0; tick < 17 * 60; tick++) {
      frame();
      const snapshot = battle.snapshot();
      if (!firstHit && snapshot.incomingHits) firstHit = { tick: snapshot.simTick, damage: stats.maxHull - snapshot.hull };
      assert.ok(snapshot.projectiles.hostile <= 160);
    }
    const snapshot = battle.snapshot();
    battle.destroy();
    return { firstHit, snapshot };
  });
}

test('the outermost sector preserves legacy encounters and ignores caller-supplied scaling', () => {
  assert.deepEqual(observeSector(undefined), observeSector(1));
  assert.deepEqual(observeSector(1, { enemyScale: 999999 }), observeSector(1));
});

test('all ten sectors scale actual hits, boss hull and specialized defenses while allowing denser formations', () => {
  const outer = observeSector(1);
  assert.ok(outer.firstHit, 'the stationary ship is exposed to the early patrol');
  assert.ok(outer.snapshot.boss);
  let previous = outer;
  for (let sector = 2; sector <= 10; sector++) {
    const inner = observeSector(sector);
    const scale = 1 + (sector - 1) * .32;
    assert.equal(inner.snapshot.sector, sector);
    assert.ok(Math.abs(inner.snapshot.enemyScale - scale) < 1e-10);
    assert.ok(inner.firstHit);
    // Seed 42 first connects with the ordinary lancer's charged beam.
    const lancer=createEnemyLoadout({modelId:'lancer',difficulty:sector});
    const attackScale=1+(scale-1)*.5;
    const damage=hostilePower(lancer.stats.weapons[0],6*ENEMY_MODELS.lancer.damage*.4);
    assert.ok(Math.abs(inner.firstHit.damage-damage*attackScale)<1e-8);
    assert.ok(inner.firstHit.damage>previous.firstHit.damage);
    assert.ok(inner.snapshot.boss.maxHull > previous.snapshot.boss.maxHull);
    assert.ok(Math.abs(inner.snapshot.boss.maxHull - outer.snapshot.boss.maxHull * scale) < 1e-8);
    const boss=inner.snapshot.boss;
    const kit=createEnemyLoadout({modelId:boss.modelId,parts:boss.parts,difficulty:sector}).stats;
    const defenseType=ENEMY_MODELS[boss.modelId].defenseType;
    const shield=defenseType==='beam'?125*scale*(.8+Math.min(200,kit.shield)/500):0;
    assert.ok(Math.abs(boss.maxShield-shield)<1e-8);
    for (const [key,type] of [['armorReduction','kinetic'], ['shieldReduction','beam'], ['antiAirReduction','missile']]) {
      const expected=type===defenseType?3.4*(1+(scale-1)*.1)+.2*kit[key]:0;
      assert.ok(Math.abs(boss[key]-expected)<1e-8);
    }
    assert.ok(inner.snapshot.projectiles.hostile<=160,'denser battles retain the hostile projectile budget');
    previous = inner;
  }
});

test('the retained strong test pilot also replays identically across 1/2/4x and visual settings',()=>{
  const baseline=replayAuto({testAutopilot:true,sector:10});
  for(const variant of [{multiplier:2,frameTimes:[1000/30],quality:'low'},{multiplier:4,frameTimes:[11,29,7,43,18],mutateViewport:true,pause:true}])assert.deepEqual(replayAuto({...variant,testAutopilot:true,sector:10}),baseline);
});

test('core-sector autopilot replays remain deterministic across speed, framerate and quality', () => {
  const baseline = replayAuto({ sector: 10 });
  for (const variant of [
    { frameTimes: [1000 / 30], multiplier: 2, quality: 'low' },
    { frameTimes: [1000 / 144], multiplier: 4, mutateViewport: true },
    { frameTimes: [11, 29, 7, 43, 18], multiplier: 4, quality: 'low', pause: true },
  ]) assert.deepEqual(replayAuto({ ...variant, sector: 10 }), baseline);
});

function observeEnemyRoster(seed,sector=1) {
  return withBattleEnvironment(({canvas,frame})=>{
    const stats={...starter,maxHull:100000,shield:0,weapons:[]};
    const battle=startCombat(canvas,{stats,hull:stats.maxHull,encounter:{seed,sector,danger:1,bossCount:2}});
    const roster=new Map();let maxHostile=0;
    for(let tick=0;tick<26*60;tick++){
      frame();const snapshot=battle.snapshot();maxHostile=Math.max(maxHostile,snapshot.projectiles.hostile);
      for(const enemy of snapshot.enemies)roster.set(`${enemy.modelId}:${enemy.special}`,enemy);
    }
    const snapshot=battle.snapshot();
    if(snapshot.enemies.length){snapshot.enemies[0].hp=-999;assert.ok(battle.snapshot().enemies[0].hp>=0,'roster snapshots must not mutate live enemies');}
    battle.destroy();return {roster:[...roster.values()],maxHostile};
  });
}

test('all six patrol hulls and all six command hulls can appear in real seeded battles',()=>{
  const patrol=new Set(),command=new Set(),auxiliaries=new Set();
  for(let seed=1;seed<=20;seed++){
    const {roster,maxHostile}=observeEnemyRoster(seed);
    assert.ok(maxHostile<=160);
    for(const enemy of roster){
      const model=ENEMY_MODELS[enemy.modelId];
      (enemy.boss?command:model.object||model.support?auxiliaries:patrol).add(enemy.modelId);
      assert.equal(enemy.rank,0,'every role in the same weak encounter uses the same paint');
      if(!enemy.boss&&!enemy.special){
        assert.equal(enemy.defenseType,null);
        assert.deepEqual([enemy.shieldReduction,enemy.armorReduction,enemy.antiAirReduction],[0,0,0]);
      }else{
        assert.equal(enemy.defenseType,enemy.type);
        const fields={beam:'shieldReduction',kinetic:'armorReduction',missile:'antiAirReduction'};
        assert.ok(enemy[fields[enemy.defenseType]]>0);
      }
    }
  }
  assert.equal(patrol.size,6);assert.equal(command.size,6);assert.ok(auxiliaries.size>=3);
});

test('stronger formations retain hull-defined weapon roles while paint and durability reflect difficulty',()=>{
  const outer=observeEnemyRoster(42,1).roster,inner=observeEnemyRoster(42,10).roster;
  const innerByRole=new Map(inner.map(e=>[`${e.modelId}:${e.special}`,e]));
  for(const enemy of inner){assert.equal(enemy.rank,5);assert.equal(enemy.type,ENEMY_MODELS[enemy.modelId].attackType);assert.equal(enemy.boss,ENEMY_MODELS[enemy.modelId].boss);}
  for(const enemy of outer){
    assert.equal(enemy.rank,0);
    if(enemy.boss)continue; // Different formation sizes consume the seeded roster stream differently.
    const stronger=innerByRole.get(`${enemy.modelId}:${enemy.special}`);
    assert.ok(stronger,`the ${enemy.modelId} role remains available`);
    assert.ok(stronger.maxHp>enemy.maxHp);
  }
});
