import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame, getArrivalInfo, getGateArrivalInfo, configureTroops, moveTo, completeBattle, discardPendingLoot,
  getCampaignPressureInfo, getInvestigationInfo, investigate, changeFactionStanding,
  getShop, getContractBoard, setDocked, validateState, triggerStoryEncounter, newSector,
  toCargo, setTerritoryControl, isLocationServiceAvailable, getPatrolInfo,
} from '../src/domain.js';
import { advanceWorldTime } from '../src/campaign-operations.js';
import { renderBattleOutcome } from '../src/ui/views/battle-outcome.js';
import { gateExitAlert } from '../src/ui/views/contact-intel.js';
import { findRoute } from '../src/routes.js';

const game = () => createGame(42,{pressure:{preset:'off'}});
const copy = state => JSON.parse(JSON.stringify(state));
function reload(state) {
  const saved = copy(state);
  assert.ok(validateState(saved));
  assert.deepEqual(saved, state);
  return saved;
}

function move(state,id) {
  const node=state.map.nodes.find(n=>n.id===id);
  const before=structuredClone(state);
  const {threat}=getArrivalInfo(state,node,{day:state.day+1});
  assert.deepEqual(state,before);
  const result=moveTo(state,id);
  assert.ok(result.ok,result.message);
  for (const key of ['source','troopId','factionId','difficulty']) {
    assert.equal(state.encounter?.[key],threat?.[key],id+' '+key);
  }
}
function win(state) {
  const result=completeBattle(state,{victory:true,hull:100,kills:7,bosses:1});
  assert.ok(result.ok,result.message);
  return result;
}

test('the same city admits allies, intercepts enemies and stays usable after evading its guard',()=>{
  let s=game();
  const home=s.map.nodes[0];
  assert.ok(configureTroops(home,[{id:'guard',factionId:'controller',respawn:5}],s));
  for(const delta of [0,40,-80]){
    assert.ok(changeFactionStanding(s,'federation',delta).ok);
    move(s,'n1');move(s,'n0');
    assert.equal(!!s.encounter,delta<0);
  }
  assert.equal(s.encounter.factionId,'federation');
  assert.equal(setDocked(s,true).ok,false);
  assert.equal(changeFactionStanding(s,'federation',90).ok,false);
  s=reload(s);
  assert.ok(completeBattle(s,{escaped:true,hull:76}).ok);
  assert.equal(s.map.currentId,'n0');
  assert.equal(s.map.nodes[0].troops[0].defeats,0);
  assert.ok(setDocked(s,true).ok);
  assert.ok(getShop(s).length);
  assert.ok(getContractBoard(s).offers.length);
  assert.ok(setTerritoryControl(s,s.map.nodes[0],'guild').ok);
  move(s,'n1');move(s,'n0');
  assert.equal(s.encounter,null);
  assert.equal(getArrivalInfo(s,s.map.nodes[0]).troops[0].factionId,'guild');
  reload(s);
});

test('priority contacts retain the route, both rewards and a separate investigation opportunity',()=>{
  let s=game();
  const node=s.map.nodes[3], originalSurvey=getInvestigationInfo(s,node);
  assert.ok(originalSurvey.ready);
  assert.ok(configureTroops(node,[
    {id:'pirates',factionId:'pirates',respawn:[8,12],priority:2},
    {id:'local',factionId:'federation',priority:30},
    {id:'keeper',factionId:'ai',template:'guard',respawn:null,priority:12,difficultyRule:{enemy:{base:9},reward:{base:3}}},
  ],s));
  move(s,node.id);
  assert.equal(s.encounter.troopId,'keeper');
  assert.equal(s.encounter.difficulty,9);
  assert.equal(s.encounter.rewardDifficulty,3);
  s.encounter.routeDestination='n8';
  const firstSeed=s.encounter.seed, before={credits:s.credits,scrap:s.scrap};
  const first=win(s);
  assert.match(renderBattleOutcome({state:s,settlement:first,result:{victory:true},before}),/准备下一场战斗/);
  assert.equal(s.encounter.troopId,'pirates');
  assert.equal(configureTroops(node,[],s),false);
  assert.equal(s.encounter.routeDestination,'n8');
  assert.notEqual(s.encounter.seed,firstSeed);
  assert.equal(s.pendingLoot[0].id,first.loot[0].id);
  assert.deepEqual(node.troops.map(t=>t.defeats),[0,0,1]);
  assert.equal(investigate(s).ok,false);
  s=reload(s);
  const second=win(s);
  assert.equal(s.encounter,null);
  assert.equal(s.day,2);
  assert.deepEqual(s.pendingLoot.map(t=>t.id),[first.loot[0].id,second.loot[0].id]);
  assert.equal(getCampaignPressureInfo(s).passageRemaining,0);
  assert.deepEqual(getInvestigationInfo(s),originalSurvey);
  const units=copy(s.map.nodes[3].troops);
  assert.ok(units[0].spawnedDay>=10&&units[0].spawnedDay<=14);
  assert.equal(units[2].spawnedDay,null);
  discardPendingLoot(s);
  assert.ok(investigate(s).ok);
  assert.equal(s.encounter.source,'investigation');
  assert.equal(s.encounter.troopId,null);
  s=reload(s);
  win(s);
  assert.deepEqual(s.map.nodes[3].troops,units);
  assert.ok(getInvestigationInfo(s).remainingDays>0);
});

test('AI occupation overrides control and patrols, only blockade victories buy time',()=>{
  let s=createGame(77,{pressure:{preset:'custom',graceSteps:6,intervalSteps:1,restSteps:0}});
  move(s,'n2');
  assert.equal(s.encounter.source,'patrol');
  assert.equal(s.encounter.factionId,'ai');
  win(s);discardPendingLoot(s);
  assert.equal(s.campaign.occupationClearance,undefined);
  assert.deepEqual(s.campaign.invasion.delays,{});
  move(s,'n0');
  const node=s.map.nodes[2];
  assert.ok(setTerritoryControl(s,node,'guild').ok);
  assert.ok(configureTroops(node,[{id:'watch',factionId:'controller',respawn:null}],s));
  advanceWorldTime(s,40);
  const original=copy(node.troops);
  move(s,node.id);
  assert.equal(getArrivalInfo(s,node).territory.controllerId,'ai');
  assert.equal(s.encounter.source,'occupation');
  assert.equal(s.encounter.bossCount,2);
  assert.equal(s.encounter.troopId,null);
  s=reload(s);
  win(s);discardPendingLoot(s);
  assert.equal(getCampaignPressureInfo(s).passageRemaining,2);
  assert.ok(isLocationServiceAvailable(s));
  move(s,'n0');move(s,node.id);
  assert.equal(s.encounter,null);
  assert.deepEqual(s.map.nodes[2].troops,original);
  assert.equal(s.map.nodes[2].controllerId,'guild');
  move(s,'n0');
  assert.equal(s.encounter.source,'occupation');
  assert.ok(completeBattle(s,{escaped:true,hull:65}).ok);
  assert.equal(s.map.currentId,node.id);
  reload(s);
});

test('a scripted guard cannot be attacked early, never intercepts arrivals, and stays after a defeat',()=>{
  let s=game();
  const node=s.map.nodes[1];
  assert.ok(configureTroops(node,[
    {id:'ruin',trigger:'story',factionId:'ai',template:'guard',requiresFlag:'story:gate',respawn:null},
    {id:'ally',trigger:'story',factionId:'guild'},
  ],s));
  move(s,node.id);
  assert.equal(s.encounter,null);
  assert.equal(triggerStoryEncounter(s,'ally').ok,false);
  assert.equal(triggerStoryEncounter(s,'ruin').ok,false);
  s.campaign.storyFlags['story:gate']=true;
  assert.equal(getArrivalInfo(s,node).threat,null);
  assert.ok(triggerStoryEncounter(s,'ruin').ok);
  assert.equal(s.encounter.source,'story');
  s=reload(s);
  assert.ok(completeBattle(s,{victory:false,hull:0}).defeat);
  assert.equal(s.map.nodes[1].troops[0].defeats,0);
  move(s,node.id);
  assert.ok(triggerStoryEncounter(s,'ruin').ok);
  win(s);discardPendingLoot(s);
  assert.equal(triggerStoryEncounter(s,'ruin').ok,false);
  reload(s);
});

test('flagship power is sampled once per group, raw imported scalars cannot change the reward',()=>{
  let s=game();
  const node=s.map.nodes[2];
  assert.ok(configureTroops(node,[{id:'hunters',factionId:'pirates',respawn:3,
    difficultyRule:{enemy:{weights:{power:1}},reward:{weights:{enemy:0.5}}}}],s));
  move(s,'n2');
  const briefing=copy(s.encounter);
  assert.ok(briefing.contactInputs.power>1);
  assert.ok(toCargo(s,s.items.find(i=>i.type==='beam').id).ok);
  Object.assign(s.encounter,{difficulty:10,enemyScale:999,rewardScale:999});
  assert.ok(validateState(s));
  assert.deepEqual(s.encounter,briefing);
  assert.ok(completeBattle(s,{escaped:true,hull:88}).ok);
  s=reload(s);
  move(s,'n0');move(s,'n2');
  assert.equal(s.encounter.contactInputs.power,briefing.contactInputs.power);
  win(s);discardPendingLoot(s);
  assert.equal(s.map.nodes[2].troops[0].contactInputs,undefined);
  move(s,'n0');move(s,'n1');move(s,'n0');move(s,'n2');
  assert.ok(s.encounter.contactInputs.power<briefing.contactInputs.power);
  reload(s);
});

test('a gate arrival uses the destination roster even if the origin has the same node ID',()=>{
  let s=game();
  const gate=s.map.nodes.find(n=>n.type==='gate');
  for(const id of findRoute(s.map,gate.id).slice(1)){
    move(s,id);
    if(s.encounter){win(s);discardPendingLoot(s);}
  }
  assert.ok(configureTroops(gate,[{id:'customs',factionId:'pirates',respawn:null}],s));
  const before=structuredClone(s);
  assert.equal(getGateArrivalInfo(s,gate).threat,null);
  assert.deepEqual(s,before);
  assert.ok(newSector(s).ok);
  assert.equal(s.encounter,null);
  s=reload(s);
  const back=s.map.nodes.find(n=>n.id===s.map.currentId);
  assert.equal(getGateArrivalInfo(s,back).threat.troopId,'customs');
  assert.match(gateExitAlert(s,back),/跃迁出口 · 海盗团 1 级拦截/);
  assert.ok(newSector(s).ok);
  assert.equal(s.encounter.troopId,'customs');
  assert.equal(s.encounter.mapId,'sector:1');
  s=reload(s);
  win(s);
  assert.equal(s.sectorMaps[1].nodes.find(n=>n.id===gate.id).troops[0].defeats,1);
});

test('pre-faction saves gain identities without resetting patrols, forged contact and roster data is rejected',()=>{
  const s=game();
  move(s,'n2');
  const legacy=copy(s);
  delete legacy.campaign.factions;
  for(const key of ['source','troopId','factionId','template']) delete legacy.encounter[key];
  for(const map of [legacy.map,...Object.values(legacy.sectorMaps)])for(const node of map.nodes){
    delete node.ownerId;delete node.controllerId;
  }
  assert.ok(validateState(legacy));
  assert.deepEqual(legacy,s);
  win(legacy);discardPendingLoot(legacy);
  assert.equal(getPatrolInfo(legacy).remainingDays,3);
  for (const patch of [{troopId:'not-present'},{source:'occupation'},{factionId:'guild'},{template:'guard'},{contactInputs:{power:10}}]){
    const invalid=copy(s);
    Object.assign(invalid.encounter,patch);
    assert.equal(validateState(invalid),false);
  }
  const bad=copy(s);
  bad.map.nodes[2].troops=[{id:'first',factionId:'ai',spawnedDay:-1}];
  assert.equal(validateState(bad),false);
});

test('legacy beacon ambush outside a survey site can be resumed without creating a new investigation',()=>{
  const s=createGame(0);
  for(const node of s.map.nodes.filter(n=>n.type==='anomaly')){
    delete node.investigationMode;delete node.patrolMode;delete node.investigationSite;
  }
  assert.ok(validateState(s));
  const beacon=s.map.nodes.find(n=>n.type==='anomaly'&&!n.investigationSite);
  assert.ok(beacon);
  s.map.currentId=beacon.id;
  s.docked=false;
  s.encounter={nodeId:beacon.id,danger:1,bossCount:1,seed:100};
  assert.ok(validateState(s));
  assert.equal(s.encounter.source,'investigation');
  assert.ok(!getInvestigationInfo(s).eligible);
  const restored=reload(s);
  win(restored);
  assert.ok(!getInvestigationInfo(restored).eligible);
});

test('a later patrol in a group can recover en route, even when the first is already present',()=>{
  const s=game(), node=s.map.nodes[2];
  assert.ok(configureTroops(node,[
    {id:'first',factionId:'pirates',priority:10,respawn:1},
    {id:'second',factionId:'ai',initialChance:0,respawn:3},
  ],s));
  assert.equal(getArrivalInfo(s,node,{day:3}).recovering,false);
  const arrival=getArrivalInfo(s,node,{day:4});
  assert.equal(arrival.recovering,true);
  assert.equal(arrival.threat.troopId,'first');
  move(s,'n1');move(s,'n0');move(s,'n2');
  win(s);
  assert.equal(s.encounter.troopId,'second');
});

test('a patrol retains sampled story and progress factors through retreat and unrelated battles',()=>{
  let s=game();
  assert.ok(configureTroops(s.map.nodes[1],[{id:'team',factionId:'pirates',respawn:3,
    difficultyRule:{enemy:{base:1,weights:{milestones:1,story:1}}}}],s));
  move(s,'n1');
  assert.equal(s.encounter.difficulty,1);
  assert.ok(completeBattle(s,{escaped:true,hull:76}).ok);
  move(s,'n0');move(s,'n2');win(s);discardPendingLoot(s);
  s.campaign.storyFlags['story:sample']=true;
  s=reload(s);
  move(s,'n0');move(s,'n1');
  assert.equal(s.encounter.difficulty,1);
  win(s);discardPendingLoot(s);
  advanceWorldTime(s);
  move(s,'n0');move(s,'n1');
  assert.equal(s.encounter.difficulty,4);
  reload(s);
});
