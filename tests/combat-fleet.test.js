import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/domain.js';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { COMBAT_HEIGHT as H, COMBAT_WIDTH as W } from '../src/combat-world.js';

function prepare(types=['spinal','carrier']){
  const state=G.createGame(14);
  state.credits=50000;state.scrap=500;
  for(const type of types){
    state.fleet.parts[type]+=3;
    const result=G.buyShip(state,type);
    assert.ok(result.ok);
    assert.ok(G.toggleEscort(state,result.shipId).ok);
  }
  return {state,stats:G.computeStats(state),hull:state.hull,escorts:G.getBattleEscorts(state),
    encounter:{seed:14,danger:1,difficulty:1},autopilot:false};
}

test('escorts pilot their own loadouts on the same clock even with a manually flown flagship',()=>{
  const input=prepare();
  const [first,second]=input.escorts;
  first.stats.weapons[0].mode='manual';
  second.stats.weapons[1].mode='off';
  const before=structuredClone(input.escorts);
  const sim=createCombatSimulation(input);
  assert.deepEqual(sim.snapshot().escorts.map(e=>e.ship.id),input.state.fleet.wingIds);
  sim.step(40);
  assert.equal(sim.snapshot().autopilot,false);
  let frame=sim.frame();
  assert.equal(frame.player.x,W/2);
  assert.equal(frame.player.y,H-120);
  assert.ok(frame.escorts[0].player.x<frame.player.x);
  assert.ok(frame.escorts[1].player.x>frame.player.x);
  const fired=new Set();
  for(let i=0;i<600&&fired.size<frame.escorts.length;i++){
    sim.step();
    frame=sim.frame();
    for(const e of frame.escorts){
      const shot=frame.bullets.find(b=>b.escortId===e.ship.id&&b.weaponId===e.weapons[0].id);
      if(!shot||fired.has(e.ship.id))continue;
      assert.ok(shot.friendly&&shot.range>0);
      assert.ok(e.player.energy<e.maxEnergy);
      assert.ok(e.weapons[0].shots>0);
      fired.add(e.ship.id);
    }
  }
  assert.equal(fired.size,frame.escorts.length);
  assert.equal(frame.escorts[1].weapons[1].shots,0);
  assert.equal(sim.manualFire(frame.escorts[0].weapons[0].id).ok,false);
  frame.escorts[1].player.hull=0;
  frame.escorts[1].ship.name='外部修改';
  sim.pause();
  const paused=sim.snapshot();
  assert.equal(paused.escorts[1].hull,120);
  assert.equal(paused.escorts[1].ship.name,second.ship.name);
  assert.equal(sim.step(360),0);
  assert.deepEqual(sim.snapshot(),paused);
  sim.resume();sim.setAutopilot(true);sim.setSpeed(4);sim.step(60);
  sim.setAutopilot(false);sim.step(60);
  assert.ok(sim.snapshot().escorts[0].weapons[0].shots>paused.escorts[0].weapons[0].shots);
  assert.deepEqual(input.escorts,before);
});

test('seeded formation replay is invariant to step batching with shared kills, ability damage and loot',()=>{
  const options=prepare(),results=[];
  const simulate=()=>createCombatSimulation({...options,onComplete:r=>results.push(r)});
  const a=simulate(),b=simulate();
  a.step(6000);
  for(let i=0;i<600;i++)b.step(10);
  assert.equal(results.length,2);
  assert.deepEqual(results[0],results[1]);
  assert.deepEqual(a.snapshot(),b.snapshot());
  const result=results[0];
  assert.ok(result.victory);
  assert.deepEqual(result.escorts.map(e=>e.shipId),options.state.fleet.wingIds);
  assert.ok(Object.keys(result.hullParts).length);
  for(const id of ['ship-2/hull-spinal','ship-3/hull-carrier']){
    assert.ok(result.report.weapons.some(row=>row.id===id&&row.damage>0));
  }
  assert.equal(new Set(result.report.weapons.map(w=>w.id)).size,result.report.weapons.length);
  assert.ok(result.report.totals.kills<=result.kills);
});

const durable={maxHull:9000,energy:0,weapons:[],speed:35};
const encounter={seed:13,difficulty:4,danger:3,battleType:'balanced'};
const defenceless=(id,hull=9000)=>({ship:{id,hullType:'energy'},hull,stats:{...durable,hullType:'energy'}});
test('additional ships increase patrol and fire density, invalid, duplicate or excess escorts do not',()=>{
  const runs=[];
  const a=defenceless('a'),b=defenceless('b'),c=defenceless('c');
  for(const escorts of [[],[a],[a,b],[a,a,null,{},defenceless('down',0),b,c]]){
    const sim=createCombatSimulation({stats:durable,hull:9000,escorts,encounter});
    sim.step(900);
    runs.push(sim.snapshot());
  }
  assert.deepEqual(runs[2],runs[3]);
  for(let i=0;i<=2;i++){
    const snapshot=runs[i];
    assert.equal(snapshot.escorts.length,i);
    assert.ok(snapshot.escorts.every(p=>p.hull<p.maxHull));
    if(!i)continue;
    assert.ok(snapshot.enemyActivity.spawned>runs[i-1].enemyActivity.spawned);
    assert.ok(snapshot.enemyActivity.shots>runs[i-1].enemyActivity.shots);
  }
});

test('a disabled escort cannot fire or take damage again and does not end a battle',()=>{
  const events=[],escort=defenceless('weak',1);
  escort.stats.weapons=[{id:'small',type:'beam',attackType:'beam',mode:'auto',damage:.1,energyCost:0,interval:.5}];
  const sim=createCombatSimulation({stats:durable,hull:9000,encounter,escorts:[escort],onEvent:e=>events.push(e)});
  sim.step(900);
  const lost=sim.snapshot().escorts[0];
  assert.equal(lost.disabled,true);
  assert.equal(sim.status().done,false);
  sim.step(200);
  assert.equal(sim.snapshot().escorts[0].weapons[0].shots,lost.weapons[0].shots);
  assert.equal(events.filter(e=>e.type==='player-hit'&&e.escortId==='weak').length,1);
});

test('arena duels exclude the fleet and have no salvage',()=>{
  const input=prepare();
  const {match}=G.beginArenaMatch(input.state,G.ARENA_OPPONENTS[0].id);
  const sim=createCombatSimulation({...input,arena:match.arena});
  sim.step(150);
  assert.deepEqual(sim.frame().escorts,[]);
  assert.deepEqual(sim.snapshot().hullParts,{});
  assert.ok(sim.snapshot().report.weapons.every(w=>!w.id.startsWith('ship-')));
});

test('escort planning separates firing lines while cruising without a target',()=>{
  const options=prepare(['guardian','carrier']);
  const sim=createCombatSimulation({...options,autopilot:true});
  sim.step(44);
  const {player,escorts:[left,right]}=sim.frame();
  assert.ok(left.player.x<player.x&&right.player.x>player.x);
  assert.ok(left.player.y<right.player.y&&right.player.y<player.y);
});
