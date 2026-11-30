import test from 'node:test';
import assert from 'node:assert/strict';
import { renderSectorMap } from '../src/sector-map.js';

test('sector overview distinguishes the current sector, selection, and explored maps without offering remote travel', () => {
  const state = {seed:27,sector:3,sectorMaps:{1:{},2:{},3:{}}};
  const html = renderSectorMap(state,8);
  assert.equal((html.match(/data-sector-select=/g)||[]).length,10);
  assert.equal((html.match(/aria-current="location"/g)||[]).length,1);
  const buttons = [...html.matchAll(/<button\b[^>]*data-sector-select="(\d+)"[^>]*>/g)];
  assert.equal(buttons.length,10);
  assert.match(buttons[2][0], /aria-current="location"/);
  assert.match(buttons[2][0], /class="sector-map-node current visited"/);
  assert.match(buttons[7][0], /aria-pressed="true"/);
  assert.match(buttons[7][0], /未探索/);
  assert.match(buttons[0][0], /已探索/);
  assert.doesNotMatch(html, /data-action="(?:travel|sector|jump)"/);
  assert.match(html, /data-action="context-help" data-topic="sectors"/);
});

test('sector layout is deterministic and every successive sector lies closer to the galactic core', () => {
  const state={seed:88,sector:1,sectorMaps:{}};
  const html=renderSectorMap(state);
  assert.equal(html,renderSectorMap(state));
  const radii=[...html.matchAll(/style="left:([\d.]+)%;top:([\d.]+)%;--sector-color:/g)]
    .map(([,x,y])=>Math.hypot(Number(x)-52,(Number(y)-50)/.98));
  assert.equal(radii.length,10);
  for(let i=1;i<radii.length;i++)assert.ok(radii[i]<radii[i-1]);
  assert.match(html,/第 10 星区，银河核心，未探索，敌方强度 3.88 倍/);
  assert.equal(renderSectorMap(state,99),html);
});
