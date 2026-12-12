/** Dockside hull maintenance, vessel configurations and permanent upgrades. */
import { SHIP_CONFIGURATIONS, configurationDimensions } from './ship-config.js';
import { cargoShape as getShape } from './cargo.js';
import { resolveItem } from './equipment.js';
import { canPlace } from './ship-layout.js';
import { computeStats } from './ship-stats.js';
import { log, good, bad, hasPendingLoot } from './state-events.js';
import { isLocationServiceAvailable } from './campaign-pressure.js';

function atStation(state) { return isLocationServiceAvailable(state)&&state.map.nodes.find(n=>n.id===state.map.currentId)?.type==='station'; }

export function repair(state) {
  if(!atStation(state))return bad('请在空间站维修舰船。');
  const missing=Math.max(0,computeStats(state).maxHull-state.hull),cost=Math.ceil(missing*1.3);
  if(!missing)return bad('舰体状态完好，无需维修。');
  if(state.credits<cost)return bad(`维修需要 ${cost} 信用点。`);
  const refueled=Math.max(0,state.maxFuel-state.fuel);
  state.credits-=cost;state.hull=computeStats(state).maxHull;state.fuel=state.maxFuel;
  return good(`维修完成，支付 ${cost} 信用点。`,{income:{fuel:refueled}});
}
/** Preview exact surviving cells; switching never rearranges the player's loadout. */
export function getConfigurationInfo(state,key) {
  const dimensions=configurationDimensions(key,state.ship.upgrades.grid||0),definition=Object.hasOwn(SHIP_CONFIGURATIONS,key)?SHIP_CONFIGURATIONS[key]:null;
  if(!dimensions||!definition)return {key,name:'未知构型',main:null,cargo:null,current:false,ok:false,reason:'未知舰船构型。',blockedItems:[]};
  const target={...state,ship:{...state.ship,gridWidth:dimensions.main.width,gridHeight:dimensions.main.height}};
  const blockedItems=[];
  for(const item of state.items){
    const storage=item.x===null&&item.y===null?'cargo':'main';
    const fits=storage==='main'?canPlace(target,item,item.x,item.y,item.rotation,item.id):getShape(item.type,item.rotation).every(([x,y])=>Number.isInteger(item.cargoX)&&Number.isInteger(item.cargoY)&&item.cargoX+x>=0&&item.cargoY+y>=0&&item.cargoX+x<dimensions.cargo.width&&item.cargoY+y<dimensions.cargo.height);
    if(!fits)blockedItems.push({id:item.id,type:item.type,name:resolveItem(item).name,storage});
  }
  const mainCount=blockedItems.filter(i=>i.storage==='main').length,cargoCount=blockedItems.filter(i=>i.storage==='cargo').length;
  let reason='';
  if(state.encounter)reason='遭遇期间无法切换构型，请先完成战斗或逃离。';
  else if(!atStation(state))reason='请停靠空间站，在「舰船 → 舰体」切换构型。';
  else if(hasPendingLoot(state))reason='请先处理待收取物品，再切换舰船构型。';
  else if(blockedItems.length)reason=`无法切换：${[mainCount?`主仓 ${mainCount} 件组件`:null,cargoCount?`货仓 ${cargoCount} 件物品`:null].filter(Boolean).join('、')}位于新构型不可用的格子中（${blockedItems.slice(0,3).map(i=>i.name).join('、')}${blockedItems.length>3?'等':''}）。请先自行移动、卸载或丢弃，再尝试切换。`;
  return {key,name:definition.name,...dimensions,current:(state.ship.configuration||'balanced')===key,ok:!reason,reason,blockedItems};
}
export function switchConfiguration(state,key) {
  const info=getConfigurationInfo(state,key);if(!info.ok)return {...bad(info.reason),blockedItems:info.blockedItems};
  if(info.current)return good(`当前已是${info.name}构型。`,{configuration:key});
  state.ship.configuration=key;state.ship.gridWidth=info.main.width;state.ship.gridHeight=info.main.height;
  state.cargo={...state.cargo,version:1,width:info.cargo.width,height:info.cargo.height};
  const message=`舰船已切换为${info.name}构型：主仓 ${info.main.usable} 格，货仓 ${info.cargo.usable} 格。`;
  log(state,message);return good(message,{configuration:key,main:info.main,cargo:info.cargo});
}
export const UPGRADES={hull:{name:'舰体结构',description:'每级最大舰体 +35',baseCredits:260,baseScrap:12,max:5},grid:{name:'舰载舱扩容',description:'每级增加一行有效舱位',baseCredits:420,baseScrap:20,max:3},scanner:{name:'导航计算机',description:'每级逃离概率 +4%',baseCredits:200,baseScrap:10,max:5}};
export function upgradeCost(state,key) { if(!Object.hasOwn(UPGRADES,key))return null;const def=UPGRADES[key];const level=state.ship.upgrades[key]||0;return {credits:def.baseCredits*(level+1),scrap:def.baseScrap*(level+1),level,max:def.max}; }
export function getUpgradeInfo(state,key) { const cost=upgradeCost(state,key);return cost?{...cost,maxed:cost.level>=cost.max,description:UPGRADES[key].description}:null; }
export function upgrade(state,key) {
  if(!atStation(state))return bad('只能在空间站升级舰船。');
  const cost=upgradeCost(state,key);if(!cost)return bad('未知升级项目。');const def=UPGRADES[key];
  if(cost.level>=def.max)return bad('这项升级已达到最高等级。');
  if(state.credits<cost.credits||state.scrap<cost.scrap)return bad(`需要 ${cost.credits} 信用点与 ${cost.scrap} 合金。`);
  state.credits-=cost.credits;state.scrap-=cost.scrap;state.ship.upgrades[key]++;
  if(key==='grid')state.ship.gridHeight=configurationDimensions(state.ship.configuration||'balanced',state.ship.upgrades.grid).main.height;
  if(key==='hull')state.hull+=35;
  const message=`${def.name}升至 ${state.ship.upgrades[key]} 级。`;log(state,message);return good(message);
}
