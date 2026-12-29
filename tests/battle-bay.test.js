import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, CATALOG, getShape, placeItem } from '../src/game.js';
import { renderBattleBay, renderBattleModuleControls, battleModuleMode } from '../src/battle-bay.js';
import { renderItemDetail } from '../src/ui/views/hangar.js';
import { hullDimensions } from '../src/ship-config.js';

const count=(html,text)=>html.split(text).length-1;
function assertNoNestedButtons(html){let depth=0;for(const match of html.matchAll(/<\/?button\b[^>]*>/g)){if(match[0].startsWith('</'))depth--;else depth++;assert.ok(depth>=0&&depth<=1,'buttons must never contain other buttons');}assert.equal(depth,0);}

test('battle bay preserves every installed footprint and excludes cargo without mutation',()=>{
  const state=createGame(71),before=JSON.stringify(state);
  const html=renderBattleBay(state),installed=state.items.filter(i=>Number.isInteger(i.x)&&Number.isInteger(i.y));
  assert.equal(count(html,'data-bay-module='),installed.length);
  assert.equal(count(html,'class="bay-item-cell slot-item-cell"'),installed.reduce((sum,item)=>sum+getShape(item.type,item.rotation).length,0));
  assert.equal(count(html,'class="bay-grid-cell slot-cell unavailable"'),12);
  for(const item of state.items.filter(i=>i.x===null))assert.ok(!html.includes(`data-bay-module="${item.id}"`));
  assert.equal(JSON.stringify(state),before);assertNoNestedButtons(html);
  assert.ok(html.includes('data-cols="8" data-rows="5"'));
  assert.ok(html.includes('主格仓 · 28 格'));
});

test('weapon and system controls expose distinct modes and legacy defaults',()=>{
  const state=createGame(71),weapon=state.items.find(i=>CATALOG[i.type].category==='weapon'),battery=state.items.find(i=>i.type==='battery');
  delete weapon.mode;delete battery.mode;
  assert.equal(battleModuleMode(weapon),'auto');assert.equal(battleModuleMode(battery),'on');
  const weaponHtml=renderBattleModuleControls(state,weapon.id),systemHtml=renderBattleModuleControls(state,battery.id);
  for(const mode of ['off','auto','manual'])assert.ok(weaponHtml.includes(`data-mode="${mode}"`));
  for(const mode of ['off','on'])assert.ok(systemHtml.includes(`data-mode="${mode}"`));
  assert.ok(!systemHtml.includes('data-action="fire-weapon"'));assert.ok(!systemHtml.includes('data-mode="manual"'));
  assertNoNestedButtons(weaponHtml);assertNoNestedButtons(systemHtml);
});

test('hangar and combat use the same installed stats and show affix bonuses separately',()=>{
  const state=createGame(71),item=state.items.find(i=>i.type==='beam');
  item.affixes={power:1,rate:.25};
  const before=structuredClone(state);
  const views=[renderItemDetail({state,item,ui:{rotation:0}}),renderBattleModuleControls(state,item.id)];
  for(const html of views){
    assert.match(html,/class="gear-primary"[^]*主属性[^]*自身[^]*含邻接[^]*class="gear-rolls"[^]*词条加成/);
    assert.match(html,/威力 \+35%[^]*满变[^]*射速 \+6\.25%/);
    assert.doesNotMatch(html,/基础 →|gear-prior|gear-roll-value|强度 1\.25/);
    assert.equal(count(html,'class="gear-roll-effect"'),2);
  }
  const block=html=>html.match(/<dl>[^]*?<\/dl>/)?.[0];
  assert.match(block(views[0]),/光束伤害.*?gear-gain">13\.5<.*?gear-gain">16\.2</);
  assert.equal(block(views[0]),block(views[1]));
  assert.deepEqual(state,before);
});

test('manual weapon has separate selection and firing controls plus live telemetry hooks',()=>{
  const state=createGame(10),weapon=state.items.find(i=>i.type==='beam');weapon.mode='manual';
  const html=renderBattleBay(state,weapon.id);
  assert.ok(html.includes('weapon mode-manual selected'));
  assert.equal(count(html,`data-weapon-status="${weapon.id}"`),2);
  assert.ok(html.includes(`data-hint="红激光炮 · 手动" data-weapon-status="${weapon.id}" data-bay-label="红激光炮"`));
  assert.doesNotMatch(html,/bay-hover-status/);
  assert.equal(count(html,`data-weapon-cooldown="${weapon.id}"`),2);
  assert.equal(count(html,`data-module-mode="${weapon.id}"`),2);
  assert.equal(count(html,`data-action="fire-weapon" data-module-id="${weapon.id}"`),2);
  assert.ok(html.includes('data-fire-label="发射" disabled'));
  assert.doesNotMatch(html,/class="bay-inline-fire"[^>]*data-hint/);
  assert.match(html,/class="bay-fire-button"[^>]*data-hint="等待战斗遥测"/);
  assert.ok(html.includes(`data-action="battle-module" data-module-id="${weapon.id}"`));
  assertNoNestedButtons(html);
});

test('disabled modules retain rarity styling and cannot fire before telemetry arrives',()=>{
  const state=createGame(10),weapon=state.items.find(i=>i.type==='beam');weapon.mode='off';
  const html=renderBattleBay(state,weapon.id);
  assert.ok(html.includes('weapon mode-off selected'));assert.ok(html.includes('--rarity-color:'));
  assert.ok(html.includes('disabled data-hint="武器已关闭"'));assert.ok(html.includes('已关闭'));
  assert.doesNotMatch(html,/\stitle=/);
  assert.ok(html.includes('装配锁定'));
  assert.ok(html.includes('data-topic="modes" aria-label="装备控制说明"'));
  assert.ok(!html.includes('bay-mode-description'));
});

test('expanded grids and rotated artwork keep real dimensions and valid selection fallback',()=>{
  const state=createGame(9),armor=state.items.find(i=>i.type==='armor');
  state.ship.upgrades.grid=3;
  state.ship.gridHeight=hullDimensions(state.ship.hullType,state.ship.upgrades.grid).main.height;
  assert.equal(placeItem(state,armor.id,0,4,1).ok,true);
  const html=renderBattleBay(state,'missing');
  assert.ok(html.includes('data-cols="8" data-rows="8"'));
  assert.ok(html.includes('主格仓 · 52 格'));
  assert.equal(count(html,'class="bay-grid-cell'),64);
  assert.ok(html.includes('rotate(90deg)'));
  assert.ok(html.includes(`data-bay-module="${armor.id}"`));
  assert.ok(renderBattleModuleControls(state,'missing').includes('选择一件舰载模块'));
});
