/** Cargo workshop operations. All costs and results refer to physical instances. */
import {CATALOG,RARITIES} from './catalog.js';
import {resolveItem} from './equipment.js';
import {createOwnedItem,canAllocateItems} from './item-instances.js';
import {getCargoItems,getCargoSize,packCargo} from './cargo.js';
import {canStackMaterial,itemQuantity,MAX_MATERIAL_QUANTITY} from './material-stacks.js';
import {rng} from './random.js';
import {clearWeaponBinding} from './weapon-bindings.js';
import {MATERIAL_TYPES,MATERIAL_DEFINITIONS,MAX_ENHANCEMENT_LEVEL,REFIT_FAMILY_MATERIALS,enhancementTracks} from './refit-data.js';
export {MATERIAL_TYPES,MAX_ENHANCEMENT_LEVEL} from './refit-data.js';

const isCargo=item=>item.x===null&&item.y===null;
const fail=message=>({ok:false,message});
const round=value=>Math.round(value*10000)/10000;
function log(state,message){state.log=[{day:state.day,message},...(state.log||[])].slice(0,30);}
function operationReason(state,item){
  if(!item)return '请从货仓选择一件装备。';
  if(state.encounter)return '遭遇期间无法改造或拆解装备。';
  if(state.pendingLoot?.length)return '请先整理待收取物品，再使用改造台。';
  if(!isCargo(item))return '请先将已装模块卸入货仓。';
  return '';
}
export function materialCounts(state){
  const counts=Object.fromEntries(MATERIAL_TYPES.map(type=>[type,0]));
  for(const item of state.items||[])if(isCargo(item)&&Object.hasOwn(counts,item.type))counts[item.type]+=itemQuantity(item);
  return counts;
}
function recipe(def,track,nextLevel,counts){
  let [primary,secondary]=REFIT_FAMILY_MATERIALS[def.family];
  if(track==='cooldown')primary='refit_actuator';
  if(track==='efficiency')primary='refit_conductor';
  if(secondary===primary)secondary=REFIT_FAMILY_MATERIALS[def.family].find(type=>type!==primary)||'refit_weave';
  const order=RARITIES[def.rarity].order;
  const ingredients=[[primary,nextLevel+1+Math.floor(order/2)],[secondary,Math.ceil(nextLevel/2)]];
  if(order>=2)ingredients.push(['refit_core',Math.ceil((order-1)/2)]);
  return ingredients.map(([type,count])=>({type,name:CATALOG[type].name,count,owned:counts[type]||0}));
}
const STAT_LABELS={beam:'单发光束伤害',kinetic:'单发实弹伤害',missile:'单发制导伤害',energy:'储能容量',regen:'能量恢复',armor:'装甲耐久',armorReduction:'实弹固定减伤',shield:'护盾容量',shieldReduction:'光束固定减伤',antiAir:'防空处理量',antiAirReduction:'制导固定减伤',speed:'推进性能'};
function changesBetween(before,after){
  const changes=[];
  for(const [key,value]of Object.entries(before.stats))if(value!==after.stats[key])changes.push({key,label:STAT_LABELS[key]||key,before:value,after:after.stats[key],unit:key==='regen'?'/秒':'',lowerBetter:false});
  if(before.weapon&&after.weapon){
    for(const [key,label,unit]of [['interval','发射冷却','秒'],['energyCost','单次耗能','']])if(before.weapon[key]!==after.weapon[key])changes.push({key,label,before:before.weapon[key],after:after.weapon[key],unit,lowerBetter:true});
    const a=round(before.weapon.energyCost/before.weapon.interval),b=round(after.weapon.energyCost/after.weapon.interval);
    if(a!==b)changes.push({key:'energyPerSecond',label:'持续开火耗能',before:a,after:b,unit:'/秒',lowerBetter:true});
  }
  return changes;
}
function salvageYields(def){
  if(def.cargoOnly||def.protected||def.untradeable)return [];
  const order=RARITIES[def.rarity].order,[primary,secondary]=REFIT_FAMILY_MATERIALS[def.family]||['refit_conductor','refit_actuator'];
  const rows=[{type:primary,min:1,max:2+order,chance:.85},{type:secondary,min:1,max:1+Math.floor(order/2),chance:.5}];
  if(order>=2)rows.push({type:'refit_core',min:1,max:order>=4?2:1,chance:[0,0,.25,.45,.7,1][order]});
  return rows.map(row=>({...row,name:CATALOG[row.type].name}));
}

// Keep seeded draws in their original order. Compact modules can recover at
// most one material type per cell, with cores first, then primary, then secondary.
function recoveryOrder(item,rows){
  if(rows.length<=item.shape.length)return rows;
  return rows.sort((a,b)=>Number(b.type==='refit_core')-Number(a.type==='refit_core'));
}

function dismantleBlock(commonReason,item){
  if(commonReason)return commonReason;
  if(!item)return '没有找到这件装备。';
  if(item.protected||item.untradeable)return '这件专属或受保护物品不能拆解。';
  return item.cargoOnly?'货物和改造原料不能拆解。':'';
}

export function canDismantle(state,instance){
  return !!instance&&state.items.includes(instance)&&!dismantleBlock(operationReason(state,instance),resolveItem(instance));
}

export function getRefitInfo(state,id){
  const instance=state.items?.find(item=>item.id===id)||null,item=instance?resolveItem(instance):null;
  const commonReason=operationReason(state,instance),definitions=item?enhancementTracks(item.family):[],counts=materialCounts(state);
  const reason=commonReason||(!definitions.length?(item?.cargoOnly?'货物和原料不能强化。':'这件特殊功能装备不支持强化。'):'');
  const tracks=definitions.map(definition=>{
    const level=item.enhancements[definition.id]||0,maxed=level>=MAX_ENHANCEMENT_LEVEL;
    const after=maxed?item:resolveItem({...instance,enhancements:{...item.enhancements,[definition.id]:level+1}});
    const costs=maxed?[]:recipe(item,definition.id,level+1,counts);
    const trackReason=reason||(maxed?'该方向已达到改造上限。':costs.some(cost=>cost.owned<cost.count)?'货仓内的改造原料不足。':'');
    return {...definition,level,maxLevel:MAX_ENHANCEMENT_LEVEL,ok:!trackReason,reason:trackReason,costs,before:item,after,changes:changesBetween(item,after)};
  });
  const dismantleReason=dismantleBlock(commonReason,item);
  const yields=item?recoveryOrder(item,salvageYields(item)):[];
  return {item,instance,eligible:!reason,reason,tracks,dismantle:{ok:!dismantleReason,reason:dismantleReason,yields}};
}

export function enhanceItem(state,id,track){
  const info=getRefitInfo(state,id),option=info.tracks.find(option=>option.id===track);
  if(!option)return fail(info.reason||'这件装备不支持该强化方向。');
  if(!option.ok)return fail(option.reason);
  const remaining=new Map(),consumed=[];
  for(const cost of option.costs){
    let needed=cost.count;
    for(const item of state.items){
      if(!isCargo(item)||item.type!==cost.type)continue;
      const available=remaining.get(item)??itemQuantity(item);
      const used=Math.min(available,needed);
      remaining.set(item,available-used);
      consumed.push(...Array(used).fill(item.id));
      needed-=used;
      if(!needed)break;
    }
    if(needed)return fail('改造原料已经变化，请重新选择。');
  }
  // No resource, position or instance mutation occurs until the entire recipe is valid.
  state.items=state.items.filter(item=>remaining.get(item)!==0);
  for(const [item,quantity] of remaining)if(quantity)item.quantity=quantity;
  info.instance.enhancements={...info.item.enhancements,[track]:option.level+1};
  const message=`${info.item.name}：${option.label}已提升至 ${option.level+1} / ${MAX_ENHANCEMENT_LEVEL}。`;
  log(state,message);
  return {ok:true,message,id,track,level:option.level+1,before:option.before,after:option.after,consumed};
}

// Roll each physical instance independently. Reordering the batch or opening
// another preview must never change what an individual module returns.
function addSalvage(seed,item,totals){
  const random=rng(`${seed}:${item.id}:dismantle-v1`),rolled=[];
  for(const possible of salvageYields(item)){
    if(random()>=possible.chance)continue;
    const count=possible.min+Math.floor(random()*(possible.max-possible.min+1));
    rolled.push({type:possible.type,count});
  }
  for(const {type,count} of recoveryOrder(item,rolled).slice(0,item.shape.length)){
    totals.set(type,(totals.get(type)||0)+count);
  }
}

// Plan the entire deposit against the cargo left after removing the selection.
// Nothing moves, and even a partial merge consumes no new instance ID.
function planRecovery(state,selected,yields){
  const fixed=getCargoItems(state).filter(item=>!selected.has(item.id));
  const merges=[],slots=[];
  for(const {type,count} of yields){
    let remaining=count;
    for(const target of fixed){
      if(!canStackMaterial(target,{type}))continue;
      const current=itemQuantity(target),added=Math.min(remaining,MAX_MATERIAL_QUANTITY-current);
      merges.push({target,quantity:current+added});
      remaining-=added;
      if(!remaining)break;
    }
    if(remaining)slots.push({id:type,type,quantity:remaining});
  }
  if(!canAllocateItems(state,slots.length))return {reason:'无法创建原料实例，请重新载入存档。'};
  const placements=slots.length?packCargo(slots,getCargoSize(state),fixed):[];
  if(!placements)return {reason:'货仓空间不足，无法放入全部回收材料。'};
  return {merges,slots,placements};
}

function planDismantle(state,ids){
  const reject=reason=>({ok:false,reason,items:[],yields:[]});
  if(!Array.isArray(ids)||!ids.length)return reject('请选择要拆解的装备。');
  const selected=new Set(ids),owned=new Map(),totals=new Map();
  if(selected.size!==ids.length)return reject('同一件装备不能重复拆解。');
  for(const instance of state.items){
    if(!selected.has(instance.id))continue;
    if(owned.has(instance.id))return reject('装备编号重复，请重新载入存档。');
    const item=resolveItem(instance);
    const reason=dismantleBlock(operationReason(state,instance),item);
    if(reason)return reject(reason);
    owned.set(instance.id,instance);
    addSalvage(state.seed,item,totals);
  }
  if(owned.size!==ids.length)return reject(ids.length===1?operationReason(state,null):'所选装备已变化，请重新选择。');
  const yields=Array.from(totals,([type,count])=>({type,count}));
  const storage=planRecovery(state,selected,yields);
  if(storage.reason)return reject(storage.reason);
  return {ok:true,reason:'',items:ids.map(id=>owned.get(id)),yields,storage};
}

export function getBatchDismantleInfo(state,ids){
  const {ok,reason,items,yields}=planDismantle(state,ids);
  return {ok,reason,items,yields};
}

function commitDismantle(state,ids,single){
  const {ok,reason,items,yields,storage}=planDismantle(state,ids);
  if(!ok)return fail(reason);
  const selected=new Set(ids);
  const {merges,slots,placements}=storage;
  const created=slots.map(({type,quantity},index)=>{
    const {cargoX,cargoY}=placements[index];
    return {...createOwnedItem(state,type,null,null,0,{quantity}),cargoX,cargoY};
  });
  state.items=state.items.filter(item=>!selected.has(item.id));
  for(const {target,quantity} of merges)target.quantity=quantity;
  state.items.push(...created);
  for(const id of selected)clearWeaponBinding(state,id);
  const materials=[...merges.map(({target})=>target),...created];
  const recovered=yields.map(({type,count})=>`${MATERIAL_DEFINITIONS[type].name} ×${count}`).join('、');
  const subject=single?CATALOG[items[0].type].name:` ${items.length} 件装备`;
  const message=`已拆解${subject}。${materials.length?`回收${recovered}，已自动放入货仓。`:'未回收到可用原料。'}`;
  log(state,message);
  return {ok:true,message,dismantled:single?ids[0]:[...ids],materials,yields};
}

export function dismantleItems(state,ids){
  return commitDismantle(state,ids,false);
}

export function dismantleItem(state,id){
  return commitDismantle(state,[id],true);
}
