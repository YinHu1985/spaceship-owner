import { CATALOG } from './catalog.js';
import { FLEET_CARGO } from './ship-config.js';

export const SHOP_CARGO = Object.freeze({width:8,height:10});
export const NPC_CARGO = Object.freeze({width:8,height:6});

/** Pure inventory queries; storage geometry does not depend on game commands. */
export function getCargoSize(state) {
  return {width:state.cargo?.width??FLEET_CARGO.width,height:state.cargo?.height??FLEET_CARGO.height};
}

export function getCargoItems(state) {
  return state.items.filter(item=>item.x===null&&item.y===null);
}

export function cargoShape(type,rotation=0) {
  const key=typeof type==='string'?type:type?.type;
  if(!Object.hasOwn(CATALOG,key))return [];
  let shape=CATALOG[key].shape.map(cell=>[...cell]);
  const turns=((Math.trunc(rotation)%4)+4)%4;
  for(let turn=0;turn<turns;turn++)shape=shape.map(([x,y])=>[-y,x]);
  const left=Math.min(...shape.map(c=>c[0])),top=Math.min(...shape.map(c=>c[1]));
  return shape.map(([x,y])=>[x-left,y-top]);
}

const validSize=size=>size&&Number.isInteger(size.width)&&size.width>0&&size.width<=16&&Number.isInteger(size.height)&&size.height>0&&size.height<=16;
function maskFor(size,type,x,y,rotation) {
  if(!validSize(size)||!Number.isInteger(x)||!Number.isInteger(y)||!Number.isInteger(rotation)||rotation<0||rotation>3)return null;
  const shape=cargoShape(type,rotation);if(!shape.length)return null;
  let mask=0n;
  for(const [dx,dy]of shape){const cx=x+dx,cy=y+dy;if(cx<0||cy<0||cx>=size.width||cy>=size.height)return null;mask|=1n<<BigInt(cy*size.width+cx);}
  return mask;
}
function occupiedMask(items,size,ignoreId) {
  let mask=0n;
  for(const item of items){
    if(ignoreId!==undefined&&item.id===ignoreId)continue;
    const part=maskFor(size,item.type,item.cargoX,item.cargoY,item.rotation);
    if(part===null||(mask&part)!==0n)return null;
    mask|=part;
  }
  return mask;
}
export function validCargoLayout(items,size) {return occupiedMask(items,size)!==null;}
export function canFitCargo(items,size,item,x,y,rotation=item?.rotation??0,ignoreId=item?.id) {
  const part=maskFor(size,item?.type??item,x,y,rotation),occupied=occupiedMask(items,size,ignoreId);
  return part!==null&&occupied!==null&&(part&occupied)===0n;
}
function candidatesFor(item,size) {
  // A retired or unknown ID has no footprint. Do not derive an unbounded
  // search area from Math.max(...[]) during validation or a stale preview.
  if(!validSize(size)||!Object.hasOwn(CATALOG,item.type))return [];
  const candidates=[],shapes=new Set(),start=Number.isInteger(item.rotation)?item.rotation:0;
  for(let turn=0;turn<4;turn++){
    const rotation=(start+turn)%4,shape=cargoShape(item.type,rotation),key=shape.map(c=>c.join(',')).sort().join(';');
    if(shapes.has(key))continue;shapes.add(key);
    const width=Math.max(...shape.map(c=>c[0]))+1,height=Math.max(...shape.map(c=>c[1]))+1;
    for(let y=0;y<=size.height-height;y++)for(let x=0;x<=size.width-width;x++)candidates.push({id:item.id,cargoX:x,cargoY:y,rotation,mask:maskFor(size,item.type,x,y,rotation)});
  }
  return candidates;
}
/** Find a deterministic fit without moving the existing cargo. No inputs mutate. */
export function findCargoPlacement(items,size,item) {
  const occupied=occupiedMask(items,size,item.id);if(occupied===null)return null;
  const candidate=candidatesFor(item,size).find(p=>(p.mask&occupied)===0n);
  if(!candidate)return null;const {mask,...placement}=candidate;return placement;
}
/** Bounded search checks irregular footprints and all distinct rotations. */
export function packCargo(incoming,size,fixed=[]) {
  const occupied=occupiedMask(fixed,size);if(occupied===null)return null;
  const capacity=size.width*size.height,area=[...fixed,...incoming].reduce((sum,item)=>sum+cargoShape(item.type).length,0);
  if(area>capacity)return null;
  const ordered=incoming.map((item,index)=>({item,index,area:cargoShape(item.type).length,candidates:candidatesFor(item,size)})).sort((a,b)=>b.area-a.area||a.index-b.index);
  if(ordered.some(entry=>!entry.candidates.length))return null;
  const found=new Array(ordered.length),failed=new Set();let budget=24000;
  function search(index,used){
    if(index===ordered.length)return true;
    if(--budget<0)return false;
    const key=`${index}:${used}`;if(failed.has(key))return false;
    for(const candidate of ordered[index].candidates){
      if((candidate.mask&used)!==0n)continue;
      const next=used|candidate.mask;
      if(ordered.slice(index+1).some(entry=>!entry.candidates.some(p=>(p.mask&next)===0n)))continue;
      found[index]=candidate;if(search(index+1,next))return true;
    }
    failed.add(key);return false;
  }
  if(!search(0,occupied))return null;
  const byId=new Map(found.map(({mask,...placement})=>[placement.id,placement]));
  return incoming.map(item=>byId.get(item.id));
}
/** Used for shop overflow and legacy saves: keep every fitting item, report the rest. */
export function packCargoPartial(items,size,fixed=[]) {
  const placed=fixed.map(item=>({...item})),placements=[],rejected=[];
  for(const item of items){
    const position=findCargoPlacement(placed,size,item);
    if(position){placements.push(position);placed.push({...item,...position});}else rejected.push(item);
  }
  return {placements,rejected};
}
