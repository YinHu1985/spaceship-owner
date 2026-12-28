/** Dockside hull maintenance and permanent per-vessel upgrades. */
import { canExpandCell, hullDimensions, shipBaySize, MAX_GRID_LEVEL, FLEET_CARGO, MAX_CARGO_ROWS } from './ship-config.js';
import { HULL_TYPES } from './hull-types.js';
import { log, good, bad } from './state-events.js';
import { dockRestriction, repairShip } from './fleet.js';

export function repair(state) {
  return repairShip(state,state.ship.id);
}

export const UPGRADES={
  hull:{name:'舰体结构',description:'每级最大舰体 +35',baseCredits:260,baseScrap:12,max:5},
  scanner:{name:'导航计算机',description:'每级逃离概率 +4%',baseCredits:200,baseScrap:10,max:5},
};

export function upgradeCost(state,key) {
  if(key==='grid'){
    const initial=hullDimensions(state.ship.hullType).main.usable;
    const level=shipBaySize(state.ship).usable-initial;
    const max=hullDimensions(state.ship.hullType,MAX_GRID_LEVEL).main.usable-initial;
    return {credits:60+level*10,level,max,description:'选择一个可扩容的主仓格，每多开一格，下一格增加 10 信用点。'};
  }
  if(key==='cargo'){
    const level=state.cargo.height-FLEET_CARGO.height;
    return {credits:400+level*200,level,max:MAX_CARGO_ROWS-FLEET_CARGO.height,description:'每排增加 8 格，全舰队共享。每多开一排，下一排增加 200 信用点。'};
  }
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
  return cost?{...cost,maxed:cost.level>=cost.max,description:cost.description??UPGRADES[key].description}:null;
}

function expand(state,key,index,cost) {
  const main=key==='grid';
  if(main&&!canExpandCell(state.ship,index))return bad('请选择一个可扩容的主仓格。');
  if(!main&&index!==state.cargo.height)return bad('货仓容量已变化，请重新确认。');
  if(cost.level>=cost.max)return bad('仓位已达上限。');
  if(state.credits<cost.credits)return bad(`需要 ${cost.credits} 信用点。`);
  state.credits-=cost.credits;
  if(main){
    (state.ship.expandedCells??=[]).push(index);
    state.ship.gridHeight=Math.max(state.ship.gridHeight,Math.floor(index/8)+1);
  }else{
    state.cargo.version=2;
    state.cargo.height++;
  }
  const target=main?`${state.ship.name}号主格仓增加 1 格`:'舰队货仓增加 1 排';
  const message=`${target}，花费 ${cost.credits} 信用点。`;
  log(state,message);
  return good(message);
}

export function upgrade(state,key,index) {
  const reason=dockRestriction(state,'升级舰船');
  if(reason)return bad(reason);
  const cost=upgradeCost(state,key);
  if(!cost)return bad('未知升级项目。');
  if(key==='grid'||key==='cargo')return expand(state,key,index,cost);
  if(cost.level>=cost.max)return bad('这项升级已达到最高等级。');
  if(state.credits<cost.credits||state.scrap<cost.scrap)return bad(`需要 ${cost.credits} 信用点与 ${cost.scrap} 合金。`);
  const type=state.ship.hullType;
  if(cost.ownedParts<cost.parts)return bad(`${HULL_TYPES[type].name}回收零件不足，需要 ${cost.parts} 个。`);
  state.fleet.parts[type]-=cost.parts;
  state.credits-=cost.credits;
  state.scrap-=cost.scrap;
  state.ship.upgrades[key]++;
  if(key==='hull')state.hull+=35;
  const message=`${UPGRADES[key].name}升至 ${state.ship.upgrades[key]} 级。`;
  log(state,message);
  return good(message);
}
