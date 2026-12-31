/** Dockside hull maintenance and permanent per-vessel upgrades. */
import { canExpandCell, hullDimensions, shipBaySize, MAX_GRID_LEVEL, FLEET_CARGO, MAX_CARGO_ROWS } from './ship-config.js';
import { HULL_TYPES } from './hull-types.js';
import { ABILITY_COSTS } from './hull-abilities.js';
import { log, good, bad } from './state-events.js';
import { dockRestriction, repairShip } from './fleet.js';
import { countHullParts, spendHullParts } from './special-storage.js';
import { isFogEnabled, rememberInvestigationSignals } from './intel.js';

export function repair(state) {
  return repairShip(state,state.ship.id);
}

export const UPGRADES={
  hull:{name:'舰体结构',description:'每级最大舰体 +35',baseCredits:260,max:5},
  scanner:{name:'导航计算机',description:'每级逃离概率 +4%',baseCredits:200,max:5},
  ability:{name:'舰载 AI 训练',description:'用运行日志训练本舰 AI，提升舰型能力。',max:ABILITY_COSTS.length},
};

const GRID_PRICE_STEP=10;

export function upgradeCost(state,key) {
  if(key==='grid'){
    const initial=hullDimensions(state.ship.hullType).main.usable;
    const level=shipBaySize(state.ship).usable-initial;
    const max=hullDimensions(state.ship.hullType,MAX_GRID_LEVEL).main.usable-initial;
    return {credits:60+level*GRID_PRICE_STEP,level,max,description:`点 ＋ 可多选，再点取消。每多开一格，下一格增加 ${GRID_PRICE_STEP} 信用点。`};
  }
  if(key==='cargo'){
    const level=state.cargo.height-FLEET_CARGO.height;
    return {credits:400+level*200,level,max:MAX_CARGO_ROWS-FLEET_CARGO.height,description:'每排增加 8 格，全舰队共享。每多开一排，下一排增加 200 信用点。'};
  }
  if(typeof key!=='string'||!Object.hasOwn(UPGRADES,key))return null;
  const def=UPGRADES[key], level=state.ship.upgrades[key]||0;
  if(key==='ability')return {level,max:def.max,scrap:ABILITY_COSTS[level]??0,ownedScrap:state.scrap,credits:0,parts:0};
  return {
    credits:def.baseCredits*(level+1),
    parts:1+Math.floor(level/2),ownedParts:countHullParts(state,state.ship.hullType),
    level,max:def.max,
  };
}

export function getUpgradeInfo(state,key) {
  const cost=upgradeCost(state,key);
  if (key==='scanner' && isFogEnabled(state))
    return {...cost,maxed:cost.level>=cost.max,description:UPGRADES.scanner.description+'，每两级星图扫描范围 +1 跳'};
  return cost?{...cost,maxed:cost.level>=cost.max,description:cost.description??UPGRADES[key].description}:null;
}

// Quote every selected cell at its successive price. The command recomputes
// the same quote against the live ship before changing credits or the hull.
export function quoteExpansion(state,key,selection) {
  const info=getUpgradeInfo(state,key);
  if(key==='cargo')return {...info,total:info.credits,valid:selection===state.cargo.height};
  const cells=Array.isArray(selection)?Array.from(selection):selection==null?[]:[selection];
  const count=cells.length;
  const valid=count>0&&count<=info.max-info.level&&new Set(cells).size===count&&
    cells.every(index=>canExpandCell(state.ship,index));
  const last=info.credits+Math.max(0,count-1)*GRID_PRICE_STEP;
  return {...info,cells,valid,last,total:count*(info.credits+last)/2};
}

function expand(state,key,selection) {
  const main=key==='grid';
  const {maxed,valid,cells,total}=quoteExpansion(state,key,selection);
  if(maxed)return bad('仓位已达上限。');
  if(!valid)return bad(main?'请选择可扩容的主仓格。':'货仓容量已变化，请重新确认。');
  if(state.credits<total)return bad(`需要 ${total} 信用点。`);
  state.credits-=total;
  if(main){
    (state.ship.expandedCells??=[]).push(...cells);
    state.ship.gridHeight=Math.max(state.ship.gridHeight,Math.floor(Math.max(...cells)/8)+1);
  }else{
    state.cargo.version=2;
    state.cargo.height++;
  }
  const target=main?`${state.ship.name}号主格仓增加 ${cells.length} 格`:'舰队货仓增加 1 排';
  const message=`${target}，花费 ${total} 信用点。`;
  log(state,message);
  return good(message);
}

export function upgrade(state,key,selection) {
  const reason=dockRestriction(state,key==='ability'?'训练舰载 AI':'升级舰船');
  if(reason)return bad(reason);
  if(key==='grid'||key==='cargo')return expand(state,key,selection);
  const cost=upgradeCost(state,key);
  if(!cost)return bad('未知升级项目。');
  if(cost.level>=cost.max)return bad('这项升级已达到最高等级。');
  if(key==='ability'){
    if(!Number.isFinite(state.scrap)||state.scrap<cost.scrap)return bad(`运行日志不足，需要 ${cost.scrap} 份。`);
    state.scrap-=cost.scrap;
    state.ship.upgrades.ability=cost.level+1;
    const message=`${state.ship.name}号消耗 ${cost.scrap} 份运行日志完成 AI 训练，${HULL_TYPES[state.ship.hullType].abilityName}升至 Lv.${state.ship.upgrades.ability}。`;
    log(state,message);
    return good(message);
  }
  if(state.credits<cost.credits)return bad(`需要 ${cost.credits} 信用点。`);
  const type=state.ship.hullType;
  if(!spendHullParts(state,type,cost.parts))return bad(`${HULL_TYPES[type].name}回收零件不足，需要 ${cost.parts} 个。`);
  state.credits-=cost.credits;
  state.ship.upgrades[key]++;
  if(key==='scanner')rememberInvestigationSignals(state);
  if(key==='hull')state.hull+=35;
  const message=`${UPGRADES[key].name}升至 ${state.ship.upgrades[key]} 级。`;
  log(state,message);
  return good(message);
}
