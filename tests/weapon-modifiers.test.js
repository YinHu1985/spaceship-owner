import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/voyage.js';
import { createOwnedItem } from '../src/item-instances.js';
import { resolveItem } from '../src/equipment.js';
import { computeStats } from '../src/ship-stats.js';
import { previewLoadout } from '../src/loadout-preview.js';
import { equipmentEffect } from '../src/item-presentation.js';
import { renderItemDetail, renderLoadoutPreview, renderStatsPanel } from '../src/ui/views/hangar.js';
import { renderBattleModuleControls } from '../src/battle-bay.js';

function fixture(family, modifier) {
  const state=createGame(804);state.items=[];
  const gun=createOwnedItem(state,family,2,2),addon=createOwnedItem(state,modifier,family==='missile'?4:3,2);
  state.items.push(gun,addon);
  return {state,gun,addon};
}
const profile=(state,id)=>computeStats(state).weapons.find(weapon=>weapon.id===id);
const round=value=>Math.round(value*10000)/10000;

test('ripple tiers retain cannon damage and form finite waves without changing charged weapons',()=>{
  for(const [index,tier] of ['green','blue','purple'].entries()){
    const {state,gun,addon}=fixture('beam',`beam_ripple_${tier}`),before=structuredClone(state),w=profile(state,gun.id);
    assert.equal(w.projectilePattern,'ripple');
    assert.equal(w.damage,resolveItem(gun).stats.beam);
    assert.equal(w.rippleMaxWidth,[160,220,280][index]);
    assert.equal(w.rippleMaxTargets,3+index);
    assert.equal(w.interval,.325);assert.equal(w.energyCost,1.26);
    assert.equal(w.behavior,undefined,'ordinary wave weapons still consume ship energy');
    assert.deepEqual(state,before);
    for(const type of ['siegebeam','emp','cannon','missile','drone']){
      gun.type=type;addon.x=type==='missile'||type==='emp'?4:3;
      assert.equal(profile(state,gun.id).projectilePattern,undefined);
    }
  }
});

test('scatter modifies each ordinary kinetic family while preserving one cost and interval per volley',()=>{
  for(const family of ['cannon','railgun'])for(const [index,tier]of ['green','blue','purple'].entries()){
    const {state,gun}=fixture(family,`kinetic_spread_${tier}`),w=profile(state,gun.id),base=resolveItem(gun);
    assert.equal(w.projectilePattern,'spread');assert.equal(w.projectileCount,[3,5,7][index]);
    assert.equal(w.damage,round(base.stats.kinetic*[.6,.42,.34][index]));
    assert.equal(Math.round(w.spreadAngle*180/Math.PI),[36,54,72][index]);
    assert.equal(w.interval,round(base.weapon.interval*1.35));
    assert.equal(w.energyCost,round(base.weapon.energyCost*[1.35,1.5,1.65][index]));
    assert.equal(computeStats(state).kinetic,round(w.damage*w.projectileCount));
    assert.equal(computeStats(state).fireEnergyPerSecond,round(w.energyCost/w.interval));
  }
});

test('side launch and split salvos combine by adding side missiles rather than multiplying counts',()=>{
  for(const [index,tier]of ['green','blue','purple'].entries()){
    const {state,gun}=fixture('missile',`missile_salvo_${tier}`);
    const side=createOwnedItem(state,`missile_side_${tier}`,1,2);state.items.push(side);
    const w=profile(state,gun.id);
    assert.equal(w.launchMode,'side');assert.equal(w.projectileCount,[3,5,7][index]);
    assert.deepEqual(w.modifierFamilies,['missile_salvo','missile_side']);
    assert.equal(w.damage,round(60*([3,4,5][index]*[.45,.38,.33][index]+index)/[3,5,7][index]));
    assert.equal(w.interval,round(1.2*1.15*[1.05,1.15,1.25][index]));
    assert.equal(w.energyCost,round(4*([1.2,1.3,1.4][index]+[1.05,1.7,2.4][index]-1)));
    side.mode='off';
    assert.equal(profile(state,gun.id).launchMode,undefined);
    assert.equal(profile(state,gun.id).projectileCount,[3,4,5][index]);
  }
});

test('mounted weapon details and previews describe the effective salvo, while cargo retains base stats',()=>{
  const {state,gun,addon}=fixture('missile','missile_salvo_green'),ui={selected:gun.id,rotation:0};
  const original=structuredClone(state),stats=computeStats(state);
  const detail=renderItemDetail({state,ui,item:gun}),battle=renderBattleModuleControls(state,gun.id);
  for(const html of [detail,battle]){
    assert.match(html,/每枚伤害/);assert.match(html,/整轮伤害/);assert.match(html,/81/);
    assert.match(html,/1\.38/);assert.match(html,/4\.8/);assert.match(html,/3 枚 \/ 轮/);
  }
  assert.match(renderStatsPanel({state,stats}),/27 × 3 枚 \/ 轮/);
  assert.match(equipmentEffect(addon),/导弹/);
  assert.doesNotMatch(equipmentEffect(addon),/增强光束武器/);
  const preview=renderLoadoutPreview(previewLoadout(state,addon.id,{remove:true}),'卸载效果预览');
  assert.match(preview,/多目标齐射/);assert.match(preview,/常规弹道/);
  assert.match(preview,/27 × 3 枚 \/ 轮 → 60 \/ 次/);
  assert.match(preview,/冷却：1\.38 → 1\.2 秒；整轮耗能：4\.8 → 4/);
  assert.deepEqual(state,original);
  gun.x=null;gun.y=null;
  const cargo=renderItemDetail({state,ui,item:gun});
  assert.doesNotMatch(cargo,/每枚伤害|多目标齐射/);
  assert.match(cargo,/60/);assert.match(cargo,/1\.2 秒/);
});

test('highest-tier selection applies independently to each compatible modifier family',()=>{
  const {state,gun}=fixture('missile','missile_salvo_green');
  state.items.push(createOwnedItem(state,'missile_salvo_purple',1,2));
  const side=createOwnedItem(state,'missile_side_blue',2,4),duplicate=createOwnedItem(state,'missile_side_green',2,0,1);
  state.items.push(side,duplicate);
  const w=profile(state,gun.id);
  assert.equal(w.projectileCount,6);assert.equal(w.damage,26.5);
  assert.equal(w.energyCost,8.4);
  assert.equal(computeStats(state).synergies.filter(s=>s.ids.includes(gun.id)).length,2);
});
