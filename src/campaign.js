import { getDifficultyInfo } from './difficulty.js';
import { getChartRules } from './chart-rules.js';
import { initFactions, isServiceOpen } from './factions.js';
import { REPUTATION_RULES } from './reputation.js';
import { getSectorLinks, sectorGateTargets, sectorTopology } from './world-links.js';
export { getDifficultyInfo } from './difficulty.js';
export { getChartRules };

/** Campaign length and map size are chosen once when starting a voyage. */
export const SECTOR_COUNT = 10;
export const PRESSURE_PRESETS = Object.freeze({
  off:Object.freeze({label:'关闭',rest:0,grace:1}),
  relaxed:Object.freeze({label:'宽松',rest:15,grace:2}),
  standard:Object.freeze({label:'标准',rest:6,grace:1}),
  urgent:Object.freeze({label:'紧迫',rest:3,grace:.5}),
  custom:Object.freeze({label:'自定义',rest:3,grace:1}),
});
// A recommended start sets the initial grant and a clock preset. Changing
// the clock afterwards does not change the grant or any existing balance.
export const CAMPAIGN_STARTS = Object.freeze({
  salvage:Object.freeze({name:'边境拾荒',funds:'贫穷',credits:620,pressure:'relaxed'}),
  standard:Object.freeze({name:'标准远航',funds:'标准',credits:1240,pressure:'standard'}),
  mobilize:Object.freeze({name:'紧急动员',funds:'富裕',credits:6200,pressure:'urgent'}),
});
export const DEFAULT_CAMPAIGN_CONFIG = Object.freeze({mode:'sectors',sectorCount:10,sectorSize:15,pressure:Object.freeze({preset:'standard',graceSteps:16,intervalSteps:1,restSteps:6})});
export const OPEN_CHART_SIZES = Object.freeze([50,80,120,150,200]);
export const OPEN_WORLD_LAYOUT = Object.freeze({sectorCount:4,sectorSize:80,smallSectorSize:30});
export const MAP_SIZE_OPTIONS = Object.freeze({sectors:Object.freeze([15,30,50,80]),single:Object.freeze([50,80,120])});
export const CHART_SHAPES = Object.freeze({disk:'圆盘',ring:'圆环',square:'方形',spiral2:'双悬臂',spiral3:'三悬臂',spiral4:'四悬臂'});
const supportsChartShape = size => size>=50;
const CONFIG_KEYS = ['ruleset','mode','sectorCount','sectorSize','smallSectorSize','chartShape','pressure','start','fullExploration','fogOfWar'];
const NAMES = ['边境哨区','外缘星带','远航星域','猎户支臂','旋臂中段','内臂交汇区','致密星带','银心外围','核心防线','银河核心'];
const REGIONS = ['银河边境','银河边境','外侧悬臂','外侧悬臂','悬臂中段','悬臂中段','内侧悬臂','内侧悬臂','银心区域','银心区域'];

/** Invalid explicit values fail instead of silently changing the requested world. */
export function normalizeCampaignConfig(input = {}) {
  if(!input||typeof input!=='object'||Array.isArray(input))return null;
  if(Object.keys(input).some(key=>!CONFIG_KEYS.includes(key)))return null;
  const ruleset=input.ruleset===undefined?'invasion':input.ruleset;
  if(!['invasion','open'].includes(ruleset))return null;
  const start=input.start===undefined?'standard':input.start;
  if(typeof start!=='string'||!Object.hasOwn(CAMPAIGN_STARTS,start))return null;
  const mode=input.mode??'sectors';
  if(!Object.hasOwn(MAP_SIZE_OPTIONS,mode))return null;
  // Older saves always had an explicit count and one uniform size. Persist
  // the new secondary size so all future visits use the original layout.
  const openRing=ruleset==='open'&&mode==='sectors';
  const uniform=input.smallSectorSize===undefined && (input.sectorCount!==undefined ||
    input.sectorSize!==undefined && !OPEN_CHART_SIZES.includes(input.sectorSize));
  const layout=mode==='single'?{sectorCount:1,sectorSize:80}:
    !openRing?DEFAULT_CAMPAIGN_CONFIG:uniform?{sectorCount:3,sectorSize:50}:OPEN_WORLD_LAYOUT;
  const {sectorCount=layout.sectorCount,sectorSize=layout.sectorSize,smallSectorSize=layout.smallSectorSize}=input;
  if(!Number.isInteger(sectorCount)||(mode==='single'?sectorCount!==1:sectorCount<2||sectorCount>30))return null;
  if(!MAP_SIZE_OPTIONS[mode].includes(sectorSize)&&!(openRing&&OPEN_CHART_SIZES.includes(sectorSize)))return null;
  if(smallSectorSize!==undefined&&(!openRing||!MAP_SIZE_OPTIONS.sectors.includes(smallSectorSize)||smallSectorSize<30||smallSectorSize>=sectorSize))return null;
  const {chartShape='disk'}=input;
  if(typeof chartShape!=='string'||!Object.hasOwn(CHART_SHAPES,chartShape))return null;
  if(chartShape!=='disk'&&!supportsChartShape(sectorSize))return null;
  const pressureInput=input.pressure===undefined?{}:input.pressure;
  if(!pressureInput||typeof pressureInput!=='object'||Array.isArray(pressureInput)||Object.keys(pressureInput).some(key=>!['preset','graceSteps','intervalSteps','restSteps'].includes(key)))return null;
  const preset=pressureInput.preset===undefined?(ruleset==='open'?'off':CAMPAIGN_STARTS[start].pressure):pressureInput.preset;
  if(!Object.hasOwn(PRESSURE_PRESETS,preset))return null;
  if(pressureInput.graceSteps!==undefined&&(!Number.isInteger(pressureInput.graceSteps)||pressureInput.graceSteps<1||pressureInput.graceSteps>10000))return null;
  if(pressureInput.intervalSteps!==undefined&&(!Number.isInteger(pressureInput.intervalSteps)||pressureInput.intervalSteps<1||pressureInput.intervalSteps>1000))return null;
  if(pressureInput.restSteps!==undefined&&(!Number.isInteger(pressureInput.restSteps)||pressureInput.restSteps<0||pressureInput.restSteps>1000))return null;
  // Each sector gets its own three waves, including sectors of equal difficulty.
  // Larger gate-to-gate routes need more time between advances, not slower waves.
  const graceScale=mode==='sectors'&&preset!=='custom'?Math.ceil(sectorCount/10):1;
  const factors=PRESSURE_PRESETS[preset],defaultGrace=Math.max(1,Math.round((10+Math.sqrt(sectorSize)*1.5)*factors.grace))*graceScale;
  const extra=mode==='sectors'&&preset!=='off' ? Number(sectorSize>=50)+Number(sectorSize>=80) : 0;
  const pressure=preset==='custom'
    ?{preset,graceSteps:pressureInput.graceSteps??defaultGrace,intervalSteps:pressureInput.intervalSteps??1,restSteps:pressureInput.restSteps??factors.rest}
    :{preset,graceSteps:defaultGrace,intervalSteps:1,restSteps:factors.rest+extra};
  // Preserve the original shape for default starts and older saves.
  const config={mode,sectorCount,sectorSize,pressure};
  const chartDefaults=getChartRules({ruleset});
  for(const key of ['fullExploration','fogOfWar']) {
    if(input[key]===undefined)continue;
    if(typeof input[key]!=='boolean')return null;
    if(input[key]!==chartDefaults[key])config[key]=input[key];
  }
  if(smallSectorSize!==undefined)config.smallSectorSize=smallSectorSize;
  if(chartShape!=='disk')config.chartShape=chartShape;
  if(ruleset!=='invasion')config.ruleset=ruleset;
  if(start!=='standard')config.start=start;
  return config;
}

/** Read a state, campaign, or config. Missing metadata means the legacy ten-sector voyage. */
export function getCampaignConfig(source) {
  const input=source?.campaign?.config??source?.config??(source&&CONFIG_KEYS.some(key=>Object.hasOwn(source,key))?source:undefined);
  return normalizeCampaignConfig(input) || {...DEFAULT_CAMPAIGN_CONFIG,pressure:{...DEFAULT_CAMPAIGN_CONFIG.pressure}};
}
// A local chart's shape is independent of how its sector gates are linked.
export const canChooseChartShape=source=>supportsChartShape(getCampaignConfig(source).sectorSize);
export function getChartShape(sector,source) {
  const config=getCampaignConfig(source);
  return supportsChartShape(sectorSizeFor(sector,config)) ? config.chartShape??'disk' : 'disk';
}
export const getSectorCount=source=>getCampaignConfig(source).sectorCount;
export const getSectorSize=(sector,source)=>sectorSizeFor(sector,getCampaignConfig(source));
function sectorSizeFor(sector,config) {
  return Number.isInteger(sector) && sector>1 && sector<=config.sectorCount ? config.smallSectorSize??config.sectorSize : config.sectorSize;
}
// The map shape, the finale and the invasion clock are separate decisions.
// Explicit pressure configs still allow scripted clock tests in an open campaign.
function rulesFor(config) {
  const ruleset=config.ruleset??'invasion', open=ruleset==='open';
  return {
    ruleset, topology:sectorTopology(config),
    objective:open?'none':'core',
    difficulty:open?'local':config.mode==='single'?'distance':'sector',
    invasion:config.pressure.preset==='off'?'off':open?'scripted':'immediate',
  };
}
export function getCampaignRules(source) {
  return rulesFor(getCampaignConfig(source));
}
export const SECTORS = Object.freeze(NAMES.map((name,index)=>Object.freeze({id:index+1,name,region:REGIONS[index],...getDifficultyInfo(index+1)})));

export function getSectorInfo(sector,source) {
  const config=getCampaignConfig(source),id=Number.isInteger(sector)&&sector>=1&&sector<=config.sectorCount?sector:1;
  const band=Math.ceil(id*10/config.sectorCount),base=SECTORS[band-1];
  const difficulty=rulesFor(config).difficulty==='sector'?band:1;
  return {id,name:config.mode==='single'?'边境远征星域':config.sectorCount===10?base.name:`${base.name} · ${String(id).padStart(2,'0')}`,region:config.mode==='single'?'连续探索区':base.region,...getDifficultyInfo(difficulty)};
}
export function getLocationInfo(state,node=state?.map?.nodes?.find(n=>n.id===state.map.currentId)) {
  const sector=getSectorInfo(state?.sector||1,state);
  if(node?.instanceId)return {...sector,...getDifficultyInfo(node.difficulty),name:state.map.name,region:node.region};
  return getCampaignRules(state).difficulty==='sector'?sector:{...sector,...getDifficultyInfo(node?.difficulty||1)};
}
export function createCampaign(config) {
  const normalized=normalizeCampaignConfig(config);
  if(!normalized)throw new TypeError('无效的航程配置。');
  const startedAt=rulesFor(normalized).invasion==='immediate'?0:null;
  const campaign={version:1,config:normalized,invasion:{startedAt,delays:{},passageUntil:0},finalBossDefeated:false,storyFlags:{},gateRequirements:{}};
  campaign.reputation=REPUTATION_RULES.initial;
  initFactions(campaign);
  return campaign;
}

/** Story locks apply to one directed link. A single flag is shorthand for
 * the forward gate only. Other exits and the opposite direction are independent. */
export function getGateAccess(state,node) {
  const targetSector=node?.targetSector,config=getCampaignConfig(state);
  const valid=node?.type==='gate'&&getSectorLinks(config,state.sector).includes(targetSector);
  const direction=targetSector===sectorGateTargets(config,state.sector).previous?'backward':'forward';
  if(!valid)return {open:false,targetSector,direction,requiredFlag:null,reason:'星门未连接有效的邻接星区。'};
  const rule=state.campaign?.gateRequirements?.[state.sector];
  const requiredFlag=typeof rule==='string' ? (direction==='forward'?rule:null) : rule?.[targetSector]??null;
  if(!isServiceOpen(node,'gate'))return {open:false,targetSector,direction,requiredFlag,reason:'此处的星门已关闭。'};
  const open=!requiredFlag||state.campaign?.storyFlags?.[requiredFlag]===true;
  return {open,targetSector,direction,requiredFlag,reason:open?'':`通往第 ${targetSector} 星区的星门尚未在剧情中解锁。`};
}
