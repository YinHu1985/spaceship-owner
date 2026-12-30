import test from 'node:test';
import assert from 'node:assert/strict';
import { buyShip, createGame, pilotShip } from '../src/domain.js';
import { getOfficer } from '../src/officers.js';
import { HULL_TYPES } from '../src/hull-types.js';
import { renderStoryFrame } from '../src/ui/views/story.js';
import { tutorialScript } from '../src/ui/views/tutorial.js';

const topics=[
  'port','shop','market','yard','arena','arenaAfter','map','station','salvage','anomaly',
  'combat','gate','battleBefore','battleAfter','retreat','invasion','occupation','trade',
  'hangar','fleet','upgrade','refit','contracts','loot','sectors',
];

test('each tutorial is a short, non-mutating story using the current officer',()=>{
  const state=createGame(42);
  const before=structuredClone(state);
  for(const topic of topics){
    const script=tutorialScript(state,topic,{victory:true});
    assert.ok(script.title,topic);
    assert.equal(script.source,'副官教程');
    assert.equal(script.speaker.portrait,getOfficer(state.ship.hullType).portrait);
    assert.ok(script.lines.length>=1&&script.lines.length<=(topic==='invasion'?3:2),topic);
    script.lines.forEach(({text},i)=>{
      assert.ok(text.trim());
      assert.ok(renderStoryFrame(script,i).includes(text),topic);
    });
  }
  assert.equal(tutorialScript(state,'missing'),null);
  assert.deepEqual(state,before);
});

test('switching flagship changes the lecturer, ability tip and first invasion call',()=>{
  const state=createGame(42);
  state.credits=100000;
  for(const hullType of Object.keys(HULL_TYPES)){
    state.fleet.parts[hullType]=3;
    const purchased=buyShip(state,hullType);
    assert.ok(purchased.ok);
    assert.ok(pilotShip(state,purchased.shipId).ok);
    const officer=getOfficer(hullType);
    const battle=tutorialScript(state,'battleBefore');
    assert.equal(battle.speaker.name,officer.name);
    assert.ok(battle.lines.some(line=>line.text.includes(HULL_TYPES[hullType].abilityName)));
    const alarm=tutorialScript(state,'invasion');
    assert.equal(alarm.speaker.id,hullType);
    assert.equal(alarm.lines[0].text,officer.lines.warning);
  }
});

test('the first port suggests a different first move for each starting budget',()=>{
  const advice=start=>tutorialScript(createGame(42,{start}),'port').lines[0].text;
  assert.match(advice('standard'),/商店街.*港口委托/);
  assert.match(advice('mobilize'),/动员款.*船坞/);
  assert.match(advice('salvage'),/港口委托.*打捞/);
});

test('invasion timing matches the voyage and disabled campaigns have no first-wave call',()=>{
  const config={mode:'single',sectorCount:1,sectorSize:50};
  const state=createGame(42,{...config,pressure:{preset:'custom',graceSteps:11,intervalSteps:7}});
  const lines=tutorialScript(state,'invasion').lines;
  assert.match(lines[1].text,/10 级/);
  assert.match(lines[2].text,/7 步/);
  assert.doesNotMatch(tutorialScript(state,'sectors').lines[0].text,/跃迁/);
  state.campaign.finalBossDefeated=true;
  assert.equal(tutorialScript(state,'invasion'),null);
  const peaceful=createGame(42,{...config,pressure:{preset:'off'}});
  assert.equal(tutorialScript(peaceful,'invasion'),null);
});

test('battle debrief distinguishes rescue, direct rewards, pending loot and retreat',()=>{
  const state=createGame(42);
  const text=(victory)=>tutorialScript(state,'battleAfter',{victory}).lines.map(line=>line.text).join('');
  assert.match(text(false),/救援/);
  assert.match(text(true),/没有待入仓/);
  state.pendingLoot.push(state.items[0]);
  assert.match(text(true),/战利品装入货仓/);
  assert.match(tutorialScript(state,'retreat').lines[0].text,/没有战利品/);
});
