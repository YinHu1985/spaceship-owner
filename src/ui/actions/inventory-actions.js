import * as G from '../../domain.js';

export function createInventoryActions({getState,getUI,inventory,dialogs,host,act,persist,render,notify}) {
  return {
    deselect() { const ui=getUI(); ui.selected=null;ui.lootSelected=null;inventory.refreshInventory(); },
    rotate(button) { const ui=getUI();if(button.dataset.moduleId&&ui.selected!==button.dataset.moduleId)return;inventory.rotateSelection(); },
    'rotate-drag': () => inventory.rotateActiveDrag(),
    store() { const ui=getUI();if(act(G.toCargo(getState(),ui.selected)))ui.selected=null;inventory.refreshInventory(); },
    'cargo-arrange'() { act(G.autoArrangeCargo(getState()));getUI().selected=null;inventory.refreshInventory(); },
    discard: button => dialogs.confirmDiscard(button.dataset.moduleId || getUI().selected),
    'discard-confirm'() {
      const ui=getUI();
      if(act(G.discardItem(getState(),ui.discardId))) {
        ui.selected=null;ui.discardId=null;const back=ui.discardReturn;host.close();
        if(back)dialogs.openLootDialog();else render();
      }
    },
    'loot-open': () => dialogs.openLootDialog(),
    'loot-select'(button) {
      const ui=getUI(),item=inventory.inventoryItem(button.dataset.moduleId);if(!item)return;
      ui.selected=null;ui.lootSelected=item.id;ui.rotation=item.rotation||0;ui.grab=inventory.defaultGrab(item,ui.rotation);dialogs.openLootDialog();
    },
    'loot-collect'(button) { if(act(G.collectLoot(getState(),button.dataset.moduleId),{quiet:true})){getUI().lootSelected=null;dialogs.openLootDialog();} },
    'loot-collect-all'() {
      const state=getState();let count=0;
      for(const item of [...state.pendingLoot])if(G.collectLoot(state,item.id).ok)count++;
      persist();getUI().lootSelected=null;dialogs.openLootDialog();notify(count?`已装入 ${count} 件物品。`:'货仓没有能放下剩余物品的空间。',!count);
    },
    'loot-finish': () => dialogs.finishLootCollection(),
    'loot-discard-rest'() { if(act(G.discardPendingLoot(getState()),{quiet:true})){const ui=getUI();ui.lootSelected=null;ui.selected=null;host.close();render();} },
  };
}
