import test from 'node:test';
import assert from 'node:assert/strict';
import { initFactions, changeFactionStanding } from '../src/factions.js';
import { configureTroops, defeatTroop, getTroops, initTroops, validateTroops } from '../src/troops.js';

function fixture(seed=42) {
  const state = {seed,day:5,sector:2,campaign:{config:{},storyFlags:{}}};
  initFactions(state.campaign);
  const node = {id:'n2',type:'combat',controllerId:'federation',lastInvestigationDay:4};
  return {state,node};
}
const reload = data => JSON.parse(JSON.stringify(data));
const raiders = {id:'raiders',factionId:'pirates',template:'pirates',respawn:[8,12]};

test('implicit AI patrols retain old cooldowns, single uses and cleared charts without a second roster', () => {
  const {state,node} = fixture();
  Object.assign(node,{cleared:true,lastActivityDay:3});
  initTroops(node);
  const read = day => getTroops(state,node,{day})[0];
  assert.equal(node.troops,undefined);
  assert.equal(read().defeats,1);
  assert.equal(read().remainingDays,1);
  assert.equal(read().intercepts,false);
  assert.equal(read(6).intercepts,true);
  assert.equal(read(6).factionId,'ai');
  assert.equal(defeatTroop(state,node,'patrol'),false);
  state.day = 6;
  assert.ok(defeatTroop(state,node,'patrol'));
  assert.equal(node.lastActivityDay,6);
  assert.equal(read().nextSpawnDay,9);
  assert.equal(read().defeats,2);
  assert.ok(validateTroops(node,state.day));
  assert.ok(configureTroops(node,[],state));
  assert.deepEqual(getTroops(state,node,{day:100}),[]);
  const legacy = {id:'n4',type:'combat',patrolMode:'once',cleared:true,lastActivityDay:4};
  assert.equal(getTroops(state,legacy,{day:100})[0].exhausted,true);
  assert.deepEqual(getTroops(state,{...legacy,finalBoss:true}),[]);
});

test('control, reputation, presence and trigger independently determine interception', () => {
  const {state,node} = fixture();
  assert.ok(configureTroops(node,[
    {id:'local',factionId:'controller',priority:5,respawn:5},
    {id:'guard',factionId:'ai',template:'guard',priority:8,trigger:'story',requiresFlag:'awaken'},
    {id:'escort',factionId:'guild',template:'caravan'},
  ],state));
  const byId = (id,options) => getTroops(state,node,options).find(t => t.id === id);
  assert.equal(byId('local').relation,'neutral');
  assert.equal(byId('local').present,true);
  assert.equal(byId('local').intercepts,false);
  assert.equal(defeatTroop(state,node,'local'),false);
  assert.ok(changeFactionStanding(state,'federation',100).ok);
  assert.equal(byId('local').relation,'friendly');
  assert.equal(byId('local',{controllerId:'ai'}).intercepts,true);
  assert.equal(byId('local',{controllerId:null}).present,false);
  assert.equal(byId('escort',{controllerId:'ai'}).factionId,'guild');
  assert.ok(changeFactionStanding(state,'federation',-200).ok);
  assert.equal(byId('local').intercepts,true);
  assert.equal(byId('guard').present,false);
  assert.equal(defeatTroop(state,node,'guard'),false);
  state.campaign.storyFlags.awaken = true;
  assert.equal(byId('guard').present,true);
  assert.equal(byId('guard').hostile,true);
  assert.equal(byId('guard').intercepts,false);
});

test('a victory consumes only the selected troop and locks a reproducible delay, separate from surveys', () => {
  const {state,node} = fixture();
  const definitions = [
    {id:'ruin',factionId:'beasts',respawn:null},
    {...raiders,priority:4,limit:2,difficultyRule:{enemy:{base:1,weights:{power:0.5}},reward:{base:3}}},
    {id:'local',factionId:'controller',respawn:5,priority:10},
  ];
  assert.ok(configureTroops(node,definitions,state));
  node.troops[1].contactInputs = {power:6};
  const read = () => getTroops(state,node);
  const before = read();
  assert.deepEqual(before.map(t=>t.id),['local','raiders','ruin']);
  assert.equal(before[1].contactInputs.power,6);
  assert.ok(validateTroops(node,state.day));
  const original = reload(node);
  assert.ok(defeatTroop(state,node,'raiders'));
  assert.ok(defeatTroop(state,original,'raiders'));
  assert.deepEqual(original,node);
  assert.equal(defeatTroop(state,node,'raiders'),false);
  const [local,pirates,ruin] = read();
  assert.equal(node.lastInvestigationDay,4);
  assert.deepEqual(local,before[0]);
  assert.deepEqual(ruin,before[2]);
  assert.equal(pirates.contactInputs,undefined);
  assert.equal(pirates.remaining,1);
  assert.ok(pirates.remainingDays >= 8 && pirates.remainingDays <= 12);
  assert.equal(getTroops(state,node,{day:pirates.nextSpawnDay-1})[1].intercepts,false);
  assert.equal(getTroops(state,node,{day:pirates.nextSpawnDay})[1].intercepts,true);
  assert.ok(defeatTroop(state,node,'ruin'));
  assert.equal(read()[2].exhausted,true);
  state.day = pirates.nextSpawnDay;
  assert.equal(read()[2].present,false);
  assert.ok(defeatTroop(state,node,'raiders'));
  assert.equal(read()[1].remaining,0);
  assert.equal(read()[1].nextSpawnDay,null);
  assert.equal(getTroops(state,node,{day:1000})[1].present,false);
  assert.ok(validateTroops(reload(node),state.day));
});

test('initial deployment rolls once per identity, with no rerolls from reading, sorting or reloading', () => {
  const results = new Set();
  for (let seed=1; seed<=30; seed++) {
    const {state,node} = fixture(seed);
    const definitions = [{...raiders,initialChance:0.5,difficultyRule:{enemy:{base:[1,3]}}},
      {id:'guard',factionId:'ai',limit:1,initialChance:0}];
    const reversed = {...node};
    assert.ok(configureTroops(node,definitions,state));
    assert.ok(configureTroops(reversed,definitions.toReversed(),state));
    assert.deepEqual(reversed.troops[1],node.troops[0]);
    const snapshot = reload(node);
    const [unit,absent] = getTroops(state,node);
    results.add(unit.present);
    assert.equal(absent.exhausted,true);
    if (!unit.present) assert.ok(unit.remainingDays >= 8 && unit.remainingDays <= 12);
    assert.equal(getTroops(state,reload(node),{day:unit.spawnedDay})[0].present,true);
    unit.respawn[0] = 42;
    definitions[0].difficultyRule.enemy.base[0] = 8;
    unit.difficultyRule.enemy.base[0] = 10;
    assert.deepEqual(node,snapshot);
    assert.ok(validateTroops(snapshot,state.day));
  }
  assert.equal(results.size,2);
});

test('invalid deployments do not replace a roster, and inconsistent saved cooldowns are rejected', () => {
  const {state,node} = fixture();
  assert.ok(configureTroops(node,[raiders],state));
  const expected = reload(node);
  for (const bad of [
    {id:''},{factionId:'unknown'},{template:'constructor'},{limit:0},{trigger:'always'},
    {initialChance:2},{requiresFlag:['flag']},{respawn:0},{respawn:Number.MAX_SAFE_INTEGER},{respawn:[12,8]},{respawn:[3,5,6]},
    {respawn:null,limit:2},{difficultyRule:{enemy:{base:[3,2]}}},
    {difficultyRule:{enemy:{weights:{wrong:1}}}},{difficultyRule:{enemy:{weights:{enemy:1}}}},
    {difficultyRule:{enemy:{max:99}}},{defeats:1},
  ]) assert.equal(configureTroops(node,[{...raiders,...bad}],state),false);
  assert.equal(configureTroops(node,[raiders,raiders],state),false);
  assert.deepEqual(node,expected);
  assert.ok(defeatTroop(state,node,'raiders'));
  for (const patch of [{spawnedDay:null},{spawnedDay:10},{spawnedDay:20},{lastDefeatDay:6},
    {defeats:-1},{defeats:2},{contactInputs:{power:4}},{factionId:'missing'}]) {
    const bad = reload(node);
    Object.assign(bad.troops[0],patch);
    assert.equal(validateTroops(bad,state.day),false);
  }
});
