/** Campaign length and map size are chosen once when starting a voyage. */
export const SECTOR_COUNT = 10;
export const PRESSURE_PRESETS = Object.freeze({
  off:Object.freeze({label:'关闭',pace:0,grace:1}),
  relaxed:Object.freeze({label:'宽松',pace:4,grace:2}),
  standard:Object.freeze({label:'标准',pace:2,grace:1}),
  urgent:Object.freeze({label:'紧迫',pace:.75,grace:.5}),
  custom:Object.freeze({label:'自定义',pace:2,grace:1}),
});
// A recommended start sets the initial grant and a clock preset. Changing
// the clock afterwards does not change the grant or any existing balance.
export const CAMPAIGN_STARTS = Object.freeze({
  standard:Object.freeze({name:'标准远航',credits:1240,pressure:'standard'}),
  mobilize:Object.freeze({name:'紧急动员',credits:6200,pressure:'urgent'}),
  salvage:Object.freeze({name:'边境拾荒',credits:620,pressure:'relaxed'}),
});
export const DEFAULT_CAMPAIGN_CONFIG = Object.freeze({mode:'sectors',sectorCount:10,sectorSize:15,pressure:Object.freeze({preset:'standard',graceSteps:16,intervalSteps:3})});
export const MAP_SIZE_OPTIONS = Object.freeze({sectors:Object.freeze([15,30,50,80]),single:Object.freeze([50,80,120])});
const NAMES = ['边境哨区','外缘星带','远航星域','猎户支臂','旋臂中段','内臂交汇区','致密星带','银心外围','核心防线','银河核心'];
const REGIONS = ['银河边境','银河边境','外侧悬臂','外侧悬臂','悬臂中段','悬臂中段','内侧悬臂','内侧悬臂','银心区域','银心区域'];

/** Invalid explicit values fail instead of silently changing the requested world. */
export function normalizeCampaignConfig(input = {}) {
  if(!input||typeof input!=='object'||Array.isArray(input))return null;
  if(Object.keys(input).some(key=>!['mode','sectorCount','sectorSize','pressure','start'].includes(key)))return null;
  const start=input.start===undefined?'standard':input.start;
  if(typeof start!=='string'||!Object.hasOwn(CAMPAIGN_STARTS,start))return null;
  const mode=input.mode??'sectors';
  if(!Object.hasOwn(MAP_SIZE_OPTIONS,mode))return null;
  const sectorCount=input.sectorCount??(mode==='single'?1:10),sectorSize=input.sectorSize??(mode==='single'?80:15);
  if(!Number.isInteger(sectorCount)||(mode==='single'?sectorCount!==1:sectorCount<2||sectorCount>30)||!MAP_SIZE_OPTIONS[mode].includes(sectorSize))return null;
  const pressureInput=input.pressure===undefined?{}:input.pressure;
  if(!pressureInput||typeof pressureInput!=='object'||Array.isArray(pressureInput)||Object.keys(pressureInput).some(key=>!['preset','graceSteps','intervalSteps'].includes(key)))return null;
  const preset=pressureInput.preset===undefined?CAMPAIGN_STARTS[start].pressure:pressureInput.preset;
  if(!Object.hasOwn(PRESSURE_PRESETS,preset))return null;
  if(pressureInput.graceSteps!==undefined&&(!Number.isInteger(pressureInput.graceSteps)||pressureInput.graceSteps<1||pressureInput.graceSteps>10000))return null;
  if(pressureInput.intervalSteps!==undefined&&(!Number.isInteger(pressureInput.intervalSteps)||pressureInput.intervalSteps<1||pressureInput.intervalSteps>1000))return null;
  const bands=mode==='single'?10:new Set(Array.from({length:sectorCount},(_,i)=>Math.ceil((i+1)*10/sectorCount))).size;
  // Travel distance grows with route density and sector count, not total node
  // count. A large chart consequently loses several systems in each wave.
  const routeEstimate=mode==='single'?Math.max(1,2*Math.sqrt(sectorSize)-2):sectorCount*(sectorSize===15?4.5:1.1*Math.sqrt(sectorSize)+sectorSize/12)-1;
  // Long campaigns repeat each difficulty across several sectors. Give the
  // initial band enough travel time before its first ports fall; custom clocks
  // remain literal rather than silently inheriting this world-size adjustment.
  const graceScale=mode==='sectors'&&preset!=='custom'?Math.ceil(sectorCount/10):1;
  const factors=PRESSURE_PRESETS[preset],defaultGrace=Math.max(1,Math.round((10+Math.sqrt(sectorSize)*1.5)*factors.grace))*graceScale;
  const intervalFloor={off:1,relaxed:3,standard:2,urgent:1,custom:2}[preset];
  const defaultInterval=Math.max(intervalFloor,Math.round(routeEstimate*factors.pace/(bands*3)));
  const pressure={preset,graceSteps:preset==='custom'?(pressureInput.graceSteps??defaultGrace):defaultGrace,intervalSteps:preset==='custom'?(pressureInput.intervalSteps??defaultInterval):defaultInterval};
  // Preserve the original shape for default starts and older saves.
  const config={mode,sectorCount,sectorSize,pressure};
  if(start!=='standard')config.start=start;
  return config;
}

/** Read a state, campaign, or config. Missing metadata means the legacy ten-sector voyage. */
export function getCampaignConfig(source) {
  const input=source?.campaign?.config??source?.config??(source&&['mode','sectorCount','sectorSize','pressure','start'].some(key=>Object.hasOwn(source,key))?source:undefined);
  return normalizeCampaignConfig(input) || {...DEFAULT_CAMPAIGN_CONFIG,pressure:{...DEFAULT_CAMPAIGN_CONFIG.pressure}};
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
