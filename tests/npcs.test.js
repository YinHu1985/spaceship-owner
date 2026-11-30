import test from 'node:test';
import assert from 'node:assert/strict';
import {getCommercialNpcs,getNpc,getNpcDialogue,getNpcActions,getNpcInteractionPolicy} from '../src/npcs.js';

const stationState=()=>({seed:42,sector:1,day:1,encounter:null,map:{currentId:'n0',nodes:[{id:'n0',name:'泊湾空间站',type:'station'},{id:'n4',name:'白塔中继站',type:'station'},{id:'n2',name:'灰烬航道',type:'combat'}]}});

test('commercial roster deterministically exposes five independently addressable NPCs',()=>{
  const state=stationState(),before=JSON.stringify(state),roster=getCommercialNpcs(state);
  assert.deepEqual(roster,getCommercialNpcs(structuredClone(state)));
  assert.equal(JSON.stringify(state),before,'listing NPCs must not mutate the save');
  assert.equal(roster.length,5);
  assert.equal(new Set(roster.map(n=>n.id)).size,5);
  assert.equal(new Set(roster.map(n=>n.name)).size,5);
  assert.deepEqual(roster.map(n=>n.kind),['standard','traveler','traveler','traveler','traveler']);
  assert.deepEqual(roster.map(n=>n.stockRule),['standard','adventurer','adventurer','adventurer','adventurer']);
  for(const npc of roster){
    assert.match(npc.id,/^[A-Za-z0-9:._-]{1,100}$/);
    assert.deepEqual(getNpc(state,npc.id),npc);
    assert.ok(npc.name&&npc.role&&npc.bio&&npc.greeting&&npc.rumor);
    assert.ok(['vendor','pilot','mechanic','scout'].includes(npc.portrait));
    assert.ok(!['raven','cipher','vesper'].includes(npc.profileId),'removed brokers never enter the live roster');
  }
  roster[0].name='changed';
  assert.notEqual(getCommercialNpcs(state)[0].name,'changed','returned objects cannot mutate the canonical roster');
});

test('daily visitors rotate while local supplier identities stay consistent',()=>{
  const state=stationState(),first=getCommercialNpcs(state),visitorSets=new Set();
  for(let day=1;day<=20;day++){
    state.day=day;const roster=getCommercialNpcs(state);
    assert.equal(roster[0].profileId,first[0].profileId);
    visitorSets.add(roster.slice(1).map(n=>n.profileId).join(':'));
    if(day>1)assert.equal(getNpc(state,first[0].id),null,'yesterday\'s trade identity must be stale');
  }
  assert.ok(visitorSets.size>8,'daily rosters should vary across a voyage');
});

test('NPC access is constrained to the current peaceful station and voyage context',()=>{
  const state=stationState(),first=getCommercialNpcs(state);
  state.map.currentId='n4';
  assert.equal(getNpc(state,first[0].id),null);
  assert.equal(getCommercialNpcs(state).length,5);
  assert.ok(getCommercialNpcs(state).every(n=>n.locationId==='n4'));
  state.map.currentId='n0';state.sector=2;
  assert.equal(getNpc(state,first[0].id),null);
  state.sector=1;state.encounter={danger:1};
  assert.deepEqual(getCommercialNpcs(state),[]);
  assert.equal(getNpc(state,first[0].id),null);
  state.encounter=null;state.map.currentId='n2';
  assert.deepEqual(getCommercialNpcs(state),[]);
  state.map.currentId='missing';
  assert.deepEqual(getCommercialNpcs(state),[]);
});

test('all merchants share the dialogue entry and station protection policy',()=>{
  const state=stationState();
  for(const npc of getCommercialNpcs(state)){
    const greeting=getNpcDialogue(npc),chat=getNpcDialogue(npc,{topic:'chat'});
    assert.equal(greeting.title,npc.name);
    assert.equal(greeting.text,npc.greeting);
    assert.equal(chat.text,npc.rumor);
    assert.equal(getNpcDialogue(npc,{topic:'rumor'}).text,npc.rumor);
    assert.notEqual(chat.text,greeting.text);
    assert.deepEqual(greeting.actions.map(a=>a.id),['trade','chat','leave']);
    assert.equal(greeting.policy.protected,true);
    assert.equal(greeting.policy.canRob,false);
    assert.equal(greeting.policy.robberyEligible,false);
    assert.equal(greeting.policy.canTrade,true);
    assert.ok(greeting.context.includes('安全区'));
  }
});

test('future wilderness policy does not expose an unimplemented robbery action',()=>{
  const npc=getCommercialNpcs(stationState())[2];
  const wild=getNpcDialogue(npc,{scene:'wild'});
  assert.equal(wild.policy.protected,false);
  assert.equal(wild.policy.robberyEligible,true);
  assert.equal(wild.policy.canRob,false);
  assert.equal(wild.policy.canTrade,true);
  assert.equal(wild.actions.some(a=>a.id==='rob'),false);
  assert.equal(getNpcInteractionPolicy('unknown').canTrade,false);
  assert.deepEqual(getNpcActions(npc,{scene:'unknown'}).map(a=>a.id),['leave']);
  assert.equal(getNpcDialogue(null),null);
  assert.deepEqual(getNpcActions(null),[]);
});
