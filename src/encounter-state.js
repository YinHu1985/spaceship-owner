import { getCelestialBody } from './celestial-data.js';
import { getCampaignRules, getLocationInfo } from './campaign.js';
import { getCampaignPressureInfo } from './campaign-pressure.js';
import { getBattleDifficulty } from './difficulty.js';
import { createEncounterPlan } from './encounter-plan.js';
import { computeStats } from './ship-stats.js';
import { hash } from './random.js';
import { worldSteps } from './world-clock.js';
import { contactKeys } from './troops.js';
import { sectorMapId } from './world-links.js';

const regionalBattle = {enemy:{weights:{region:1}}, reward:{weights:{region:1}}};
const localBattle = {enemy:{weights:{danger:1, weeks:1/24}, max:8}};

// A power-sensitive group samples only the flagship at first contact. Escort
// count already affects combat. Re-equipping, retreating and reloading must not
// resample this group before its next spawn.
function flagshipPower(state) {
  const {maxHull,shield,totalDps} = computeStats(state);
  return Math.min(10, Math.max(1, Math.round((maxHull + shield) / 240 + totalDps / 50)));
}

export function getLocalEncounterInfo(state, node, {troop, day=state.day, sector=state.sector}={}) {
  // Survey ambushes and garrisons in a commissioned area share the signed
  // difficulty, including when the captain's standing changes mid-mission.
  const assigned=node.instanceId && state.instances?.records?.[node.instanceId]?.difficulty;
  if(assigned)return getBattleDifficulty({enemy:{base:assigned}});
  const declared = troop?.difficultyRule;
  const rule = declared ?? (getCampaignRules(state).difficulty === 'local' ? localBattle : regionalBattle);
  const region = getLocationInfo(state.sector === sector ? state : {...state,sector}, node).difficulty;
  const danger = Math.max(1, node.danger || 1);
  const baseline = `${state.seed}:${node.instanceId??sectorMapId(sector)}:${node.id}:difficulty`;
  const seed = declared ? `${baseline}:${troop.id}:${troop.spawnedDay}` : baseline;
  const when = troop?.spawnedDay ?? day;
  const weeks = Math.max(0,worldSteps(state) + when - state.day) || 0;
  const inputs = {region,danger,weeks,depth:node.instanceId?state.map.depth:0,power:0,story:0,invasion:0,milestones:0};
  const keys = contactKeys(declared);
  if (!keys.length) return getBattleDifficulty(rule,inputs,seed);
  // Store only factors that can change while a defeated player is away.
  // Scheduled week, terrain and the random roll are derived from the spawn.
  const sample = {
    power: () => flagshipPower(state),
    invasion: () => getCampaignPressureInfo(state,{steps:weeks}).wave,
    milestones: () => state.victories,
    story: () => Object.entries(state.campaign.storyFlags).filter(([k,v]) => v && k.startsWith('story:')).length,
  };
  const contactInputs = troop.contactInputs ?? Object.fromEntries(keys.map(key => [key,sample[key]()]));
  return {...getBattleDifficulty(rule,{...inputs,...contactInputs},seed),contactInputs};
}

/** Keep the star, difficulty and combat plan consistent across patrols, investigations and saves. */
export function encounterSceneContext(state,node) {
  return {stellarType:getCelestialBody(state,node).id,nodeType:node.type,lootProfile:node.lootProfile||null};
}

export function contactIdentity(state, source, troop) {
  if (troop) return {source, troopId:troop.id, factionId:troop.factionId, template:troop.template};
  const factionId = source === 'investigation' && getCampaignRules(state).ruleset === 'open' ? 'pirates' : 'ai';
  return {source, troopId:null, factionId, template:source};
}

export function createLocalEncounter(state,node,{finalBoss=false,investigation=false,troop}={}) {
  const source = finalBoss ? 'final' : investigation ? 'investigation' : troop?.trigger === 'story' ? 'story' : 'patrol';
  const danger=finalBoss?5:Math.max(1,Math.min(5,node.danger));
  // A beacon or another patrol can trigger a second battle in the same week.
  const ambush=investigation&&(node.troops?.length||node.patrolMode&&node.patrolMode!=='none');
  const suffix=ambush?':ambush':troop&&node.troops?`:troop:${troop.id}:${troop.defeats}`:'';
  const encounter={
    danger,bossCount:finalBoss?1:danger>=3?2:1,sector:state.sector,mapId:state.map.mapId,
    ...contactIdentity(state,source,troop), ...getLocalEncounterInfo(state,node,{troop}),
    seed:hash(`${state.seed}:${node.instanceId??state.sector}:${state.day}:${node.id}${suffix}`),nodeId:node.id,
    escapeAttempted:false,sceneContext:encounterSceneContext(state,node),phase:'preparation',
    ...(finalBoss?{finalBoss:true,majorBoss:true}:{}),...(investigation?{investigation:true}:{}),
  };
  const plan=createEncounterPlan(encounter);
  encounter.battleType=plan.battleType;
  encounter.bossCount=plan.bosses.length;
  return encounter;
}

/** A pending contact permits loadout work; a running battle never does. */
export function isEncounterPreparation(state) {
  return state.encounter?.phase === 'preparation';
}

// Unknown phases fail closed. Creation and save loading explicitly initialize
// preparation; the host switches to combat before constructing its runtime.
export function isLoadoutLocked(state) {
  return !!state.encounter && !isEncounterPreparation(state);
}
