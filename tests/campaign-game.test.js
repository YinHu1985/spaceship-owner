import test from 'node:test';
import assert from 'node:assert/strict';
import { investigate } from '../src/investigation.js';
import {createGame, generateMap, newSector, moveTo, completeBattle, validateState, getSectorInfo, getLocationInfo, discardPendingLoot, getShop} from '../src/game.js';

function jump(state,target){
  const gate=state.map.nodes.find(node=>node.type==='gate'&&node.targetSector===target);
  assert.ok(gate,`gate ${state.sector} -> ${target}`);state.map.currentId=gate.id;
  const result=newSector(state);assert.equal(result.ok,true,result.message);
}
function approach(state,node){
  const edge=state.map.edges.find(edge=>edge.includes(node.id));assert.ok(edge);
  state.map.currentId=edge.find(id=>id!==node.id);
  return moveTo(state,node.id);
}
function clearPending(state){assert.equal(discardPendingLoot(state).ok,true);}

test('configured campaigns keep all gates bidirectional and persist every visited chart',()=>{
  for(const count of [2,5,10,20,30]){
    const state=createGame(301,{mode:'sectors',sectorCount:count,sectorSize:30,pressure:{preset:'off'}});
    const owned=structuredClone(state.items);
    for(let sector=1;sector<=count;sector++){
      assert.equal(state.sector,sector);assert.equal(state.map.nodes.length,30);
      const levels=getSectorInfo(sector,state);assert.equal(levels.difficulty,Math.ceil(sector*10/count));
      assert.equal(state.map.nodes.filter(node=>node.finalBoss).length,sector===count?1:0);
      assert.equal(validateState(state),true,`validate ${count}/${sector}`);
      if(sector<count)jump(state,sector+1);
    }
    const reloaded=JSON.parse(JSON.stringify(state));assert.equal(validateState(reloaded),true);
    assert.deepEqual(reloaded,state);assert.equal(reloaded.map,reloaded.sectorMaps[count]);
    for(let sector=count-1;sector>=1;sector--)jump(reloaded,sector);
    assert.equal(reloaded.sector,1);assert.deepEqual(reloaded.items,owned);
  }
});

test('new-game options generate repeatable worlds and reject corrupt campaign settings',()=>{
  const config={mode:'sectors',sectorCount:5,sectorSize:50};
  assert.deepEqual(createGame(17,config),createGame(17,config));
  for(const mutate of [
    s=>s.campaign.config.sectorCount=0,s=>s.campaign.config.sectorCount=31,
    s=>s.campaign.config.sectorCount=2.5,s=>s.campaign.config.sectorSize=29,
    s=>s.campaign.config.mode='invalid',s=>s.campaign.finalBossDefeated='yes',s=>s.map.originId='n3',
    s=>s.sectorMaps[6]=structuredClone(s.map),s=>s.campaign.gateRequirements[5]='blocked',
  ]){const state=createGame(17,config);mutate(state);assert.equal(validateState(state),false);}
});

test('single-sector encounters and salvage rewards use local distance difficulty',()=>{
  const state=createGame(19,{mode:'single',sectorCount:1,sectorSize:80});
  assert.equal(state.map.nodes.length,80);assert.equal(state.map.nodes.filter(node=>node.type==='gate').length,0);
  assert.equal(newSector(state).ok,false);
  const start=state.map.nodes.find(node=>node.id===state.map.originId);assert.equal(getLocationInfo(state,start).difficulty,1);
  const final=state.map.nodes.find(node=>node.finalBoss);assert.equal(getLocationInfo(state,final).difficulty,10);
  const combat=state.map.nodes.filter(node=>node.type==='combat'&&!node.finalBoss).sort((a,b)=>a.difficulty-b.difficulty);
  const rewards=[];
  for(const node of [combat[0],combat.at(-1)]){
    assert.equal(approach(state,node).ok,true);assert.ok(state.encounter);
    assert.equal(state.encounter.difficulty,node.difficulty);
    assert.equal(state.encounter.enemyScale,getLocationInfo(state,node).enemyScale);
    rewards.push(completeBattle(state,{victory:true,hull:100,kills:8,bosses:1}).credits);clearPending(state);
  }
  assert.ok(rewards[1]>rewards[0]);
  const salvage=state.map.nodes.filter(node=>node.type==='salvage'&&node.investigationSite).sort((a,b)=>a.difficulty-b.difficulty);
  const rewardByLocation=[];
  for(const node of [salvage[0],salvage.at(-1)]){
    assert.equal(approach(state,node).ok,true);const r=investigate(state);assert.equal(r.ok,true);assert.ok(r.income.credits>=70*getLocationInfo(state,node).rewardScale);rewardByLocation.push(r.income.credits);clearPending(state);
  }
  assert.ok(rewardByLocation[1]>rewardByLocation[0]);assert.equal(validateState(state),true);
});

test('final battle can be retried, pays its red reward once and leaves the sandbox playable',()=>{
  for(const config of [{mode:'sectors',sectorCount:5,sectorSize:15},{mode:'single',sectorCount:1,sectorSize:50}]){
    const state=createGame(27,config);for(let sector=2;sector<=config.sectorCount;sector++)jump(state,sector);
    const final=state.map.nodes.find(node=>node.finalBoss);assert.ok(final);
    assert.equal(approach(state,final).ok,true);
    assert.equal(state.encounter.finalBoss,true);assert.equal(state.encounter.danger,5);assert.equal(state.encounter.bossCount,1);
    const original=state.items.map(item=>item.id);
    completeBattle(state,{victory:false,hull:0,kills:2,bosses:0});assert.equal(state.campaign.finalBossDefeated,false);assert.deepEqual(state.items.map(item=>item.id),original);
    assert.equal(approach(state,final).ok,true);
    const result=completeBattle(state,{victory:true,hull:100,kills:20,bosses:1});
    assert.equal(result.campaignCompleted,true);assert.equal(result.finalReward.type,'beam_red');assert.ok(result.loot.includes(result.finalReward));
    assert.equal(state.campaign.finalBossDefeated,true);assert.equal(state.campaign.completedDay,state.day);assert.equal(validateState(state),true);
    assert.equal(completeBattle(state,{victory:true}).ok,false);clearPending(state);
    state.day+=5;assert.equal(approach(state,final).ok,true);assert.equal(state.encounter,null,'cleared finale never respawns');
    const reloaded=JSON.parse(JSON.stringify(state));assert.equal(validateState(reloaded),true);assert.equal(reloaded.campaign.finalBossDefeated,true);
    const station=reloaded.map.nodes.find(node=>node.type==='station');reloaded.map.currentId=station.id;assert.ok(getShop(reloaded).length>0);
    if(config.mode==='sectors')jump(reloaded,config.sectorCount-1);
    assert.equal(validateState(reloaded),true);
  }
});

test('legacy ten-sector saves retain progress and cannot import forged encounter scaling',()=>{
  const state=createGame(31);delete state.campaign.config;delete state.campaign.finalBossDefeated;
  const items=structuredClone(state.items),coordinates=state.map.nodes.map(node=>[node.id,node.x,node.y]);
  state.map.currentId='n0';moveTo(state,'n2');state.encounter.difficulty=10;state.encounter.enemyScale=999;state.encounter.rewardScale=999;
  assert.equal(validateState(state),true);assert.equal(state.campaign.config.sectorCount,10);
  assert.equal(state.encounter.difficulty,1);assert.equal(state.encounter.enemyScale,1);assert.equal(state.encounter.rewardScale,1);
  assert.deepEqual(state.items,items);assert.deepEqual(state.map.nodes.map(node=>[node.id,node.x,node.y]),coordinates);
  const once=JSON.stringify(state);assert.equal(validateState(state),true);assert.equal(JSON.stringify(state),once);
});
