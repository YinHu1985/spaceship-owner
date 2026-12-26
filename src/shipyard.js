/** Dockside hull maintenance and permanent per-vessel upgrades. */
import { hullDimensions, MAX_GRID_LEVEL } from './ship-config.js';
import { HULL_TYPES } from './hull-types.js';
import { log, good, bad } from './state-events.js';
import { dockRestriction, repairShip } from './fleet.js';

export function repair(state) {
  return repairShip(state,state.ship.id);
}

export const UPGRADES={
  hull:{name:'舰体结构',description:'每级最大舰体 +35',baseCredits:260,baseScrap:12,max:5},
  grid:{name:'舰载舱扩容',description:'每级增加 8 格有效舱位',baseCredits:420,baseScrap:20,max:MAX_GRID_LEVEL},
  scanner:{name:'导航计算机',description:'每级逃离概率 +4%',baseCredits:200,baseScrap:10,max:5},
};

export function upgradeCost(state,key) {
  if(!Object.hasOwn(UPGRADES,key))return null;
  const def=UPGRADES[key], level=state.ship.upgrades[key]||0;
  return {
    credits:def.baseCredits*(level+1),scrap:def.baseScrap*(level+1),
    parts:1+Math.floor(level/2),ownedParts:state.fleet.parts[state.ship.hullType],
    level,max:def.max,
  };
}

export function getUpgradeInfo(state,key) {
  const cost=upgradeCost(state,key);
  return cost?{...cost,maxed:cost.level>=cost.max,description:UPGRADES[key].description}:null;
}

export function upgrade(state,key) {
  const reason=dockRestriction(state,'升级舰船');
  if(reason)return bad(reason);
  const cost=upgradeCost(state,key);
  if(!cost)return bad('未知升级项目。');
  if(cost.level>=cost.max)return bad('这项升级已达到最高等级。');
  if(state.credits<cost.credits||state.scrap<cost.scrap)return bad(`需要 ${cost.credits} 信用点与 ${cost.scrap} 合金。`);
  const type=state.ship.hullType;
  if(cost.ownedParts<cost.parts)return bad(`${HULL_TYPES[type].name}回收零件不足，需要 ${cost.parts} 个。`);
  state.fleet.parts[type]-=cost.parts;
  state.credits-=cost.credits;
  state.scrap-=cost.scrap;
  state.ship.upgrades[key]++;
  if(key==='grid')state.ship.gridHeight=hullDimensions(type,state.ship.upgrades.grid).main.height;
  if(key==='hull')state.hull+=35;
  const message=`${UPGRADES[key].name}升至 ${state.ship.upgrades[key]} 级。`;
  log(state,message);
  return good(message);
}
