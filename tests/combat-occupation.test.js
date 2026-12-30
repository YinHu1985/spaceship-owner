import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, computeStats } from '../src/domain.js';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { fireOccupationRow } from '../src/combat-bosses.js';
import { getEncounterPlan } from '../src/encounter-plan.js';
import { renderBattleReport } from '../src/ui/views/battle-report.js';

const contact={seed:42,danger:3,bossCount:2,occupation:true};

test('a blockade requires two kills, while normal patrols retain their timed survival encounters',()=>{
  const options={...contact,majorBoss:false,survivalBoss:true};
  assert.equal(getEncounterPlan({...options,occupation:false}).bosses.at(-1).modelId,'orrery');
  const {bosses}=getEncounterPlan(options);
  assert.equal(bosses.length,2);
  assert.ok(bosses.every(b=>b.modelId!=='orrery'));
});

test('blockade batteries alternate beam and kinetic fire and keep a moving opening even after overdrive',()=>{
  function sample(level){
    const rows=[];
    for(let tick=140*60;tick<145*60;tick++){
      const shots=[];
      fireOccupationRow(tick,level,b=>shots.push(b));
      if(!shots.length)continue;
      const index=shots.findIndex((b,i)=>i&&b.x-shots[i-1].x>=80);
      assert.ok(index>0,'a gap remains between the two banks of shots');
      assert.ok(shots.every(b=>!b.friendly&&b.type===shots[0].type));
      rows.push({x:shots[index].x,type:shots[0].type,damage:shots[0].damage});
    }
    assert.ok(new Set(rows.map(r=>r.x)).size>1);
    assert.deepEqual(new Set(rows.map(r=>r.type)),new Set(['beam','kinetic']));
    return rows;
  }
  const first=sample(5),last=sample(10);
  assert.ok(last.length>first.length);
  assert.ok(last[0].damage>first[0].damage);
});

test('the stock flagship can beat a first pursuit but loses the same level-ten fight on both autopilots',()=>{
  const state=createGame(42),stats=computeStats(state);
  function fight(difficulty,testAutopilot=false){
    let result;
    const sim=createCombatSimulation({stats,hull:state.hull,encounter:{...contact,difficulty},
      autopilot:true,testAutopilot,onComplete:outcome=>{result=outcome;}});
    sim.step(300*60);
    sim.destroy();
    assert.ok(result,'a timeout is not a defeat');
    return result;
  }
  const win=fight(5);
  assert.ok(win.victory);
  assert.equal(win.bosses,2);
  const blockade=win.report.incoming.filter(row=>row.source==='occupation');
  assert.deepEqual(new Set(blockade.map(row=>row.type)),new Set(['beam','kinetic']));
  assert.match(renderBattleReport(win.report),/封锁炮阵/);
  assert.equal(fight(10).victory,false);
  assert.equal(fight(10,true).victory,false);
});

test('switching the test pilot while paused updates the escorts even on a manually controlled flagship',()=>{
  const state=createGame(42),stats=computeStats(state),hull=state.hull;
  const escorts=[{stats,hull,ship:{...state.ship,id:'wing'}}];
  function replay(testAutopilot,toggle=false){
    const sim=createCombatSimulation({stats,hull,escorts,autopilot:false,testAutopilot,
      encounter:{seed:42,danger:2,difficulty:5}});
    if(toggle){
      sim.pause();
      sim.setTestAutopilot(!testAutopilot);
      assert.ok(sim.snapshot().paused);
      sim.resume();
    }
    sim.step(300);
    const snapshot=sim.snapshot();
    sim.destroy();
    assert.equal(snapshot.autopilot,false);
    return snapshot.escorts[0].player;
  }
  const normal=replay(false),strong=replay(true);
  assert.notDeepEqual(normal,strong);
  assert.deepEqual(replay(true,true),normal);
  assert.deepEqual(replay(false,true),strong);
});
