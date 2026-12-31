/** Compact planning readouts shared by maps and docking; no mutations. */
import { getArrivalInfo } from '../../contacts.js';
import { isKnownLocation, isFogEnabled, isLiveLocation } from '../../intel.js';
import { chartDistances } from '../../routes.js';
import { isServiceOpen } from '../../factions.js';
import { CATALOG } from '../../catalog.js';
import { getCommodityPrice } from '../../commerce.js';
import { getStationProfile, getLootProfile, stationDemandGoods } from '../../location-profiles.js';
import { getCampaignPressureInfo, getOccupationInfo } from '../../campaign-pressure.js';
import { getVisibleSectorForecast } from '../../sector-map.js';
import { icon, moduleArt } from '../../art.js';
import { esc, fmt, contextHelp } from '../view-helpers.js';

export function renderCampaignStatus(state) {
  const info=getCampaignPressureInfo(state);
  if(info.completed)return `<div class="campaign-front-status completed">${icon('check',15)}<strong>AI 接管已解除</strong><span>自由探索</span></div>`;
  if(!info.enabled)return '';
  const unit=state.campaign?.config?.mode==='single'?'段':'区';
  const batches=Math.min(3,info.maxWaves-(info.stage-1)*3);
  const next=info.nextWaveIn===1?'下周':`${info.nextWaveIn} 周后`;
  const passage=info.passageRemaining>0;
  const changing=info.stageWave===3&&info.nextWaveIn!==null&&!info.restRemaining&&!passage;
  const text=passage?`入侵暂停 · 安全通行 ${info.passageRemaining} 周`:
    info.nextWaveIn===null?'全域防卫网络已被接管':
    info.wave===0?`首次入侵 · ${next}`:
    info.restRemaining?`AI 休整 · 剩余 ${info.restRemaining} 周`:
    changing?`${next}进攻第 ${info.stage+1} ${unit}`:
    `第 ${info.stage} ${unit}入侵 · ${info.stageWave}/${batches} 批`;
  const target=info.stageWave===3?`进攻第 ${info.stage+1} ${unit}`:'推进';
  const detail=!info.wave?`已过 ${info.steps-info.startedAt} 周`:
    [info.nextWaveIn!==null&&!changing&&next+target,`守军 ${info.difficulty} 级`].filter(Boolean).join(' · ');
  const mode=passage?'passage':info.restRemaining?'rest':info.wave?'advancing':'';
  return `<div class="campaign-front-status${mode?' '+mode:''}">${icon(passage?'shield':'scan',16)}<strong>${esc(text)}</strong><span>${esc(detail)}</span>${contextHelp('campaign','入侵说明')}</div>`;
}

export function renderOccupationIntel(state,node,{hops=0,sector=state.sector}={}) {
  const map=sector===state.sector?state.map:state.sectorMaps?.[sector];
  if(!isLiveLocation(state,node,map))return '';
  const info=getOccupationInfo(state,node,sector),pressure=getCampaignPressureInfo(state);
  if(!pressure.enabled||info.fallAtStep===null)return '';
  const arrival=getOccupationInfo(state,node,sector,{steps:pressure.steps+hops});
  const known=isKnownLocation(state,node,map);
  if(!known&&!arrival.occupied&&!arrival.warning)return '';
  const safe=arrival.occupied&&arrival.protectedPassage;
  const status=safe?'占领军重整 · 可安全通行':info.occupied?`沦陷 · ${info.difficulty} 级占领军`:info.imminent?'下周失守':
    info.warning?`失守预警 · ${info.remainingSteps} 周后`:`预计失守 · ${info.remainingSteps} 周后`;
  const access=info.clearedVisit?'本次停靠已取得通行许可':safe?'':
    hops&&arrival.occupied?`预计抵达时已沦陷 · ${arrival.difficulty} 级守军`:
    info.occupied&&known?'服务封锁 · 击败守军后本次可用':hops&&arrival.warning?`抵达 ${arrival.remainingSteps} 周后失守`:'';
  const mode=safe?'passage':info.imminent?'imminent':info.status;
  return `<div class="destination-occupation ${mode}" role="status"><strong>${icon(safe?'shield':info.occupied||info.imminent?'target':'scan',15)}${status}</strong>${access?`<small>${access}</small>`:''}</div>`;
}

export function renderLocationEconomy(state,node) {
  if(!isKnownLocation(state,node))return '';
  const profile=getStationProfile(node);
  if(!profile){const loot=getLootProfile(node);return loot?`<div class="destination-yields"><strong>${esc(loot.name)}</strong><small>产出倾向</small><p>${esc(loot.summary)}</p></div>`:'';}
  const blocked=!isLiveLocation(state,node)?'':!getOccupationInfo(state,node).servicesAvailable?'封锁中':!isServiceOpen(node,'trade')?'暂停贸易':'';
  const quotes = (types,side) => types.map(type=>`<div class="market-quote">
    ${moduleArt(type)}<span>${esc(CATALOG[type].name)}</span>
    <b>${side==='buy'?'购入':'回收'} ${fmt(getCommodityPrice(node,type,side))}</b>
  </div>`).join('');
  return `<div class="destination-market${blocked?' market-blocked':''}">
    <div class="market-type"><strong>${esc(profile.name)}${node.marketLevel?` · 供货等级 ${node.marketLevel}`:''}</strong>${blocked?`<span>${blocked}</span>`:''}</div>
    <section><h3>特产供应</h3>${quotes(profile.specialties,'buy')}</section>
    <section class="market-demand"><h3>高价收购</h3>${quotes(stationDemandGoods(node),'sell')}</section>
  </div>`;
}

export function renderSectorOccupationIntel(state,sector,map) {
  const pressure=getCampaignPressureInfo(state);
  if(!pressure.enabled)return '';
  const fog=isFogEnabled(state,map);
  const distances=fog&&map?chartDistances(map,map.currentId):null;
  const live=map?.nodes.filter(node=>isLiveLocation(state,node,map,distances));
  if(fog&&!live?.length)return '';
  const {status, remainingSteps} = getVisibleSectorForecast(state, sector);
  const occupied = status !== 'safe';
  const summary=map?`${fog?'视野内':''}沦陷地点 · ${live.filter(node=>getOccupationInfo(state,node,sector).occupied).length} / ${live.length}`:
    `入侵预报 · ${status==='occupied'?'全区沦陷':occupied?'部分地点已沦陷':'尚未失守'}`;
  const phase=remainingSteps===1?'下周失守':`${remainingSteps} 周后失守`;
  const mode=remainingSteps===1?'imminent':occupied?'occupied':'safe';
  return `<div class="destination-occupation ${mode}"><strong>${summary}</strong>${remainingSteps!==null?`<small>${occupied?'下一批':'首批'}地点 · ${phase}</small>`:''}</div>`;
}

export function renderRouteRisk(state,route) {
  if(!route||route.length<2)return '';
  const distances=chartDistances(state.map,state.map.currentId);
  const intel=route.slice(1).flatMap((id,index)=>{
    const node=state.map.nodes.find(n=>n.id===id);
    return isLiveLocation(state,node,state.map,distances)?[getArrivalInfo(state,node,{day:state.day+index+1})]:[];
  });
  const hidden=route.length-1-intel.length;
  const occupied=intel.filter(info=>info.threat?.source==='occupation').length;
  const warning=intel.filter(({occupation})=>occupation.warning&&!occupation.protectedPassage).length;
  const intercepts=intel.filter(info=>info.threat&&info.threat.source!=='occupation').length;
  const risk=[occupied&&`${occupied} 处封锁`,warning&&`${warning} 处失守预警`,intercepts&&`${intercepts} 处拦截`,
    intel.some(info=>info.recovering)&&'抵达前巡逻将恢复',hidden&&`${hidden} 处风险未知`].filter(Boolean);
  if(risk.length)return `<div class="route-risk-summary ${occupied||intercepts?'occupied':'warning'}">航线风险 · ${risk.join(' · ')}</div>`;
  return '';
}
