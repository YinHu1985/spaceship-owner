import test from 'node:test';
import assert from 'node:assert/strict';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { COMBAT_HEIGHT, COMBAT_STEP } from '../src/combat-world.js';
import { ARENA_DAMAGE_SCALE, ARENA_HIT_RADIUS } from '../src/arena-combat.js';
import { HULL_TYPES } from '../src/hull-types.js';
import { computeStats } from '../src/ship-stats.js';
import { createGame } from '../src/voyage.js';

const ticks=seconds=>Math.round(seconds / COMBAT_STEP);
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-7,actual+' ≉ '+expected);
const cannon={id:'gun',type:'cannon',attackType:'kinetic',mode:'auto',damage:12,interval:.25,energyCost:1};
const salvo={...cannon,id:'rack',type:'missile',attackType:'missile',interval:.32,projectileCount:5};
const drone={id:'bay',type:'drone',family:'drone',attackType:'beam',mode:'manual',damage:15,interval:.3,energyCost:.9};
const pulse={id:'emp',type:'emp',behavior:'emp',attackType:'beam',mode:'auto',damage:60,interval:.25,energyCost:0};
const stats=(hullType,extra)=>({hullType,maxHull:3000,energy:1000,speed:120,weapons:[],...extra});
function duel(type,extra={},rival={},options={}){
  return createCombatSimulation({
    stats:stats(type,extra),hull:3000,...options,
    arena:{ship:{name:'训练舰',hullType:rival.hullType},stats:stats(undefined,{speed:31,...rival})},
  });
}
function flight(type,extra={}){
  return createCombatSimulation({stats:stats(type,extra),hull:3000,encounter:{seed:42,danger:1}});
}
function alignWithRival(sim,steps){
  for(let i=0;i<steps;i++){
    sim.setControls({target:{x:sim.frame().enemies[0].x,y:COMBAT_HEIGHT-120}});
    sim.step();
  }
  sim.setControls({});
}

test('hull abilities are available without a binding and cannot be replaced or reset by a live refit',()=>{
  for(const [type,def] of Object.entries(HULL_TYPES)){
    const ship=createGame(42,undefined,{hullType:type}),initial=computeStats(ship);
    const sim=createCombatSimulation({stats:initial,hull:ship.hull,encounter:{seed:17}});
    const before=sim.snapshot().ability;
    assert.equal(before.name,def.abilityName,type);
    assert.equal(before.canUse,true,type);
    assert.ok(sim.activateAbility().ok,type);
    sim.step(4);
    sim.pause();
    const frozen=sim.snapshot();
    assert.equal(frozen.ability.canUse,false);
    assert.equal(sim.activateAbility().ok,false);
    assert.equal(sim.step(120),0);
    assert.deepEqual(sim.snapshot(),frozen);
    assert.equal(sim.updateLoadout({...initial,hullType:type==='phase'?'spinal':'phase'}).ok,false);
    assert.deepEqual(sim.snapshot(),frozen);
    const gun=ship.items.find(item=>item.id===initial.weapons[0].id);
    gun.mode='off';
    assert.ok(sim.updateLoadout(computeStats(ship)).ok);
    assert.ok(sim.updateLoadout(initial).ok);
    assert.deepEqual(sim.snapshot().ability,frozen.ability,type);
    sim.resume();
    if(type!=='interceptor')assert.equal(sim.activateAbility().ok,false,type);
    sim.destroy();
    assert.equal(sim.activateAbility().ok,false,type);
  }
});

test('spinal fire waits for charge, follows the hull and produces twenty distinct hits on an aligned rival',()=>{
  const sim=duel('spinal',{speed:300,energy:0});
  alignWithRival(sim,70);
  assert.ok(sim.activateAbility().ok);
  alignWithRival(sim,ticks(.45)-1);
  assert.equal(sim.snapshot().ability.charging,true);
  assert.equal(sim.snapshot().arena.hull,3000);
  alignWithRival(sim,1);
  assert.equal(sim.snapshot().ability.charging,false);
  near(sim.snapshot().arena.hull,3000-30*ARENA_DAMAGE_SCALE);
  alignWithRival(sim,ticks(3));
  const after=sim.snapshot();
  assert.equal(after.ability.active,false);
  assert.equal(after.ability.canUse,false);
  assert.equal(after.report.weapons[0].shots,1);
  assert.equal(after.report.weapons[0].hits,20);
  near(after.arena.hull,3000-20*30*ARENA_DAMAGE_SCALE);
  sim.step(ticks(45-3.45));
  assert.equal(sim.snapshot().ability.canUse,true);
});

test('a field assault reaches its advertised endpoint and its two charges recharge consecutively',()=>{
  const sim=flight('assault');
  sim.setControls({moveX:-1});
  assert.ok(sim.activateAbility().ok);
  const initial=sim.snapshot().ability;
  assert.equal(initial.charges,1);
  assert.ok(initial.dash.toX<initial.dash.x);
  initial.dash.toX=9999;
  const {toX,toY}=sim.frame().ability.dash;
  assert.notEqual(toX,9999);
  sim.step(ticks(.35));
  assert.deepEqual(sim.snapshot().player,{x:toX,y:toY});
  sim.setControls({});
  assert.ok(sim.activateAbility().ok);
  sim.step(ticks(.35));
  assert.equal(sim.snapshot().ability.charges,0);
  assert.equal(sim.activateAbility().ok,false);
  sim.step(ticks(8-.7));
  assert.equal(sim.snapshot().ability.charges,1);
  sim.step(ticks(8));
  assert.equal(sim.snapshot().ability.charges,2);
});

test('arena assault crosses the midline, scales with fitted armor and thrust, hits once and returns',()=>{
  function strike(armor,speed){
    const sim=duel('assault',{armor,speed});
    alignWithRival(sim,70);
    const start=sim.snapshot().player;
    assert.ok(sim.activateAbility().ok);
    sim.step(ticks(.35));
    assert.ok(sim.snapshot().player.y<COMBAT_HEIGHT/2);
    sim.step(ticks(.35));
    const snap=sim.snapshot();
    assert.deepEqual(snap.player,start);
    assert.equal(snap.report.weapons[0].hits,1);
    near(snap.report.weapons[0].damage,3000-snap.arena.hull);
    return snap.report.weapons[0].damage;
  }
  const base=strike(0,200);
  assert.ok(strike(45,200)>base);
  assert.ok(strike(0,300)>base);
});

test('interceptor shrinks the real hit circle in both modes and precision flight trades speed for control',()=>{
  const sim=flight('interceptor'),normal=flight('spinal');
  near(sim.frame().player.hitRadius,normal.frame().player.hitRadius*.7);
  near(duel('interceptor').frame().player.hitRadius,ARENA_HIT_RADIUS*.7);
  const start=sim.snapshot().player.x;
  sim.setControls({moveX:1});sim.step(24);
  const fast=sim.snapshot().player.x;
  near(fast-start,120*.4*1.25);
  assert.ok(sim.activateAbility().ok);
  assert.ok(sim.snapshot().ability.precision);
  sim.step(24);
  const slow=sim.snapshot().player.x;
  assert.ok(slow>fast&&slow-fast<fast-start);
  assert.ok(sim.activateAbility().ok);
  sim.step(24);
  near(sim.snapshot().player.x-slow,fast-start);
});

test('guardian panels intercept a shot, remain broken across loadout refreshes and recover individually',()=>{
  const own=stats('guardian',{speed:20000});
  const sim=duel('guardian',own,{weapons:[{...cannon,interval:100,damage:120}]});
  sim.setControls({target:{x:sim.frame().enemies[0].x,y:COMBAT_HEIGHT-120}});
  assert.ok(sim.activateAbility().ok);
  for(let i=0;i<90&&!sim.snapshot().intercepted;i++)sim.step();
  const after=sim.snapshot();
  assert.equal(after.intercepted,1);
  assert.equal(after.incomingHits,0);
  assert.equal(after.hull,own.maxHull);
  assert.ok(after.ability.panels.every(p=>p.y<after.player.y));
  const broken=after.ability.panels.find(p=>p.hp===0);
  assert.ok(broken);
  const side=broken.side;
  broken.hp=999;
  sim.frame().ability.panels[side].hp=999;
  assert.equal(sim.snapshot().ability.panels[side].hp,0);
  assert.ok(sim.updateLoadout({...own,shield:80}).ok);
  assert.equal(sim.snapshot().ability.panels[side].hp,0);
  assert.ok(sim.updateLoadout(own).ok);
  sim.step(ticks(5)-1);
  assert.equal(sim.snapshot().ability.panels[side].hp,0);
  sim.step();
  assert.ok(sim.snapshot().ability.panels.every(p=>p.hp===p.max));
});

test('carrier sorties use real moving drone muzzles, and destroyed bays stay unavailable through toggles',()=>{
  const own=stats('carrier',{weapons:[drone]});
  const sim=duel('carrier',own,{weapons:[{...cannon,damage:36,interval:1.2}]});
  assert.equal(sim.snapshot().drones.length,2);
  assert.ok(sim.activateAbility().ok);
  sim.step(50);
  const fighter=sim.snapshot().drones.find(d=>d.id===drone.id);
  assert.ok(fighter.deployed&&fighter.y<sim.snapshot().player.y-100);
  assert.ok(sim.manualFire(drone.id).ok);
  const shot=sim.frame().bullets.find(b=>b.weaponId===drone.id);
  assert.ok(shot.fromDrone);
  near(shot.x,fighter.x);
  assert.ok(shot.y<fighter.y);
  for(let i=0;i<90&&!sim.snapshot().intercepted;i++)sim.step();
  const after=sim.snapshot();
  assert.ok(after.intercepted);
  assert.ok(!after.drones.some(d=>d.id===drone.id));
  assert.match(sim.manualFire(drone.id).message,/重建/);
  assert.ok(sim.updateLoadout({...own,weapons:[{...drone,mode:'off'}]}).ok);
  assert.ok(sim.updateLoadout(own).ok);
  assert.match(sim.manualFire(drone.id).message,/重建/);
  sim.step(ticks(4)-1);
  assert.equal(sim.manualFire(drone.id).ok,false);
  sim.step();
  assert.ok(sim.manualFire(drone.id).ok);
  sim.step(ticks(2));
  assert.equal(sim.snapshot().ability.active,false);
  assert.ok(sim.snapshot().drones.every(d=>!d.deployed));
});

test('energy-starved guns cannot stall the carrier’s independently powered fighter',()=>{
  function scoutShots(regen){
    const sim=duel('carrier',{energy:1,regen,weapons:[{...cannon,interval:.1}]});
    sim.step(340);
    assert.equal(sim.snapshot().energy<1,true);
    const scout=sim.snapshot().report.weapons.find(w=>w.id==='hull-carrier');
    assert.equal(scout.energySpent,0);
    return scout.shots;
  }
  const normal=scoutShots(0);
  assert.ok(normal>5);
  assert.equal(scoutShots(.1),normal);
});

test('arsenal stores two shots per regular gun, spends energy and leaves its main cooldown intact',()=>{
  const gun={...cannon,mode:'manual',interval:5};
  const own=stats('arsenal',{weapons:[gun,drone,{...pulse,mode:'manual'}]});
  const sim=duel('arsenal',own);
  assert.equal(sim.snapshot().ability.reserve,1);
  sim.step(ticks(2));
  assert.equal(sim.snapshot().ability.reserve,2);
  assert.ok(sim.manualFire(gun.id).ok);
  assert.ok(sim.activateAbility().ok);
  sim.step(7);
  assert.ok(sim.updateLoadout({...own,weapons:[]}).ok);
  assert.ok(sim.updateLoadout(own).ok);
  const snap=sim.snapshot();
  assert.equal(snap.ability.reserve,0);
  assert.deepEqual(snap.shotsFired.map(w=>w.shots),[3,0,0]);
  near(snap.weaponStatus[0].cooldownRemaining,5-7*COMBAT_STEP);
  near(snap.energy,own.energy-3*gun.energyCost);
  assert.equal(duel('arsenal',{weapons:[drone,pulse]}).activateAbility().ok,false);
  assert.equal(duel('arsenal',{energy:0,weapons:[gun]}).activateAbility().ok,false);
});

test('phase flight avoids incoming pulses but blocks both automatic and manual fire until it ends',()=>{
  const manual={...cannon,id:'manual',mode:'manual'};
  const sim=duel('phase',{weapons:[cannon,manual]},{weapons:[pulse]});
  assert.ok(sim.activateAbility().ok);
  sim.step(ticks(1.5)-1);
  assert.match(sim.manualFire(manual.id).message,/相位/);
  assert.equal(sim.snapshot().hull,3000);
  assert.equal(sim.snapshot().report.totals.shots,0);
  assert.ok(sim.snapshot().arena.shotsFired[0].shots>0);
  sim.step(2);
  assert.ok(sim.manualFire(manual.id).ok);
  assert.equal(sim.snapshot().report.totals.shots,2);
  near(sim.snapshot().hull,3000-pulse.damage*ARENA_DAMAGE_SCALE);
});

test('reactor overdrive boosts supply and cadence, followed by a real recovery period',()=>{
  const drain={...cannon,mode:'manual',interval:2,energyCost:1000};
  const sim=duel('energy',{weapons:[drain],regen:6});
  assert.ok(sim.activateAbility().ok);
  assert.ok(sim.manualFire(drain.id).ok);
  near(sim.snapshot().weaponStatus[0].cooldownRemaining,1.4);
  sim.step(ticks(5));
  near(sim.snapshot().energy,60);
  sim.step(ticks(1));
  assert.equal(sim.snapshot().ability.exhausted,true);
  const before=sim.snapshot().energy;
  sim.step(ticks(3));
  near(sim.snapshot().energy-before,9);
  sim.step(ticks(1));
  assert.equal(sim.snapshot().ability.exhausted,false);
  const restored=sim.snapshot().energy;
  sim.step(ticks(1));
  near(sim.snapshot().energy-restored,6);
});

// Precision flight is for threading dense unguided fire. A guided salvo
// instead calls for full lateral speed, on either side of an arena duel.
const abilityThreat=type=>type==='interceptor'?{...cannon,projectileCount:5,interval:.2}:salvo;

test('the interceptor keeps full speed against a guided barrage on either side of the arena',()=>{
  const pilot={hullType:'interceptor',speed:180,aiLevel:3,weapons:[cannon]};
  const attacker={weapons:[salvo]};
  for(const rival of [false,true]){
    const sim=rival?duel(undefined,attacker,pilot):duel('interceptor',pilot,attacker,{autopilot:true});
    let approached=false;
    for(let tick=0;tick<240;tick++){
      sim.step();
      const frame=sim.frame(),ship=rival?frame.enemies[0]:frame.player;
      if(!frame.bullets.some(b=>b.type==='missile'&&b.friendly===rival&&Math.hypot(b.x-ship.x,b.y-ship.y)<125))continue;
      approached=true;
      assert.equal((rival?frame.arena:frame).ability.precision,false);
    }
    assert.ok(approached);
  }
});

test('all eight autopilots use their own ability under fire and replay identically across speed and batching',()=>{
  for(const type of Object.keys(HULL_TYPES)){
    const run=speed=>{
      const sim=duel(type,{speed:180,weapons:[cannon],aiLevel:3},{weapons:[abilityThreat(type)]},{autopilot:true,simulationSpeed:speed});
      let activated=false;
      for(let tick=0;tick<240;tick+=speed){
        sim.step(speed);
        activated ||= sim.snapshot().ability.active;
      }
      assert.ok(activated,type);
      return {...sim.snapshot(),speedMultiplier:1};
    };
    assert.deepEqual(run(1),run(4),type);
  }
});

test('arena rivals use the same eight controllers and expose detached mirrored state',()=>{
  for(const [type,def] of Object.entries(HULL_TYPES)){
    const sim=duel(undefined,{weapons:[abilityThreat(type)]},{hullType:type,speed:180,weapons:[cannon],aiLevel:3});
    for(let i=0;i<240&&!sim.snapshot().arena.ability.active;i++)sim.step();
    const remote=sim.snapshot().arena.ability;
    assert.equal(remote.name,def.abilityName);
    assert.ok(remote.active,type);
    const frame=sim.frame();
    assert.equal(frame.enemies[0].hullType,type);
    assert.equal(frame.arena.ability.type,type);
    frame.arena.ability.charges=-1;
    if(frame.arena.ability.dash)frame.arena.ability.dash.toY=-1;
    for(const panel of frame.arena.ability.panels)panel.hp=-1;
    assert.deepEqual(sim.frame().arena.ability,remote,type);
  }
});
