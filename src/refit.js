/** Cargo workshop operations. All costs and results refer to physical instances. */
import {CATALOG,RARITIES} from './catalog.js';
import {resolveItem} from './equipment.js';
import {createOwnedItem,canAllocateItems} from './item-instances.js';
import {itemQuantity} from './material-stacks.js';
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
  const dismantleReason=commonReason||(!item?'没有找到这件装备。':item.protected||item.untradeable?'这件专属或受保护物品不能拆解。':item.cargoOnly?'货物和改造原料不能拆解。':'');
  return {item,instance,eligible:!reason,reason,tracks,dismantle:{ok:!dismantleReason,reason:dismantleReason,yields:item?salvageYields(item):[]}};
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

export function dismantleItem(state,id){
  const info=getRefitInfo(state,id);if(!info.dismantle.ok)return fail(info.dismantle.reason);
  const random=rng(`${state.seed}:${id}:dismantle-v1`),yields=[];
  for(const possible of info.dismantle.yields){
    if(random()>=possible.chance)continue;
    yields.push({type:possible.type,count:possible.min+Math.floor(random()*(possible.max-possible.min+1))});
  }
  if(!canAllocateItems(state,yields.length))return fail('无法创建原料实例，请重新载入存档。');
  const materials=yields.map(({type,count})=>createOwnedItem(state,type,null,null,0,{quantity:count}));
  state.items=state.items.filter(item=>item.id!==id);
  clearWeaponBinding(state,id);
  state.pendingLoot=[...(state.pendingLoot||[]),...materials];
  const recovered=yields.map(({type,count})=>`${MATERIAL_DEFINITIONS[type].name} ×${count}`).join('、');
  const message=`已拆解${info.item.name}。${materials.length?`回收${recovered}，请选择装入货仓或暂存。`:'未回收到可用原料。'}`;
  log(state,message);
  return {ok:true,message,dismantled:id,materials,yields,receipt:true,income:{credits:0,scrap:0}};
}
