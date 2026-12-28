import { CATALOG } from './catalog.js';
import { canFitCargo, cargoShape, findCargoPlacement, getCargoItems, getCargoSize } from './cargo.js';
import { isLoadoutLocked } from './encounter-state.js';
import { placeItem } from './inventory.js';
import { canPlace } from './ship-layout.js';
import { computeStats } from './ship-stats.js';
import { bad, good, log } from './state-events.js';

/** For both drag and click placement, test each footprint with the other
 * module lifted out. Neither instance moves until both placements fit. */
export function replacementPlan(state,item,x,y,rotation=item?.rotation??0) {
  if(!item||CATALOG[item.type].cargoOnly||isLoadoutLocked(state))return null;
  const cells=cargoShape(item,rotation);
  const overlaps=other=>other.id!==item.id && other.x!==null && cargoShape(other,other.rotation).some(([ox,oy])=>
    cells.some(([dx,dy])=>x+dx===other.x+ox&&y+dy===other.y+oy));
  const hits=state.items.filter(overlaps);
  if(!hits.length)return null;
  if(hits.length!==1)return bad('一次只能替换一件已装模块。');
  const old=hits[0];
  if(!canPlace(state,item,x,y,rotation,old.id))return bad('新模块超出可用舱格，请调整位置。');

  if(item.x!==null){
    // Test the return against the final footprint, including any cells that
    // the moving module still occupies at its original location.
    const moved={...item,x,y,rotation};
    const layout={...state,items:state.items.map(entry=>entry.id===item.id?moved:entry)};
    for(let turn=0;turn<4;turn++){
      const angle=(old.rotation+turn)%4;
      if(canPlace(layout,old,item.x,item.y,angle)){
        return {ok:true,old,position:{x:item.x,y:item.y,rotation:angle,cargoX:null,cargoY:null}};
      }
    }
  }

  const cargo=getCargoItems(state).filter(entry=>entry.id!==item.id),size=getCargoSize(state);
  let position;
  for(let turn=0;item.x===null&&turn<4;turn++){
    const angle=(old.rotation+turn)%4;
    if(canFitCargo(cargo,size,old,item.cargoX,item.cargoY,angle)){
      position={cargoX:item.cargoX,cargoY:item.cargoY,rotation:angle};
      break;
    }
  }
  position??=findCargoPlacement(cargo,size,old);
  if(!position)return bad('货仓放不下换出的模块，请先腾出空间。');
  return {ok:true,old,position:{x:null,y:null,...position}};
}

export function dropEquipment(state,id,x,y,rotation=0) {
  const item=state.items.find(entry=>entry.id===id);
  const plan=replacementPlan(state,item,x,y,rotation);
  if(!plan)return placeItem(state,id,x,y,rotation);
  if(!plan.ok)return plan;
  const {old,position}=plan;
  Object.assign(old,position);
  Object.assign(item,{x,y,rotation:((rotation%4)+4)%4,cargoX:null,cargoY:null});
  state.hull=Math.min(state.hull,computeStats(state).maxHull);
  const message=position.x===null
    ?'已安装'+CATALOG[item.type].name+'，'+CATALOG[old.type].name+'已退回货仓。'
    :CATALOG[item.type].name+'与'+CATALOG[old.type].name+'已交换位置。';
  log(state,message);
  return good(message,{replacedId:old.id});
}
