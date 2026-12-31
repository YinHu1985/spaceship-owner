/** Select a ship for maintenance without changing the pilot or escort roster. */
import { getCargoItems } from './cargo.js';
import { isLoadoutLocked } from './encounter-state.js';
import {
  placeItem, placeCargoItem, toCargo, autoArrangeCargo, setItemMode, bindWeapon,
} from './inventory.js';
import { upgrade } from './shipyard.js';
import { bad } from './state-events.js';
import { clearWeaponBinding } from './weapon-bindings.js';
import { dropEquipment } from './equipment-swap.js';

// Transfers validate before writing. A replacement also returns the
// displaced instance to shared cargo, without changing unrelated owners.
const transfers=new Set([placeItem,dropEquipment,placeCargoItem,toCargo]);
const commands=new Set([...transfers,autoArrangeCargo,setItemMode,bindWeapon,upgrade]);

function selectedRecord(state,id) {
  if(id==null||id===state.ship.id)return state;
  return state.fleet?.ships.find(record=>record.ship.id===id)??null;
}

function loadoutView(state,record) {
  if(record===state)return state;
  return {
    ...state,ship:record.ship,hull:record.hull,weaponBindings:record.weaponBindings,
    items:[...record.items,...getCargoItems(state)],
  };
}

/** Read-only projection for the existing stat, placement and upgrade queries.
 * Items are live physical instances. Send all edits through runShipCommand. */
export function getShipLoadout(state,shipId) {
  const record=selectedRecord(state,shipId);
  return record?loadoutView(state,record):null;
}

// Shared cargo lives in state.items alongside the flagship's installed gear.
// Transfer just the changed instance so neither list is reordered on a drag.
function commitTransfer(state,record,view,id) {
  const item=view.items.find(i=>i.id===id);
  const owner=!item?null:item.x===null?state:record;
  for(const destination of [state,record]){
    const index=destination.items.findIndex(i=>i.id===id);
    if(destination===owner){
      if(index<0)destination.items.push(item);
    }else if(index>=0)destination.items.splice(index,1);
  }
}

export function runShipCommand(state,shipId,command,...args) {
  if(!commands.has(command))return bad('不支持这项整备操作。');
  const record=selectedRecord(state,shipId);
  if(!record)return bad('未找到这艘舰船。');
  if(record!==state&&state.encounter){
    if(isLoadoutLocked(state))return bad('战斗期间无法调整其他舰船。');
    if(!state.fleet.wingIds.includes(shipId))return bad('战前只能整备旗舰和出战僚舰。');
  }
  // Sorting can consolidate material stacks and remove their old IDs.
  if(command===autoArrangeCargo)return autoArrangeCargo(state,...args);
  const view=loadoutView(state,record);
  const result=command(view,...args);
  if(!result.ok)return result;
  if(record!==state){
    if(transfers.has(command))commitTransfer(state,record,view,args[0]);
    if(result.replacedId)commitTransfer(state,record,view,result.replacedId);
    // A reserve's projection shares stack objects but has its own items array.
    // Propagate removal of cargo stacks exhausted by a hull upgrade.
    if(command===upgrade){
      const retained=new Set(view.items);
      state.items=state.items.filter(item=>item.x!==null||retained.has(item));
    }
    record.hull=view.hull;
    record.weaponBindings=view.weaponBindings;
    state.credits=view.credits;
    state.scrap=view.scrap;
    state.log=view.log;
  }
  // Unloading keeps the shortcut dormant. Installing elsewhere transfers
  // ownership to the new ship.
  if(command===placeItem||command===dropEquipment)clearWeaponBinding(state,args[0],record.ship.id);
  return result;
}
