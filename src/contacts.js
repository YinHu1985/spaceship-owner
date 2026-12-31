/** Shared, read-only contact forecast. Day is the calendar week of arrival,
 * including the duration of the last hop. Only the commands below start fights. */
import { getOccupationInfo, previewChart } from './campaign-pressure.js';
import { getGateAccess } from './campaign.js';
import { getTerritory } from './factions.js';
import { getTroops, initTroops } from './troops.js';
import { createLocalEncounter, encounterSceneContext, getLocalEncounterInfo } from './encounter-state.js';
import { occupationEncounter } from './campaign-operations.js';
import { projectContractStandings } from './contracts.js';
import { worldSteps } from './world-clock.js';
import { bad, good, hasPendingLoot } from './state-events.js';

function project(state,node,day,sector) {
  const steps = worldSteps(state) + day - state.day;
  const occupation = getOccupationInfo(state,node,sector,{steps});
  const territory = getTerritory(state,node,occupation);
  const troops = getTroops(projectContractStandings(state,day),node,{day,controllerId:territory.controllerId});
  return {occupation,territory,troops};
}

export function getArrivalInfo(state,node,{day=state.day ?? 1,sector=state.sector}={}) {
  if (node.instanceId && state.instances?.records?.[node.instanceId]?.clock==='local') day=state.day;
  const {occupation,territory,troops} = project(state,node,day,sector);
  let threat = null, recovering = false, turningHostile = false;
  if (node.finalBoss && !state.campaign?.finalBossDefeated) {
    threat = {source:'final',troopId:null,factionId:'ai',name:'归零者',...getLocalEncounterInfo(state,node,{day,sector})};
  } else if (occupation.occupied) {
    // A blockade takes precedence over local patrols. A valid pass covers the
    // occupied stop as a whole but never removes any of its resident forces.
    if (!occupation.protectedPassage && !occupation.clearedVisit) {
      threat = {source:'occupation',troopId:null,factionId:'ai',name:'占领军',difficulty:occupation.difficulty};
    }
  } else {
    const troop = troops.find(unit => unit.intercepts);
    if (troop) {
      threat = {source:'patrol',troopId:troop.id,factionId:troop.factionId,name:troop.name,
        ...getLocalEncounterInfo(state,node,{day,sector,troop})};
      if (day > state.day) {
        const now = getTroops(state,node,{controllerId:territory.controllerId});
        turningHostile = now.some(unit=>unit.id===troop.id && unit.factionId===troop.factionId && !unit.hostile);
        recovering = troops.some((unit,i) => unit.intercepts && now[i].nextSpawnDay > state.day);
      }
    }
  }
  return {occupation,territory,troops,threat,recovering,turningHostile};
}

/** The other gate is another arrival, one week after reaching the entrance.
 * A read-only forecast must not add the destination chart to the save. */
export function getGateArrivalInfo(state,gate,hops=0) {
  const {open,targetSector} = getGateAccess(state,gate);
  if (!open) return null;
  const map = previewChart(state,targetSector);
  const exit = map.nodes.find(n=>n.type==='gate' && n.targetSector===state.sector);
  if (!exit) return null;
  return getArrivalInfo(state,exit,{sector:targetSector,day:state.day+hops+1});
}

export { getPatrolInfo } from './troops.js';

/** Optional mission markers. Only current enemy identities are public.
 * Marking a target never scans the rest of the node or predicts an interception. */
export function getMarkedEnemies(state,node) {
  if (!node) return [];
  const all=node.alwaysShowEnemies===true;
  if (!all && !node.troops?.some(t=>t.alwaysVisible)) return [];
  const {troops,threat}=getArrivalInfo(state,node);
  const targets=troops.filter(t=>t.present && t.hostile && (all || t.alwaysVisible))
    .map(({id,name,factionId})=>({id,name,factionId}));
  if (all && threat && !threat.troopId)
    targets.unshift({id:null,name:threat.name,factionId:threat.factionId});
  return targets;
}

function beginTroopEncounter(state,node,troop) {
  const encounter = createLocalEncounter(state,node,{troop});
  if (encounter.contactInputs) {
    node.troops.find(row => row.id === troop.id).contactInputs = {...encounter.contactInputs};
  }
  if (!node.troops) {
    initTroops(node);
    node.cleared = false;
    node.lastActivityDay = state.day;
  }
  return encounter;
}

export function beginArrival(state,node,retreat,forecast=getArrivalInfo(state,node)) {
  const {threat,troops} = forecast;
  if (!threat) return null;
  if (threat.source === 'occupation') return occupationEncounter(state,node,encounterSceneContext(state,node),retreat);
  if (threat.source === 'final') {
    node.cleared=false;
    node.lastActivityDay=state.day;
    return createLocalEncounter(state,node,{finalBoss:true});
  }
  return beginTroopEncounter(state,node,troops.find(t => t.id === threat.troopId));
}

/** Narrative command. No command is offered to attack a passing neutral. */
export function triggerStoryEncounter(state,troopId) {
  if (state.encounter || hasPendingLoot(state) || state.docked) return bad('当前无法触发剧情战斗。');
  const node = state.map.nodes.find(n => n.id === state.map.currentId);
  const {occupation,troops} = getArrivalInfo(state,node);
  if (!occupation.servicesAvailable || occupation.occupied) return bad('请先离开封锁区域。');
  const troop = troops.find(t=>t.id===troopId && t.trigger==='story' && t.hostile && t.present);
  if (!troop) return bad('当前没有可触发的剧情敌军。');
  state.encounter = beginTroopEncounter(state,node,troop);
  return good('已发现剧情目标，准备迎战。',{encounter:state.encounter});
}
