/** Local investigations are separate from transit, port contracts and occupation battles. */
import { runEvent } from './events.js';
import { getLocationInfo } from './campaign.js';
import { getOccupationInfo } from './campaign-pressure.js';
import { hasInvestigationSignal, isKnownLocation, isLiveLocation } from './intel.js';
import { createLocalEncounter } from './encounter-state.js';
import { rollLoot } from './loot-rules.js';
import { rng } from './random.js';
import { bad, hasPendingLoot } from './state-events.js';

const RECOVERY_DAYS = 3;
const here = state => state.map.nodes.find(node => node.id === state.map.currentId);

function activity(mode,completedDay,day=1) {
  const eligible = mode !== 'none';
  const exhausted = mode === 'once' && completedDay !== null;
  const remainingDays = mode === 'repeat' && completedDay !== null ? Math.max(0,completedDay+RECOVERY_DAYS-day) : 0;
  return {mode,eligible,exhausted,remainingDays,ready:eligible && !exhausted && !remainingDays};
}

export { getPatrolInfo } from './troops.js';

function siteSchedule(state,node) {
  const legacy = ['salvage','anomaly'].includes(node?.type) && node.investigationSite !== false;
  const mode = node?.finalBoss ? 'none' : node?.investigationMode ?? (legacy ? 'repeat' : 'none');
  return activity(mode,node?.lastInvestigationDay || null,state.day);
}

export function getInvestigationInfo(state, node = here(state)) {
  const site = siteSchedule(state,node);
  const blocked = site.eligible && (!!state.instances?.records?.[node.instanceId]?.closed || !getOccupationInfo(state,node).servicesAvailable);
  return {...site,blocked,ready:site.ready && !blocked};
}

export function isResourceActivity(state,site=siteSchedule(state,here(state))) {
  return site.mode==='repeat';
}

/** The chart can remember a one-off signal or calculate resource recovery.
 * Both are independent of services and enemy activity outside sensor range. */
export function getChartActivity(state,node,{
  known=isKnownLocation(state,node), live=isLiveLocation(state,node),
}={}) {
  const site=live?getInvestigationInfo(state,node):siteSchedule(state,node);
  if (!site.eligible || site.exhausted) return null;
  if (isResourceActivity(state,site)) {
    if (!known || !site.ready) return null;
    return {kind:'resource',status:'ready',label:live?'可采集':'预计可采集'};
  }
  if (!live && !known && !hasInvestigationSignal(state,node)) return null;
  if (!known) return {kind:'survey',status:'signal',label:'调查信号，抵达后可查看'};
  if (!live) return {kind:'survey',status:'signal',label:'待调查'};
  return site.blocked ? {kind:'survey',status:'blocked',label:'调查点被封锁'} :
    {kind:'survey',status:'ready',label:'可调查'};
}

// Keep the original survey stream separate from event and equipment selection.
function investigationSource(state, node) {
  const instance=state.instances?.records?.[node.instanceId];
  const chart=instance ? `${instance.id}:${instance.generation}` : state.sector;
  const key = `${state.seed}:${chart}:${node.id}:investigate:${node.lastInvestigationDay || 0}`;
  const random = rng(key), roll = random();
  const {difficulty,rewardScale} = getLocationInfo(state,node);
  const credits = Math.round((70 + Math.floor(random()*80)) * rewardScale);
  const scrap = Math.round((5 + Math.floor(random()*7)) * Math.sqrt(rewardScale));
  const source = {trigger:'investigation', key, node, difficulty, credits, scrap};
  if (node.type !== 'anomaly') {
    // A patrol's wreckage uses the salvage event pool without changing the
    // star's identity or the environment used by future battles.
    if (node.type === 'combat') source.node = {...node,type:'salvage'};
    if (roll >= .2) {
      const items = random()<.65 ? [rollLoot(random,{source:'salvage',difficulty,profile:node.lootProfile})] : [];
      source.automatic = {title:'残骸回收',credits,scrap,items};
    }
  } else {
    if (roll < .35) source.automatic = {title:'信标伏击', battle:true, outcome:'信标是诱饵，敌舰已从侧翼包抄！'};
    else if (roll >= .7) source.automatic = {title:'信标回收', scrap:Math.round((9 + Math.floor(random()*8)) * Math.sqrt(rewardScale))};
    source.startBattle = story => {
      state.encounter = createLocalEncounter(state,node,{investigation:true});
      if (!source.automatic) state.encounter.investigationChallenge = story;
      return state.encounter;
    };
  }
  return source;
}

export function investigate(state, nodeId = state.map.currentId, selection = null, catalog) {
  const node = here(state);
  if (!node || nodeId !== node.id) return bad('请先抵达调查地点。');
  if (state.encounter) return bad('请先处理当前遭遇。');
  if (hasPendingLoot(state)) return bad('请先整理待入仓物品。');
  const info = getInvestigationInfo(state,node);
  if (!info.eligible) return bad('此处没有调查目标。');
  if (info.exhausted) return bad('此处的一次性调查已完成。');
  if (info.blocked) return bad(state.map.instanceId?'临时入口已关闭，请使用撤离信标。':'请先突破占领军封锁。');
  if (info.remainingDays) return bad(`${info.remainingDays} 周后可再次采集。`);

  const source = investigationSource(state,node);
  const result = runEvent(state, source, selection, catalog);
  if (!result.ok || result.event) return result;
  if (result.event === null) return bad('此处没有可用的调查事件。');
  node.lastInvestigationDay = state.day;
  return result;
}
