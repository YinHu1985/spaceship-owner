import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,generateMap,moveTo,newSector,escapeEncounter,completeBattle,discardPendingLoot,validateState,computeStats,getShop,repair,upgrade,switchConfiguration,transact} from '../src/game.js';
import {getCommercialNpcs} from '../src/npcs.js';
import {getCampaignPressureInfo,getOccupationInfo,isLocationServiceAvailable} from '../src/campaign-pressure.js';
import {rng} from '../src/random.js';

const pressure={preset:'custom',graceSteps:1,intervalSteps:1};
const won={victory:true,hull:100,kills:12,bosses:2};
function occupiedGame(seed=42,config={}) {
  const state=createGame(seed,{pressure,...config});
  state.npcs.steps=100;state.day=101;
  return state;
}
function neighbor(map,id) {
  const edge=map.edges.find(pair=>pair.includes(id));
  assert.ok(edge,`missing route into ${id}`);
  return edge.find(other=>other!==id);
}
function approach(state,node) {
  state.map.currentId=neighbor(state.map,node.id);
  const origin={sector:state.sector,nodeId:state.map.currentId};
  const result=moveTo(state,node.id);
  assert.equal(result.ok,true,result.message);
  return {result,origin};
}
function finishWin(state) {
  const result=completeBattle(state,won);assert.equal(result.ok,true,result.message);
  assert.equal(discardPendingLoot(state).ok,true);
  return result;
}
function canEscape(state) {return rng(`${state.encounter.seed}:escape`)()<computeStats(state).escapeChance;}

test('occupation intercepts station, salvage, anomaly, combat and gate visits before money, loot or fuel is awarded',()=>{
  for(const type of ['station','salvage','anomaly','combat','gate']) {
    const state=occupiedGame(),node=state.map.nodes.find(n=>n.type===type&&!n.finalBoss);
    assert.ok(node,`fixture has ${type}`);node.cleared=true;state.fuel=5;
    const before={credits:state.credits,scrap:state.scrap,steps:state.npcs.steps,difficulty:node.difficulty};
    const {result,origin}=approach(state,node);
    assert.equal(state.encounter.occupation,true,type);assert.equal(state.encounter.difficulty,10);assert.equal(state.encounter.enemyScale,3.88);
    assert.equal(state.encounter.baseDifficulty,before.difficulty);assert.equal(node.difficulty,before.difficulty);
    assert.deepEqual(state.encounter.retreat,origin);
    assert.deepEqual(result.income,{credits:0,scrap:0,fuel:0});assert.equal(state.credits,before.credits);assert.equal(state.scrap,before.scrap);
    assert.equal(state.pendingLoot.length,0);assert.equal(state.fuel,4);assert.equal(state.npcs.steps,before.steps+1);
    assert.equal(getCommercialNpcs(state).length,0);assert.equal(getShop(state).length,0);
    assert.equal(validateState(state),true,`occupied ${type} can be saved`);
  }
});

test('winning at an occupied port restores services and fuel for this visit, but leaving and returning requires another fight',()=>{
  const state=occupiedGame(),port=state.map.nodes.find(n=>n.type==='station'&&n.id!=='n0');
  state.fuel=3;approach(state,port);const steps=state.npcs.steps;
  const result=finishWin(state);
  assert.equal(state.npcs.steps,steps,'fighting does not advance the invasion clock');
  assert.equal(state.fuel,state.maxFuel);assert.ok(result.income.fuel>0);
  assert.equal(getOccupationInfo(state,port).occupied,true,'the global occupation remains');
  assert.equal(getOccupationInfo(state,port).clearedVisit,true);assert.equal(isLocationServiceAvailable(state),true);
  assert.ok(getCommercialNpcs(state).length>0);assert.ok(getShop(state).length>0);assert.equal(validateState(state),true);
  const neighborId=neighbor(state.map,port.id);
  assert.equal(moveTo(state,neighborId).ok,true);assert.equal(state.campaign.occupationClearance,undefined);
  finishWin(state);
  assert.equal(moveTo(state,port.id).ok,true);assert.equal(state.encounter.occupation,true);
  assert.equal(isLocationServiceAvailable(state),false);assert.equal(state.npcs.steps,steps+2);
});

test('pre-battle escape retreats from an occupied location without granting access or advancing another step',()=>{
  let state,origin;
  for(let seed=1;seed<=50;seed++) {
    const candidate=occupiedGame(seed),port=candidate.map.nodes.find(n=>n.type==='station'&&n.id!=='n0');
    const entry=approach(candidate,port);
    if(canEscape(candidate)){state=candidate;origin=entry.origin;break;}
  }
  assert.ok(state,'seeded escape fixture');
  const before={steps:state.npcs.steps,day:state.day,credits:state.credits};
  const result=escapeEncounter(state);
  assert.equal(result.ok,true);assert.equal(result.retreated,true);assert.equal(state.encounter,null);
  assert.equal(state.sector,origin.sector);assert.equal(state.map.currentId,origin.nodeId);
  assert.equal(state.npcs.steps,before.steps);assert.equal(state.day,before.day);assert.equal(state.credits,before.credits);
  assert.equal(state.campaign.occupationClearance,undefined);assert.equal(isLocationServiceAvailable(state),false);
  assert.equal(validateState(state),true);
});

test('an occupied arrival gate starts combat without refuelling and both escape paths restore the previous sector',()=>{
  for(const preBattle of [true,false]) {
    let state,sourceGate;
    for(let seed=1;seed<=50;seed++) {
      const candidate=occupiedGame(seed),gate=candidate.map.nodes.find(n=>n.type==='gate'&&n.targetSector===2);
      approach(candidate,gate);finishWin(candidate);candidate.fuel=2;
      const steps=candidate.npcs.steps,result=newSector(candidate);
      assert.equal(result.ok,true);assert.equal(candidate.npcs.steps,steps+1);assert.equal(candidate.sector,2);
      assert.equal(candidate.encounter.occupation,true);assert.equal(candidate.fuel,2);assert.equal(result.income.fuel,0);
      assert.deepEqual(candidate.encounter.retreat,{sector:1,nodeId:gate.id});
      assert.equal(validateState(candidate),true,'cross-sector retreat target survives validation');
      if(!preBattle||canEscape(candidate)){state=candidate;sourceGate=gate.id;break;}
    }
    assert.ok(state);const steps=state.npcs.steps;
    const result=preBattle?escapeEncounter(state):completeBattle(state,{escaped:true,victory:false,hull:70});
    assert.equal(result.ok,true);assert.equal(state.sector,1);assert.equal(state.map,state.sectorMaps[1]);assert.equal(state.map.currentId,sourceGate);
    assert.equal(state.npcs.steps,steps);assert.equal(state.encounter,null);assert.equal(isLocationServiceAvailable(state),false);
    assert.equal(newSector(state).ok,false,'a retreat does not reuse the consumed departure clearance');
    assert.equal(validateState(state),true);
  }
});

test('defeat when every known port is occupied provides emergency shelter with no trading or dock services',()=>{
  const state=occupiedGame(),node=state.map.nodes.find(n=>n.type==='combat');
  approach(state,node);const steps=state.npcs.steps,items=structuredClone(state.items),day=state.day;
  const result=completeBattle(state,{victory:false,hull:0,kills:0,bosses:0});
  assert.equal(result.ok,true);assert.equal(result.defeat,true);assert.equal(state.encounter,null);
  assert.equal(state.campaign.emergencyShelter,true);assert.equal(state.map.nodes.find(n=>n.id===state.map.currentId).type,'station');
  assert.equal(state.npcs.steps,steps);assert.equal(state.day,day+1);assert.ok(state.hull>0);assert.equal(state.fuel,state.maxFuel);
  assert.deepEqual(state.items,items);assert.equal(isLocationServiceAvailable(state),false);assert.equal(getCommercialNpcs(state).length,0);
  assert.equal(getShop(state).length,0);assert.equal(transact(state,{sellIds:[state.items.find(i=>i.x===null).id]}).ok,false);
  assert.equal(repair(state).ok,false);assert.equal(upgrade(state,'hull').ok,false);assert.equal(switchConfiguration(state,'freight').ok,false);
  assert.equal(validateState(state),true);
  const exit=neighbor(state.map,state.map.currentId);assert.equal(moveTo(state,exit).ok,true);
  assert.equal(state.campaign.emergencyShelter,undefined);assert.equal(state.encounter.occupation,true);
});

test('rescue prefers a known safe port over emergency shelter even across sector boundaries',()=>{
  const state=createGame(23,{pressure});
  state.sectorMaps[10]=generateMap(state.seed,10,state);
  state.npcs.steps=4;state.day=5;
  approach(state,state.map.nodes.find(n=>n.type==='combat'));
  assert.equal(state.encounter.occupation,true);
  const steps=state.npcs.steps;completeBattle(state,{victory:false,hull:0,kills:0,bosses:0});
  assert.equal(state.sector,10);assert.equal(state.map,state.sectorMaps[10]);assert.equal(state.campaign.emergencyShelter,undefined);
  assert.equal(state.encounter,null);assert.equal(state.npcs.steps,steps);assert.equal(isLocationServiceAvailable(state),true);assert.ok(getShop(state).length>0);
  assert.equal(validateState(state),true);
});

test('occupation save round trips retain real combat strength and reject forged retreat or visit-clearance records',()=>{
  const state=occupiedGame();approach(state,state.map.nodes.find(n=>n.type==='station'&&n.id!=='n0'));
  const original=structuredClone(state.encounter),reloaded=JSON.parse(JSON.stringify(state));
  reloaded.encounter.phase='combat';reloaded.encounter.enemyScale=999;reloaded.encounter.difficulty=1;
  assert.equal(validateState(reloaded),true);assert.equal(reloaded.encounter.occupation,true);assert.equal(reloaded.encounter.phase,'preparation');
  assert.equal(reloaded.encounter.difficulty,10);assert.equal(reloaded.encounter.enemyScale,3.88);assert.equal(reloaded.encounter.rewardScale,6.4);
  assert.equal(reloaded.encounter.seed,original.seed);assert.equal(reloaded.encounter.battleType,original.battleType);assert.deepEqual(reloaded.encounter.retreat,original.retreat);
  for(const mutate of [s=>s.encounter.retreat.nodeId=s.map.currentId,s=>s.encounter.retreat.sector=9,s=>s.encounter.retreat.nodeId='n999',s=>s.encounter.occupation='yes']) {
    const corrupt=structuredClone(state);mutate(corrupt);assert.equal(validateState(corrupt),false);
  }
  finishWin(reloaded);
  const valid=JSON.parse(JSON.stringify(reloaded));assert.equal(validateState(valid),true);assert.equal(isLocationServiceAvailable(valid),true);
  for(const mutate of [s=>s.campaign.occupationClearance.step--,s=>s.campaign.occupationClearance.nodeId='n999',s=>s.campaign.occupationClearance.sector=9]) {
    const corrupt=structuredClone(valid);mutate(corrupt);assert.equal(validateState(corrupt),false);
  }
});

test('only successful navigation advances occupation: rejected travel, menus, day changes, escape and battle do not',()=>{
  const state=createGame(19,{pressure:{preset:'custom',graceSteps:30,intervalSteps:2}});
  const before=getCampaignPressureInfo(state);
  state.day+=90;getShop(state);getCommercialNpcs(state);getCampaignPressureInfo(state);
  assert.equal(moveTo(state,state.map.currentId).ok,false);assert.equal(moveTo(state,'missing').ok,false);
  assert.deepEqual(getCampaignPressureInfo(state),before);
  state.fuel=0;const target=state.map.nodes.find(n=>n.type==='combat'&&n.id==='n2');
  const steps=state.npcs.steps,day=state.day;assert.equal(moveTo(state,target.id).ok,true);
  assert.equal(state.npcs.steps,steps+1);assert.equal(state.day,day+2,'fuel starvation affects days, not two invasion turns');
  assert.equal(moveTo(state,'n0').ok,false);assert.equal(state.npcs.steps,steps+1);
  finishWin(state);assert.equal(state.npcs.steps,steps+1);
  assert.equal(validateState(state),true);
});

test('destroying the final AI ends all occupation while keeping NPC inventories, balances and travel clock intact',()=>{
  const state=occupiedGame(51,{mode:'single',sectorCount:1,sectorSize:80}),final=state.map.nodes.find(n=>n.finalBoss);
  approach(state,final);assert.equal(state.encounter.finalBoss,true);assert.notEqual(state.encounter.occupation,true);
  const stocks=structuredClone(state.shops),funds=Object.fromEntries(Object.values(state.npcs.records).map(n=>[n.id,n.credits])),steps=state.npcs.steps;
  const result=completeBattle(state,won);
  assert.equal(result.ok,true);assert.equal(result.campaignCompleted,true);assert.equal(state.campaign.finalBossDefeated,true);
  assert.equal(state.npcs.steps,steps);assert.equal(getCampaignPressureInfo(state).enabled,false);
  assert.ok(state.map.nodes.every(n=>!getOccupationInfo(state,n).occupied));
  for(const [id,stock]of Object.entries(stocks))assert.deepEqual(state.shops[id],stock,`inventory ${id} was not refreshed`);
  for(const [id,credits]of Object.entries(funds))assert.equal(state.npcs.records[id].credits,credits,`balance ${id} was not refreshed`);
  assert.equal(discardPendingLoot(state).ok,true);assert.equal(validateState(state),true);
  const port=state.map.nodes.find(n=>n.type==='station');approach(state,port);
  assert.equal(state.encounter,null);assert.equal(isLocationServiceAvailable(state),true);assert.ok(getShop(state).length>0);
});
