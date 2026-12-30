import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, moveTo, validateState, buyShip, pilotShip } from '../src/domain.js';
import { createUIState } from '../src/ui/model.js';
import { createTutorialController } from '../src/ui/controllers/tutorial-controller.js';

function fixture(){
  const state=createGame(42);
  const ui=createUIState(state);
  ui.screen='game';
  const calls=[],saves=[],busy={map:false,battle:false,story:false};
  let accepted=true;
  const guide=createTutorialController({
    getState:()=>state,getUI:()=>ui,
    story:{isActive:()=>busy.story,play:(script,onEnd)=>{if(accepted)calls.push({script,onEnd});return accepted;}},
    map:{isActive:()=>busy.map},battle:{isActive:()=>busy.battle},
    persist:()=>saves.push(JSON.parse(JSON.stringify(state))),
  });
  const visit=async changes=>{
    Object.assign(ui,changes);
    guide.schedule();guide.schedule();
    await Promise.resolve();
  };
  return {state,ui,guide,calls,saves,visit,busy,accept:value=>{accepted=value;}};
}

test('only a real, actionable arrival counts, never a preview, an event underlay or a passing hop',async()=>{
  const {state,visit,calls,saves,busy}=fixture();
  const seen=state.campaign.storyFlags;
  await visit({page:'map',serviceOrigin:{page:'commercial'},node:'n1'});
  assert.equal(calls.length,0);
  state.docked=false;
  await visit({serviceOrigin:null});
  assert.deepEqual(Object.keys(seen),['tutorial:map']);
  const site=state.map.nodes.find(n=>n.type==='salvage');
  state.map.currentId=site.id;
  busy.map=true;
  await visit({node:site.id});
  busy.map=false;
  await visit({modal:'event-modal'});
  assert.equal(calls.length,1);
  await visit({modal:null});
  assert.ok(seen['tutorial:salvage']);
  for(const type of ['anomaly','gate','station']){
    state.map.currentId=state.map.nodes.find(n=>n.type===type).id;
    state.day++;
    await visit({});
    assert.ok(seen['tutorial:'+type],type);
    await visit({});
  }
  assert.equal(calls.length,5);
  assert.equal(saves.length,5);
  await visit({mapView:'sectors'});
  assert.ok(seen['tutorial:sectors']);
});

test('a patrol and the first battle share a single briefing, with separate lessons for occupation and loot',async()=>{
  const {state,calls,saves,visit,guide}=fixture();
  assert.ok(moveTo(state,'n2').ok);
  await visit({page:'map',modal:'encounter-modal'});
  assert.equal(calls.length,1);
  const flags=state.campaign.storyFlags;
  assert.ok(flags['tutorial:battleBefore']&&flags['tutorial:combat']);
  assert.ok(validateState(saves[0]));
  await visit({modal:'formation-modal'});
  await visit({modal:'encounter-modal'});
  assert.equal(calls.length,1);
  state.encounter.occupation=true;
  await visit({});
  assert.ok(flags['tutorial:occupation']);
  assert.equal(calls.length,2);
  state.encounter=null;
  assert.ok(guide.afterBattle('battleAfter',{victory:true}));
  assert.equal(guide.afterBattle('battleAfter',{victory:false}),false);
  await visit({modal:'loot-modal'});
  assert.ok(flags['tutorial:loot']);
  assert.equal(calls.length,4);
});

test('the current flagship gives each lesson, with no progress for a disabled or preempted guide',async()=>{
  const {state,calls,saves,visit,busy,accept,guide}=fixture();
  await visit({page:'fleet'});
  const original=calls[0].script.speaker.id;
  state.credits=5000;
  state.fleet.parts.guardian=3;
  assert.ok(pilotShip(state,buyShip(state,'guardian').shipId).ok);
  await visit({page:'hangar',tutorials:false});
  busy.story=true;
  await visit({tutorials:true});
  busy.story=false;accept(false);
  await visit({});
  assert.equal(saves.length,1);
  accept(true);
  await visit({});
  assert.equal(calls[1].script.speaker.id,'guardian');
  assert.notEqual(original,'guardian');
  assert.ok(validateState(saves.at(-1)));
  for(const page of ['upgrade','trade','refit']){
    await visit({page});await visit({page});
    assert.ok(state.campaign.storyFlags['tutorial:'+page]);
  }
  await visit({modal:'contract-modal'});
  assert.ok(state.campaign.storyFlags['tutorial:contracts']);
  const count=saves.length;
  const pending=visit({page:'commercial',modal:null});
  guide.destroy();
  await pending;
  assert.equal(saves.length,count);
});

test('first invasion can be skipped into an encounter without consuming its briefing',async()=>{
  const {guide,ui,calls,state,visit}=fixture();
  assert.ok(moveTo(state,'n2').ok);
  ui.tutorials=false;
  assert.equal(guide.invasion(()=>assert.fail()),false);
  ui.tutorials=true;
  assert.ok(guide.invasion(()=>{ui.modal='encounter-modal';guide.schedule();}));
  assert.equal(calls.length,1);
  assert.match(calls[0].script.lines.map(l=>l.text).join(''),/10 级|10级/);
  calls[0].onEnd({skipped:true});
  await Promise.resolve();
  assert.equal(calls.length,2);
  assert.ok(state.campaign.storyFlags['tutorial:battleBefore']);
  assert.equal(guide.invasion(()=>assert.fail()),false);
  await visit({modal:'encounter-modal'});
  assert.equal(calls.length,2);
});
