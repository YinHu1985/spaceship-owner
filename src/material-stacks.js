import { MATERIAL_TYPES } from './refit-data.js';

// Legacy single items have no quantity. Weapons, equipment and commodities
// always remain separate physical instances.
export const MAX_MATERIAL_QUANTITY = 1_000_000_000;
export const itemQuantity = item => item.quantity ?? 1;
export const countUnits = items => items.reduce((sum,item)=>sum+itemQuantity(item),0);

export function canStackMaterial(target, item, current=itemQuantity(target)) {
  return target.id!==item.id && target.type===item.type && MATERIAL_TYPES.includes(item.type)
    && !!target.protected===!!item.protected && !!target.untradeable===!!item.untradeable
    && current+itemQuantity(item)<=MAX_MATERIAL_QUANTITY;
}

/** Plan merges before packing, without modifying stock or owned instances. */
export function planMaterialStacks(incoming, fixed=[]) {
  const slots=[], quantities=new Map(), merged=new Map();
  const materials=fixed.filter(i=>MATERIAL_TYPES.includes(i.type));
  for(const item of incoming){
    if(MATERIAL_TYPES.includes(item.type)){
      const target=materials.find(i=>canStackMaterial(i,item,quantities.get(i.id)));
      if(target){
        quantities.set(target.id,(quantities.get(target.id)??itemQuantity(target))+itemQuantity(item));
        merged.set(item.id,target.id);
        continue;
      }
      materials.push(item);
    }
    slots.push(item);
  }
  return {slots,quantities,merged};
}
