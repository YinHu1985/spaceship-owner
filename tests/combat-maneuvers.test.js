import test from 'node:test';
import assert from 'node:assert/strict';
import { planCombatFormation } from '../src/combat-formations.js';
import { sampleCombatManeuver } from '../src/combat-maneuvers.js';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { COMBAT_WIDTH as width, COMBAT_HEIGHT as height } from '../src/combat-world.js';

const durable={maxHull:100000,shield:0,energy:10,regen:0,speed:4,armorReduction:10000,shieldReduction:10000,antiAirReduction:10000,weapons:[]};
const create=(options={})=>createCombatSimulation({stats:durable,hull:100000,...options,encounter:{seed:42,danger:3,difficulty:5,bossCount:2,majorBoss:false,supplyRun:false,stellarType:'blackhole',...options.encounter}});

test('each seeded phrase block covers all six maneuvers, with readable gaps and harder mirrored crossings',()=>{
  for(const seed of [1,42,901])for(const first of [3,9,15]) {
    const plans=Array.from({length:6},(_,i)=>planCombatFormation({seed,wave:first+i,count:6,difficulty:1,width}));
    assert.deepEqual([...new Set(plans.map(p=>p.kind))].sort(),['arc','cross','dive','escort','flyby','suppress']);
    assert.ok(plans.some(p=>p.gap>1));
    for(const plan of plans)if(['cross','arc'].includes(plan.kind))assert.equal(new Set(plan.slots.map(s=>s.direction)).size,1);
    const harder=Array.from({length:6},(_,i)=>planCombatFormation({seed,wave:first+i,count:6,difficulty:10,width}));
    for(const plan of harder)if(['cross','arc'].includes(plan.kind))assert.equal(new Set(plan.slots.map(s=>s.direction)).size,2);
    assert.deepEqual(harder.map(p=>p.kind),plans.map(p=>p.kind),'difficulty adds overlap without replacing the seeded phrases');
  }
});

test('patrol paths are finite, keep flyovers silent and visibly bank away on retreat',()=>{
  for(let wave=3;wave<9;wave++) {
    const plan=planCombatFormation({seed:42,wave,count:6,difficulty:10,width});
    for(const flight of plan.slots) {
      for(let age=0;age<12;age+=.1) {
        const pose=sampleCombatManeuver(flight,age,{width,height});
        assert.ok([pose.x,pose.y,pose.heading].every(Number.isFinite));
        if(flight.maneuver==='flyby')assert.equal(pose.canFire,false);
      }
      assert.equal(sampleCombatManeuver(flight,20,{width,height}).done,true);
      if(['dive','suppress'].includes(flight.maneuver)) {
        const retreat={at:2,x:300,y:200};
        const pose=sampleCombatManeuver(flight,3.5,{width,height,retreat});
        assert.equal(pose.phase,'retreat');assert.equal(pose.canFire,false);assert.ok(pose.y<retreat.y);
        assert.ok(Math.abs(pose.heading)>Math.PI/2,'nose points back toward the top edge');
      }
    }
  }
});

test('crossing formations give slow targets more exposure while skimmers keep their quick pass',()=>{
  const plans=Array.from({length:6},(_,i)=>planCombatFormation({seed:42,wave:3+i,count:6,difficulty:10,width}));
  for(const kind of ['cross','arc']){
    const {slots}=plans.find(p=>p.kind===kind);
    const skimmer=slots.find(f=>f.modelId==='skimmer');
    const heavy=slots.find(f=>f.modelId==='lancer');
    const passed=f=>sampleCombatManeuver(f,f.delay+7,{width,height}).done;
    assert.equal(passed(skimmer),true);
    assert.equal(passed(heavy),false);
  }
});

test('live formations do not fire outside the screen or after withdrawal and departures are never kills',()=>{
  const battle=create(),history=new Map(),seen=new Set();
  let sawRetreat=false,sawCross=false,maxPatrol=0;
  for(let tick=0;tick<70*60;tick++) {
    battle.step();const snapshot=battle.snapshot();
    const patrols=snapshot.enemies.filter(e=>e.maneuver);
    maxPatrol=Math.max(maxPatrol,patrols.length);
    for(const enemy of patrols) {
      seen.add(enemy.maneuver);
      const previous=history.get(enemy.id);
      if(enemy.maneuver==='flyby')assert.equal(enemy.shots,0);
      if(previous?.flightPhase==='retreat')assert.equal(enemy.shots,previous.shots);
      if(previous&&enemy.shots>previous.shots) {
        assert.ok(enemy.x>0&&enemy.x<width&&enemy.y>0&&enemy.y<height);
        assert.notEqual(enemy.flightPhase,'flyby');
      }
      if(enemy.maneuver==='dive')assert.ok(enemy.volleys<=1);
      if(enemy.flightPhase==='retreat')sawRetreat=true;
      if(enemy.flightPhase==='cross'&&Math.abs(enemy.heading)>1)sawCross=true;
      history.set(enemy.id,enemy);
    }
  }
  assert.ok(seen.size>=5);assert.ok(sawRetreat&&sawCross);assert.ok(maxPatrol<=26);
  assert.ok(battle.snapshot().enemyActivity.departed>10);
  assert.equal(battle.snapshot().kills,0);
  assert.equal(battle.snapshot().bosses,0);
  assert.equal(battle.status().done,false,'surviving or skipping all patrols cannot bypass a living commander');
  assert.equal(battle.snapshot().enemies.filter(e=>e.maneuver).length,0,'all finite patrol paths eventually clear');
});

test('with both commanders destroyed, finite withdrawals allow normal completion',()=>{
  const emp={id:'clear',attackType:'beam',behavior:'emp',damage:100000,energyCost:0,interval:.1,mode:'manual'};
  let result=null;
  const battle=create({stats:{...durable,weapons:[emp]},onComplete:value=>{result=value;}});
  for(let tick=0;tick<80*60&&!battle.status().done;tick++) {
    battle.step();const boss=battle.snapshot().boss;
    if(boss&&boss.y>20)battle.manualFire('clear');
  }
  assert.equal(result?.victory,true);assert.equal(result.bosses,2);
});

test('new flight descriptors and retreat state in detached frames cannot mutate the live simulation',()=>{
  const battle=create(),control=create();battle.step(400);control.step(400);
  const frame=battle.frame(),enemy=frame.enemies.find(e=>e.flight);
  enemy.flight.startX=-99999;
  const retreating=frame.enemies.find(e=>e.retreat);assert.ok(retreating);retreating.retreat.x=-99999;
  battle.step(200);control.step(200);assert.deepEqual(battle.frame(),control.frame());
});
