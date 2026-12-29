import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, computeStats, placeItem, toCargo, CATALOG } from '../src/game.js';
import { previewLoadout, suggestedPlacement } from '../src/loadout-preview.js';
import { renderLoadoutPreview } from '../src/ui/views/hangar.js';

test('placement preview includes actual adjacency and exactly matches the resulting layout without mutating the save', () => {
  const state = createGame(16);
  const armor = state.items.find(item => item.type === 'armor');
  const placement = suggestedPlacement(state, armor.id, 1);
  assert.ok(placement);
  const before = JSON.stringify(state);
  const preview = previewLoadout(state, armor.id, placement);
  assert.equal(preview.ok, true);
  assert.equal(JSON.stringify(state), before);
  assert.ok(preview.after.maxHull > preview.before.maxHull);
  assert.match(renderLoadoutPreview(preview,'装配效果预览'),/耐久自动补满/);
  assert.ok(preview.after.kinetic > preview.before.kinetic,'the rotated plate touches the cannon');
  assert.equal(placeItem(state, armor.id, placement.x, placement.y, placement.rotation).ok, true);
  assert.deepEqual(preview.after, computeStats(state));
  assert.equal(state.hull,preview.after.maxHull);
  const removal = previewLoadout(state, armor.id, { remove: true });
  assert.doesNotMatch(renderLoadoutPreview(removal,'卸载效果预览'),/耐久自动补满/);
  assert.equal(toCargo(state, armor.id).ok, true);
  assert.deepEqual(removal.after, computeStats(state));
});

test('mixed-quality shield preview shows more capacity but less fixed reduction', () => {
  const state = createGame(17);
  state.items = [
    { id: 'shield-good', type: 'shield', affixes:{guard:1}, x: 1, y: 1, rotation: 0, upgradeLevel: 0, statBonuses: {} },
    { id: 'shield-low', type: 'shield', x: null, y: null, rotation: 0, upgradeLevel: 0, statBonuses: {} },
  ];
  const preview = previewLoadout(state, 'shield-low', { x: 4, y: 3 });
  assert.equal(preview.ok, true);
  assert.ok(preview.after.shield > preview.before.shield);
  assert.ok(preview.after.shieldReduction < preview.before.shieldReduction);
  const good = {...CATALOG.shield.stats,shieldReduction:8}, low = CATALOG.shield.stats;
  const expected = (good.shield * good.shieldReduction + low.shield * low.shieldReduction) / (good.shield + low.shield);
  assert.ok(Math.abs(preview.after.shieldReduction - expected) < .011);
});

test('unloading a shield separates baseline draw from per-point recharge and marks lower costs as savings',()=>{
  const state=createGame(42),shield=state.items.find(i=>i.type==='shield');
  shield.affixes={shieldSaving:.05,rechargeSaving:.5};
  const html=renderLoadoutPreview(previewLoadout(state,shield.id,{remove:true}),'卸载效果预览');
  assert.match(html,/总耗能 \/ 秒<\/span><i>5\.7479<\/i><b class="increase">5\.61</);
  assert.match(html,/维持耗能 \/ 秒<\/span><i>0\.1379<\/i><b class="increase">0</);
  assert.match(html,/每点回盾耗能<\/span><i>0\.102<\/i><b class="increase">0</);
  const item={id:'pd',type:'pointdefense',x:null,y:null,rotation:0};
  state.items.push(item);
  const installed=renderLoadoutPreview(previewLoadout(state,item.id,suggestedPlacement(state,item.id)),'装配效果预览');
  assert.match(installed,/近防平均单发耗能<\/span><i>0<\/i><b class="decrease">0\.22</);
  assert.match(installed,/每秒拦截威力<\/span><i>0<\/i><b class="increase">52</);
  assert.match(installed,/最大拦截半径<\/span><i>0<\/i><b class="increase">175</);
  assert.doesNotMatch(installed,/总耗能 \/ 秒/);
});

test('invalid overlap and cargo-only goods never produce a valid equipment preview', () => {
  const state = createGame(18);
  const armor = state.items.find(item => item.type === 'armor');
  const occupied = state.items.find(item => item.x !== null);
  assert.equal(previewLoadout(state, armor.id, { x: occupied.x, y: occupied.y }).ok, false);
  state.items.push({ id: 'cargo-ore', type: 'ore_titanium', x: null, y: null, rotation: 0 });
  assert.equal(previewLoadout(state, 'cargo-ore', { x: 3, y: 5 }).ok, false);
  assert.equal(suggestedPlacement(state, 'cargo-ore'), null);
});
