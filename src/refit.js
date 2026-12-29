/** Cargo workshop operations. All costs and results refer to physical instances. */
import {CATALOG,RARITIES} from './catalog.js';
import {affixLabel,affixRule,affixScore,AFFIX_STEP,nextQuality,OVERLIMIT_VALUE} from './affixes.js';
import {resolveItem} from './equipment.js';
import {createOwnedItem,canAllocateItems} from './item-instances.js';
import {getCargoItems,getCargoSize,packCargo} from './cargo.js';
import {canStackMaterial,itemQuantity,MAX_MATERIAL_QUANTITY} from './material-stacks.js';
import {rng} from './random.js';
import {clearWeaponBinding} from './weapon-bindings.js';
import {MATERIAL_TYPES,MATERIAL_DEFINITIONS,REFIT_COSTS,REFIT_FAMILY_MATERIALS,CORE_RECOVERY_CHANCE,isRefitCore,overlimitCosts} from './refit-data.js';
export {MATERIAL_TYPES} from './refit-data.js';

const isCargo=item=>item.x===null&&item.y===null;
const fail=message=>({ok:false,message});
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
// Keep recovery independent of the display order of colors.
const workshop={
  white: {primaryMax:2},
  green: {primaryMax:3},
  blue:  {primaryMax:4},
  purple:{primaryMax:6,core:'refit_core'},
  orange:{primaryMax:7,core:'refit_singularity'},
  red:   {primaryMax:8},
};
function salvageYields(def){
  if(def.cargoOnly||def.protected||def.untradeable)return [];
  // A promoted item salvages exactly like a natural item of its current grade.
  const {core,primaryMax}=workshop[def.rarity];
  const [primary,secondary]=REFIT_FAMILY_MATERIALS[def.family]||['refit_conductor','refit_actuator'];
  const rows=[{type:primary,min:1,max:primaryMax,chance:.85},{type:secondary,min:1,max:Math.floor(primaryMax/2),chance:.5}];
  if(core)rows.push({type:core,min:1,max:1,chance:CORE_RECOVERY_CHANCE});
  // The cheapest trader charges 78% of this instance's value. Even a perfect
  // recovery sells for at most 120% × 60% = 72%. Reserve the core first.
  let budget=Math.floor(def.price*1.2);
  for(const row of [rows[2],rows[0],rows[1]]) {
    if(!row)continue;
    const unit=MATERIAL_DEFINITIONS[row.type].price;
    row.max=Math.min(row.max,Math.floor(budget/unit));
    budget-=row.max*unit;
  }
  return rows.filter(row=>row.max>=row.min).map(row=>({...row,name:CATALOG[row.type].name}));
}

// Keep seeded draws in their original order. Compact modules can recover at
// most one material type per cell, with cores first, then primary, then secondary.
function recoveryOrder(item,rows){
  if(rows.length<=item.shape.length)return rows;
  return rows.sort((a,b)=>Number(isRefitCore(b.type))-Number(isRefitCore(a.type)));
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

const currencyNames={credits:'信用点'};
function recipe(item,requirements,counts){
  const [primary,secondary]=REFIT_FAMILY_MATERIALS[item?.family]??[];
  const materials={primary,secondary};
  return Object.entries(requirements??{}).map(([ingredient,count])=>{
    const type=materials[ingredient]??ingredient;
    return {type,count,name:currencyNames[type]??CATALOG[type].name,owned:counts[type]??0};
  });
}

function option(details,costs,blocked){
  const missing=costs.find(cost=>cost.owned<cost.count);
  const reason=blocked||(missing?`${missing.name}不足。`:'');
  return {...details,costs,reason,ok:!reason};
}

function refitBlock(item){
  if(!item)return '没有找到这件装备。';
  if(item.cargoOnly)return '货物和改造原料不能强化。';
  if(item.rarity==='red')return '红色特殊装备不能改造。';
  if(!item.affixScore)return '白色装备没有可改造的词条。';
  if(item.refit?.overlimit)return '已完成超限改装，无法再次改造。';
  return '';
}

function preview(instance,item,changes,affixes=item.affixes){
  const original=item.refit??{baseRarity:item.rarity,baseScore:item.affixScore,rollCount:0,promoted:false,overlimit:null};
  return resolveItem({...instance,affixes,refit:{...original,...changes}});
}

const stepPoints=Math.round(AFFIX_STEP*100);
function rerollSteps(item,key){
  // Untouched legacy rolls may sit between grid points. Round down only
  // after subtracting them, allowing for floating-point cancellation.
  const spent=affixScore({...item.affixes,[key]:0});
  const free=Math.floor((item.affixCap-spent)*100+1e-7);
  return Math.max(0,Math.floor(Math.min(100,free)/stepPoints));
}

export function getRefitInfo(state,id){
  const instance=state.items?.find(item=>item.id===id)||null,item=instance?resolveItem(instance):null;
  const commonReason=operationReason(state,instance),reason=commonReason||refitBlock(item);
  const counts={...materialCounts(state),credits:state.credits};
  const affixes=Object.entries(item?.affixes??{}).map(([key,value])=>({key,value,label:affixRule(item,key).label}));
  const {reroll}=REFIT_COSTS;
  const rerollCosts=affixes.length?recipe(item,{credits:reroll.credits[item.rarity]},counts):[];
  const rerolls=affixes.map(affix=>{
    const steps=rerollSteps(item,affix.key),max=steps*stepPoints/100;
    const blocked=reason||(item.refit?.rollCount===Number.MAX_SAFE_INTEGER?'无法记录更多重铸次数。':
      !steps||steps===1&&affix.value===max?'这条词条无法重铸出其他数值。':'');
    return option({...affix,steps,max,limited:!blocked&&max<1},rerollCosts,blocked);
  });
  const nextRarity=item?.cargoOnly?null:nextQuality(item?.rarity);
  const promotionBlock=reason||(item.refit?.promoted?'每件装备只能升品一次。':
    !nextRarity?'已达到最高可改造品质。':
    affixes.length<=item.affixCap?'现有词条全部满变也不会超过当前上限，升品无收益。':'');
  const promotion=option({
    key:'promotion',nextRarity,after:promotionBlock?null:preview(instance,item,{promoted:true}),
    rerollCredits:promotionBlock?null:reroll.credits[nextRarity],
  },promotionBlock?[]:recipe(item,REFIT_COSTS.promotion[nextRarity],counts),promotionBlock);
  const limitRecipe=affixes.length?recipe(item,overlimitCosts(item.rarity),counts):[];
  const overlimits=affixes.map(affix=>{
    const blocked=reason||(affix.value===1?'':'仅满变词条可超限改装。');
    const after=blocked?null:preview(instance,item,{overlimit:affix.key},{...item.affixes,[affix.key]:OVERLIMIT_VALUE});
    return option({...affix,after},limitRecipe,blocked);
  });
  const dismantleReason=dismantleBlock(commonReason,item);
  const yields=item?recoveryOrder(item,salvageYields(item)):[];
  return {item,instance,eligible:!reason,reason,rerolls,promotion,overlimits,dismantle:{ok:!dismantleReason,reason:dismantleReason,yields}};
}

function commitRefit(state,info,choice,after,message){
  if(!after)return fail('装备数据无效，无法改造。');
  const remaining=new Map(),consumed=[];
  for(const cost of choice.costs){
    if(Object.hasOwn(currencyNames,cost.type))continue;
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
  for(const cost of choice.costs)if(Object.hasOwn(currencyNames,cost.type))state[cost.type]-=cost.count;
  if(remaining.size)state.items=state.items.filter(item=>remaining.get(item)!==0);
  for(const [item,quantity] of remaining)if(quantity)item.quantity=quantity;
  info.instance.affixes={...after.affixes};
  info.instance.refit={...after.refit};
  log(state,message);
  return {ok:true,message,id:info.instance.id,key:choice.key,before:info.item,after,consumed};
}

export function rerollAffix(state,id,key){
  const info=getRefitInfo(state,id),choice=info.rerolls.find(affix=>affix.key===key);
  if(!choice?.ok)return fail(info.reason||choice?.reason||'请选择这件装备已有的词条。');
  // Only a paid reroll advances this instance's sequence. Neither opening a
  // preview nor loading the same save gives another draw.
  const count=info.item.refit?.rollCount??0;
  const random=rng(`${state.seed}:${id}:reroll-v1:${count}:${key}`);
  const value=(1+Math.floor(random()*choice.steps))*stepPoints/100;
  const after=preview(info.instance,info.item,{rollCount:count+1},{...info.item.affixes,[key]:value});
  const change=value===choice.value?'不变':value>choice.value?'提升':'降低';
  return commitRefit(state,info,choice,after,`${info.item.name} · 重铸后${affixLabel(info.item,key,value)}，词条效果${change}。`);
}

export function promoteItem(state,id){
  const info=getRefitInfo(state,id),choice=info.promotion;
  if(!choice.ok)return fail(choice.reason);
  return commitRefit(state,info,choice,choice.after,`${info.item.name}已升至${RARITIES[choice.nextRarity].label}，词条保持不变。`);
}

export function overlimitAffix(state,id,key){
  const info=getRefitInfo(state,id),choice=info.overlimits.find(affix=>affix.key===key);
  if(!choice?.ok)return fail(info.reason||choice?.reason||'请选择这件装备已有的词条。');
  return commitRefit(state,info,choice,choice.after,`${info.item.name} · 超限后${affixLabel(info.item,key,OVERLIMIT_VALUE)}，无法再次改造。`);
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
