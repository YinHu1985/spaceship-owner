import test from 'node:test';
import assert from 'node:assert/strict';
import { bindWeapon, computeStats, createGame, hullDimensions, resolveItem, setItemMode, toCargo } from '../src/domain.js';
import { createOwnedItem } from '../src/item-instances.js';
import { equipmentEffect, itemCategoryLabel } from '../src/item-presentation.js';
import { battleModuleMode, renderBattleBay } from '../src/battle-bay.js';
import { renderWeaponHotbar } from '../src/weapon-controls.js';
import { createUIState } from '../src/ui/model.js';
import { catalogEntries, renderCatalogPage } from '../src/ui/views/catalog.js';
import { renderInitialPreview, renderItemDetail, renderStatsPanel } from '../src/ui/views/hangar.js';

function loadout() {
  const state=createGame(71), item=createOwnedItem(state,'drone',1,1);
  state.ship.upgrades.grid=3;
  state.ship.gridHeight=hullDimensions(state.ship.hullType,3).main.height;
  state.items=[item,createOwnedItem(state,'missile',5,1),createOwnedItem(state,'beam',1,4)];
  return {state,ui:createUIState(state),item};
}

test('drone bays have a separate searchable catalog category and model-specific firing costs',()=>{
  const ui={...createUIState(createGame(71)),page:'catalog',catalogCategory:'drone',catalogQuery:'僚机'};
  const drones=catalogEntries(ui);
  assert.equal(drones.length,6);
  assert.ok(renderCatalogPage({ui}).includes('data-category="drone" aria-pressed="true">无人机'));
  for(const [type,def] of drones){
    assert.equal(def.family,'drone');
    assert.equal(itemCategoryLabel(def),'无人机');
    const effect=equipmentEffect(resolveItem(type));
    assert.match(effect,/秒 \/ 轮.*电能 \/ 轮.*每舱 [12] 架僚机/);
    assert.ok(effect.includes('独立发射'+({beam:'光束',kinetic:'实弹',missile:'中型导弹'})[def.weapon.attackType]));
    if(def.weapon.attackType==='missile')assert.match(effect,/弹体耐久 13/);
  }
  const weapons=catalogEntries({...ui,catalogCategory:'weapon',catalogQuery:''});
  assert.ok(weapons.some(([,def])=>def.family==='missile'));
  assert.ok(!weapons.some(([,def])=>def.family==='drone'));
});

test('autonomy controllers are searchable as utility items with their respective energy costs',()=>{
  const ui={...createUIState(createGame(71)),page:'catalog',catalogCategory:'utility',catalogQuery:'自主寻敌'};
  const controllers=catalogEntries(ui);
  assert.equal(controllers.length,1);
  for(const [type,def] of controllers){
    assert.equal(def.family,'drone_autonomy');
    assert.ok(equipmentEffect(type).includes('每轮耗能 +60%'));
    assert.ok(equipmentEffect({type,affixes:{autonomousSaving:1}}).includes('每轮耗能 +36%'));
  }
});

test('hangar, removal preview and battle controls distinguish autonomous movement from manual fire',()=>{
  const options=loadout(),{state,item}=options;
  const controller=createOwnedItem(state,'drone_autonomy',2,1);
  state.items.push(controller);
  assert.equal(setItemMode(state,item.id,'manual').ok,true);
  for(const view of [renderItemDetail(options),renderBattleBay(state,item.id)]){
    assert.match(view,/自主寻敌 · 独立发射光束/);
    assert.match(view,/0\.86/);
  }
  const removal=renderInitialPreview({...options,item:controller});
  assert.match(removal,/自主寻敌 · 独立发射光束.* → 随舰飞行/);
  assert.match(removal,/0\.86 → 0\.54/);
  assert.equal(setItemMode(state,controller.id,'off').ok,true);
  assert.equal(battleModuleMode(item),'manual');
  assert.match(renderBattleBay(state,item.id),/随舰飞行 · 独立发射光束/);
});

test('hangar shows deployed craft in beam power and previews both removal and installation',()=>{
  const options=loadout(),{state,item}=options;
  const stats=computeStats(state),panel=renderStatsPanel({state,stats});
  const beam=resolveItem('beam').stats.beam+resolveItem(item).stats.beam;
  assert.ok(panel.includes(`光束火力 · 含 1 架僚机</span><strong>${beam}</strong>`));
  assert.ok(panel.includes(`导弹火力</span><strong>${resolveItem('missile').stats.missile}</strong>`));
  const removal=renderInitialPreview(options);
  assert.match(removal,/出动僚机数<\/span><i>1<\/i><b class="decrease">0/);
  assert.match(removal,/光束火力/);
  assert.doesNotMatch(removal,/导弹火力/);
  assert.equal(toCargo(state,item.id).ok,true);
  assert.match(renderInitialPreview(options),/出动僚机数<\/span><i>0<\/i><b class="increase">1/);
  const detail=renderItemDetail(options);
  assert.ok(detail.includes('每舱 1 架僚机 · 独立发射光束'));
  assert.ok(!detail.includes('data-action="bind-weapon"'));
});

test('installed drones share weapon modes, shortcut slots and live battle controls',()=>{
  const options=loadout(),{state,item}=options;
  assert.equal(battleModuleMode(item),'auto');
  assert.equal(bindWeapon(state,'q',item.id).ok,true);
  assert.equal(battleModuleMode(item),'manual');
  const battle=renderBattleBay(state,item.id);
  for(const view of [battle,renderItemDetail(options)]){
    for(const mode of ['off','auto','manual'])assert.ok(view.includes(`data-mode="${mode}"`));
    assert.ok(view.includes(`data-slot="q" data-module-id="${item.id}" aria-pressed="true"`));
    assert.ok(view.includes('独立发射光束'));
  }
  assert.ok(battle.includes('无人机控制'));
  for(const attr of ['data-weapon-status','data-weapon-cooldown','data-action="fire-weapon" data-module-id']){
    assert.equal(battle.split(`${attr}="${item.id}"`).length-1,2);
  }
  assert.ok(renderWeaponHotbar(state).includes(`weapon-hotkey bound" data-action="hotkey-fire" data-slot="q" data-module-id="${item.id}"`));
  assert.equal(setItemMode(state,item.id,'off').ok,true);
  assert.ok(renderBattleBay(state,item.id).includes('weapon mode-off selected'));
  assert.ok(!renderStatsPanel({state,stats:computeStats(state)}).includes('架僚机'));
});
