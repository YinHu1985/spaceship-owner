/** Player inventory commands. No rendering, storage or campaign orchestration. */
import { CATALOG } from './catalog.js';
import { isWeaponDefinition } from './weapon-profiles.js';
import { resolveItem, isItemModeAllowed } from './equipment.js';
import { cargoShape, getCargoItems, getCargoSize, canFitCargo, findCargoPlacement, packCargo } from './cargo.js';
import { canPlace } from './ship-layout.js';
import { computeStats } from './ship-stats.js';
import { WEAPON_SHORTCUTS, clearWeaponBinding } from './weapon-bindings.js';
import { log, good, bad, queueLoot } from './state-events.js';
import { canStackMaterial, countUnits, isSpecialType, itemQuantity, planMaterialStacks } from './material-stacks.js';
import { planSpecialDeposits, storeSpecialItem } from './special-storage.js';
import { isLoadoutLocked } from './encounter-state.js';
import { rememberInvestigationSignals } from './intel.js';
export { queueLoot, hasPendingLoot } from './state-events.js';

export const getShape=cargoShape;

/** Compare the two complete layouts so moving armor or swapping equal plates
 * cannot repair damage. Reinstalling a stored plate can refill the hull. */
export function commitEquipmentPlacement(state,item,x,y,rotation,replacement=null) {
  const previousMax=computeStats(state).maxHull;
  if(replacement?.old.type==='scanner')rememberInvestigationSignals(state);
  if(replacement)Object.assign(replacement.old,replacement.position);
  Object.assign(item,{x,y,rotation:((rotation%4)+4)%4,cargoX:null,cargoY:null});
  if(item.type==='scanner')rememberInvestigationSignals(state);
  const nextMax=computeStats(state).maxHull;
  state.hull=nextMax>previousMax?nextMax:Math.min(state.hull,nextMax);
}

export function placeItem(state,id,x,y,rotation=0) {
  if(isLoadoutLocked(state)) return bad('战斗期间无法调整装配，请先完成战斗或逃离。');
  const item=state.items.find(i=>i.id===id);
  if(!item) return bad('没有找到这件模块。');
  if(CATALOG[item.type].cargoOnly)return bad('货物、改造原料和舰船零件不能装入舰载格仓。');
  if(!canPlace(state,item,x,y,rotation)) return bad('这里放不下：模块不能重叠或超出舰载舱。');
  commitEquipmentPlacement(state,item,x,y,rotation);
  log(state,`已安装${CATALOG[item.type].name}`);
  return good(`${CATALOG[item.type].name}已接入舰船系统。`);
}
function stackAt(cargo,item,x,y) {
  return isSpecialType(item?.type) && cargo.find(other=>other.cargoX===x&&other.cargoY===y&&canStackMaterial(other,item));
}
function mergeMaterial(stack,item) {
  stack.quantity=itemQuantity(stack)+itemQuantity(item);
  return good(`${CATALOG[item.type].name}已合并，共 ${stack.quantity} 件。`,{item:stack});
}
export function canPlaceCargo(state,item,x,y,rotation=item?.rotation??0,ignoreId=item?.id) {
  const cargo=getCargoItems(state);
  const target=stackAt(cargo,item,x,y);
  return canFitCargo(cargo,getCargoSize(state),item,x,y,rotation,target?.id??ignoreId);
}
export function placeCargoItem(state,id,x,y,rotation=0) {
  if(isLoadoutLocked(state))return bad('战斗期间无法调整货仓或卸载模块。');
  const item=state.items.find(i=>i.id===id);if(!item)return bad('没有找到这件物品。');
  if(!canPlaceCargo(state,item,x,y,rotation))return bad('货仓没有足够空间：物品不能重叠或超出货仓。');
  const stack=stackAt(getCargoItems(state),item,x,y);
  if(stack){
    state.items=state.items.filter(i=>i.id!==id);
    return mergeMaterial(stack,item);
  }
  if(item.type==='scanner'&&item.x!==null)rememberInvestigationSignals(state);
  item.x=null;item.y=null;item.cargoX=x;item.cargoY=y;item.rotation=rotation;
  state.hull=Math.min(state.hull,computeStats(state).maxHull);
  return good(`${CATALOG[item.type].name}已放入货仓。`);
}
export function toCargo(state,id) {
  if(isLoadoutLocked(state))return bad('战斗期间无法卸载模块。');
  const item=state.items.find(i=>i.id===id);if(!item)return bad('没有找到这件模块。');
  if(item.x===null&&item.y===null&&canPlaceCargo(state,item,item.cargoX,item.cargoY,item.rotation))return good('物品已在货仓中。');
  const position=findCargoPlacement(getCargoItems(state),getCargoSize(state),item);
  if(!position)return bad('货仓没有足够空间，请先整理货仓或出售物品。');
  return placeCargoItem(state,id,position.cargoX,position.cargoY,position.rotation);
}
export function autoArrangeCargo(state,separateIds=[]) {
  if(isLoadoutLocked(state))return bad('战斗期间无法整理货仓。');
  const cargo=getCargoItems(state),separate=new Set(separateIds);
  const moving=planSpecialDeposits(state,cargo,separate);
  const remaining=cargo.filter(item=>!moving.has(item));
  const {quantities,merged}=planMaterialStacks(remaining.filter(item=>!separate.has(item.id)));
  const fixed=remaining.filter(item=>separate.has(item.id)&&isSpecialType(item.type)&&Number.isInteger(item.cargoX));
  const slots=remaining.filter(item=>!merged.has(item.id)&&!fixed.includes(item));
  const placements=packCargo(slots,getCargoSize(state),fixed);
  if(!placements)return bad('没有找到可容纳所有物品的布局，请手动整理货仓。');
  if(moving.size||merged.size)state.items=state.items.filter(item=>!moving.has(item)&&!merged.has(item.id));
  for(const item of moving)storeSpecialItem(state,item);
  const byId=new Map(placements.map(p=>[p.id,p]));
  for(const item of slots){
    Object.assign(item,byId.get(item.id));
    if(quantities.has(item.id))item.quantity=quantities.get(item.id);
  }
  return good(moving.size?`货仓整理完成，${moving.size} 堆物品已转入专用收纳。`:'货仓整理完成。');
}
// Legacy callers must not remove stored cargo or installed equipment.
export function discardItem() {
  return bad('只能在战利品整理时确认丢弃暂存区的物品。');
}
/** Coordinates or an explicit cargo destination always mean the ordinary
 * hold. Automatic collection uses the dedicated slot, even on a full ship. */
export function collectLoot(state,id,placement) {
  if(state.encounter)return bad('请先处理当前遭遇。');
  const item=state.pendingLoot?.find(i=>i.id===id);if(!item)return bad('这件待收取物品已不存在。');
  if(placement?.destination==='special'||(!placement&&isSpecialType(item.type))){
    const result=storeSpecialItem(state,item);
    if(result.ok)state.pendingLoot.splice(state.pendingLoot.indexOf(item),1);
    return result;
  }
  if(placement?.destination==='cargo'&&placement.x===undefined&&placement.y===undefined)placement=null;
  const cargo=getCargoItems(state);
  const stack=placement ? stackAt(cargo,item,placement.x,placement.y) : cargo.find(other=>canStackMaterial(other,item));
  if(!stack&&state.items.length>=5000)return bad('存档物品容量已满，请先将货仓中的物品移回暂存区。');
  const position=placement?{cargoX:placement.x,cargoY:placement.y,rotation:placement.rotation??item.rotation}:stack||findCargoPlacement(cargo,getCargoSize(state),item);
  if(!position||!canPlaceCargo(state,item,position.cargoX,position.cargoY,position.rotation))return bad('货仓没有足够空间，请整理货仓或将物品移回暂存区。');
  state.pendingLoot=state.pendingLoot.filter(i=>i.id!==id);
  if(stack)return mergeMaterial(stack,item);
  Object.assign(item,{x:null,y:null,cargoX:position.cargoX,cargoY:position.cargoY,rotation:position.rotation});
  state.items.push(item);
  return good(`${CATALOG[item.type].name}已收入货仓。`,{item});
}
export function collectAllLoot(state){
  if(state.encounter)return bad('请先处理当前遭遇。');
  let special=0,cargo=0,skipped=0;
  for(const item of [...(state.pendingLoot||[])]){
    const count=itemQuantity(item),result=collectLoot(state,item.id);
    if(!result.ok)skipped+=count;
    else if(result.special)special+=count;
    else cargo+=count;
  }
  if(!special&&!cargo)return bad(skipped?'无法放入，物品仍在暂存区。':'没有可收纳的物品。');
  const message=[special&&`专用收纳 ${special} 件`,cargo&&`普通货仓 ${cargo} 件`,skipped&&`暂存区保留 ${skipped} 件`].filter(Boolean).join('，');
  return good(message+'。',{special,cargo,skipped});
}
/** Reversible staging while the collection dialog is open, including when
 * the last reward has already been collected. Retain identity and bindings. */
export function moveToLootBuffer(state,id) {
  if(state.encounter)return bad('请先处理当前遭遇。');
  const item=getCargoItems(state).find(i=>i.id===id);
  if(!item)return bad('只能暂存货仓中的物品。');
  if(item.shipment)return bad('封存货物必须留在货仓。');
  if(state.pendingLoot?.length>=5000)return bad('暂存区已满，请先收取部分物品。');
  state.items=state.items.filter(i=>i.id!==id);
  queueLoot(state,item);
  return good(`${CATALOG[item.type].name}已移回暂存区。`,{item});
}
export function discardPendingLoot(state,ids) {
  if(state.encounter)return bad('请先处理当前遭遇。');
  const pending=state.pendingLoot||[],chosen=ids===undefined?pending.map(i=>i.id):ids;
  if(!Array.isArray(chosen)||new Set(chosen).size!==chosen.length||chosen.some(id=>!pending.some(i=>i.id===id)))return bad('待收取物品已变化，请重新选择。');
  if(pending.some(item=>chosen.includes(item.id)&&resolveItem(item).protected))return bad('专属物品不可丢弃，请腾出货仓空间后收取。');
  const selected=new Set(chosen);state.pendingLoot=pending.filter(i=>!selected.has(i.id));
  for(const id of chosen)clearWeaponBinding(state,id);
  return good(`已丢弃 ${countUnits(pending.filter(i=>selected.has(i.id)))} 件未装入货仓的物品。`,{discarded:chosen});
}
/** Switching operating modes never moves, rotates, or replaces an instance. */
export function setItemMode(state,id,mode) {
  const item=state.items.find(i=>i.id===id);
  if(!item)return bad('没有找到这件模块。');
  if(CATALOG[item.type]?.cargoOnly)return bad('货物、改造原料和舰船零件没有运行模式。');
  if(!isItemModeAllowed(item.type,mode))return bad('这件模块不支持该运行模式。');
  if(isLoadoutLocked(state)&&(!Number.isInteger(item.x)||!Number.isInteger(item.y)))return bad('战斗期间只能切换已经安装的模块，无法操作备用货仓。');
  if(item.type==='scanner'&&mode==='off')rememberInvestigationSignals(state);
  item.mode=mode;
  if(item.type==='scanner'&&mode!=='off')rememberInvestigationSignals(state);
  state.hull=Math.min(state.hull,computeStats(state).maxHull);
  const label={off:'关闭',on:'开启',auto:'自动开火',manual:'手动开火'}[mode];
  return good(`${CATALOG[item.type].name}已设为${label}。`,{id,mode});
}
/** Bind a physical installed instance; a cargo-bound slot remains inert until reinstalled. */
export function bindWeapon(state,key,id=null) {
  if(!WEAPON_SHORTCUTS.includes(key))return bad('未知武器快捷键。');
  const item=id===null?null:state.items.find(item=>item.id===id);
  if(id!==null&&(!item||!isWeaponDefinition(CATALOG[item.type])||!Number.isInteger(item.x)||!Number.isInteger(item.y)))return bad('只能绑定已安装的武器。');
  if(!state.weaponBindings)state.weaponBindings=Object.fromEntries(WEAPON_SHORTCUTS.map(key=>[key,null]));
  if(item){clearWeaponBinding(state,id);item.mode='manual';}
  state.weaponBindings[key]=id;
  return good(item?`${key.toUpperCase()} 已绑定${CATALOG[item.type].name}，切换为手动开火。`:`已清除 ${key.toUpperCase()} 快捷槽。`,{key,id});
}
