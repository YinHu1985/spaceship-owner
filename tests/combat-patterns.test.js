import test from 'node:test';
import assert from 'node:assert/strict';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { createCombatRenderer } from '../src/combat-renderer.js';
import { startCombat } from '../src/combat.js';
import { MISSILE_SPEED, MISSILE_TURN_RATE, selectMissileTarget, updateMissileGuidance } from '../src/combat-guidance.js';
import { CATALOG } from '../src/catalog.js';
import { computeStats } from '../src/ship-stats.js';
import { MISSILE_GAP_TICKS as gap } from '../src/missile-salvo.js';

const missile = { id: 'missile', family: 'missile', attackType: 'missile', damage: 60, interval: 1.2, energyCost: 4, mode: 'manual' };
const spread = { id: 'spread', family: 'cannon', attackType: 'kinetic', damage: 9, interval: .32, energyCost: 2,
  mode: 'manual', projectilePattern: 'spread', projectileCount: 3, spreadAngle: Math.PI / 5 };
const ripple = { id: 'ripple', family: 'beam', attackType: 'beam', damage: 10, interval: .25, energyCost: 3,
  mode: 'manual', projectilePattern: 'ripple', rippleMaxWidth: 280, range: 900, rippleGrowthDistance: 360 };
const base = { maxHull: 100000, shield: 0, energy: 100, regen: 0, speed: 4, aiLevel: 1,
  armorReduction: 10000, shieldReduction: 10000, antiAirReduction: 10000, antiAir: 0, weapons: [] };
const encounter = { seed: 42, danger: 1, difficulty: 1, bossCount: 1, supplyRun: false, majorBoss: false, stellarType: 'blackhole' };

function battle(weapons, options = {}) {
  const events = [], stats = { ...base, ...options.stats, weapons };
  const simulation = createCombatSimulation({ ...options, stats, hull: base.maxHull, encounter: { ...encounter, ...options.encounter },
    onEvent: event => events.push(event) });
  return { simulation, events, stats };
}
const friendly = simulation => simulation.frame().bullets.filter(projectile => projectile.friendly && !projectile.dead);
const shots = events => events.filter(event => event.type === 'sound' && event.sound.type === 'weapon');

test('every catalog modifier produces a live firing profile accepted by the simulation', () => {
  const models = { missile_side:'missile', beam_charge:'beam', swing_mount:'shotgun', servo_mount:'beam_x', linked_fire:'cannon', drone_autonomy:'drone' };
  for(const [type,definition]of Object.entries(CATALOG).filter(([,definition])=>definition.weaponModifier)) {
    const model=models[definition.weaponModifier.kind],maxX=Math.max(...CATALOG[model].shape.map(([x])=>x));
    const state={ship:{upgrades:{}},items:[{id:'weapon',type:model,x:0,y:0,rotation:0,mode:'manual'},
      {id:'modifier',type,x:maxX+1,y:0,rotation:0,mode:'on'}]};
    if(type==='linked_fire')state.items.push({id:'paired',type:'cannon',x:maxX+3,y:0,rotation:0,mode:'auto'});
    const stats={...computeStats(state),energy:1000};
    assert.ok(stats.weapons[0].modifierFamilies.includes(type),type);
    const {simulation}=battle([]);
    assert.equal(simulation.updateLoadout(stats).ok,true,type);
    assert.equal(simulation.manualFire('weapon').ok,true,type);
    if(stats.weapons[0].chargeTime){
      assert.equal(friendly(simulation).length,0);
      simulation.step(1+Math.round(stats.weapons[0].chargeTime*60));
    }
    assert.equal(friendly(simulation).filter(b=>b.weaponId==='weapon').length,stats.weapons[0].projectileCount||1,type);
    simulation.step(10);
    assert.ok(friendly(simulation).every(projectile=>[projectile.x,projectile.y,projectile.vx,projectile.vy].every(Number.isFinite)),type);
  }
});

test('staggered missile salvos and simultaneous kinetic fans each pay one cost, cooldown and sound', () => {
  for (const weapon of [3,4,5,7].map(projectileCount => ({ ...missile, projectileCount }))
    .concat([3,5,7].map(projectileCount => ({ ...spread, projectileCount })))) {
    const { simulation, events } = battle([weapon]);
    assert.equal(simulation.manualFire(weapon.id).ok, true);
    const hud = simulation.snapshot();
    if (weapon.attackType === 'missile') {
      const launchVx = [friendly(simulation)[0].vx];
      for (let fired = 1; fired < weapon.projectileCount; fired++) {
        simulation.step(gap - 1);
        assert.equal(friendly(simulation).length, fired);
        simulation.step();
        launchVx.push(friendly(simulation).at(-1).vx);
      }
      assert.ok(launchVx[0]<-160 && launchVx[1]>160);
      for(let i=0;i+1<launchVx.length;i+=2)assert.ok(launchVx[i]<0 && launchVx[i+1]>0);
      assert.ok(Math.abs(launchVx.at(-1))<Math.abs(launchVx[0]));
    }
    const projectiles = friendly(simulation);
    assert.equal(projectiles.length, weapon.projectileCount);
    assert.ok(projectiles.every(projectile => projectile.damage === weapon.damage));
    assert.equal(hud.energy, base.energy - weapon.energyCost);
    assert.equal(hud.weaponStatus[0].cooldownRemaining, weapon.interval);
    assert.equal(hud.weaponStatus[0].shots, 1);
    assert.equal(simulation.snapshot().energy, hud.energy);
    assert.equal(simulation.snapshot().report.totals.projectiles, weapon.projectileCount);
    assert.equal(shots(events).length, 1);
    if (weapon.attackType === 'kinetic') {
      assert.ok(projectiles[0].vx < 0 && projectiles.at(-1).vx > 0);
      assert.ok(Math.abs(projectiles.reduce((sum, projectile) => sum + projectile.vx, 0)) < 1e-8);
    }
    assert.equal(simulation.manualFire(weapon.id).ok, false);
    assert.equal(friendly(simulation).length, weapon.projectileCount);
  }
});

test('a salvo is atomic when projectile space, battery capacity or remaining energy is insufficient', () => {
  const filler = Array.from({ length: 238 }, (_, index) => ({ ...spread, id: `filler-${index}`, projectilePattern: undefined,
    projectileCount: undefined, mode: 'auto', energyCost: 0, interval: 100 }));
  for (const weapon of [{ ...missile, projectileCount: 3 }, { ...spread, projectileCount: 3 }]) {
    for (const mode of ['manual', 'auto']) {
      const { simulation, events } = battle([...filler, { ...weapon, mode }]);
      simulation.step(1);
      const before = simulation.snapshot(), sounds = shots(events).length;
      assert.equal(before.projectiles.friendly, 238);
      if (mode === 'manual') assert.match(simulation.manualFire(weapon.id).message, /完整发射/);
      assert.equal(simulation.snapshot().energy, base.energy);
      assert.equal(simulation.snapshot().weaponStatus.at(-1).shots, 0);
      assert.equal(simulation.snapshot().weaponStatus.at(-1).cooldownRemaining, 0);
      assert.equal(shots(events).length, sounds);
    }
    const small = battle([weapon], { stats: { energy: weapon.energyCost - 1 } });
    assert.match(small.simulation.manualFire(weapon.id).message, /容量/);
    assert.equal(friendly(small.simulation).length, 0);
    assert.equal(shots(small.events).length, 0);
    const low = battle([{ ...missile, id: 'drain', energyCost: 99 }, weapon]);
    low.simulation.manualFire('drain');
    assert.match(low.simulation.manualFire(weapon.id).message, /能量/);
    assert.equal(friendly(low.simulation).length, 1);
    assert.equal(low.simulation.snapshot().energy, 1);
  }
});

test('multiple racks and pellets distribute stable locks across visible enemies', () => {
  for (const weapons of [[{ ...missile, damage: 1, projectileCount: 3 }],
    [0,1,2].map(index => ({ ...missile, id: `rack-${index}`, damage: 1 }))]) {
    const { simulation } = battle(weapons);
    simulation.step(180);
    assert.equal(simulation.frame().enemies.filter(enemy => enemy.y + enemy.r >= 0).length, 4);
    for (const [index, weapon] of weapons.entries()) {
      if (index) simulation.step(gap);
      assert.ok(simulation.manualFire(weapon.id).ok);
    }
    if (weapons.length === 1) simulation.step(2 * gap);
    const locks = friendly(simulation).map(projectile => projectile.targetId);
    assert.equal(new Set(locks).size, 3);
    assert.ok(locks.every(id => id !== null));
    simulation.step(10);
    assert.deepEqual(friendly(simulation).map(projectile => projectile.targetId), locks);
  }
});

test('guidance retains its lock, reacquires after death, favors side targets and limits actual turning', () => {
  const enemies = [{ id: 1, x: 360, y: 400, r: 17, hp: 100 }, { id: 2, x: 580, y: 450, r: 17, hp: 100 }];
  const projectile = { x: 360, y: 780, vx: 0, vy: -MISSILE_SPEED, guided: true, friendly: true, damage: 20,
    targetId: 1, guidanceTick: 0 };
  assert.equal(selectMissileTarget(projectile, enemies, [], 720, 900).id, 1);
  assert.equal(selectMissileTarget({ ...projectile, launchMode: 'side' }, enemies, [], 720, 900).id, 2);
  updateMissileGuidance(projectile, [...enemies, { id: 3, x: 360, y: 700, r: 17, hp: 100 }], [], 720, 900, 1, 1 / 60);
  assert.equal(projectile.targetId, 1, 'closer arrivals cannot steal a live lock');
  enemies[0].dead = true;
  const oldAngle = Math.atan2(projectile.vy, projectile.vx);
  updateMissileGuidance(projectile, enemies, [], 720, 900, 2, 1 / 60);
  assert.equal(projectile.targetId, 2);
  assert.ok(projectile.vx > 0 && projectile.vy > -MISSILE_SPEED, 'steering rotates both components');
  assert.ok(Math.abs(Math.atan2(projectile.vy, projectile.vx) - oldAngle) <= MISSILE_TURN_RATE / 60 + 1e-10);
  assert.ok(Math.abs(Math.hypot(projectile.vx, projectile.vy) - MISSILE_SPEED) < 1e-8);
});

test('side launch is independent of salvo size, bends forward without a side target, and leaves wing beams straight', () => {
  const { simulation } = battle([{ ...missile, launchMode: 'side' }, { id: 'drone', family: 'drone', mode: 'manual', attackType: 'beam', damage: 15, interval: .3, energyCost: .9 }]);
  simulation.manualFire('missile'); simulation.manualFire('drone');
  const initial = friendly(simulation), side = initial.find(projectile => projectile.weaponId === 'missile');
  assert.equal(side.vy, 0);
  assert.equal(Math.abs(side.vx), side.speed);
  assert.ok(Math.abs(side.speed/MISSILE_SPEED-1) < .08);
  assert.equal(initial.find(projectile => projectile.weaponId === 'drone').guided, undefined);
  simulation.step(30);
  const turned = friendly(simulation).find(projectile => projectile.weaponId === 'missile');
  assert.ok(turned.vy < -250 && Math.abs(turned.vx) < MISSILE_SPEED);
  const drone = friendly(simulation).find(projectile => projectile.weaponId === 'drone');
  assert.equal(drone.vy, -740);
  assert.equal(drone.vx, 0);
});

test('live pattern changes preserve cooldowns and every in-flight projectile keeps its emitted properties', () => {
  for (const weapon of [{ ...missile, projectileCount: 3, launchMode: 'side' }, spread, ripple]) {
    const { simulation, stats } = battle([weapon]);
    simulation.manualFire(weapon.id);
    const emitted = friendly(simulation), before = simulation.snapshot();
    const ordinary = { ...weapon, projectilePattern: undefined, projectileCount: undefined, launchMode: undefined,
      damage: weapon.damage * 2, energyCost: weapon.energyCost * 2, interval: weapon.interval * 2 };
    assert.equal(simulation.updateLoadout({ ...stats, weapons: [{ ...ordinary, mode: 'off' }] }).ok, true);
    assert.equal(simulation.updateLoadout({ ...stats, weapons: [ordinary] }).ok, true);
    assert.deepEqual(friendly(simulation), emitted);
    assert.equal(simulation.snapshot().energy, before.energy);
    assert.equal(simulation.snapshot().weaponStatus[0].cooldownRemaining, before.weaponStatus[0].cooldownRemaining);
    assert.equal(simulation.manualFire(weapon.id).ok, false);
    if (weapon.attackType === 'missile') {
      simulation.step(2 * gap);
      assert.equal(friendly(simulation).length, 3);
      assert.ok(friendly(simulation).every(p => p.damage === weapon.damage && p.launchMode === 'side'));
    }
    if (weapon === ripple) {
      const view = simulation.frame(); view.bullets[0].rippleHitIds.push(999);
      assert.deepEqual(friendly(simulation)[0].rippleHitIds, [], 'renderer snapshots cannot alter hit memory');
    }
  }
});

test('one missile salvo meets interception and fixed reduction separately for every surviving missile', () => {
  const emp = { id:'emp', attackType:'beam', behavior:'emp', damage:1, interval:60, energyCost:0, mode:'manual' };
  const weapon = { ...missile, damage:50, projectileCount:7 };
  const { simulation, events } = battle([weapon,emp], { stats:{speed:10000}, encounter:{seed:3} });
  simulation.step(975);
  let boss = simulation.frame().enemies.find(enemy => enemy.boss);
  assert.equal(boss.modelId, 'hive');
  simulation.setControls({ target:{x:boss.x,y:boss.y+220} }); simulation.step(5); simulation.setControls({});
  simulation.manualFire('emp');
  boss = simulation.frame().enemies.find(enemy => enemy.boss);
  // The pulse also suppresses the ship's point defense for two seconds.
  simulation.step(121);
  boss = simulation.frame().enemies.find(enemy => enemy.boss);
  // Use a close volley to keep the moving hangars within reach of all seven rounds.
  simulation.setControls({target:{x:boss.x,y:boss.y+180}});simulation.step(5);simulation.setControls({});
  const hp = boss.hp, eventCount = events.length;
  simulation.manualFire(weapon.id); simulation.step(100);
  const interceptions = events.slice(eventCount).filter(event => event.type === 'intercept').length;
  const after = simulation.frame().enemies.find(enemy => enemy.id === boss.id);
  assert.equal(interceptions, 1);
  const impacts=events.slice(eventCount).filter(e=>e.type==='enemy-hit');
  assert.equal(impacts.length,weapon.projectileCount-interceptions);
  const core=impacts.filter(e=>e.enemyId===boss.id);
  assert.ok(core.length&&core.length<impacts.length,'guidance distributes the salvo across hull and hangars');
  for(const hit of core){
    assert.ok(hit.blocked>0&&hit.blocked<=boss.antiAirReduction);
    assert.equal(hit.hullDamage,weapon.damage-hit.blocked);
  }
  assert.equal(after.hp,core.reduce((remaining,e)=>remaining-e.hullDamage,hp));
  assert.equal(friendly(simulation).length, 0);
  assert.equal(simulation.snapshot().shotsFired.find(entry => entry.id === weapon.id).shots, 1);
});

test('a kinetic fan resolves each pellet against armor instead of merging its volley damage', () => {
  const emp = { id:'emp', attackType:'beam', behavior:'emp', damage:1, interval:60, energyCost:0, mode:'manual' };
  const weapon = { ...spread, damage:10, projectileCount:7 };
  const { simulation } = battle([weapon,emp], { stats:{speed:10000}, encounter:{seed:42} });
  simulation.step(1080);
  let boss = simulation.frame().enemies.find(enemy => enemy.boss);
  assert.equal(boss.modelId, 'bastion');
  simulation.setControls({ target:{x:boss.x,y:boss.y+140} }); simulation.step(5); simulation.setControls({});
  simulation.manualFire('emp');
  boss = simulation.frame().enemies.find(enemy => enemy.boss);
  const hp = boss.hp;
  simulation.manualFire(weapon.id); simulation.step(30);
  const after=simulation.frame().enemies.find(enemy=>enemy.id===boss.id);
  assert.equal(after.hp,hp,'intact plates stand in front of the core');
  const lost=boss.parts.reduce((total,p,i)=>total+p.hp-after.parts[i].hp,0);
  const plate=boss.parts.find(p=>p.kind==='plate');
  assert.ok(plate.armorReduction>0);
  assert.ok(Math.abs(lost-weapon.projectileCount*(weapon.damage-plate.armorReduction))<1e-8);
  assert.equal(friendly(simulation).length, 0);
});

test('a ripple is limited by range, never target count, and strikes each hull only once', () => {
  const run=range=>{
    const {simulation,events}=battle([{...ripple,damage:10,rippleMaxWidth:450,range}],{
      encounter:{danger:3,difficulty:10,battleType:'swarm'},
    });
    simulation.step(750);
    assert.ok(simulation.manualFire(ripple.id).ok);
    simulation.step(120);
    assert.equal(friendly(simulation).length,0);
    const hits=events.filter(e=>e.type==='enemy-hit');
    assert.equal(new Set(hits.map(hit=>hit.enemyId)).size,hits.length,'both edges of one ring share the same hit record');
    return hits.map(hit=>hit.enemyId);
  };
  const near=run(360),far=run(900);
  assert.ok(near.length>0&&near.length<far.length);
  assert.deepEqual(near,far.slice(0,near.length));
  assert.ok(far.length>7,'a single wave can reach the whole formation');
});

test('invalid pattern updates fail atomically instead of corrupting an active weapon', () => {
  const { simulation, stats } = battle([missile]);
  const before = simulation.snapshot();
  for (const invalid of [{ ...missile, projectileCount: 8 }, { ...missile, projectileCount: 2.5 },
    { ...spread, spreadAngle: NaN }, { ...ripple, range: Infinity }, { ...ripple, rippleMaxWidth: 23 },
    { ...ripple, rippleGrowthDistance: 0 }, { ...spread, launchMode: 'side' }]) {
    assert.equal(simulation.updateLoadout({ ...stats, weapons: [invalid] }).ok, false);
    assert.deepEqual(simulation.snapshot(), before);
  }
});

test('ripple rendering uses the flattened ring footprint without mutating projectile snapshots', () => {
  const { simulation } = battle([ripple]); simulation.manualFire(ripple.id); simulation.step(30);
  const frame = simulation.frame(), before = structuredClone(frame), ellipses = [];
  const noop = () => {}, context = new Proxy({}, { get: (target, key) => key === 'ellipse' ? (...args) => ellipses.push(args)
    : key === 'createRadialGradient' ? () => ({ addColorStop: noop }) : target[key] ?? noop,
    set: (target, key, value) => { target[key] = value; return true; } });
  const renderer = createCombatRenderer({ width: 720, height: 900, getContext: () => context });
  renderer.resize(720, 900); renderer.draw(frame);
  const projectile = frame.bullets.find(item => item.projectilePattern === 'ripple');
  assert.ok(ellipses.some(([x,y,rx,ry]) => x === projectile.x && y === projectile.y && rx === 140 && Math.abs(ry - 30.8) < 1e-8));
  assert.deepEqual(frame, before);
});

const modifiedWeapons = [
  { ...missile, mode: 'auto', damage: 20, projectileCount: 5, launchMode: 'side' },
  { ...spread, mode: 'auto', damage: 4, projectileCount: 5 },
  { ...ripple, mode: 'auto', damage: 4 },
];
test('all projectile patterns replay identically across headless step batching', () => {
  const run = batch => {
    const { simulation } = battle(modifiedWeapons, { stats: { ...base, weapons: modifiedWeapons, energy: 10000, regen: 100 }, autopilot: true });
    for (let tick = 0; tick < 1800; tick += batch) simulation.step(Math.min(batch, 1800 - tick));
    return { hud: simulation.snapshot(), frame: simulation.frame() };
  };
  assert.deepEqual(run(1), run(13));
  assert.deepEqual(run(1), run(60));
});

function host(run) {
  const saved = new Map(['window','document','performance','requestAnimationFrame','cancelAnimationFrame','ResizeObserver'].map(key => [key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  const noop = () => {}, listeners = { addEventListener: noop, removeEventListener: noop };
  let clock = 0, scheduled;
  const context = new Proxy({}, { get: (target,key) => key === 'createRadialGradient' ? () => ({ addColorStop: noop }) : target[key] ?? noop,
    set: (target,key,value) => { target[key] = value; return true; } });
  const canvas = { ...listeners, style: {}, getContext: () => context, getBoundingClientRect: () => ({ width:720,height:900,left:0,top:0 }),setAttribute:noop,focus:noop };
  const values = { window:{...listeners,devicePixelRatio:1},document:{...listeners,hidden:false},performance:{now:()=>clock},
    requestAnimationFrame:callback=>{scheduled=callback;return 1;},cancelAnimationFrame:()=>{scheduled=null;},ResizeObserver:undefined };
  for(const [key,value]of Object.entries(values))Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
  try{return run(canvas,milliseconds=>{const callback=scheduled;scheduled=null;clock+=milliseconds;callback?.(clock);});}
  finally{for(const [key,descriptor]of saved){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}}
}
test('ripple, fan and side salvos replay identically at 1x/2x/4x, frame rates and render quality', () => {
  const run = (speed,fps,quality) => host((canvas,frame) => {
    const simulation = startCombat(canvas,{stats:{...base,weapons:modifiedWeapons,energy:10000,regen:100},hull:base.maxHull,
      encounter,autopilot:true,simulationSpeed:speed});
    simulation.setQuality(quality);
    for(let tick=0;tick<1800*fps/60/speed;tick++)frame(1000/fps);
    const result=simulation.snapshot();simulation.destroy();return result;
  });
  const reference=run(1,60,'high');
  for(const [speed,fps,quality]of [[1,120,'low'],[2,60,'low'],[4,60,'high'],[4,120,'low']]) {
    const actual=run(speed,fps,quality);actual.speedMultiplier=reference.speedMultiplier;assert.deepEqual(actual,reference);
  }
});
