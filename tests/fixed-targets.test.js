import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, generateMap, moveTo, newSector, completeBattle } from '../src/voyage.js';
import { CHART_SHAPES, OPEN_CHART_SIZES } from '../src/campaign.js';
import { getGateTarget, validateGateTargets } from '../src/fixed-targets.js';
import { getArrivalInfo, getMarkedEnemies } from '../src/contacts.js';
import { getEncounterPlan } from '../src/encounter-plan.js';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { COMBAT_STEP } from '../src/combat-world.js';
import { chartDistances, findRoute } from '../src/routes.js';
import { validateState } from '../src/save-state.js';

function openSector(sector) {
  const state=createGame(42,{ruleset:'open'});
  state.docked=false;
  while(state.sector!==sector) {
    const gate=state.map.nodes.find(n=>n.targetSector===state.sector+1);
    state.map.currentId=gate.id;
    assert.ok(newSector(state).ok);
  }
  return state;
}

function engage(state,gate) {
  const target=getGateTarget(state.map,gate);
  const route=findRoute(state.map,target.id,gate.id);
  state.map.currentId=route.at(-2);
  assert.ok(moveTo(state,target.id).ok);
  assert.equal(state.encounter.troopId,'warden');
  return target;
}

test('the five fixed marks occupy optional branches on every open layout, away from starting trade',()=>{
  for (const chartShape of Object.keys(CHART_SHAPES)) for (const sectorSize of OPEN_CHART_SIZES) {
    const levels=[];
    for (let sector=1;sector<=4;sector++) {
      const map=generateMap(278,sector,{ruleset:'open',sectorSize,chartShape});
      assert.ok(validateGateTargets(map,'open'));
      const gates=map.nodes.filter(n=>n.wardenId);
      assert.equal(gates.length,sector===1?2:1);
      const home=chartDistances(map,map.originId);
      for (const gate of gates) {
        const mark=getGateTarget(map,gate);
        assert.ok(home.get(mark.id)>1);
        assert.ok(chartDistances(map,gate.id).get(mark.id)<=4);
        levels.push(mark.troops[0].difficultyRule.enemy.base);
      }
      const otherNodes=map.nodes.filter(n=>!gates.some(g=>g.wardenId===n.id));
      assert.equal(chartDistances({...map,nodes:otherNodes},map.originId).size,otherNodes.length);
    }
    assert.deepEqual(levels.sort((a,b)=>a-b),[6,7,8,9,10]);
  }
  const invasion=generateMap(278,10,{});
  assert.equal(invasion.nodes.filter(n=>n.finalBoss).length,1);
  assert.ok(invasion.nodes.every(n=>!n.wardenId && !n.troops?.some(t=>t.id==='warden')));
});

test('an unclaimed boss is unmarked, survives retreat and never respawns or reprices after victory',()=>{
  const plans=new Set();
  for(let sector=1;sector<=4;sector++) {
    const initial=openSector(sector);
    for(const gate of initial.map.nodes.filter(n=>n.wardenId)) {
      const state=structuredClone(initial);
      const target=getGateTarget(state.map,gate);
      const [unit]=target.troops;
      assert.deepEqual(getMarkedEnemies(state,target),[]);
      assert.ok(!Object.values(state.instances.records).some(r=>r.entry.mapId===state.map.mapId && r.entry.nodeId===target.id));
      const before=getArrivalInfo(state,target).threat;
      state.campaign.reputation=100;
      state.victories=145;
      assert.deepEqual(getArrivalInfo(state,target,{day:500}).threat,before);
      engage(state,gate);
      const first=getEncounterPlan(state.encounter);
      plans.add(first.bosses.map(b=>b.modelId).join('/'));
      assert.equal(first.bosses.at(-1).name,unit.name);
      assert.equal(first.bosses.length,state.encounter.bossCount);
      assert.ok(completeBattle(state,{escaped:true,hull:80}).ok);
      assert.equal(unit.defeats,0);
      engage(state,gate);
      assert.deepEqual(getEncounterPlan(state.encounter),first);
      const saved=JSON.parse(JSON.stringify(state));
      assert.ok(validateState(saved));
      assert.deepEqual(getEncounterPlan(saved.encounter),first);
      const result=completeBattle(saved,{victory:true,hull:80,bosses:first.bosses.length});
      assert.ok(result.ok);
      const cleared=getGateTarget(saved.map,gate);
      assert.equal(cleared.troops[0].defeats,1);
      assert.deepEqual(getMarkedEnemies(saved,cleared),[]);
      assert.equal(getArrivalInfo(saved,cleared,{day:500}).threat,null);
      assert.ok(validateState(JSON.parse(JSON.stringify(saved))));
    }
  }
  assert.equal(plans.size,5);
});

test('the tier 10 target has the full core encounter but cannot complete the campaign',()=>{
  const state=openSector(4);
  engage(state,state.map.nodes.find(n=>n.wardenId));
  const encounter=state.encounter;
  assert.equal(encounter.difficulty,10);
  assert.equal(encounter.danger,5);
  assert.equal(encounter.bossCount,1);
  assert.equal(encounter.finalBoss,undefined);
  const battle=setup=>{
    const sim=createCombatSimulation({encounter:setup,stats:{maxHull:1e6,weapons:[]},hull:1e6});
    for(let i=0;i<11/COMBAT_STEP;i++)sim.step();
    return sim.snapshot();
  };
  const fixed=battle(encounter);
  const campaign=battle({...encounter,finalBoss:true,majorBoss:true,source:'final',troopId:null,template:'final'});
  assert.equal(fixed.boss.modelId,'warden');
  assert.equal(fixed.finalEncounter,true);
  assert.deepEqual(fixed.boss,campaign.boss);
  assert.deepEqual(fixed.scene,campaign.scene);
  assert.deepEqual(fixed.enemyActivity,campaign.enemyActivity);
  const invasion=structuredClone(state.campaign.invasion);
  const result=completeBattle(state,{victory:true,hull:100,bosses:1,finalBossDefeated:true});
  assert.ok(result.ok);
  assert.equal(result.campaignCompleted,undefined);
  assert.equal(result.finalReward,undefined);
  assert.equal(state.campaign.finalBossDefeated,false);
  assert.equal(state.campaign.completedDay,undefined);
  assert.deepEqual(state.campaign.invasion,invasion);
});

test('gate links, difficulty, hostile identity and lifetime must agree with their assigned boss',()=>{
  const state=openSector(1);
  for(const alter of [
    (a,b)=>{a.wardenId=b.wardenId;},
    a=>{a.wardenId='n0';},
    (a,b,unit)=>{unit.factionId='guild';},
    (a,b,unit)=>{unit.difficultyRule.enemy.base=1;},
    (a,b,unit)=>{unit.difficultyRule.enemy.weights={weeks:1};},
    (a,b,unit)=>{unit.alwaysVisible=false;},
    (a,b,unit)=>{unit.respawn=3;},
  ]) {
    const invalid=structuredClone(state);
    const [a,b]=invalid.map.nodes.filter(n=>n.wardenId);
    alter(a,b,getGateTarget(invalid.map,a).troops[0]);
    assert.equal(validateState(invalid),false);
  }
});

test('a commissioned hunt requires defeating its targets instead of waiting out the survival timer',()=>{
  const unit={troopId:'hunt',template:'pirates',danger:3,bossCount:2,survivalBoss:true,majorBoss:false};
  assert.ok(getEncounterPlan(unit).bosses.every(b=>b.modelId!=='orrery'));
  assert.equal(getEncounterPlan({...unit,troopId:'ordinary'}).bosses.at(-1).modelId,'orrery');
});
