import { getCelestialBody } from './celestial-data.js';
import { getLocationInfo } from './campaign.js';
import { createEncounterPlan } from './encounter-plan.js';
import { hash } from './random.js';

/** Keep the star, difficulty and combat plan consistent across patrols, investigations and saves. */
export function encounterSceneContext(state,node) {
  return {stellarType:getCelestialBody(state,node).id,nodeType:node.type,lootProfile:node.lootProfile||null};
}

export function createLocalEncounter(state,node,{finalBoss=false,investigation=false}={}) {
  const {difficulty,enemyScale,rewardScale}=getLocationInfo(state,node);
  const danger=finalBoss?5:Math.max(1,Math.min(5,node.danger));
  // A beacon may trigger a second battle on the day its guard was defeated.
  const ambush=investigation&&node.patrolMode&&node.patrolMode!=='none';
  const encounter={
    danger,bossCount:finalBoss?1:danger>=3?2:1,sector:state.sector,difficulty,enemyScale,rewardScale,
    seed:hash(`${state.seed}:${state.sector}:${state.day}:${node.id}${ambush?':ambush':''}`),nodeId:node.id,
    escapeAttempted:false,sceneContext:encounterSceneContext(state,node),phase:'preparation',
    ...(finalBoss?{finalBoss:true,majorBoss:true}:{}),...(investigation?{investigation:true}:{}),
  };
  encounter.battleType=createEncounterPlan(encounter).battleType;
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
