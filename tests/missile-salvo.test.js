import test from 'node:test';
import assert from 'node:assert/strict';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { COMBAT_STEP } from '../src/combat-world.js';
import { MISSILE_GAP_TICKS as gap } from '../src/missile-salvo.js';

const rack = { id:'a', attackType:'missile', damage:10, interval:1.2, energyCost:4, mode:'auto' };
const gun = { ...rack, id:'gun', attackType:'kinetic', energyCost:1 };
const stats = { maxHull:100000, energy:1000, regen:0, speed:4, hullType:'guardian' };
const racks = (n, extra={}) => Array.from({length:n}, (_, i) => ({ ...rack, id:'rack-'+i, ...extra }));
const battle = (weapons, options={}, extra={}) => createCombatSimulation({
  stats:{ ...stats, weapons, ...extra }, encounter:{ seed:42, stellarType:'blackhole' }, ...options,
});
const missiles = sim => sim.frame().bullets.filter(b => b.friendly && b.type==='missile');

test('manual interlock survives pause and mode changes, without holding up other weapons', () => {
  const weapons = [rack, {...rack,id:'b'}, gun].map(w=>({...w,mode:'manual'}));
  const sim = battle(weapons);
  assert.ok(sim.manualFire('a').ok);
  assert.ok(sim.manualFire('gun').ok);
  const other = () => sim.snapshot().weaponStatus[1];
  assert.equal(other().ready,false);
  assert.equal(other().cooldownRemaining,gap*COMBAT_STEP);
  assert.match(sim.manualFire('b').message,/导弹发射间隔/);
  assert.equal(sim.snapshot().energy,995);
  sim.pause();
  assert.equal(sim.step(90),0);
  sim.resume();
  assert.ok(sim.updateLoadout({...stats,weapons:[{...weapons[0],mode:'off'},...weapons.slice(1)]}).ok);
  sim.step(gap-1);
  assert.equal(other().canFire,false);
  assert.equal(other().shots,0);
  sim.step();
  assert.equal(other().canFire,true);
  assert.ok(sim.manualFire('b').ok);
  assert.equal(sim.snapshot().energy,991);
  assert.deepEqual(missiles(sim).map(b=>b.weaponId),['a','b']);
});

test('a waiting automatic rack has no energy claim and does not stall a cheaper cannon', () => {
  const sim = battle([...racks(2),gun], {}, {energy:5,regen:1});
  sim.step(gap);
  const {shotsFired,report} = sim.snapshot();
  assert.deepEqual(shotsFired.map(w=>w.shots),[1,0,1]);
  assert.equal(report.totals.energySpent,5);
  assert.equal(report.totals.energyStarvedSeconds,0);
  sim.step();
  assert.equal(sim.snapshot().report.weapons[1].energyStarvedSeconds,COMBAT_STEP);
  sim.step(240);
  assert.equal(sim.snapshot().shotsFired[1].shots,1);
});

test('the launcher reserves capacity for its whole burst and samples a moving muzzle on release', () => {
  const filler = Array.from({length:238},(_,i)=>({...gun,id:'gun-'+i,interval:10}));
  const sim = battle([{...rack,projectileCount:3},...filler]);
  sim.step();
  assert.equal(sim.snapshot().projectiles.friendly,238);
  assert.equal(sim.snapshot().report.totals.projectiles,238);
  assert.equal(missiles(sim).length,1);
  const first = missiles(sim)[0].x;
  sim.setControls({moveX:1});
  sim.step(2*gap);
  const { report, projectiles } = sim.snapshot();
  assert.equal(projectiles.friendly,240);
  assert.equal(report.weapons[0].projectiles,3);
  assert.equal(report.weapons.at(-1).shots,0);
  assert.ok(missiles(sim)[2].x>first+30);
});

test('flagship and escorts sequence their own launchers independently', () => {
  const weapons=racks(2);
  const escorts=['left','right'].map(id=>({ship:{id,hullType:stats.hullType},hull:100,stats:{...stats,weapons}}));
  const sim=battle(weapons,{escorts});
  sim.step(gap);
  assert.deepEqual(missiles(sim).map(b=>b.weaponId),['rack-0','left/rack-0','right/rack-0']);
  sim.step();
  assert.deepEqual(missiles(sim).slice(3).map(b=>b.weaponId),['rack-1','left/rack-1','right/rack-1']);
  assert.ok(missiles(sim).slice(0,3).every(b=>b.arcOffset<0));
  assert.ok(missiles(sim).slice(3).every(b=>b.arcOffset>0));
});

test('six busy racks keep up with the nominal rate, with identical launch timing at 1x and 4x', () => {
  const weapons=racks(6,{projectileCount:7,interval:1.725});
  const run = speed => {
    const sim=battle(weapons,{autopilot:true,simulationSpeed:speed});
    assert.equal(sim.status().speedMultiplier,speed);
    const timeline=[];
    for(let t=1;t<=621;t++){
      sim.step();
      const released=missiles(sim).filter(b=>b.life>6-1.5*COMBAT_STEP);
      if(!released.length)continue;
      assert.ok(released.length<=2);
      assert.ok(released.every(b=>b.weaponId===released[0].weaponId));
      timeline.push([t,released[0].weaponId,released.length]);
    }
    const {report}=sim.snapshot();
    assert.deepEqual(report.weapons.map(w=>w.shots),Array(6).fill(6));
    assert.equal(report.totals.energySpent,36*rack.energyCost);
    assert.equal(report.totals.projectiles,36*7);
    assert.equal(timeline.reduce((sum,entry)=>sum+entry[2],0),36*7);
    assert.ok(timeline[1][0]-timeline[0][0]<gap);
    return timeline;
  };
  assert.deepEqual(run(1),run(4));
});

test('arsenal spends two reserves on each rack without merging launchers or resetting normal cooldown', () => {
  const sim=battle(racks(4,{mode:'manual',projectileCount:5}),{},{hullType:'arsenal'});
  sim.step(121);
  assert.equal(sim.snapshot().ability.reserve,8);
  assert.ok(sim.activateAbility().ok);
  let count=0;
  for(let i=0;i<60;i++){
    sim.step();
    const released=missiles(sim).filter(b=>b.life>6-1.5*COMBAT_STEP);
    assert.ok(released.length<=2);
    assert.ok(released.every(b=>b.weaponId===released[0].weaponId));
    count+=released.length;
  }
  assert.equal(count,40);
  const {ability,report,weaponStatus}=sim.snapshot();
  assert.equal(ability.reserve,0);
  assert.equal(report.totals.energySpent,8*rack.energyCost);
  assert.ok(weaponStatus.every(w=>w.shots===2&&w.canFire));
});

test('an overloaded arsenal rotates through every rack and retains unused reserves', () => {
  // At most one pair per tick. This synthetic loadout requests 80 batches
  // in a 60-tick window, beyond what even the fastest cadence can deliver.
  const sim=battle(racks(10,{mode:'manual',projectileCount:7}),{},{hullType:'arsenal'});
  sim.step(121);
  assert.ok(sim.activateAbility().ok);
  sim.step(70);
  const {ability,report}=sim.snapshot();
  assert.ok(report.weapons.every(w=>w.shots>=1 && w.projectiles===7*w.shots));
  assert.ok(ability.reserve>0);
  assert.equal(ability.reserve+report.totals.shots,20);
  assert.equal(report.totals.energySpent,report.totals.shots*rack.energyCost);
});
