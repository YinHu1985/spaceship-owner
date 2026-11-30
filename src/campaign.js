/** Fixed campaign geography; story requirements can be populated by future quests. */
export const SECTOR_COUNT = 10;
const NAMES = ['边境哨区','外缘星带','远航星域','猎户支臂','旋臂中段','内臂交汇区','致密星带','银心外围','核心防线','银河核心'];
const REGIONS = ['银河边境','银河边境','外侧悬臂','外侧悬臂','悬臂中段','悬臂中段','内侧悬臂','内侧悬臂','银心区域','银心区域'];
export const SECTORS = Object.freeze(NAMES.map((name,index)=>Object.freeze({
  id:index+1,name,region:REGIONS[index],
  enemyScale:Math.round((1+index*.32)*100)/100,
  rewardScale:Math.round((1+index*.6)*100)/100,
})));

export function getSectorInfo(sector) {
  return SECTORS[Number.isInteger(sector)&&sector>=1&&sector<=SECTOR_COUNT?sector-1:0];
}

export function createCampaign() {
  return {version:1,storyFlags:{},gateRequirements:{}};
}

/** Requirements are keyed by the departing sector; return routes are always open. */
export function getGateAccess(state,node) {
  const targetSector=node?.targetSector;
  const valid=node?.type==='gate'&&Number.isInteger(targetSector)&&targetSector>=1&&targetSector<=SECTOR_COUNT&&Math.abs(targetSector-state.sector)===1;
  const direction=targetSector<state.sector?'backward':'forward';
  if(!valid)return {open:false,targetSector,direction,requiredFlag:null,reason:'星门未连接有效的邻接星区。'};
  const requiredFlag=direction==='forward'?state.campaign?.gateRequirements?.[state.sector]||null:null;
  const open=!requiredFlag||state.campaign?.storyFlags?.[requiredFlag]===true;
  return {open,targetSector,direction,requiredFlag,reason:open?'':`完成第 ${state.sector} 星区剧情后开放。`};
}
