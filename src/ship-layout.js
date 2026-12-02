/** Pure main-bay geometry; independent from state-changing game operations. */
import { CATALOG } from './catalog.js';
import { cargoShape as getShape } from './cargo.js';
const knownType=type=>typeof type==='string'&&Object.hasOwn(CATALOG,type);

export function isCellAvailable(state,x,y) {
  const {gridWidth:w,gridHeight:h}=state.ship;
  return Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&y>=0&&x<w&&y<h&&!((x===0||x===w-1)&&(y===0||y===h-1));
}
export function canPlace(state,item,x,y,rotation=item?.rotation??0,ignoreId=item?.id) {
  const type=typeof item==='string'?item:item?.type;
  if(!knownType(type)||CATALOG[type].cargoOnly||!Number.isInteger(x)||!Number.isInteger(y)||!Number.isInteger(rotation)) return false;
  const cells=getShape(type,rotation).map(([dx,dy])=>[x+dx,y+dy]);
  if(cells.some(([cx,cy])=>!isCellAvailable(state,cx,cy))) return false;
  const occupied=new Set();
  for(const other of state.items) if(other.id!==ignoreId&&other.x!==null&&other.y!==null) {
    for(const [dx,dy] of getShape(other.type,other.rotation)) occupied.add(`${other.x+dx},${other.y+dy}`);
  }
  return cells.every(([cx,cy])=>!occupied.has(`${cx},${cy}`));
}
