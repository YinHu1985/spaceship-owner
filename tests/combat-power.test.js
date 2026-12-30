import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, computeStats, createArenaRival } from '../src/domain.js';
import { HULL_TYPES } from '../src/hull-types.js';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { createCombatPower, flightSpeedFor } from '../src/combat-power.js';
import { createCombatTelemetry } from '../src/combat-telemetry.js';
import { BASE_DRIVE } from '../src/ship-stats.js';
import { COMBAT_WIDTH } from '../src/combat-world.js';

const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,`${actual} ≠ ${expected}`);
const starter=computeStats(createGame(42));
function flight(overrides){
  const stats={...starter,weapons:[],regen:0,...overrides};
  return createCombatSimulation({stats,hull:stats.maxHull,encounter:{seed:42,supplyRun:false}});
}

test('idle systems maintain the shield, while powered travel charges only the distance actually flown',()=>{
  const sim=flight();
  sim.step(60);
  const idle=sim.snapshot();
  close(idle.energy,starter.energy-.14);
  close(idle.report.totals.shieldUpkeepEnergyUsed,.14);
  assert.equal(idle.report.totals.driveEnergyUsed,0);
  assert.equal(idle.report.totals.shieldRechargeEnergyUsed,0);
  sim.setControls({moveX:1});
  sim.step(60);
  const moving=sim.snapshot(),speed=flightSpeedFor(starter.speed);
  close(moving.player.x-idle.player.x,speed);
  close(moving.energy,idle.energy-.14-.36);
  sim.step(60);
  const pinned=sim.snapshot();
  close(pinned.player.x,COMBAT_WIDTH-32);
  close(pinned.report.totals.driveEnergyUsed,(pinned.player.x-idle.player.x)/speed*.36);
  sim.step(12);
  close(sim.snapshot().report.totals.driveEnergyUsed,pinned.report.totals.driveEnergyUsed);
  sim.destroy();
});

test('an empty battery still permits steering, AI, scanner and passive bonuses, but cannot run a gun',()=>{
  const state=createGame(42);
  const battery=state.items.find(i=>i.type==='battery');
  battery.type='scanner';
  const stats=computeStats(state);
  assert.equal(stats.energy,0);
  assert.ok(stats.scanner>0&&stats.aiLevel===2&&stats.aiDamageBonus>0);
  const sim=flight(stats);
  const before=sim.snapshot();
  sim.setControls({moveX:1});sim.step(60);
  const current=sim.snapshot();
  close(current.player.x-before.player.x,flightSpeedFor(BASE_DRIVE));
  assert.equal(current.shield,before.maxShield);
  assert.equal(current.liveStats.shieldReduction,starter.shieldReduction);
  assert.equal(current.report.totals.driveEnergyUsed,0);
  assert.equal(current.report.totals.shieldUpkeepEnergyUsed,0);
  assert.equal(sim.setAutopilot(true),true);
  sim.step(300);
  const hud=sim.snapshot();
  assert.equal(hud.aiLevel,2);
  assert.equal(hud.liveStats.scanner,stats.scanner);
  assert.equal(hud.liveStats.aiDamageBonus,stats.aiDamageBonus);
  assert.equal(hud.report.totals.shots,0);
  assert.ok(hud.report.totals.energyStarvedSeconds>0);
  sim.destroy();
});

test('field shields recharge during hits, paying only for restored points with partial or exhausted charge',()=>{
  const player={energy:2,shield:83,shieldRegen:0,shieldDelayCut:0,hitAt:0};
  const telemetry=createCombatTelemetry();
  const power=createCombatPower(player,telemetry);
  power.equip(starter);
  power.shields(1,0);
  close(player.shield,84);
  close(player.energy,2-.14-.12);
  power.shields(1,1);
  close(player.energy,2-2*.14-.12);
  player.shield=10;
  player.energy=.14+.12*.5;
  player.hitAt=2;
  power.shields(1,2);
  close(player.shield,10.5);
  close(player.energy,0);
  power.shields(1,3);
  close(player.shield,10.5);
  close(telemetry.snapshot().totals.shieldUpkeepEnergyUsed,.14*3);
  close(telemetry.snapshot().totals.shieldRechargeEnergyUsed,.12*1.5);
});

test('quick recharge boosts continuous field regeneration and only shortens the arena delay',()=>{
  const stats={...starter,shield:80,shieldRegen:2,shieldDelayCut:1.2};
  for(const dueling of [false,true]){
    const player={energy:10,shield:0,hitAt:0};
    const power=createCombatPower(player,createCombatTelemetry(),dueling);
    power.equip(stats);
    power.setPriority('defense');
    close(power.weaponEnergy(),10-.14-(dueling?2:7.2)*.12);
    for(let tick=1;tick<=60;tick++){
      player.hitAt=tick/60;
      power.shields(1/60,tick/60);
    }
    close(player.shield,dueling?0:7.2);
    power.shields(.1,3.3);
    close(player.shield,dueling?0:7.92);
    power.shields(.1,3.5);
    close(player.shield,dueling ? .2 : 8.64);
    close(player.energy,10-.14*1.2-.12*player.shield);
  }
});

test('changing equipment updates live shield costs without creating energy or granting a free refill',()=>{
  const sim=flight({shield:starter.shield-1});
  const stats={...starter,weapons:[],regen:0};
  assert.equal(sim.updateLoadout({...stats,shieldEnergyPerPoint:-1}).ok,false);
  assert.equal(sim.updateLoadout(stats).ok,true);
  sim.step(60);
  const hud=sim.snapshot();
  close(hud.shield,starter.shield);
  close(hud.report.totals.shieldRechargeEnergyUsed,.12);
  close(hud.energy,starter.energy-.14-.12);
  assert.equal(sim.updateLoadout({...stats,shield:0,shieldEnergyPerSecond:0,shieldEnergyPerPoint:0}).ok,true);
  sim.step(60);
  close(sim.snapshot().energy,hud.energy);
  sim.destroy();
});

test('each successful missile interception costs one charge, and passive reduction remains when empty',()=>{
  const rival=computeStats(createArenaRival('pincer'));
  for(const [energy,count] of [[0,0],[.59,0],[.6,1],[2,3]]){
    const stats={weapons:[],shield:0,regen:0,energy,maxHull:1000,antiAirReduction:3,
      pointDefenses:[{id:'pd',antiAir:1.2,interceptPower:28,interceptRange:115,interceptEnergyCost:.6}]};
    const sim=createCombatSimulation({stats,hull:stats.maxHull,arena:{stats:rival,ship:{name:'测试'}}});
    sim.step(360);
    const hud=sim.snapshot();
    assert.equal(hud.intercepted,count);
    close(hud.report.totals.interceptEnergyUsed,.6*count);
    close(hud.energy,energy-.6*count);
    const hits=hud.report.incoming.find(row=>row.type==='missile');
    assert.ok(hits.hits>0);
    close(hits.blocked,hits.hits*stats.antiAirReduction);
    sim.destroy();
  }
});

test('power reserves protect the chosen consumer and follow mode switches without changing the stored charge',()=>{
  const gun={...starter.weapons[0],mode:'manual',energyCost:1};
  const stats={...starter,weapons:[gun],energy:1,regen:0};
  const sim=flight(stats);
  assert.equal(sim.snapshot().powerPriority,'balanced');
  assert.equal(sim.setPowerPriority('weapons'),true);
  assert.equal(sim.setPowerPriority('missing'),false);
  assert.equal(sim.snapshot().powerPriority,'weapons');
  sim.setControls({moveY:-1});sim.step(60);
  close(sim.snapshot().energy,1);
  assert.equal(sim.snapshot().weaponStatus[0].canFire,true);
  for(const priority of ['defense','drive']){
    sim.setPowerPriority(priority);
    assert.match(sim.manualFire(gun.id).message,/预留/);
    close(sim.snapshot().energy,1);
  }
  sim.setPowerPriority('weapons');
  assert.ok(sim.updateLoadout({...stats,weapons:[{...gun,mode:'off'}]}).ok);
  sim.step(60);
  close(sim.snapshot().energy,.5);
  assert.ok(sim.updateLoadout({...stats,weapons:[{...gun,energyCost:.5}]}).ok);
  assert.ok(sim.manualFire(gun.id).ok);
  close(sim.snapshot().energy,0);
  sim.destroy();
  assert.equal(sim.setPowerPriority('drive'),false);
});

test('a reserve that makes a heavy shot impossible does not block smaller automatic guns',()=>{
  const heavy={id:'heavy',attackType:'kinetic',damage:1,interval:1,energyCost:4,mode:'auto'};
  const light={...heavy,id:'light',energyCost:1};
  const sim=flight({energy:4,regen:1,weapons:[heavy,light]});
  sim.setPowerPriority('drive');
  close(sim.frame().weaponEnergy,4-starter.driveEnergyPerSecond);
  sim.step(1);
  const [first,second]=sim.snapshot().report.weapons;
  assert.equal(first.shots,0);
  assert.equal(second.shots,1);
  sim.destroy();
});

test('all factory ships can fight a standard opening encounter without waiting for weapon energy',()=>{
  for(const hullType of Object.keys(HULL_TYPES)){
    const stats=computeStats(createGame(42,undefined,{hullType}));
    const sim=createCombatSimulation({stats,hull:stats.maxHull,autopilot:true,
      encounter:{seed:1,danger:1,difficulty:1,bossCount:1,supplyRun:false}});
    sim.step(90*60);
    const {report,elapsed}=sim.snapshot();
    assert.ok(sim.status().done&&elapsed>20&&report.totals.shots>0,hullType);
    assert.equal(report.totals.energyStarvedSeconds,0,hullType);
    assert.ok(report.totals.driveEnergyUsed>0&&report.totals.shieldUpkeepEnergyUsed>0,hullType);
    sim.destroy();
  }
});
