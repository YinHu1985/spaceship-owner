/** Campaign command helpers: occupation contacts, temporary access and safe recovery. */
import { tickInstances, getCurrentInstance, closeInstance as releaseInstance } from './instances.js';
import { checkContractFailures } from './contracts.js';
import { worldSteps } from './world-clock.js';
import { getCampaignConfig, getCampaignRules, getDifficultyInfo } from './campaign.js';
import { ensureNpcState, refreshNpcSupplies } from './npcs.js';
import { currentLocation, sectorDistances, sectorLocation, setCurrentLocation } from './world-links.js';
import { good, bad } from './state-events.js';
import { getOccupationInfo, getCampaignPressureInfo, isLocationServiceAvailable, REPULSE_STEPS } from './campaign-pressure.js';
import { createEncounterPlan } from './encounter-plan.js';
import { contactIdentity } from './encounter-state.js';
import { hash } from './random.js';

/** Internal progression after a command has checked its preconditions. The
 * same weekly boundary is used for travel, gate crossings and rescue. */
export function advanceWorldTime(state, weeks = 1) {
  if (state.encounter || !Number.isSafeInteger(weeks) || weeks < 0 || !Number.isSafeInteger(state.day + weeks))
    throw new RangeError('当前无法推进航程时间。');
  if (!weeks) return;
  const active=getCurrentInstance(state);
  if (active) {
    active.localWeeks+=weeks;
    if(active.clock==='local') return;
  }
  delete state.campaign.occupationClearance;
  ensureNpcState(state);
  for (let i = 0; i < weeks; i++) {
    state.day++;
    refreshNpcSupplies(state);
    tickInstances(state);
    checkContractFailures(state);
    if (state.docked && !isLocationServiceAvailable(state)) state.docked = false;
  }
}

/** Story commands can also remove an objective between weekly ticks. */
export function closeInstance(state,id) {
  if (state.encounter || !releaseInstance(state,id)) return false;
  checkContractFailures(state);
  return true;
}

/** A story event can arm a dormant clock once. Explicit "off" stays off. */
export function activateInvasion(state) {
  if (getCampaignRules(state).invasion !== 'scripted' || state.campaign.invasion.startedAt !== null)
    return bad('当前航程无法再次启动入侵。');
  if (state.encounter || state.campaign.finalBossDefeated) return bad('当前无法启动入侵。');
  state.campaign.invasion.startedAt = worldSteps(state);
  return good('侦测到 AI 复苏信号，星图已更新入侵预报。');
}

export function clearVisitAccess(state) {
  delete state.campaign.occupationClearance;
  delete state.campaign.emergencyShelter;
}

export function occupationEncounter(state, node, sceneContext, retreat) {
  const info=getOccupationInfo(state,node);
  if (!info.occupied || info.protectedPassage || node.finalBoss) return null;
  const encounter = {
    ...contactIdentity(state,'occupation'),
    occupation: true, baseDifficulty: node.difficulty, ...getDifficultyInfo(info.difficulty), danger: 3, bossCount: 2,
    mapId: state.map.mapId, rewardDifficulty: info.difficulty,
    sector: state.sector, nodeId: node.id, seed: hash(`${state.seed}:${state.sector}:${worldSteps(state)}:${node.id}:occupation`),
    escapeAttempted: false, sceneContext, retreat: { ...retreat }, phase: 'preparation',
  };
  encounter.battleType = createEncounterPlan(encounter).battleType;
  return encounter;
}

export function grantVisitAccess(state) {
  state.campaign.occupationClearance = { ...currentLocation(state), step: worldSteps(state) };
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
  if (!setCurrentLocation(state, encounter.retreat)) return false;
  clearVisitAccess(state);
  return true;
}

/** Recovery never starts another forced battle, even when every known port has fallen. */
export function rescueToSafePort(state) {
  clearVisitAccess(state);
  const distances = sectorDistances(getCampaignConfig(state), state.sector);
  const charts = Object.entries(state.sectorMaps).sort(([a], [b]) => distances.get(Number(a)) - distances.get(Number(b)));
  for (const [sector, map] of charts) {
    const station = map.nodes.find(node => node.type === 'station' && !getOccupationInfo(state, node, Number(sector)).occupied);
    if (!station) continue;
    setCurrentLocation(state, sectorLocation(Number(sector), station.id));
    station.visited = true;
    return { emergency: false, name: station.name };
  }
  const station = state.map.nodes.find(node => node.type === 'station');
  setCurrentLocation(state, sectorLocation(state.sector, station.id));
  station.visited = true;
  state.campaign.emergencyShelter = true;
  return { emergency: true, name: station.name };
}

/** Major story beats are acknowledged once, independently of ordinary income dialogs. */
export function campaignTravelNotice(state) {
  const pressure = getCampaignPressureInfo(state);
  if (!pressure.enabled || pressure.completed) return null;
  const core = getCampaignRules(state).objective === 'core';
  const beats = [
    [1, 'aiAwakened', '边境通信中断', core
      ? '旧航路管理 AI 已将民用舰船判定为威胁，开始接管边境设施。失守地点出现高强度无人守军。星图已标记失守预警，控制信号来自静默中枢。'
      : '旧航路管理 AI 开始接管自动防卫设施，星图已更新失守预警。'],
    [Math.ceil(pressure.maxWaves * .43), 'aiInnerAdvance', '接管范围扩大', core
      ? '失控 AI 正沿航路网络向内侧地区推进。仍在营业的港口更新了失守预报，归零者仍在保护静默中枢。'
      : '无人守军正在多个地区建立封锁，出发前请确认港口的失守预报。'],
    [Math.ceil(pressure.maxWaves * .83), 'aiCoreAdvance', core?'核心航路告急':'多条航路告急', core
      ? '多数边境中继已经失联，AI 正在接管核心航路。摧毁归零者与控制中枢，将终止所有地区的封锁。'
      : '多数航道已被封锁，击退守军后可以短暂安全通行。'],
  ];
  let notice = null;
  for (const [wave, key, title, message] of beats) if (pressure.wave >= wave && !state.campaign.storyFlags[key]) {
    state.campaign.storyFlags[key] = true; notice = { key, title, message };
  }
  return notice;
}
