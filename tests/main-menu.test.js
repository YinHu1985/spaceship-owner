import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/game.js';
import { renderMainMenu,renderNewGame,renderDifficultyPreview,campaignSummary,campaignStartSummary } from '../src/main-menu.js';
import { renderSectorMap } from '../src/sector-map.js';
import { renderStarMap } from '../src/star-map.js';

test('both modes use ordinary buttons and only an available Continue is highlighted',()=>{
  const empty=['new-invasion','new-open','continue-game','load-game','context-help'];
  const saved=['continue-game','new-invasion','new-open','load-game','context-help'];
  for(const [menu,expected,highlighted] of [
    [renderMainMenu(),empty,[]],
    [renderMainMenu(null,{invalidSave:true}),empty,[]],
    [renderMainMenu(createGame(66,{ruleset:'open'})),saved,['continue-game']],
  ]){
    const nav=menu.match(/<nav class="title-actions"[^>]*>([^]*?)<\/nav>/)[1];
    assert.deepEqual(Array.from(nav.matchAll(/data-action="([^"]+)"/g),match=>match[1]),expected);
    const primary=Array.from(menu.matchAll(/class="title-primary" data-action="([^"]+)"/g),match=>match[1]);
    assert.deepEqual(primary,highlighted);
    assert.match(menu,/data-action="new-invasion"[^]*?<span>逃亡模式<\/span>/);
    assert.match(menu,/data-action="new-open"[^]*?<span>开放世界<\/span>/);
    assert.match(menu,/data-action="load-game">[^]*?<span>读取存档<\/span>/);
    assert.match(menu,/data-action="context-help"/);
    assert.doesNotMatch(menu,/data-action="(?:new-game|import)"|menu-save-import|替换|覆盖/);
  }
});

test('title page disables continue without a save and shows saved campaign context without mutation',()=>{
  assert.match(renderMainMenu(),/data-action="continue-game" disabled/);
  const state=createGame(66,{mode:'sectors',sectorCount:5,sectorSize:30}),before=JSON.stringify(state);state.ship.name='<script>';
  const html=renderMainMenu(state,{battlePaused:true});assert.match(html,/逃亡模式 · 5 个星区/);assert.match(html,/战斗已暂停/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>/);
  state.ship.name='游隼';assert.equal(JSON.stringify(state),before);
  state.campaign.finalBossDefeated=true;assert.match(renderMainMenu(state),/自由探索/);
  assert.match(renderMainMenu(createGame(66,{ruleset:'open'})),/开放世界 · 主星区 80 个地点/);
});

test('escape starts progress from relaxed to urgent while open starts choose only a funding level',()=>{
  const options=source=>renderNewGame(source).match(/<section class="voyage-starts"[^]*?<\/section>/)[0];
  const escape=options({}),open=options({ruleset:'open'});
  assert.match(escape,/边境拾荒[^]*宽松入侵[^]*标准远航[^]*标准入侵[^]*紧急动员[^]*紧迫入侵/);
  assert.match(open,/开局资金[^]*贫穷[^]*620[^]*标准[^]*1,240[^]*富裕[^]*6,200/);
  assert.doesNotMatch(open,/边境拾荒|标准远航|紧急动员|入侵|推荐开局/);
  for(const html of [escape,open])assert.match(html,/data-start="standard"\s+aria-pressed="true"/);
  for(const [start,label,credits] of [['salvage','贫穷',620],['standard','标准',1240],['mobilize','富裕',6200]]) {
    const game=createGame(63,{ruleset:'open',start});
    assert.equal(game.credits,credits);
    assert.equal(game.campaign.config.pressure.preset,'off');
    assert.ok(campaignStartSummary(game.campaign.config).includes(label));
  }
});

test('setup stays in the chosen mode and the no-fog checkbox inverts the fog flag',()=>{
  const open=renderNewGame({ruleset:'open'}),escapeMode=renderNewGame();
  assert.match(open,/<h1>开放世界<\/h1>/);
  assert.match(escapeMode,/<h1>逃亡模式<\/h1>/);
  for(const html of [open,escapeMode]){
    assert.doesNotMatch(html,/campaign-ruleset|voyage-fog-of-war|替换|覆盖/);
    assert.match(html,/id="voyage-no-fog" aria-label="无战争迷雾"/);
  }
  assert.doesNotMatch(open,/航程概况|星港旅店|voyage-preview|voyage-pressure|campaign-mode|无强制终战/);
  assert.match(escapeMode,/难度分布/);
  assert.match(escapeMode,/voyage-pressure-preset/);
  const checked=html=>html.includes('id="voyage-no-fog" aria-label="无战争迷雾" checked');
  assert.equal(checked(open),false);
  assert.equal(checked(escapeMode),true);
  assert.equal(checked(renderNewGame({ruleset:'open',fogOfWar:false})),true);
  assert.equal(checked(renderNewGame({fogOfWar:true})),false);
});

test('new voyage configuration exposes current selections and the exact stepped difficulty sequence',()=>{
  const config={mode:'sectors',sectorCount:5,sectorSize:50},html=renderNewGame(config);
  assert.match(html,/id="voyage-count"[^>]*value="5"/);assert.match(html,/option value="50" selected/);
  assert.match(renderDifficultyPreview(config),/各星区难度：2、4、6、8、10/);
  assert.match(html,/data-hint="星区 1 · 难度 2"/);
  assert.doesNotMatch(html,/\stitle=/);
  assert.match(renderDifficultyPreview({...config,sectorCount:20}),/1、1、2、2、3、3/);
  const single=renderNewGame({mode:'single',sectorCount:1,sectorSize:120});assert.doesNotMatch(single,/id="voyage-count"/);assert.match(single,/option value="120" selected/);
  assert.equal(campaignSummary({mode:'single',sectorCount:1,sectorSize:80}),'逃亡模式 · 单星区远征 · 80 个地点');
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
