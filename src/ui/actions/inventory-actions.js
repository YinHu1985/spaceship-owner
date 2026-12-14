import * as G from '../../domain.js';

export function createInventoryActions({getState,getUI,inventory,dialogs,host,act,persist,render,notify}) {
  return {
    deselect() { const ui=getUI(); ui.selected=null;ui.lootSelected=null;inventory.refreshInventory(); },
    rotate(button) { const ui=getUI();if(button.dataset.moduleId&&ui.selected!==button.dataset.moduleId)return;inventory.rotateSelection(); },
    'rotate-drag': () => inventory.rotateActiveDrag(),
    store(button) {
      const {selected} = getUI();
      if (button?.dataset?.moduleId && button.dataset.moduleId !== selected) return;
      // The cargo placement may have rotated the item. Select its new footprint.
      if (act(G.toCargo(getState(),selected))) inventory.selectModule(inventory.inventoryItem(selected));
    },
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
    'loot-collect-all'() {
      const state=getState();let count=0;
      for(const item of [...state.pendingLoot])if(G.collectLoot(state,item.id).ok)count++;
      persist();getUI().lootSelected=null;dialogs.openLootDialog();notify(count?`已装入 ${count} 件物品。`:'货仓没有能放下剩余物品的空间。',!count);
    },
    'loot-finish': () => dialogs.finishLootCollection(),
    'loot-discard-rest'() { if(act(G.discardPendingLoot(getState()),{quiet:true})){const ui=getUI();ui.lootSelected=null;ui.selected=null;host.close();render();} },
  };
}
