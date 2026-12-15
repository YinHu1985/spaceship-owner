/** Compact planning readouts shared by maps and docking; no mutations. */
import { CATALOG } from '../../catalog.js';
import { getCommodityPrice } from '../../commerce.js';
import { getStationProfile, getLootProfile, stationDemandGoods } from '../../location-profiles.js';
import { getCampaignPressureInfo, getOccupationInfo, getSectorOccupationForecast } from '../../campaign-pressure.js';
import { icon, moduleArt } from '../../art.js';
import { esc, fmt, contextHelp } from '../view-helpers.js';

export function renderCampaignStatus(state) {
  const info=getCampaignPressureInfo(state);
  if(info.completed)return `<div class="campaign-front-status completed">${icon('check',15)}<strong>AI 接管已解除</strong><span>自由探索</span></div>`;
  if(!info.enabled)return '';
  const text=info.wave===0?`首次侵攻 · ${info.nextWaveIn} 步后`:info.nextWaveIn===null?'全域防卫网络已被接管':`下一轮侵攻 · ${info.nextWaveIn} 步后`;
  return `<div class="campaign-front-status${info.wave?' advancing':''}">${icon('scan',16)}<strong>${esc(text)}</strong><span>航行 ${info.steps} 步</span>${contextHelp('campaign','侵攻说明')}</div>`;
}

export function renderOccupationIntel(state,node,{hops=0,sector=state.sector}={}) {
  const info=getOccupationInfo(state,node,sector),pressure=getCampaignPressureInfo(state);
  if(!pressure.enabled||info.fallAtStep===null)return '';
  const arrival=getOccupationInfo(state,node,sector,{steps:pressure.steps+hops});
  const status=info.occupied?'沦陷 · 占领军难度 10':info.warning?`失守预警 · ${info.remainingSteps} 步后`:`预计失守 · ${info.remainingSteps} 步后`;
  const access=info.clearedVisit?'本次停靠已取得通行许可':info.occupied?'服务封锁 · 击败守军后本次可用':hops&&arrival.occupied?'预计抵达时已沦陷':hops&&arrival.warning?'预计抵达时处于失守预警':'';
  return `<div class="destination-occupation ${info.status}" role="status"><strong>${icon(info.occupied?'target':'scan',15)}${status}</strong>${access?`<small>${access}</small>`:''}</div>`;
}

export function renderLocationEconomy(state,node) {
  const profile=getStationProfile(node);
  if(!profile){const loot=getLootProfile(node);return loot?`<div class="destination-yields"><strong>${esc(loot.name)}</strong><small>产出倾向</small><p>${esc(loot.summary)}</p></div>`:'';}
  const blocked=!getOccupationInfo(state,node).servicesAvailable;
  const quotes = (types,side) => types.map(type=>`<div class="market-quote">
    ${moduleArt(type)}<span>${esc(CATALOG[type].name)}</span>
    <b>${side==='buy'?'购入':'回收'} ${fmt(getCommodityPrice(node,type,side))}</b>
  </div>`).join('');
  return `<div class="destination-market${blocked?' market-blocked':''}">
    <div class="market-type"><strong>${esc(profile.name)}</strong>${blocked?'<span>封锁中</span>':''}</div>
    <section><h3>特产供应</h3>${quotes(profile.specialties,'buy')}</section>
    <section class="market-demand"><h3>高价收购</h3>${quotes(stationDemandGoods(node),'sell')}</section>
  </div>`;
}

export function renderSectorOccupationIntel(state,sector,map) {
  const pressure=getCampaignPressureInfo(state);
  if(!pressure.enabled)return '';
  if(map){const occupied=map.nodes.filter(node=>getOccupationInfo(state,node,sector).occupied).length;return `<div class="destination-stat"><span>沦陷地点</span><b>${occupied} / ${map.nodes.length}</b></div>`;}
  const {status, remainingSteps} = getSectorOccupationForecast(state, sector);
  const occupied = status !== 'safe';
  return `<div class="destination-occupation ${occupied?'occupied':'safe'}"><strong>侵攻预报 · ${status==='occupied'?'全区沦陷':occupied?'部分地点已沦陷':'尚未失守'}</strong>${remainingSteps!==null?`<small>${occupied?'下一批':'首批'}地点 · ${remainingSteps} 步后失守</small>`:''}</div>`;
}

export function renderRouteRisk(state,route) {
  if(!route||route.length<2)return '';
  const intel=route.slice(1).map((id,index)=>getOccupationInfo(state,state.map.nodes.find(node=>node.id===id),state.sector,{steps:(state.npcs?.steps||0)+index+1}));
  const occupied=intel.filter(info=>info.occupied).length,warning=intel.filter(info=>info.warning).length;
  return occupied||warning?`<div class="route-risk-summary ${occupied?'occupied':'warning'}">航线风险 · ${[occupied?`${occupied} 处沦陷`:'',warning?`${warning} 处失守预警`:''].filter(Boolean).join(' · ')}</div>`:'';
}
