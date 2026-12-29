import test from 'node:test';
import assert from 'node:assert/strict';
import { ARENA_OPPONENTS, beginArenaMatch, computeStats, createGame, createArenaRival } from '../src/domain.js';
import { ARENA_SECONDS } from '../src/arena-combat.js';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { COMBAT_HEIGHT, COMBAT_STEP } from '../src/combat-world.js';
import { MISSILE_GAP_TICKS } from '../src/missile-salvo.js';

const duration=Math.round(ARENA_SECONDS/COMBAT_STEP);
const unarmed={maxHull:120,shield:0,energy:0,regen:0,weapons:[]};
const pulse={id:'pulse',mode:'manual',attackType:'beam',behavior:'emp',interval:45,damage:60,energyCost:0};
function fight(stats,rival,options={}){
  const results=[];
  const runtime=createCombatSimulation({stats,hull:1,arena:{stats:rival,ship:{name:'测试'}},
    onComplete:result=>results.push(result),...options});
  return {runtime,results};
}

test('tickets require an available port, valid opponent, clear loot hold and sufficient credits',()=>{
  const state=createGame(42), entry=ARENA_OPPONENTS[0];
  const reject=(id=entry.id)=>{
    const before=structuredClone(state);
    assert.equal(beginArenaMatch(state,id).ok,false);
    assert.deepEqual(state,before);
  };
  reject('not-in-roster');
  const port=state.map.currentId;
  state.map.currentId=state.map.nodes.find(node=>node.type==='gate').id;
  reject();
  state.map.currentId=port;
  state.pendingLoot=[state.items[0]];
  reject();
  state.pendingLoot=[];
  state.credits=entry.fee-1;
  reject();
  state.credits=entry.fee;
  const {match}=beginArenaMatch(state,entry.id);
  assert.equal(state.credits,0);
  assert.equal(match.settle('draw').net,0);
  assert.equal(match.settle('victory').ok,false);
  assert.equal(state.credits,entry.fee);
});

test('both pilots fire actual loadouts, respect charge budgets and face each other',()=>{
  const rival=createArenaRival('pincer');
  const stats=computeStats(rival);
  stats.energy=stats.weapons[0].energyCost+stats.systemEnergyPerSecond*COMBAT_STEP;stats.regen=0;
  const {runtime}=fight(unarmed,stats);
  runtime.step(1);
  let snap=runtime.snapshot();
  assert.equal(snap.hull,unarmed.maxHull);
  assert.ok(snap.arena.energy<1e-9);
  assert.equal(snap.arena.shotsFired.reduce((sum,w)=>sum+w.shots,0),1);
  assert.equal(snap.projectiles.hostile,1);
  const tickGap=Math.min(MISSILE_GAP_TICKS,Math.round(stats.weapons[0].burstInterval/COMBAT_STEP));
  for(let n=2;n<=5;n++){
    runtime.step(tickGap);
    assert.equal(runtime.snapshot().projectiles.hostile,n);
  }
  const frame=runtime.frame();
  assert.ok(frame.bullets.every(b=>!b.friendly && b.guided && b.vy>0));
  const position=frame.enemies[0].x;
  frame.bullets[0].vy=0;
  assert.ok(runtime.frame().bullets[0].vy>0);
  runtime.setControls({moveY:-1});
  runtime.step(120);
  snap=runtime.snapshot();
  assert.equal(snap.arena.shotsFired.reduce((sum,w)=>sum+w.shots,0),1);
  assert.notEqual(snap.enemies[0].x,position);
  assert.ok(snap.player.y>COMBAT_HEIGHT/2 && snap.enemies[0].y<COMBAT_HEIGHT/2);
});

test('EMP clears opponent volleys but hits one ship through reduction instead of executing it',()=>{
  const rival=computeStats(createArenaRival('hive'));
  const {runtime}=fight({...unarmed,weapons:[pulse]},rival);
  // The short-range fighter launches only after closing the gap.
  for(let tick=0;tick<120&&runtime.snapshot().projectiles.hostile<4;tick++)runtime.step();
  const before=runtime.snapshot();
  assert.equal(runtime.frame().arena.drones.length,4); // Three installed plus the carrier's interceptor.
  assert.ok(before.projectiles.hostile>=4);
  assert.ok(runtime.manualFire(pulse.id).ok);
  assert.equal(runtime.manualFire(pulse.id).ok,false);
  const after=runtime.snapshot();
  assert.equal(after.projectiles.hostile,0);
  assert.equal(after.report.clearedProjectiles,before.projectiles.hostile);
  assert.equal(after.arena.hull,rival.maxHull);
  assert.ok(Math.abs(after.arena.shield-(rival.shield-(pulse.damage-rival.shieldReduction-rival.armorBeamReduction)/3))<1e-9);
});

test('no campaign spawns or loot, time uses original hull percentages and equal scores draw',()=>{
  for(const attacking of [false,true]){
    const {runtime,results}=fight({...unarmed,weapons:[pulse]},unarmed);
    if(attacking)runtime.manualFire(pulse.id);
    runtime.step(duration-1);
    assert.equal(results.length,0);
    const snap=runtime.snapshot();
    assert.equal(snap.enemies.length,1);
    assert.equal(snap.enemyActivity.spawned,0);
    assert.equal(snap.boss,null);
    assert.deepEqual(snap.pickups,[]);
    assert.equal(snap.arena.seconds,1);
    runtime.step(5);
    assert.equal(results.length,1);
    assert.equal(results[0].arena.reason,'time');
    assert.equal(results[0].draw,!attacking);
    assert.equal(results[0].victory,attacking);
    assert.deepEqual(results[0].recoveredDrops,[]);
  }
  const {runtime,results}=fight(unarmed,unarmed);
  assert.ok(runtime.updateLoadout({...unarmed,maxHull:90}).ok);
  runtime.step(duration);
  assert.equal(results[0].arena.scores.own,.75);
  assert.equal(results[0].victory,false);
  assert.equal(results[0].draw,false);
});

test('the opposing salvo still resolves on a simultaneous knockout',()=>{
  const ship={...unarmed,weapons:[{...pulse,damage:600,mode:'auto'}]};
  const {runtime,results}=fight(ship,ship);
  runtime.step(1);
  assert.equal(results.length,1);
  assert.equal(results[0].arena.reason,'knockout');
  assert.equal(results[0].draw,true);
  assert.equal(results[0].victory,false);
  assert.deepEqual(results[0].arena.scores,{own:0,rival:0});
});

test('speed and paused frames cannot change a duel or pay twice',()=>{
  function run(speed){
    const player=computeStats(createGame(42)),rival=computeStats(createArenaRival('bulwark'));
    const {runtime,results}=fight(player,rival,{autopilot:true,simulationSpeed:speed});
    runtime.step(47);runtime.pause();
    assert.equal(runtime.step(500),0);
    runtime.resume();
    while(!runtime.status().done)runtime.step(speed);
    runtime.step(duration);
    assert.equal(results.length,1);
    assert.ok(results[0].report.totals.damage>0);
    assert.ok(results[0].report.incoming.length>0);
    return results[0];
  }
  assert.deepEqual(run(1),run(4));
});
