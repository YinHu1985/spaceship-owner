/** Campaign command helpers: occupation contacts, temporary access and safe recovery. */
import { getDifficultyInfo } from './campaign.js';
import { getOccupationInfo, getCampaignPressureInfo, REPULSE_STEPS } from './campaign-pressure.js';
import { createEncounterPlan } from './encounter-plan.js';
import { hash } from './random.js';

export function clearVisitAccess(state) {
  delete state.campaign.occupationClearance;
  delete state.campaign.emergencyShelter;
}

export function occupationEncounter(state, node, sceneContext, retreat) {
  const info=getOccupationInfo(state,node);
  if (!info.occupied || info.protectedPassage || node.finalBoss) return null;
  const encounter = {
    occupation: true, baseDifficulty: node.difficulty, ...getDifficultyInfo(info.difficulty), danger: 3, bossCount: 2,
    sector: state.sector, nodeId: node.id, seed: hash(`${state.seed}:${state.sector}:${state.npcs.steps}:${node.id}:occupation`),
    escapeAttempted: false, sceneContext, retreat: { ...retreat }, phase: 'preparation',
  };
  encounter.battleType = createEncounterPlan(encounter).battleType;
  return encounter;
}

export function grantVisitAccess(state) {
  state.campaign.occupationClearance = { sector: state.sector, nodeId: state.map.currentId, step: state.npcs.steps };
  delete state.campaign.emergencyShelter;
}

/** Only a settled victory against the occupying force can buy time. A pass
 * covers both subsequent arrivals, including the exit from a jump gate. */
export function repelOccupation(state) {
  const {wave,steps}=getCampaignPressureInfo(state);
  grantVisitAccess(state);
  const invasion=state.campaign.invasion;
  invasion.delays[wave]=(invasion.delays[wave]||0)+REPULSE_STEPS;
  invasion.passageUntil=steps+REPULSE_STEPS;
  return REPULSE_STEPS;
}

export function retreatFromOccupation(state, encounter) {
  if (!encounter.occupation) return false;
  const destination = state.sectorMaps[encounter.retreat?.sector];
  const node = destination?.nodes.find(node => node.id === encounter.retreat.nodeId);
  if (!node) return false;
  clearVisitAccess(state);
  state.sector = encounter.retreat.sector;
  state.map = destination;
  state.map.currentId = node.id;
  return true;
}

/** Recovery never starts another forced battle, even when every known port has fallen. */
export function rescueToSafePort(state) {
  clearVisitAccess(state);
  const charts = Object.entries(state.sectorMaps).sort(([a], [b]) => (Number(a) === state.sector ? -1 : Number(b) === state.sector ? 1 : Math.abs(Number(a) - state.sector) - Math.abs(Number(b) - state.sector)));
  for (const [sector, map] of charts) {
    const station = map.nodes.find(node => node.type === 'station' && !getOccupationInfo(state, node, Number(sector)).occupied);
    if (!station) continue;
    state.sector = Number(sector); state.map = map; map.currentId = station.id; station.visited = true;
    return { emergency: false, name: station.name };
  }
  const station = state.map.nodes.find(node => node.type === 'station');
  state.map.currentId = station.id; station.visited = true;
  state.campaign.emergencyShelter = true;
  return { emergency: true, name: station.name };
}

/** Major story beats are acknowledged once, independently of ordinary income dialogs. */
export function campaignTravelNotice(state) {
  const pressure = getCampaignPressureInfo(state);
  if (!pressure.enabled || pressure.completed) return null;
  const beats = [
    [1, 'aiAwakened', '边境通信中断', '旧航路管理 AI 已将民用舰船判定为威胁，开始接管边境设施。失守地点出现高强度无人守军。星图已标记失守预警，控制信号来自静默中枢。'],
    [Math.ceil(pressure.maxWaves * .43), 'aiInnerAdvance', '接管范围扩大', '失控 AI 正沿航路网络向内侧地区推进。仍在营业的港口更新了失守预报，归零者仍在保护静默中枢。'],
    [Math.ceil(pressure.maxWaves * .83), 'aiCoreAdvance', '核心航路告急', '多数边境中继已经失联，AI 正在接管核心航路。摧毁归零者与控制中枢，将终止所有地区的封锁。'],
  ];
  let notice = null;
  for (const [wave, key, title, message] of beats) if (pressure.wave >= wave && !state.campaign.storyFlags[key]) {
    state.campaign.storyFlags[key] = true; notice = { key, title, message };
  }
  return notice;
}
