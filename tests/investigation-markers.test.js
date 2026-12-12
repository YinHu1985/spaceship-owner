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

test('only eligible destinations have a survey lens and each retains one functional marker', () => {
  const state = createGame(92, {mode:'single', sectorSize:80, pressure:{preset:'off'}});
  const before = structuredClone(state);
  const buttons = chartButtons(state);
  const locations = state.map.nodes.filter(node => getInvestigationInfo(state,node).eligible);
  assert.ok(locations.length > 0);
  assert.equal(buttons.size, state.map.nodes.length);
  for (const node of state.map.nodes) {
    const button = buttons.get(node.id);
    assert.equal((button.match(/class="starmap-marker"/g) || []).length, 1);
    if (locations.includes(node)) {
      assert.match(button, /investigation-site/);
      assert.match(button, /class="starmap-marker" data-investigation="ready"/);
      assert.match(button, /aria-label="[^"]*可调查/);
    } else {
      assert.doesNotMatch(button, /调查|investigation-site|data-investigation=/);
    }
  }
  assert.match(renderMapLegend(), /调查点/);
  assert.deepEqual(state, before);
});

test('a surveyed location shows its remaining wait until the investigation is available again', () => {
  const state = createGame(92, {pressure:{preset:'off'}});
  const site = state.map.nodes.find(node => getInvestigationInfo(state,node).eligible);
  site.lastInvestigationDay = state.day;
  const {remainingDays} = getInvestigationInfo(state,site);
  const button = chartButtons(state).get(site.id);
  assert.match(button, /data-investigation="cooldown"/);
  assert.ok(button.includes(`${remainingDays} 日后可再次调查`));
  state.day += remainingDays;
  assert.match(chartButtons(state).get(site.id), /data-investigation="ready"/);
});

test('a survey site keeps the ship, contract and occupation indicators on separate layers', () => {
  const state = createGame(92, {mode:'single', sectorSize:80, pressure:{preset:'custom', graceSteps:1, intervalSteps:1}});
  const site = state.map.nodes.find(node => getInvestigationInfo(state,node).eligible);
  state.map.currentId = site.id;
  state.day = 51;
  state.npcs.steps = 50;
  const button = chartButtons(state, {contractTarget:site.id}).get(site.id);
  assert.match(button, /class="starmap-player-pip"/);
  assert.match(button, /class="contract-pin"/);
  assert.match(button, /class="starmap-occupation occupied"/);
  assert.match(button, /data-investigation="blocked"/);
  assert.doesNotMatch(button, /，可调查/);
});
