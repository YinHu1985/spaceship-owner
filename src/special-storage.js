/** Shared storage is separate from the geometric hold and pending loot. A
 * catalog group defines a fixed row; each type has one stack, even at zero.
 * Existing fleet part counters are the backing store for their own slots. */
import { CATALOG } from './catalog.js';
import { getCargoItems, getCargoSize, findCargoPlacement } from './cargo.js';
import { canAllocateItems, createOwnedItem } from './item-instances.js';
import { canStackMaterial, isSpecialType, itemQuantity, MAX_MATERIAL_QUANTITY } from './material-stacks.js';
import { isLoadoutLocked } from './encounter-state.js';
import { bad, good } from './state-events.js';

const rows=new Map();
for(const [type,def] of Object.entries(CATALOG)){
  if(!isSpecialType(type))continue;
  if(!rows.has(def.storageGroup))rows.set(def.storageGroup,[]);
  rows.get(def.storageGroup).push(type);
}
export const SPECIAL_STORAGE_GROUPS=Object.freeze(Array.from(rows,([label,types])=>
  Object.freeze({label,types:Object.freeze(types)})));

export const getStoredMaterials=state=>state.storedMaterials??[];
const storedStack=(state,type)=>getStoredMaterials(state).find(item=>item.type===type);
export function specialQuantity(state,type){
  const key=CATALOG[type]?.hullPart;
  if(key)return state.fleet?.parts?.[key]??0;
  const stack=storedStack(state,type);
  return stack?itemQuantity(stack):0;
}

/** Accept a prospective stack without an id for capacity checks. Never
 * coalesce protected, restricted or sealed goods into unrestricted units. */
export function canStoreSpecialItem(state,item){
  if(!isSpecialType(item?.type)||item.shipment)return false;
  const count=itemQuantity(item),held=specialQuantity(state,item.type);
  if(!Number.isSafeInteger(count)||count<1||!Number.isSafeInteger(held)||held<0||held+count>MAX_MATERIAL_QUANTITY)return false;
  const key=CATALOG[item.type].hullPart;
  if(key)return Number.isSafeInteger(state.fleet?.parts?.[key])&&!item.untradeable&&!item.protected;
  const stack=storedStack(state,item.type);
  return !stack||canStackMaterial(stack,item);
}

/** Low-level receipt for validated rewards and purchases. The caller owns
 * removal from the source collection. Only a new physical stack needs an id. */
export function storeSpecialItem(state,item){
  if(!canStoreSpecialItem(state,item))return bad('无法合并这件物品，或专用收纳已达上限。');
  const def=CATALOG[item.type],count=itemQuantity(item);
  let target=item;
  if(def.hullPart)state.fleet.parts[def.hullPart]+=count;
  else{
    const stack=storedStack(state,item.type);
    if(stack){
      stack.quantity=itemQuantity(stack)+count;
      target=stack;
    }else{
      if(!item.id)return bad('缺少收纳物品序列号。');
      Object.assign(item,{x:null,y:null,cargoX:null,cargoY:null,rotation:0});
      (state.storedMaterials??=[]).push(item);
    }
  }
  return good(`${def.name} ×${count} 已放入专用收纳。`,{item:target,count,special:true});
}

export function depositSpecial(state,id){
  if(isLoadoutLocked(state))return bad('战斗期间无法调整收纳。');
  const item=getCargoItems(state).find(i=>i.id===id);
  if(!item||!isSpecialType(item.type))return bad('请选择货仓中可收纳的物品。');
  const result=storeSpecialItem(state,item);
  if(result.ok)state.items.splice(state.items.indexOf(item),1);
  return result;
}

/** Simulate all merges before repacking so a failed sort changes neither
 * store. A quoted stack must not be consumed or receive additional units. */
export function planSpecialDeposits(state,cargo,separate){
  const preview={fleet:{parts:{...state.fleet?.parts}},storedMaterials:getStoredMaterials(state).map(item=>({...item}))};
  const moving=new Set();
  for(const item of cargo){
    if(!isSpecialType(item.type)||separate.has(item.id)||separate.has(storedStack(state,item.type)?.id))continue;
    if(storeSpecialItem(preview,{...item}).ok)moving.add(item);
  }
  return moving;
}

export function withdrawSpecial(state,type,quantity=specialQuantity(state,type)){
  if(isLoadoutLocked(state))return bad('战斗期间无法调整收纳。');
  const held=specialQuantity(state,type);
  if(!isSpecialType(type)||!Number.isSafeInteger(quantity)||quantity<1||quantity>held)return bad('请检查要取出的物品和数量。');
  const key=CATALOG[type].hullPart,source=storedStack(state,type);
  const cargo=getCargoItems(state),preview={...source,type,quantity};
  const target=cargo.find(other=>canStackMaterial(other,preview));
  let item=target;
  if(!target){
    if(state.items.length>=5000)return bad('存档物品容量已满。');
    const position=findCargoPlacement(cargo,getCargoSize(state),preview);
    if(!position)return bad('普通货仓空间不足，物品仍在专用收纳中。');
    if(source&&quantity===held)item=source;
    else {
      if(!canAllocateItems(state))return bad('无法分配物品序列号。');
      item=createOwnedItem(state,type,null,null,0,preview);
    }
    item.cargoX=position.cargoX;item.cargoY=position.cargoY;item.rotation=position.rotation;
    state.items.push(item);
  }else target.quantity=itemQuantity(target)+quantity;
  if(key)state.fleet.parts[key]-=quantity;
  else if(quantity===held)state.storedMaterials.splice(state.storedMaterials.indexOf(source),1);
  else source.quantity=held-quantity;
  return good(`已将${CATALOG[type].name} ×${quantity} 放回普通货仓。`,{item,count:quantity});
}

export function countHullParts(state,key){
  return getCargoItems(state).reduce((count,item)=>CATALOG[item.type]?.hullPart===key?count+itemQuantity(item):count,state.fleet.parts[key]??0);
}

export function spendHullParts(state,key,quantity){
  if(!Number.isSafeInteger(quantity)||quantity<1||!Object.hasOwn(state.fleet.parts,key)||countHullParts(state,key)<quantity)return false;
  const used=Math.min(quantity,state.fleet.parts[key]);
  state.fleet.parts[key]-=used;
  let needed=quantity-used;
  for(const item of getCargoItems(state)){
    if(!needed)break;
    if(CATALOG[item.type].hullPart!==key)continue;
    const count=itemQuantity(item);
    if(count>needed)item.quantity=count-needed;
    else state.items.splice(state.items.indexOf(item),1);
    needed-=Math.min(needed,count);
  }
  return true;
}
