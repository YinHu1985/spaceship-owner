import * as G from '../../domain.js';
import { serviceShipId } from '../ship-context.js';
import { itemQuantity } from '../../material-stacks.js';

export function createInventoryActions({getState,getUI,inventory,dialogs,host,act,persist,render,notify}) {
  function edit(command,...args){
    const state=getState();
    return G.runShipCommand(state,serviceShipId(state,getUI()),command,...args);
  }
  return {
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
      ui.selected=null;ui.hangarInspect=null;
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
      if(!act(G.collectLoot(getState(),ui.lootSelected),{quiet:true}))return;
      ui.selected=null;ui.lootSelected=null;ui.grab=null;
      dialogs.openLootDialog();
    },
    'loot-select'(button) {
      const ui=getUI(),item=getState().pendingLoot?.find(i=>i.id===button.dataset.moduleId);
      if(ui.modal!=='loot-modal'||!item)return;
      ui.selected=null;ui.lootSelected=item.id;ui.rotation=item.rotation||0;ui.grab=inventory.defaultGrab(item,ui.rotation);dialogs.openLootDialog();
    },
    'loot-collect-all'() {
      if(getUI().modal!=='loot-modal')return;
      const state=getState();let count=0;
      for(const item of [...state.pendingLoot])if(G.collectLoot(state,item.id).ok)count+=itemQuantity(item);
      persist();getUI().lootSelected=null;dialogs.openLootDialog();notify(count?`已装入 ${count} 件物品。`:'货仓没有能放下剩余物品的空间。',!count);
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
