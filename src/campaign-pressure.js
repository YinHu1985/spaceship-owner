/** Deterministic occupation deadlines; no map mutation, clocks, or UI dependencies. */
import {getCampaignConfig,getSectorInfo,getSectorCount,PRESSURE_PRESETS} from './campaign.js';
import {hash} from './random.js';

export const OCCUPATION_DIFFICULTY=10;
export const OCCUPATION_WAVES_PER_BAND=3;

function travelSteps(state,options={}) {
  const value=options.steps??state?.npcs?.steps??0;
  return Number.isSafeInteger(value)&&value>=0?value:0;
}
function difficultyBands(config) {
  return config.mode==='single'?Array.from({length:10},(_,i)=>i+1):[...new Set(Array.from({length:config.sectorCount},(_,i)=>Math.ceil((i+1)*10/config.sectorCount)))];
}

/** Preset values are normalized when map size changes; custom values stay literal. */
export function getCampaignPressureConfig(source) {return {...getCampaignConfig(source).pressure};}

export function getCampaignPressureInfo(state,options={}) {
  const config=getCampaignConfig(state),pressure=config.pressure,steps=travelSteps(state,options);
  const completed=state?.campaign?.finalBossDefeated===true,enabled=pressure.preset!=='off'&&!completed;
  const maxWaves=difficultyBands(config).length*OCCUPATION_WAVES_PER_BAND;
  const wave=enabled&&steps>=pressure.graceSteps?Math.min(maxWaves,Math.floor((steps-pressure.graceSteps)/pressure.intervalSteps)+1):0;
  const lastFallStep=pressure.graceSteps+(maxWaves-1)*pressure.intervalSteps;
  const nextWaveIn=!enabled||wave>=maxWaves?null:wave===0?pressure.graceSteps-steps:pressure.graceSteps+wave*pressure.intervalSteps-steps;
  return {...pressure,label:PRESSURE_PRESETS[pressure.preset].label,steps,enabled,completed,wave,maxWaves,lastFallStep,nextWaveIn,warningSteps:Math.max(3,pressure.intervalSteps*2),difficulty:OCCUPATION_DIFFICULTY};
}

/** The schedule depends only on seed + node identity + base difficulty, so a
 * chart generated after the front passes has exactly the same occupation.
 * Node IDs are sequential in generated worlds; the seeded offset preserves
 * several distinct waves even in the compact three-port charts. */
export function getOccupationInfo(state,node,sector=state?.sector||1,options={}) {
  const info=getCampaignPressureInfo(state,options),config=getCampaignConfig(state);
  const protectedObjective=node?.finalBoss===true;
  const baseDifficulty=config.mode==='single'?node?.difficulty:getSectorInfo(sector,config).difficulty;
  const bands=difficultyBands(config),band=Math.max(0,bands.indexOf(baseDifficulty));
  const id=String(node?.id??''),numericId=/^n\d+$/.test(id)?Number(id.slice(1)):hash(id);
  const slot=(numericId+hash(`${state?.seed??0}:${sector}:occupation-wave`))%OCCUPATION_WAVES_PER_BAND;
  const fallAtStep=!node||protectedObjective||info.preset==='off'?null:info.graceSteps+(band*OCCUPATION_WAVES_PER_BAND+slot)*info.intervalSteps;
  const reached=fallAtStep!==null&&info.steps>=fallAtStep;
  const occupied=info.enabled&&reached;
  const warning=info.enabled&&!protectedObjective&&fallAtStep!==null&&!occupied&&fallAtStep-info.steps<=info.warningSteps;
  const status=occupied?'occupied':info.completed&&reached?'liberated':warning?'warning':'safe';
  const clearance=state?.campaign?.occupationClearance;
  const clearedVisit=occupied&&clearance?.sector===sector&&clearance?.nodeId===node?.id&&clearance?.step===info.steps&&state?.sector===sector&&state?.map?.currentId===node?.id;
  const emergency=state?.campaign?.emergencyShelter===true&&state?.sector===sector&&state?.map?.currentId===node?.id;
  return {status,occupied,warning,fallAtStep,remainingSteps:fallAtStep===null||info.completed?null:Math.max(0,fallAtStep-info.steps),difficulty:OCCUPATION_DIFFICULTY,baseDifficulty,clearedVisit,servicesAvailable:!!node&&!emergency&&(!occupied||clearedVisit)};
}

/** One representative per wave covers a whole multi-sector difficulty band,
 * including charts not generated yet. The last sector retains its objective. */
export function getSectorOccupationForecast(state, sector) {
  const waves = Array.from({length: OCCUPATION_WAVES_PER_BAND}, (_, i) =>
    getOccupationInfo(state, {id: `n${i}`}, sector));
  const occupied = waves.filter(wave => wave.occupied).length;
  const full = occupied === waves.length && sector !== getSectorCount(state);
  const remaining = waves.filter(wave => !wave.occupied && wave.remainingSteps !== null);
  return {
    status: full ? 'occupied' : occupied ? 'partial' : 'safe',
    remainingSteps: remaining.length ? Math.min(...remaining.map(wave => wave.remainingSteps)) : null,
  };
}

/** A victory grants only this visit; escape/rescue must not unlock an enemy port. */
export function isLocationServiceAvailable(state) {
  if(!state||state.encounter)return false;
  const node=state.map?.nodes?.find(n=>n.id===state.map.currentId);
  return getOccupationInfo(state,node).servicesAvailable;
}
