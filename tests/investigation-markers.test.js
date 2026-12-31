import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/domain.js';
import { getInvestigationInfo } from '../src/investigation.js';
import { renderStarMap, renderMapLegend } from '../src/star-map.js';

function chartButtons(state, options) {
  const html = renderStarMap(state, state.map.currentId, options);
  return new Map([...html.matchAll(/<button [^>]*data-node="([^"]+)"[^>]*>[\s\S]*?<\/button>/g)]
    .map(([button, id]) => [id, button]));
}

test('one-off surveys and renewable resources have different icons and each category has its own anchor', () => {
  const state = createGame(92, {mode:'single', sectorSize:80, pressure:{preset:'off'}});
  const before = structuredClone(state);
  const buttons = chartButtons(state);
  const locations = state.map.nodes.filter(node => getInvestigationInfo(state,node).eligible);
  assert.ok(locations.length > 0);
  assert.equal(buttons.size, state.map.nodes.length);
  for (const node of state.map.nodes) {
    const button = buttons.get(node.id);
    const anchors=[...button.matchAll(/data-chart-signal="(\w+)"/g)].map(match=>match[1]);
    assert.equal(anchors.length,new Set(anchors).size);
    assert.equal(anchors.includes('fleet'),node.id===state.map.currentId);
    assert.equal(anchors.includes('landmark'),['station','gate'].includes(node.type));
    if (getInvestigationInfo(state,node).mode==='repeat') {
      assert.match(button,/data-chart-signal="resource"/);
      assert.match(button,/aria-label="[^"]*可采集/);
      assert.doesNotMatch(button,/signal-survey/);
    } else if (locations.includes(node)) {
      assert.match(button, /investigation-site/);
      assert.match(button, /data-chart-signal="survey" data-investigation="ready"/);
      assert.match(button, /aria-label="[^"]*可调查/);
    } else {
      assert.doesNotMatch(button, /调查|investigation-site|data-investigation=/);
    }
  }
  assert.match(renderMapLegend(), /待调查[^]*可采集/);
  assert.deepEqual(state, before);
});

test('a harvested location loses its resource marker until ready again', () => {
  const state = createGame(92, {pressure:{preset:'off'}});
  const site = state.map.nodes.find(node => node.investigationMode==='repeat');
  site.lastInvestigationDay = state.day;
  const {remainingDays} = getInvestigationInfo(state,site);
  const button = chartButtons(state).get(site.id);
  assert.doesNotMatch(button,/可采集|signal-resource|signal-survey/);
  state.day += remainingDays;
  assert.match(chartButtons(state).get(site.id), /data-chart-signal="resource"/);
});

test('a survey site keeps the ship, contract and occupation indicators on separate layers', () => {
  const state = createGame(92, {mode:'single', sectorSize:80, pressure:{preset:'custom', graceSteps:1, intervalSteps:1}});
  const site = state.map.nodes.find(node => node.investigationMode==='once');
  state.map.currentId = site.id;
  state.day = 51;
  const button = chartButtons(state, {contractTarget:site.id}).get(site.id);
  assert.match(button, /class="starmap-player-pip" data-chart-signal="fleet"/);
  assert.match(button, /class="contract-pin"/);
  assert.match(button, /class="starmap-occupation occupied"/);
  assert.match(button, /data-investigation="blocked"/);
  assert.doesNotMatch(button, /，可调查/);
});

test('a port, gate, hostile patrol and survey use distinct signals that clear independently',()=>{
  const state=createGame(42,{pressure:{preset:'off'}});
  const site=state.map.nodes.find(node=>node.type==='combat');
  Object.assign(site,{patrolMode:'once',investigationMode:'once'});
  const buttons=chartButtons(state,{readOnly:true});
  for(const [type,signal] of [['station','signal-port'],['gate','signal-gate']]){
    const node=state.map.nodes.find(n=>n.type===type);
    assert.ok(buttons.get(node.id).includes(signal));
  }
  assert.match(buttons.get(site.id),/signal-enemy[^]*signal-survey/);
  Object.assign(site,{cleared:true,lastActivityDay:state.day});
  const surveyed=chartButtons(state).get(site.id);
  assert.match(surveyed,/signal-survey/);
  assert.doesNotMatch(surveyed,/signal-enemy|有敌舰/);
  site.lastInvestigationDay=state.day;
  assert.doesNotMatch(chartButtons(state).get(site.id),/signal-enemy|signal-survey|可调查/);
  site.cleared=false;
  const guard=chartButtons(state).get(site.id);
  assert.match(guard,/signal-enemy/);
  assert.doesNotMatch(guard,/signal-survey/);
});

test('friendly and enemy fleets can share a star with a survey or a blockaded port',()=>{
  const state=createGame(42,{pressure:{preset:'custom',graceSteps:1,intervalSteps:1}});
  const home=state.map.currentId;
  const mixed=state.map.nodes.find(n=>n.patrolMode==='once'&&n.investigationMode==='repeat');
  state.map.currentId=mixed.id;
  const layers=id=>[...chartButtons(state).get(id).matchAll(/data-chart-signal="(\w+)"/g)].map(m=>m[1]).sort();
  assert.deepEqual(layers(mixed.id),['fleet','hostile','resource']);
  const flight=chartButtons(state,{travel:{fromId:mixed.id,toId:home}});
  assert.doesNotMatch(flight.get(mixed.id),/signal-fleet/);
  assert.match(flight.get(mixed.id),/signal-enemy[^]*signal-resource/);
  state.map.currentId=home;state.day=41;
  assert.deepEqual(layers(home),['fleet','hostile','landmark']);
  assert.doesNotMatch(renderMapLegend(),/我方舰队|敌方舰队/);
});
