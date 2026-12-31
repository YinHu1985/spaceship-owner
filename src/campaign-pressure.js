/** The front is a function of the chart, world clock and confirmed victories.
 * Forecasts use exactly the same clock as arrivals, without moving NPCs. */
import { getCampaignConfig, getCampaignRules, getSectorInfo, PRESSURE_PRESETS } from './campaign.js';
import { getOccupationDifficulty } from './difficulty.js';
import { isServiceOpen } from './factions.js';
import { worldSteps } from './world-clock.js';
import { sectorGateTargets } from './world-links.js';
import { chartDistances } from './routes.js';
import { generateWorld } from './world.js';

export { OCCUPATION_DIFFICULTY } from './difficulty.js';
export const REPULSE_STEPS=2;
const WAVES=3;
const fronts=new WeakMap();

// The overview needs only sector dates. A caller inspecting an individual
// system on an unvisited chart needs its actual routes, not a guess by id.
const previewMaps=new WeakMap();
export function previewChart(state,sector) {
  if(state.sector===sector&&state.map&&!state.map.instanceId)return state.map;
  if(state.sectorMaps?.[sector])return state.sectorMaps[sector];
  const cached=previewMaps.get(state);
  if(cached?.sector===sector&&cached.seed===state.seed&&cached.config===state.campaign.config)return cached.map;
  const map=generateWorld(state.seed,sector,state);
  previewMaps.set(state,{map,sector,seed:state.seed,config:state.campaign.config});
  return map;
}

// Routes and gate endpoints are immutable once a chart is generated. Cache
// only the geometry: counted steps, visits, pauses and difficulty stay live.
function front(state,sector,single) {
  const map=previewChart(state,sector);
  const cached=fronts.get(map);
  if(cached&&cached.sector===sector&&cached.single===single)return cached;
  const {previous,next}=sectorGateTargets(getCampaignConfig(state),sector);
  const entry=sector===1?map.originId||'n0':map.nodes.find(n=>n.targetSector===previous)?.id;
  const exit=next&&map.nodes.find(n=>n.targetSector===next);
  // Until the final batch, the exit cannot relay the invasion to systems
  // behind it. Measure the remaining paths without crossing that gate.
  const routes=exit?{nodes:map.nodes,edges:map.edges.filter(edge=>!edge.includes(exit.id))}:map;
  const depth=chartDistances(routes,entry);
  const sites=map.nodes.filter(n=>!n.finalBoss);
  const last=Math.max(...sites.map(n=>depth.get(n.id)??0));
  // The gate can be a short cut in a much larger chart. Divide the whole
  // chart's depth into thirds so remote branches don't all fall at once.
  const waves=new Map();
  for(const node of sites){
    const distance=depth.get(node.id);
    const batch=distance===undefined?WAVES-1:Math.floor(WAVES*distance/(last+1));
    waves.set(node.id,single?distance+1:(sector-1)*WAVES+batch+1);
  }
  const result={waves,sector,single,count:single?last+1:WAVES};
  fronts.set(map,result);
  return result;
}

// A victory during wave N shifts only N+1 and later. Past deadlines must not
// move, or the newly won port would immediately lose its occupation/permit.
function deadline(info,wave) {
  const i=wave-1;
  let due=info.startedAt+info.graceSteps+i*info.intervalSteps+Math.floor(i/WAVES)*info.restSteps;
  for(const [after,delay] of info.delays)if(Number(after)<wave)due+=delay;
  return due;
}

export function getCampaignPressureConfig(source) {return {...getCampaignConfig(source).pressure};}

function clock(state,options) {
  const config=getCampaignConfig(state),pressure=config.pressure;
  const single=config.mode==='single',invasion=state.campaign?.invasion;
  const rules=getCampaignRules(config);
  const value=options.steps??worldSteps(state);
  const steps=Number.isSafeInteger(value)&&value>=0?value:0;
  const startedAt=rules.invasion==='immediate'?0:rules.invasion==='scripted'?invasion?.startedAt??null:null;
  const completed=state.campaign?.finalBossDefeated===true,enabled=startedAt!==null&&!completed;
  const maxWaves=single?front(state,1,true).count:config.sectorCount*WAVES;
  const delays=Object.entries(invasion?.delays||{});
  const info={...pressure,delays,startedAt};
  let wave=0,high=enabled?maxWaves:0;
  while(wave<high){
    const mid=Math.ceil((wave+high)/2);
    if(deadline(info,mid)<=steps)wave=mid;
    else high=mid-1;
  }
  const lastFallStep=startedAt===null?null:deadline(info,maxWaves);
  const nextWaveIn=enabled&&wave<maxWaves?deadline(info,wave+1)-steps:null;
  const passageUntil=enabled?invasion?.passageUntil||0:0;
  const pauseRemaining=Math.max(0,passageUntil-steps);
  const restRemaining=wave&&wave%WAVES===0&&nextWaveIn!==null?
    Math.min(pressure.restSteps,Math.max(0,nextWaveIn-pressure.intervalSteps-pauseRemaining)):0;
  const stage=Math.max(1,Math.ceil(wave/WAVES)),stageWave=wave?wave-(stage-1)*WAVES:0;
  const difficulty=getOccupationDifficulty(wave,maxWaves);
  return {info,single,passageUntil,pressure:{
    ...pressure,label:PRESSURE_PRESETS[pressure.preset].label,steps,startedAt,enabled,completed,wave,maxWaves,lastFallStep,nextWaveIn,
    warningSteps:Math.max(3,pressure.intervalSteps*2),difficulty,stage,stageWave,advanceSteps:pressure.intervalSteps,
    restRemaining,pauseRemaining,passageRemaining:pauseRemaining,
  }};
}

export function getCampaignPressureInfo(state,options={}) {return clock(state,options).pressure;}

export function getOccupationInfo(state,node,sector=state.sector||1,options={}) {
  const {info,single,pressure:p,passageUntil}=clock(state,options);
  const batch=!node||node.instanceId||node.finalBoss||p.startedAt===null?null:front(state,sector,single).waves.get(node.id);
  const fallAtStep=batch?deadline(info,batch):null;
  const reached=fallAtStep!==null&&p.steps>=fallAtStep;
  const occupied=p.enabled&&reached;
  const remainingSteps=fallAtStep===null||p.completed?null:Math.max(0,fallAtStep-p.steps);
  const warning=p.enabled&&remainingSteps>0&&remainingSteps<=p.warningSteps;
  const status=occupied?'occupied':p.completed&&reached?'liberated':warning?'warning':'safe';
  const clearance=state.campaign?.occupationClearance;
  const current=state.sector===sector&&state.map?.currentId===node?.id&&state.map?.instanceId===node?.instanceId;
  const clearedVisit=occupied&&current&&clearance?.mapId===state.map.mapId&&clearance?.nodeId===node.id&&clearance?.step===p.steps;
  const protectedPassage=occupied&&p.steps<=passageUntil;
  const emergency=state.campaign?.emergencyShelter===true&&current;
  return {status,occupied,warning,imminent:warning&&remainingSteps===1,fallAtStep,remainingSteps,difficulty:p.difficulty,
    baseDifficulty:node?.difficulty??getSectorInfo(sector,state).difficulty,clearedVisit,protectedPassage,
    servicesAvailable:!!node&&!emergency&&(!occupied||clearedVisit||protectedPassage)};
}

// Do not generate unexplored charts when drawing the overview.
export function getSectorOccupationForecast(state,sector) {
  const {info,single,pressure:p}=clock(state,{});
  const start=single?1:(sector-1)*WAVES+1,end=single?p.maxWaves:start+WAVES-1;
  const full=p.wave>=end&&(end<p.maxWaves||getCampaignRules(state).objective==='none');
  const next=Math.max(start,p.wave+1);
  return {status:full?'occupied':p.wave>=start?'partial':'safe',
    remainingSteps:p.enabled&&next<=end?deadline(info,next)-p.steps:null};
}

export function isLocationServiceAvailable(state,service) {
  if(!state||state.encounter)return false;
  const node=state.map?.nodes?.find(n=>n.id===state.map.currentId);
  return getOccupationInfo(state,node).servicesAvailable && (service === undefined || isServiceOpen(node,service));
}
