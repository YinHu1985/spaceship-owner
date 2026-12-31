/** A port contact can share a lead during a chat. Reading the voyage log,
 * greeting a contact or previewing a stay never grants intel or costs time. */
import { getActiveContracts } from './contracts.js';
import { advanceWorldTime, activateInvasion, campaignTravelNotice } from './campaign-operations.js';
import { getCampaignPressureInfo, getOccupationInfo } from './campaign-pressure.js';
import { getInstances } from './instances.js';
import { getRumors, isKnownLocation, isLiveLocation, RUMOR_WEEKS } from './intel.js';
import { getStationProfile, stationDemandGoods } from './location-profiles.js';
import { CATALOG } from './catalog.js';
import { isDocked } from './location-access.js';
import { getCommercialNpcs } from './npcs.js';
import { chartDistances } from './routes.js';
import { resolveLocation } from './world-links.js';
import { worldSteps } from './world-clock.js';
import { hash } from './random.js';
import { bad, good, hasPendingLoot, log } from './state-events.js';

export const MAX_REST_WEEKS = 12;

export function canRestAtPort(state) {
  return !state.map.instanceId && isDocked(state) &&
    !state.encounter && !hasPendingLoot(state);
}

export function getInnPreview(state,weeks) {
  if (!canRestAtPort(state)) return bad('请先进入可以停靠的星港并收取待领物品。');
  if (!Number.isSafeInteger(weeks) || weeks<1 || weeks>MAX_REST_WEEKS || !Number.isSafeInteger(state.day+weeks))
    return bad(`休息时间须为 1 至 ${MAX_REST_WEEKS} 周。`);
  const node=state.map.nodes.find(n=>n.id===state.map.currentId);
  const pressure=getCampaignPressureInfo(state);
  const warnings=[];
  let duration=weeks;
  // The port can fall during a long stay, or a temporary pass can expire.
  for(let i=1;i<=weeks;i++) {
    const end=getOccupationInfo(state,node,state.sector,{steps:worldSteps(state)+i});
    if(!end.servicesAvailable) {
      duration=i;
      warnings.push(`第 ${state.day+i} 周本港将被封锁，届时休息中止并离港。`);
      break;
    }
  }
  const toDay=state.day+duration;
  if(pressure.nextWaveIn!==null && pressure.nextWaveIn<=duration)
    warnings.push(`AI 将在第 ${state.day+pressure.nextWaveIn} 周推进。`);
  for(const job of getActiveContracts(state)) {
    if(job.deadline==null || job.deadline>toDay)continue;
    const consequence=job.deadline<toDay?`将超时，声望 −${job.failurePenalty}`:'醒来后只剩当周可交付';
    warnings.push(`「${job.title}」第 ${job.deadline} 周截止，${consequence}。`);
  }
  for(const instance of getInstances(state)) {
    if(instance.expiresDay==null || instance.expiresDay>toDay) continue;
    const entry=resolveLocation(state,instance.entry);
    if(entry && isKnownLocation(state,entry.node,entry.map))
      warnings.push(`「${instance.name}」入口将在第 ${instance.expiresDay} 周关闭。`);
  }
  const expiring=getRumors(state).filter(r=>r.expiresDay<=toDay).length;
  if(expiring)warnings.push(`${expiring} 条航路传闻将过期。`);
  return good('',{duration,toDay,warnings});
}

export function restAtInn(state,weeks) {
  const preview=getInnPreview(state,weeks);
  if(!preview.ok)return preview;
  advanceWorldTime(state,preview.duration);
  const message=`休息了 ${preview.duration} 周，已到第 ${state.day} 周。${isDocked(state)?'':'星港已封锁，舰队已离港。'}`;
  log(state,message);
  return good(message,{duration:preview.duration,campaignNotice:campaignTravelNotice(state)});
}

function rumorText(node) {
  const port=getStationProfile(node);
  if(port)return `${node.name}的商人常年高价收购${CATALOG[stationDemandGoods(node)[0]].name}。`;
  if(node.type==='anomaly')return `${node.name}有异常信号。有人说那是旧航道的求救信标。`;
  if(node.type==='gate')return `${node.name}的星门连接第 ${node.targetSector} 星区。`;
  if(node.investigationMode && node.investigationMode!=='none')return `一艘勘探船曾在${node.name}发现遗迹。`;
  return `一支过境船队分享了${node.name}的航线和星图记录。`;
}

export function hearRumor(state,npcId) {
  if(state.campaign.config.ruleset!=='open' || !canRestAtPort(state))return bad('请先进入开放的星港。');
  const active=getRumors(state);
  if(active.some(r=>r.day===state.day))return bad('本周已收到航路传闻。');
  // One local contact knows the lead each week. Reopening a conversation,
  // changing the order of visits or restoring a save cannot reroll the source.
  const contacts=getCommercialNpcs(state);
  const key=`${state.seed}:${state.map.mapId}:${state.map.currentId}:${state.day}:inn`;
  const source=contacts.length && contacts[hash(key+':contact')%contacts.length];
  if(!source || (npcId!==undefined && npcId!==source.id))return bad('对方没有新的航路消息。');
  const distances=chartDistances(state.map,state.map.currentId);
  const reported=new Set(active.filter(r=>r.mapId===state.map.mapId).map(r=>r.nodeId));
  // A rumour is a lead, not a visit. Never issue two active clues for one location.
  const unvisited=state.map.nodes.filter(n=>!isKnownLocation(state,n) && !reported.has(n.id));
  const distant=unvisited.filter(n=>!isLiveLocation(state,n,state.map,distances));
  const candidates=distant.length?distant:unvisited;
  if(!candidates.length)return bad('本星区没有新的航路传闻。');
  const ports=candidates.filter(node=>node.type==='station');
  const pool=ports.length && !reported.size?ports:candidates;
  const node=pool[hash(key)%pool.length];
  const rumor={mapId:state.map.mapId,nodeId:node.id,day:state.day,expiresDay:state.day+RUMOR_WEEKS,message:rumorText(node)};
  state.campaign.rumors=[...active,rumor];
  log(state,`从${source.name}处听到航路传闻，第 ${rumor.expiresDay} 周失效。`);
  return good('情报已记录在航行日志中。',{rumor:{...rumor}});
}

// Keep the player trigger closed even on charts with a scripted invasion clock.
const INN_SIGNAL_ENABLED = false;
export function canAwakenInvasion(state) {
  return INN_SIGNAL_ENABLED && state.campaign.config.ruleset==='open' && canRestAtPort(state) && state.sector===3 && state.campaign.config.pressure.preset!=='off' &&
    state.campaign.invasion.startedAt===null;
}

export function awakenInvasion(state) {
  if(!canAwakenInvasion(state))return bad('这里没有可以接通的旧航路信号。');
  const result=activateInvasion(state);
  if(result.ok)log(state,'已接通旧航路信号。'+result.message);
  return result;
}
