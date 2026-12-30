import test from 'node:test';
import assert from 'node:assert/strict';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { createHullController } from '../src/combat-hulls.js';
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
    assert.equal(sim.activateAbility().ok,type==='phase',type);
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

test('field assault returns to its starting point and recharges both charges consecutively',()=>{
  const sim=flight('assault');
  const start=sim.snapshot().player;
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
  assert.equal(toX,start.x-340);
  assert.equal(sim.snapshot().ability.returning,true);
  assert.equal(sim.activateAbility().ok,false);
  sim.setControls({});
  sim.step(ticks(.35));
  assert.deepEqual(sim.snapshot().player,start);
  assert.equal(sim.snapshot().ability.dashing,false);
  assert.ok(sim.activateAbility().ok);
  sim.step(ticks(.7));
  assert.deepEqual(sim.snapshot().player,start);
  assert.equal(sim.snapshot().ability.charges,0);
  assert.equal(sim.activateAbility().ok,false);
  sim.step(ticks(8-1.4));
  assert.equal(sim.snapshot().ability.charges,1);
  sim.step(ticks(8));
  assert.equal(sim.snapshot().ability.charges,2);
});

test('a dash intercepts projectiles, permits gunfire and prevents damage through the last return step',()=>{
  // Activate just after the first enemy pulse so the next one lands exactly
  // as the ship returns to its start point.
  const sim=duel('assault',{speed:20000,weapons:[cannon]},{weapons:[cannon,{...pulse,interval:.7}]});
  alignWithRival(sim,1);
  const before=sim.snapshot();
  assert.ok(before.hull<3000);
  assert.ok(sim.activateAbility().ok);
  sim.step(ticks(.7));
  const after=sim.snapshot();
  assert.deepEqual(after.player,before.player);
  assert.equal(after.hull,before.hull);
  assert.ok(after.intercepted>0);
  assert.ok(after.shotsFired[0].shots>before.shotsFired[0].shots);
  assert.equal(after.arena.shotsFired[1].shots,2);
  sim.step(ticks(.7));
  assert.ok(sim.snapshot().hull<after.hull);
});

test('fast projectiles crossing between dash samples are intercepted on both legs',()=>{
  const player={x:322,y:960};
  const ability=createHullController(stats('assault'),player,true,ARENA_DAMAGE_SCALE,'',()=>true);
  ability.activate({direction:{x:0,y:-1},weapons:[],sound(){},telemetry:{recordVolley(){}}});
  for(let tick=1;tick<=ticks(.7);tick++){
    const y=player.y;
    ability.update(tick,[]);
    ability.moveDash();
    // The projectile swaps ends with the hull; both endpoints miss it.
    assert.ok(Math.abs(player.y-y)>ARENA_HIT_RADIUS+2);
    assert.ok(ability.absorb({x:player.x,y,r:2},{...player}));
    const offset=player.x+ARENA_HIT_RADIUS+3;
    assert.equal(ability.absorb({x:offset,y,r:2},{x:offset,y:player.y}),false);
  }
  ability.update(ticks(.7)+1,[]);
  assert.equal(ability.absorb({...player,r:2}),false);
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

test('bullet time slows the encounter clock, never the interceptor or its guns',()=>{
  const sim=flight('interceptor',{weapons:[cannon]}),normal=flight('spinal',{weapons:[cannon]});
  near(sim.frame().player.hitRadius,normal.frame().player.hitRadius*.7);
  near(duel('interceptor').frame().player.hitRadius,ARENA_HIT_RADIUS*.7);
  const start=sim.snapshot().player.x;
  assert.ok(sim.activateAbility().ok);
  assert.equal(sim.activateAbility().ok,false);
  sim.setControls({moveX:1});sim.step(60);normal.step(60);
  near(sim.snapshot().player.x-start,120*1.25);
  near(sim.frame().worldElapsed,.3);
  assert.equal(sim.snapshot().enemyActivity.spawned,0);
  assert.ok(normal.snapshot().enemyActivity.spawned>0);
  assert.equal(sim.snapshot().shotsFired[0].shots,normal.snapshot().shotsFired[0].shots);
  sim.step(120);
  assert.equal(sim.snapshot().ability.active,false);
  near(sim.frame().worldElapsed,.9);
  near(sim.snapshot().ability.cooldownRemaining,15);
  sim.step(60);
  near(sim.frame().worldElapsed,1.9);
});

test('arena bullet time slows incoming rounds and cooldowns while both pilots can steer',()=>{
  const sim=duel('interceptor',{weapons:[cannon]},{weapons:[cannon]});
  sim.step(3);
  const before=sim.frame();
  assert.ok(sim.activateAbility().ok);
  sim.setControls({moveX:-1});
  sim.step(30);
  const after=sim.frame();
  for(const friendly of [false,true]){
    const shot=f=>f.bullets.find(b=>b.friendly===friendly);
    near(shot(after).y-shot(before).y,shot(before).vy*.5*(friendly?1:.3));
  }
  assert.notEqual(after.enemies[0].x,before.enemies[0].x);
  near(before.player.x-after.player.x,120*.5*1.25);
  assert.equal(sim.snapshot().arena.shotsFired[0].shots,1);
  assert.equal(sim.snapshot().shotsFired[0].shots,3);
});

test('fleet bullet time uses the strongest slowdown but each interceptor buffs only its own weapons',()=>{
  const ship=abilityLevel=>stats('interceptor',{abilityLevel,weapons:[{...cannon,interval:2}]});
  const sim=createCombatSimulation({stats:ship(2),hull:3000,encounter:{seed:42},
    escorts:[{ship:{id:'escort',hullType:'interceptor'},hull:3000,stats:ship(5)}]});
  sim.setEscortAbilityMode(0,'manual');
  assert.ok(sim.activateAbility().ok);
  sim.step(100);
  near(sim.frame().worldElapsed,28*COMBAT_STEP);
  assert.ok(sim.activateEscortAbility(0).ok);
  sim.step(60);
  near(sim.frame().worldElapsed,(28+15)*COMBAT_STEP);
  const shots=sim.frame().bullets;
  near(shots.find(b=>b.weaponId==='gun').damage,cannon.damage*1.08);
  near(shots.find(b=>b.weaponId==='escort/gun').damage,cannon.damage*1.2);
  assert.equal(sim.updateLoadout(ship(5)).ok,false);
  assert.equal(sim.snapshot().ability.level,2);
  sim.step(20);
  assert.equal(sim.snapshot().ability.active,false);
  assert.ok(sim.snapshot().escorts[0].ability.active);
  near(sim.frame().worldElapsed,(28+20)*COMBAT_STEP);
});

test('trained arena bullet time scales incoming flight and snapshots damage at launch',()=>{
  const sim=duel('interceptor',{abilityLevel:5,weapons:[cannon]},{weapons:[cannon]});
  sim.step(3);
  const incoming=()=>sim.frame().bullets.find(b=>!b.friendly);
  const before=incoming();
  assert.ok(sim.activateAbility().ok);
  sim.step(30);
  near(incoming().y-before.y,before.vy*.5*.25);
  const shots=sim.frame().bullets.filter(b=>b.friendly);
  assert.deepEqual(shots.map(b=>b.damage),[cannon.damage,cannon.damage*1.2,cannon.damage*1.2]);
  assert.equal(sim.snapshot().arena.shotsFired[0].shots,1);
  sim.step(ticks(3.5)-30);
  assert.equal(sim.snapshot().ability.active,false);
  sim.step(15);
  assert.equal(sim.frame().bullets.filter(b=>b.friendly).at(-1).damage,cannon.damage);
});

test('a near miss shaves a second once per projectile, excluding direct hits and distant shots',()=>{
  const player={x:320,y:500};
  for(const arena of [false,true]){
    const ability=createHullController(stats('interceptor'),player,arena,1,'',()=>true);
    ability.activate({weapons:[],sound(){}});
    ability.update(60,[]);
    const cy=arena?COMBAT_HEIGHT-player.y:player.y;
    const shot={x:350,y:cy+3,r:4};
    function pass(b){ability.graze(b,{x:b.x,y:cy-3},arena);}
    pass(shot);pass(shot);pass({...shot,x:330});pass({...shot,x:380});
    assert.equal(ability.status([]).grazes,1);
    near(ability.status([]).cooldownRemaining,16);
    assert.ok(ability.status([]).grazeFlash>0);
    ability.update(ticks(17),[]);
    assert.ok(ability.status([]).canUse);
  }
});

test('guardian panels intercept a shot, remain broken across loadout refreshes and recover individually',()=>{
  const own=stats('guardian',{speed:20000});
  const sim=duel('guardian',own,{weapons:[{...cannon,interval:100,damage:120}]});
  // Place the approaching shot on the orbit of the left panel.
  sim.setControls({target:{x:sim.frame().enemies[0].x+30,y:COMBAT_HEIGHT-120}});
  for(let i=0;i<90&&!sim.snapshot().intercepted;i++)sim.step();
  const after=sim.snapshot();
  assert.equal(after.intercepted,1);
  assert.equal(after.incomingHits,0);
  assert.equal(after.hull,own.maxHull);
  assert.ok(after.ability.panels.some(p=>p.y<after.player.y));
  assert.ok(after.ability.panels.some(p=>p.y>after.player.y));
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

test('guardian invulnerability allows maneuvering and firing for four seconds without moving its panels forward',()=>{
  const sim=duel('guardian',{weapons:[cannon]},{weapons:[pulse]});
  const start=sim.snapshot().player;
  assert.ok(sim.activateAbility().ok);
  sim.setControls({moveY:-1});
  sim.step(ticks(4)-1);
  const active=sim.snapshot();
  assert.ok(active.player.y<start.y);
  assert.ok(active.shotsFired[0].shots>1);
  assert.ok(active.arena.shotsFired[0].shots>1);
  assert.equal(active.hull,3000);
  assert.ok(active.ability.panels.some(p=>p.y>active.player.y));
  sim.step();
  assert.equal(sim.snapshot().ability.active,false);
  near(sim.snapshot().ability.cooldownRemaining,16);
  sim.step();
  near(sim.snapshot().hull,3000-pulse.damage*ARENA_DAMAGE_SCALE);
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

test('only stored rounds use trained firepower and discounted energy, including delayed missiles',()=>{
  for(const weapon of [cannon,salvo]){
    const gun={...weapon,mode:'manual',interval:20,energyCost:4};
    for(const level of [2,3,5]){
      const cost=level<3?4:3;
      const sim=duel('arsenal',{abilityLevel:level,weapons:[gun],energy:4+cost});
      assert.ok(sim.manualFire(gun.id).ok);
      const initial=sim.snapshot();
      assert.equal(initial.energy,cost);
      assert.ok(initial.ability.canUse);
      assert.ok(sim.activateAbility().ok);
      sim.step(60);
      const after=sim.snapshot(), pellets=weapon.projectileCount||1;
      assert.equal(after.energy,0);
      assert.equal(after.report.weapons[0].energySpent,4+cost);
      assert.equal(after.ability.reserve,level===5?1:0);
      near(after.weaponStatus[0].cooldownRemaining,19);
      const shots=sim.frame().bullets.filter(b=>b.weaponId===gun.id);
      assert.equal(shots.length,2*pellets);
      shots.forEach((b,i)=>near(b.damage,gun.damage*(i<pellets?1:1+.05*level)));
    }
    assert.equal(duel('arsenal',{abilityLevel:5,weapons:[gun],energy:2.99}).activateAbility().ok,false);
  }
});

test('a full arsenal fires the rounds present at activation and saves fresh reloads for the next salvo',()=>{
  const gun={...cannon,mode:'manual',energyCost:4};
  for(const startFull of [false,true]){
    const sim=duel('arsenal',{abilityLevel:5,weapons:[gun]});
    if(startFull)sim.step(ticks(1.25));
    const rounds=startFull?3:2;
    assert.equal(sim.snapshot().ability.reserve,rounds);
    assert.ok(sim.activateAbility().ok);
    sim.step(ticks(1.5));
    const snap=sim.snapshot();
    assert.equal(snap.ability.active,false);
    assert.equal(snap.ability.reserve,1);
    assert.equal(snap.report.weapons[0].shots,rounds);
    assert.equal(snap.report.weapons[0].energySpent,rounds*3);
    assert.ok(sim.manualFire(gun.id).ok);
    assert.equal(sim.snapshot().energy,1000-rounds*3-4);
    assert.equal(sim.frame().bullets.at(-1).damage,gun.damage);
  }
});

test('two stationary projections fire independently, take no energy and recharge sequentially',()=>{
  const manual={...cannon,id:'manual',mode:'manual'};
  const sim=duel('phase',{weapons:[cannon,manual,drone,{...pulse,mode:'off'}]},{weapons:[{...pulse,interval:100}]});
  const start=sim.snapshot().player;
  assert.ok(sim.activateAbility().ok);
  sim.setControls({moveX:1});
  sim.step(30);
  assert.ok(sim.activateAbility().ok);
  assert.equal(sim.activateAbility().ok,false);
  assert.ok(sim.manualFire(manual.id).ok);
  sim.step();
  const snap=sim.snapshot(),[first,second]=snap.ability.projections;
  near(first.x,start.x);near(second.x,start.x+60);
  first.x=999;near(sim.frame().ability.projections[0].x,start.x);
  assert.equal(snap.ability.charges,0);
  assert.ok(snap.hull<3000,'the pilot is still vulnerable');
  near(snap.energy,1000-snap.shotsFired[0].shots-1);
  const echoes=snap.report.weapons.filter(w=>w.id.endsWith('/phase'));
  assert.equal(echoes.length,2);
  assert.ok(echoes.every(w=>w.energySpent===0&&w.shots===4));
  assert.ok(sim.frame().bullets.some(b=>b.weaponId==='gun/phase'&&b.damage===6));
  sim.step(ticks(4)-31);
  assert.equal(sim.snapshot().ability.projections.length,1);
  sim.step(ticks(.5));
  assert.equal(sim.snapshot().ability.projections.length,0);
  sim.step(ticks(12-4.5));
  assert.equal(sim.snapshot().ability.charges,1);
  sim.step(ticks(12));
  assert.equal(sim.snapshot().ability.charges,2);
});

test('a new phase copy draws an in-flight missile without becoming a damage target',()=>{
  const missile={...salvo,projectileCount:1,interval:60};
  const sim=duel('phase',{weapons:[{...missile,mode:'manual'}]},{weapons:[missile]});
  sim.step(15);
  const incoming=()=>sim.frame().bullets.find(b=>!b.friendly&&b.type==='missile');
  assert.equal(incoming().targetId,1);
  sim.activateAbility();
  sim.setControls({moveX:-1});
  sim.step(10);
  const {ability,bullets,enemies}=sim.frame();
  assert.equal(enemies.length,1);
  assert.equal(incoming().targetId,ability.projections[0].id);
  assert.ok(bullets.some(b=>b.friendly&&b.type==='missile'&&b.damage===salvo.damage/2));
  near(sim.snapshot().energy,1000);
  sim.step(180);
  assert.equal(sim.snapshot().incomingHits,0);
});

test('a projectile can pass through a projection and hit the real ship behind it',()=>{
  const sim=duel('phase',{speed:20000},{weapons:[{...cannon,interval:100,projectileSpeed:400}]});
  const x=sim.frame().enemies[0].x;
  sim.setControls({target:{x,y:600}});sim.step(2);
  assert.ok(sim.activateAbility().ok);
  sim.setControls({target:{x,y:900}});
  sim.step(80);
  assert.ok(sim.frame().bullets.some(b=>!b.friendly&&b.y>600));
  assert.equal(sim.snapshot().incomingHits,0);
  sim.step(40);
  assert.equal(sim.snapshot().incomingHits,1);
});

test('a field projection draws the charging boss cannon but cannot redirect a locked beam',()=>{
  const sim=createCombatSimulation({stats:stats('phase',{speed:300}),hull:3000,
    encounter:{seed:42,difficulty:10,danger:5,finalBoss:true}});
  sim.step(ticks(11.2));
  assert.equal(sim.snapshot().boss.attackPhase,'charging');
  const start=sim.snapshot().player;
  sim.activateAbility();sim.setControls({moveX:1});sim.step(45);
  sim.setControls({});
  near(sim.snapshot().hazards[0].x,start.x);
  assert.ok(sim.snapshot().player.x>start.x+200);
  for(let i=0;i<180&&sim.snapshot().boss.attackPhase==='charging';i++)sim.step();
  assert.equal(sim.snapshot().boss.attackPhase,'locked');
  assert.ok(sim.activateAbility().ok);
  sim.step(10);
  near(sim.snapshot().hazards[0].x,start.x);
});

test('a targeted pulse locks the projection while its blast checks only real hulls',()=>{
  const blast={...pulse,model:'emp_blast',range:1200,chargeTime:.8,radius:30,interval:20};
  const sim=duel('phase',{speed:300},{weapons:[blast]});
  const start=sim.snapshot().player;
  sim.activateAbility();
  sim.setControls({moveX:1});sim.step(3);
  const lock=sim.frame().arena.fields.find(f=>f.kind==='lock');
  near(lock.x,start.x);near(lock.y,start.y);
  sim.step(55);
  assert.equal(sim.snapshot().incomingHits,0);
});

test('energy hull boosts reactor output with adjacency and leaves auxiliary power unchanged',()=>{
  const items=[
    {id:'core',type:'reactor',x:0,y:0},
    {id:'cell',type:'capacitor',x:0,y:2},
    {id:'engine',type:'thruster_ion',x:3,y:1},
  ];
  const supply=hullType=>computeStats({ship:{hullType,upgrades:{}},items}).regen;
  near(supply('energy'),4*1.25*1.25+.45);
  near(supply('spinal'),4*1.25+.45);
  items[0].mode='off';
  near(supply('energy'),.45);
});

test('reactor overdrive boosts supply and cadence, then immediately returns to normal',()=>{
  const drain={...cannon,mode:'manual',interval:2,energyCost:1000};
  const sim=duel('energy',{weapons:[drain],regen:6});
  assert.ok(sim.activateAbility().ok);
  assert.ok(sim.manualFire(drain.id).ok);
  near(sim.snapshot().weaponStatus[0].cooldownRemaining,1.2);
  sim.step(ticks(5));
  near(sim.snapshot().energy,60);
  sim.step(ticks(1));
  assert.equal(sim.snapshot().ability.active,false);
  near(sim.snapshot().ability.cooldownRemaining,14);
  const before=sim.snapshot().energy;
  sim.step(ticks(3));
  near(sim.snapshot().energy-before,18);
});

test('overdrive shortens drone and missile cycles alongside guns but leaves pulse cooldowns alone',()=>{
  const sim=duel('energy',{weapons:[drone,salvo,cannon,pulse].map(w=>({...w,mode:'manual',interval:2}))});
  assert.ok(sim.activateAbility().ok);
  for(const w of [drone,salvo,cannon,pulse])assert.ok(sim.manualFire(w.id).ok);
  const status=sim.snapshot().weaponStatus;
  near(status[0].cooldownRemaining,1.2);
  near(status[1].cooldownRemaining,1.2);
  near(status[2].cooldownRemaining,1.2);
  near(status[3].cooldownRemaining,2);
});

const abilityThreat=type=>type==='interceptor'?{...cannon,projectileCount:5,interval:.2}:salvo;

test('the interceptor AI uses bullet time on guided salvos on either side of the arena',()=>{
  const pilot={hullType:'interceptor',speed:180,aiLevel:3,weapons:[cannon]};
  const attacker={weapons:[salvo]};
  for(const rival of [false,true]){
    const sim=rival?duel(undefined,attacker,pilot):duel('interceptor',pilot,attacker,{autopilot:true});
    let activated=false;
    for(let tick=0;tick<360&&!activated;tick++){
      sim.step();
      const frame=sim.frame();
      activated=(rival?frame.arena:frame).ability.active;
    }
    assert.ok(activated);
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
