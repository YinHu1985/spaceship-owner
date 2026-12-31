import { worldSteps } from '../src/world-clock.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG, createGame, moveTo, getInvestigationInfo, investigate, visitEvent, validateState, completeBattle } from '../src/domain.js';
import { getCommercialNpcs } from '../src/npcs.js';
import { EVENT_CATALOG } from '../src/event-catalog.js';

function reload(state) {
  const copy = JSON.parse(JSON.stringify(state));
  assert.ok(validateState(copy));
  return copy;
}

function unchanged(state, command) {
  const before = JSON.stringify(state);
  assert.equal(command().ok,false);
  assert.equal(JSON.stringify(state),before);
}

function at(seed, nodeId) {
  const state = createGame(seed);
  assert.ok(moveTo(state,nodeId).ok);
  return state;
}

test('all survey stories are reachable, deterministic and have a free alternative even with an empty purse', () => {
  const seen = new Set();
  for (const [site,seeds] of [['n1',[40,32,0,45,134,38,43,12]], ['n3',[2,3,0,1,48,14,31,55]]]) {
    for (const seed of seeds) {
      const state = at(seed,site);
      state.hull = 43;
      const before = JSON.stringify(state);
      const {event} = investigate(state);
      assert.equal(event.trigger,'investigation');
      assert.equal(JSON.stringify(state),before);
      assert.deepEqual(investigate(reload(state)).event,event);
      seen.add(event.id);
      const empty = reload(state);
      empty.credits = empty.scrap = 0;
      empty.hull = 120;
      assert.ok(investigate(empty).event.choices.some(choice => !choice.disabledReason && !choice.battle));
      assert.equal(new Set(event.choices.map(choice=>choice.id)).size,event.choices.length);
      for (const choice of event.choices) {
        const s = reload(state), selection = {key:event.key,choiceId:choice.id};
        const result = investigate(s,site,selection);
        assert.ok(result.ok, event.title + ' / ' + choice.label);
        assert.equal(s.hull,state.hull+(choice.repair||0));
        assert.equal(choice.cost?.scrap,undefined);
        assert.equal(s.scrap,state.scrap+(choice.scrap||0));
        assert.equal(s.credits,state.credits+(choice.credits||0)-(choice.cost?.credits||0));
        assert.deepEqual(s.pendingLoot.map(item=>item.type),choice.items||[]);
        assert.ok(s.pendingLoot.every(item=>!['refit_core','refit_singularity'].includes(item.type)));
        assert.deepEqual(s.pendingLoot.map(item=>item.affixes || {}),(choice.itemRolls||[]).map(item=>item.affixes));
        assert.ok(s.pendingLoot.every(({type}) => !CATALOG[type].untradeable && CATALOG[type].rarity!=='red' && CATALOG[type].category!=='commodity'));
        assert.equal(new Set(s.pendingLoot.map(item=>item.id)).size,s.pendingLoot.length);
        assert.equal(!!s.encounter,!!choice.battle);
        assert.equal(s.day,state.day);
        assert.equal(worldSteps(s),worldSteps(state));
        assert.equal(getInvestigationInfo(s).remainingDays,3);
        const saved = reload(s);
        unchanged(saved,()=>investigate(saved,site,selection));
      }
    }
  }
  const definitions = EVENT_CATALOG.filter(def=>def.trigger==='investigation');
  assert.equal(seen.size,definitions.length);
  assert.deepEqual(seen,new Set(definitions.map(def=>def.id)));
});

test('selection keys and live costs are checked before issuing multi-item rewards or spending any resource', () => {
  const s = at(48,'n3');
  const {event} = investigate(s);
  const selection = {key:event.key,choiceId:'electric'};
  const choose = () => investigate(s,'n3',selection);
  unchanged(s,()=>investigate(s,'n3',{...selection,key:'old'}));
  s.credits = 39;
  assert.match(investigate(s).event.choices.find(o=>o.id==='electric').disabledReason,/信用点/);
  unchanged(s,choose);
  s.credits = 40;
  const next = s.nextId;
  s.nextId = Number.MAX_SAFE_INTEGER-2;
  unchanged(s,choose);
  s.nextId = next;
  const preview = event.choices.find(o=>o.id==='electric');
  preview.cost.credits = 0;
  preview.items[0] = 'siegebeam';
  assert.ok(choose().ok);
  assert.equal(s.credits,0);
  assert.deepEqual(s.pendingLoot.map(item=>item.type),['refit_conductor','refit_conductor','refit_optics']);
  assert.equal(s.nextId,next+3);
});

test('repair caps at actual damage and still issues a receipt when no items or funds are gained', () => {
  const state = at(0,'n3');
  const {event} = investigate(state);
  const choose = () => investigate(state,'n3',{key:event.key,choiceId:'feed'});
  assert.match(event.choices.find(o=>o.id==='feed').disabledReason,/已满/);
  unchanged(state,choose);
  state.hull = 113;
  state.scrap = 0;
  assert.equal(investigate(state).event.choices.find(o=>o.id==='feed').repair,7);
  const result = choose();
  assert.ok(result.receipt);
  assert.equal(result.eventTitle,event.title);
  assert.match(result.message,/修复舰体 7 点/);
  assert.doesNotMatch(result.message,/消耗/);
  assert.deepEqual([state.hull,state.scrap],[120,0]);
});

test('a full operation log leaves other investigation rewards available',()=>{
  const state=at(48,'n3');
  state.scrap=1e12;
  const {event}=investigate(state);
  const option=event.choices.find(c=>c.id==='clock');
  assert.equal(option.scrap,0);
  const result=investigate(state,'n3',{key:event.key,choiceId:option.id});
  assert.ok(result.ok);
  assert.ok(result.income.credits>0);
  assert.equal(result.income.scrap,0);
  assert.equal(reload(state).scrap,1e12);
});

test('crystal growth and resonance testing pay ordinary materials, never dismantling cores',()=>{
  for(const [seed,site,choiceId,material] of [[43,'n1','grow','refit_optics'],[31,'n3','sample','refit_actuator']]){
    const state=at(seed,site);
    state.credits=0;
    const {event}=investigate(state);
    const result=investigate(state,site,{key:event.key,choiceId});
    assert.ok(result.ok,event.id);
    assert.deepEqual(state.pendingLoot.map(item=>item.type),[material,material]);
    assert.doesNotMatch(result.message,/晶核/);
    assert.equal(state.scrap,0);
    assert.equal(reload(state).pendingLoot[0].type,material);
  }
});

test('an event cannot grant either core directly even alongside valid cargo',()=>{
  const state=at(43,'n1');
  const catalog=[{
    id:'invalid-core',trigger:'investigation',nodeType:'salvage',title:'测试',
    choices:()=>['refit_core','refit_singularity'].map(id=>({id,items:['refit_conductor',id]})),
  }];
  const {event}=investigate(state,'n1',null,catalog);
  for(const choice of event.choices){
    assert.ok(choice.disabledReason);
    unchanged(state,()=>investigate(state,'n1',{key:event.key,choiceId:choice.id},catalog));
  }
});

test('taking the bait opens a resumable preparation and pays only for victory', () => {
  const state = at(3,'n3');
  const {event} = investigate(state);
  assert.equal(event.id,'false_distress');
  const before = [state.credits,state.scrap,state.nextId];
  const result = investigate(state,'n3',{key:event.key,choiceId:'answer'});
  assert.ok(result.ok && !result.receipt);
  assert.deepEqual([state.credits,state.scrap,state.nextId],before);
  const restored = reload(state);
  assert.equal(restored.encounter.phase,'preparation');
  assert.equal(restored.encounter.investigationChallenge.title,event.title);
  assert.match(restored.encounter.investigationChallenge.outcome,/呼救声/);
  const invalid = structuredClone(restored);
  invalid.encounter.investigationChallenge.title = [];
  assert.equal(validateState(invalid),false);
  assert.ok(completeBattle(restored,{escaped:true,hull:91}).ok);
  assert.equal(restored.pendingLoot.length,0);
  assert.equal(investigate(restored).ok,false);
  assert.equal(getInvestigationInfo(restored).remainingDays,3);
  assert.ok(completeBattle(state,{victory:true,hull:88}).ok);
  assert.ok(state.pendingLoot.length && state.credits>before[0]);
  assert.ok(validateState(state));
});

test('dialogue and entry events validate local contacts, persist once per visit and cannot replay after travel', () => {
  const state = createGame(42);
  const roster = getCommercialNpcs(state), owner = roster[0], traveler = roster.find(n=>n.kind==='traveler');
  const talk = {trigger:'npc-dialogue',nodeId:'n0',facility:'shop',npcId:owner.id};
  const entry = {trigger:'location-enter',nodeId:'n0',facility:'shop'};
  const catalog = [
    {trigger:'npc-dialogue',npcKind:'standard',id:'offer',title:'旧识',choices:({npc})=>[{id:'yes',label:npc.name,credits:20}]},
    {trigger:'location-enter',facility:'shop',id:'door',title:'开市',choices:()=>[{id:'yes',label:'领取',scrap:2}]},
  ];
  const run = (s,context,selection=null) => visitEvent(s,context,selection,catalog);
  assert.equal(visitEvent(state,talk).event,null);
  assert.equal(visitEvent(state,entry).event.id,'impounded_ship');
  for (const context of [{...entry,nodeId:'n1'},{...talk,facility:'market'},{...talk,npcId:traveler.id},{...entry,facility:'gate'}])
    unchanged(state,()=>run(state,context));
  assert.equal(run(state,{...entry,facility:'yard'}).event,null);
  const discussion = run(state,talk).event;
  assert.equal(discussion.choices[0].label,owner.name);
  const choice = {key:discussion.key,choiceId:'yes'};
  unchanged(state,()=>run(state,entry,choice));
  assert.ok(run(state,talk,choice).ok);
  const copy = reload(state);
  assert.equal(run(copy,talk).event,null);
  unchanged(copy,()=>run(copy,talk,choice));
  const {event} = run(copy,entry);
  assert.equal(event.id,'door');
  assert.ok(run(copy,entry,{key:event.key,choiceId:'yes'}).ok);
  assert.equal(run(reload(copy),entry).event,null);
  for(const visitEvents of [{step:999,completed:[]},{step:0,completed:['a','a']},{step:0,completed:'bad'}]){
    const invalid = structuredClone(copy);
    invalid.campaign.visitEvents = visitEvents;
    assert.equal(validateState(invalid),false);
  }
  assert.ok(moveTo(copy,'n1').ok && moveTo(copy,'n0').ok);
  assert.notEqual(run(copy,talk).event.key,choice.key);
  unchanged(copy,()=>run(copy,talk,choice));
});
