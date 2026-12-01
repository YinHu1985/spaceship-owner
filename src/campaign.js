/** Campaign length and map size are chosen once when starting a voyage. */
export const SECTOR_COUNT = 10;
export const DEFAULT_CAMPAIGN_CONFIG = Object.freeze({mode:'sectors',sectorCount:10,sectorSize:15});
export const MAP_SIZE_OPTIONS = Object.freeze({sectors:Object.freeze([15,30,50,80]),single:Object.freeze([50,80,120])});
const NAMES = ['边境哨区','外缘星带','远航星域','猎户支臂','旋臂中段','内臂交汇区','致密星带','银心外围','核心防线','银河核心'];
const REGIONS = ['银河边境','银河边境','外侧悬臂','外侧悬臂','悬臂中段','悬臂中段','内侧悬臂','内侧悬臂','银心区域','银心区域'];

/** Invalid explicit values fail instead of silently changing the requested world. */
export function normalizeCampaignConfig(input = {}) {
  if(!input||typeof input!=='object'||Array.isArray(input))return null;
  if(Object.keys(input).some(key=>!['mode','sectorCount','sectorSize'].includes(key)))return null;
  const mode=input.mode??'sectors';
  if(!Object.hasOwn(MAP_SIZE_OPTIONS,mode))return null;
  const sectorCount=input.sectorCount??(mode==='single'?1:10),sectorSize=input.sectorSize??(mode==='single'?80:15);
  if(!Number.isInteger(sectorCount)||(mode==='single'?sectorCount!==1:sectorCount<2||sectorCount>30)||!MAP_SIZE_OPTIONS[mode].includes(sectorSize))return null;
  return {mode,sectorCount,sectorSize};
}

/** Read a state, campaign, or config. Missing metadata means the legacy ten-sector voyage. */
export function getCampaignConfig(source) {
  const input=source?.campaign?.config??source?.config??(source&&['mode','sectorCount','sectorSize'].some(key=>Object.hasOwn(source,key))?source:undefined);
  return normalizeCampaignConfig(input) || {...DEFAULT_CAMPAIGN_CONFIG};
}
export const getSectorCount=source=>getCampaignConfig(source).sectorCount;
export function getDifficultyInfo(level=1) {
  const difficulty=Number.isInteger(level)&&level>=1&&level<=10?level:1;
  return {difficulty,enemyScale:Math.round((1+(difficulty-1)*.32)*100)/100,rewardScale:Math.round((1+(difficulty-1)*.6)*100)/100};
}
export const SECTORS = Object.freeze(NAMES.map((name,index)=>Object.freeze({id:index+1,name,region:REGIONS[index],...getDifficultyInfo(index+1)})));

export function getSectorInfo(sector,source) {
  const config=getCampaignConfig(source),id=Number.isInteger(sector)&&sector>=1&&sector<=config.sectorCount?sector:1;
  const difficulty=config.mode==='single'?1:Math.ceil(id*10/config.sectorCount),base=SECTORS[difficulty-1];
  return {id,name:config.mode==='single'?'边境远征星域':config.sectorCount===10?base.name:`${base.name} · ${String(id).padStart(2,'0')}`,region:config.mode==='single'?'连续探索区':base.region,...getDifficultyInfo(difficulty)};
}
export function getLocationInfo(state,node=state?.map?.nodes?.find(n=>n.id===state.map.currentId)) {
  const sector=getSectorInfo(state?.sector||1,state);
  return getCampaignConfig(state).mode==='single'?{...sector,...getDifficultyInfo(node?.difficulty||1)}:sector;
}
export function createCampaign(config) {
  const normalized=normalizeCampaignConfig(config);
  if(!normalized)throw new TypeError('无效的航程配置。');
  return {version:1,config:normalized,finalBossDefeated:false,storyFlags:{},gateRequirements:{}};
}

/** Requirements are keyed by the departing sector; return routes are always open. */
export function getGateAccess(state,node) {
  const targetSector=node?.targetSector,count=getSectorCount(state);
  const valid=node?.type==='gate'&&Number.isInteger(targetSector)&&targetSector>=1&&targetSector<=count&&Math.abs(targetSector-state.sector)===1;
  const direction=targetSector<state.sector?'backward':'forward';
  if(!valid)return {open:false,targetSector,direction,requiredFlag:null,reason:'星门未连接有效的邻接星区。'};
  const requiredFlag=direction==='forward'?state.campaign?.gateRequirements?.[state.sector]||null:null;
  const open=!requiredFlag||state.campaign?.storyFlags?.[requiredFlag]===true;
  return {open,targetSector,direction,requiredFlag,reason:open?'':`完成第 ${state.sector} 星区剧情后开放。`};
}
