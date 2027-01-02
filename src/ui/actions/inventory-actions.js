import * as G from '../../domain.js';
import { serviceShipId } from '../ship-context.js';

export function createInventoryActions({getState,getUI,inventory,dialogs,host,act,render}) {
  const context=ui=>ui.modal==='loot-modal'?'loot':!ui.modal&&['hangar','trade'].includes(ui.page)?ui.page:null;
  function edit(command,...args){
    const state=getState();
    return G.runShipCommand(state,serviceShipId(state,getUI()),command,...args);
  }
  return {
    'storage-toggle'(button) {
      const ui=getUI(),mode=context(ui);
      if(!mode)return;
      const details=button.closest('details');
      (ui.storageOpen??={})[mode]=!details.open;
      details.querySelector('.storage-detail')?.remove();
      details.querySelector('.storage-slot[aria-expanded="true"]')?.setAttribute('aria-expanded','false');
      ui.storageSelection=null;
    },
    'storage-select'({dataset:{type}}) {
      const ui=getUI(),mode=context(ui);
      if(!mode||!G.isSpecialType(type))return;
      ui.storageSelection=ui.storageSelection?.type===type&&ui.storageSelection.mode===mode?null:{mode,type};
      inventory.refreshInventory();
    },
    'storage-withdraw'(button) {
      const ui=getUI(),mode=context(ui),type=button.dataset.type;
      if(!mode||mode==='trade'||ui.storageSelection?.mode!==mode||ui.storageSelection.type!==type)return;
      const input=button.closest('.storage-transfer').querySelector('input');
      if(!input.reportValidity())return;
      const result=G.withdrawSpecial(getState(),type,input.valueAsNumber);
      if(!act(result,{showIncome:false}))return;
      ui.storageSelection=null;
      inventory.selectModule(result.item,null,{allowReplace:false});
    },
    'storage-deposit'({dataset:{moduleId}}) {
      const ui=getUI();
      if(context(ui)!=='loot'||!moduleId||ui.selected!==moduleId)return;
      if(!act(G.depositSpecial(getState(),moduleId)))return;
      ui.selected=null;ui.grab=null;ui.hangarInspect=null;ui.storageSelection=null;
      inventory.refreshInventory();
    },
    'hangar-inspect'() {
      const ui=getUI(), target=ui.selected??'ship';
      ui.hangarInspect=ui.hangarInspect===target?null:target;
      inventory.refreshInventory();
    },
    deselect() { const ui=getUI(); ui.selected=null;ui.clickSwapId=null;ui.grab=null;ui.lootSelected=null;ui.hangarInspect=null;inventory.refreshInventory(); },
    rotate(button) { const ui=getUI();if(button.dataset.moduleId&&ui.selected!==button.dataset.moduleId)return;inventory.rotateSelection(); },
    'rotate-drag': () => inventory.rotateActiveDrag(),
    store(button) {
      const {selected} = getUI();
      if (button?.dataset?.moduleId && button.dataset.moduleId !== selected) return;
      // The cargo placement may have rotated the item. Select its new footprint.
      if (act(edit(G.toCargo,selected))) inventory.selectModule(inventory.inventoryItem(selected),null,{allowReplace:false});
    },
    'cargo-arrange'() {
      const ui=getUI();
      if(ui.modal&&ui.modal!=='loot-modal')return;
      act(ui.page==='trade'?G.autoArrangeCargo(getState(),ui.sell):edit(G.autoArrangeCargo));
      ui.selected=null;ui.hangarInspect=null;ui.storageSelection=null;
      inventory.refreshInventory();
    },
    'loot-open'() {
      if(getUI().modal==='loot-discard-modal')dialogs.openLootDialog();
    },
    'loot-buffer'(button) {
      const ui=getUI();
      if(ui.modal!=='loot-modal'||ui.selected!==button.dataset.moduleId)return;
      inventory.moveToBuffer(ui.selected);
      dialogs.openLootDialog();
    },
    'loot-collect'(button) {
      const ui=getUI();
      if(ui.modal!=='loot-modal'||ui.lootSelected!==button.dataset.moduleId)return;
      const destination=button.dataset.destination||'cargo';
      if(!act(G.collectLoot(getState(),ui.lootSelected,{destination}),{quiet:true,sound:'recovery'}))return;
      ui.selected=null;ui.lootSelected=null;ui.grab=null;ui.storageSelection=null;
      dialogs.openLootDialog();
    },
    'loot-select'(button) {
      const ui=getUI(),item=getState().pendingLoot?.find(i=>i.id===button.dataset.moduleId);
      if(ui.modal!=='loot-modal'||!item)return;
      ui.storageSelection=null;
      ui.selected=null;ui.lootSelected=item.id;ui.rotation=item.rotation||0;ui.grab=inventory.defaultGrab(item,ui.rotation);dialogs.openLootDialog();
    },
    'loot-collect-all'() {
      const ui=getUI();
      if(ui.modal!=='loot-modal')return;
      if(!act(G.collectAllLoot(getState()),{showIncome:false,sound:'recovery'}))return;
      ui.storageSelection=null;ui.lootSelected=null;dialogs.openLootDialog();
    },
    'loot-finish': () => dialogs.finishLootCollection(),
    'loot-discard-rest'() {
      const ui=getUI();
      if(ui.modal!=='loot-discard-modal')return;
      if(!act(G.discardPendingLoot(getState()),{quiet:true}))return;
      ui.lootSelected=null;ui.selected=null;ui.grab=null;
      host.close();render();
    },
  };
}
