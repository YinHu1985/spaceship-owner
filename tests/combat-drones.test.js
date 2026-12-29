import test from 'node:test';
import assert from 'node:assert/strict';
import { canPlace, computeStats, createGame, hullDimensions } from '../src/domain.js';
import { createOwnedItem } from '../src/item-instances.js';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { COMBAT_WIDTH as W, COMBAT_HEIGHT as H } from '../src/combat-world.js';
import { createDroneWing, DRONE_MUZZLE_Y } from '../src/combat-drones.js';
import { resolveHit } from '../src/combat-damage.js';

function loadout() {
  const state = createGame(71);
  state.ship.upgrades.grid=3;
  state.ship.gridHeight=hullDimensions(state.ship.hullType,3).main.height;
  const manual = {mode:'manual'};
  state.items = [
    createOwnedItem(state,'drone',1,1,0,manual),
    createOwnedItem(state,'drone',4,1,0,manual),
    createOwnedItem(state,'scanner',1,3),
    createOwnedItem(state,'battery',5,4),
    createOwnedItem(state,'beam',2,4,0,manual),
  ];
  assert.ok(state.items.every(item => canPlace(state,item,item.x,item.y)));
  return computeStats(state);
}

test('each bay launches its own beam from the visible muzzle and only its own scanner boosts damage', () => {
  const stats = loadout();
  const [left, right, main] = stats.weapons;
  assert.equal(stats.droneCount,2);
  assert.deepEqual([left.damage,right.damage,stats.missile,stats.beam],[9.72,9,0,18.72+main.damage]);
  assert.ok(Math.abs(left.projectileSpeed-right.projectileSpeed*1.1)<1e-6);
  const battle = createCombatSimulation({stats});
  battle.setControls({moveX:1,moveY:-1});
  battle.step(10);
  for (const gun of stats.weapons) assert.equal(battle.manualFire(gun.id).ok,true);
  const {player,drones,bullets} = battle.frame();
  assert.ok(drones[0].x < player.x && drones[1].x > player.x);
  for (const drone of drones) {
    const shot = bullets.find(b => b.weaponId === drone.id);
    assert.equal(shot.type,'beam');
    assert.equal(shot.fromDrone,true);
    assert.equal(shot.x,drone.x);
    assert.equal(shot.y,drone.y+DRONE_MUZZLE_Y);
    assert.equal(shot.vx,0);
    assert.equal(drone.flash,1);
    assert.equal(resolveHit({shield:100,shieldReduction:5,antiAirReduction:99},shot).blocked,5);
  }
  const center = bullets.find(b => b.weaponId === main.id);
  assert.equal(center.x,player.x);
  assert.equal(center.y,player.y-29);
  assert.equal(center.fromDrone,undefined);
  assert.ok(Math.abs(player.energy - (stats.energy - 1.08 - main.energyCost)) < 1e-8);
});

test('manual, off and automatic wing modes share battery and preserve cooldown and in-flight fire', () => {
  const stats = loadout(), [left,right] = stats.weapons;
  const battle = createCombatSimulation({stats});
  const change = mode => {
    left.mode = mode;
    assert.equal(battle.updateLoadout(stats).ok,true);
  };
  assert.ok(battle.manualFire(left.id).ok);
  assert.equal(battle.manualFire(left.id).ok,false);
  change('off');
  const lone = battle.frame();
  assert.deepEqual(lone.drones.map(d=>d.id),[right.id]);
  assert.ok(lone.drones[0].x > lone.player.x);
  assert.equal(lone.bullets[0].weaponId,left.id);
  assert.equal(battle.manualFire(left.id).ok,false);
  change('auto');
  battle.step(17);
  assert.equal(battle.frame().bullets.length,1);
  battle.step();
  assert.equal(battle.snapshot().weaponStatus[0].ready,true);
  assert.equal(battle.snapshot().weaponStatus[0].shots,1,'automatic fire waits until a target enters its own flight lane');
  battle.setAutopilot(true);
  for(let i=0;i<600&&battle.snapshot().weaponStatus[0].shots<2;i++)battle.step();
  assert.deepEqual(battle.snapshot().weaponStatus.map(w=>w.shots),[2,0,0]);
  assert.ok(battle.manualFire(right.id).ok);
  const empty = createCombatSimulation({stats:{...stats,energy:.5,regen:0}});
  empty.step(30);
  assert.equal(empty.manualFire(right.id).ok,false);
  assert.equal(empty.frame().bullets.length,0);
});

test('wing movement and projectile positions replay identically and cannot be altered through a frame or snapshot', () => {
  const stats = loadout();
  stats.weapons[1].mode='auto';
  const run = () => createCombatSimulation({stats,encounter:{seed:814}});
  const a=run(), b=run();
  a.snapshot().drones[0].x = -100;
  a.frame().drones[1].y = -100;
  for (const controls of [{moveX:-1},{moveY:1},{moveX:1},{moveY:-1}]) {
    a.setControls(controls);
    b.setControls(controls);
    a.step(120);
    for(let i=0;i<120;i++) b.step();
    assert.deepEqual(a.frame().drones,b.frame().drones);
    assert.deepEqual(a.frame().bullets,b.frame().bullets);
  }
  const before = a.frame().drones;
  a.pause();
  assert.equal(a.step(50),0);
  assert.deepEqual(a.frame().drones,before);
});

test('crowded wings stay visible, separated and in stable columns at each corner', () => {
  for(const count of [1,2,5,20]) {
    const wing=createDroneWing();
    const bays=Array.from({length:count},(_,id)=>({id,family:'drone',mode:'auto'}));
    for(const x of [32,W-32]) for(const y of [55,H-45]) {
      const player={x,y};
      wing.sync(bays,player,0);
      for(let i=0;i<60;i++) wing.update(player,i/60);
      const drones=wing.snapshot();
      assert.equal(drones.length,count);
      for (const [index,d] of drones.entries()) {
        assert.ok(d.x>=14 && d.x<=W-14 && d.y>=16 && d.y<=H-16);
        assert.ok(Math.hypot(d.x-x,d.y-y)>40);
        for(const other of drones.slice(index+1)) assert.ok(Math.hypot(d.x-other.x,d.y-other.y)>23);
      }
    }
  }
});

const dronePair = [0,1].map(id=>({id,family:'drone',mode:'auto'}));

test('idle patrols take staggered arcs but stay in the forward gun lanes', () => {
  const player = {x:W/2,y:H*.75};
  const wing = createDroneWing(), escort = createDroneWing(1);
  wing.sync([],player,0);
  wing.update(player,0);
  for (const group of [wing,escort]) group.sync(dronePair,player,0);
  assert.notDeepEqual(wing.snapshot(),escort.snapshot());
  let minY = 0, maxY = 0, separation = 0;
  for (let tick=1;tick<=600;tick++) {
    wing.update(player,tick/60);
    const [left,right] = wing.snapshot();
    for (const d of [left,right]) {
      assert.ok(Math.abs(d.x-player.x-(d.id ? 58 : -58)) < 12);
      assert.ok(Math.abs(d.y-player.y) < 34);
      assert.ok(!d.deployed);
      assert.equal(wing.absorb({...d,r:4,damage:60},tick/60),false);
    }
    minY = Math.min(minY,left.y-player.y);
    maxY = Math.max(maxY,left.y-player.y);
    separation = Math.max(separation,Math.abs(left.y-right.y));
  }
  assert.ok(minY < -14 && maxY > 24 && separation > 30);
});

test('wingmen carry momentum through a reversal and bank back into formation', () => {
  const player = {x:340,y:740}, wing = createDroneWing();
  wing.sync(dronePair,player,0);
  function move(dx,tick) {
    player.x += dx;
    wing.update(player,tick/60);
  }
  for(let tick=1;tick<=24;tick++)move(4,tick);
  const before = wing.snapshot();
  move(-4,25);
  for(const d of wing.snapshot())assert.ok(d.x>before[d.id].x && d.bank>0);
  for(let tick=26;tick<=48;tick++)move(-4,tick);
  for(const d of wing.snapshot())assert.ok(d.bank<-.5);
  for(let tick=49;tick<=78;tick++)move(0,tick);
  for(const d of wing.snapshot())assert.ok(Math.abs(d.bank)<.2);
});

test('sweeping along either wall keeps the pilot visible without snapping the wing', () => {
  const player = {x:W/2,y:H-45}, wing = createDroneWing();
  wing.sync(dronePair,player,0);
  let previous = wing.snapshot();
  for (let tick=1;tick<=1200;tick++) {
    player.x=W/2+(W/2-32)*Math.sin(tick/78);
    player.y=545+490*Math.cos(tick/102);
    wing.update(player,tick/60);
    const now=wing.snapshot();
    for(const d of now){
      const last=previous[d.id];
      assert.ok(Math.hypot(player.x-d.x,player.y-d.y)>35);
      assert.ok(Math.hypot(d.x-last.x,d.y-last.y)<16);
      assert.ok(d.y>=16 && d.y<=H-16);
    }
    previous=now;
  }
});
