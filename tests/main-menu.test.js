import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/game.js';
import { renderMainMenu,renderNewGame,renderDifficultyPreview,campaignSummary } from '../src/main-menu.js';
import { renderSectorMap } from '../src/sector-map.js';
import { renderStarMap } from '../src/star-map.js';

test('title page disables continue without a save and shows saved campaign context without mutation',()=>{
  assert.match(renderMainMenu(),/data-action="continue-game" disabled/);
  const state=createGame(66,{mode:'sectors',sectorCount:5,sectorSize:30}),before=JSON.stringify(state);state.ship.name='<script>';
  const html=renderMainMenu(state,{battlePaused:true});assert.match(html,/5 个星区/);assert.match(html,/战斗已暂停/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>/);
  state.ship.name='游隼';assert.equal(JSON.stringify(state),before);
  state.campaign.finalBossDefeated=true;assert.match(renderMainMenu(state),/自由探索/);
});

test('new voyage configuration exposes current selections and the exact stepped difficulty sequence',()=>{
  const config={mode:'sectors',sectorCount:5,sectorSize:50},html=renderNewGame(config);
  assert.match(html,/id="voyage-count"[^>]*value="5"/);assert.match(html,/option value="50" selected/);
  assert.match(renderDifficultyPreview(config),/各星区难度：2、4、6、8、10/);
  assert.match(html,/data-hint="星区 1 · 难度 2"/);
  assert.doesNotMatch(html,/\stitle=/);
  assert.match(renderDifficultyPreview({...config,sectorCount:20}),/1、1、2、2、3、3/);
  const single=renderNewGame({mode:'single',sectorCount:1,sectorSize:120});assert.doesNotMatch(single,/id="voyage-count"/);assert.match(single,/option value="120" selected/);
  assert.equal(campaignSummary({mode:'single',sectorCount:1,sectorSize:80}),'单星区远征 · 80 个地点');
});

test('large sector overviews use configured length and actual difficulty without invalid positions',()=>{
  const state=createGame(15,{mode:'sectors',sectorCount:20,sectorSize:30}),html=renderSectorMap(state,20);
  assert.equal((html.match(/data-sector-select=/g)||[]).length,20);assert.match(html,/dense-sectors/);
  assert.match(html,/第 20 星区.*3.88 倍/);assert.doesNotMatch(html,/NaN|undefined/);
  const single=createGame(15,{mode:'single',sectorCount:1,sectorSize:120});assert.doesNotMatch(renderSectorMap(single),/NaN|undefined/);
});

test('large local maps expose every reachable selection, difficulty markers and the final objective',()=>{
  const state=createGame(15,{mode:'single',sectorCount:1,sectorSize:120}),html=renderStarMap(state);
  assert.equal((html.match(/data-node=/g)||[]).length,120);assert.match(html,/expanded-map/);assert.match(html,/dense-map/);
  assert.match(html,/final-boss/);assert.equal((html.match(/class="starmap-level"/g)||[]).length,120);
  assert.match(html,/最终目标，难度 10/);assert.doesNotMatch(html,/NaN|undefined/);
  assert.match(html,/aria-label="[^"]*最终目标，难度 10/);
  assert.doesNotMatch(html,/<button class="starmap-node [^>]*\s(?:title|data-hint)=/);
});
