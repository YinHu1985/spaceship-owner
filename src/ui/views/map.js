/** Read-only view: explicit data in, HTML out. DOM ownership belongs to its controller. */
import { icon } from '../../art.js';
import { esc, precise, currentNode, pageHead, panelHead, button, contextHelp } from '../view-helpers.js';
import { getCampaignConfig, getSectorInfo, getLocationInfo, getGateAccess, getSectorCount } from '../../campaign.js';
import { getInvestigationInfo } from '../../investigation.js';
import { findRoute } from '../../navigation.js';
import { contactsAt, locationAtShip } from '../locations.js';
import { renderContacts } from '../../docking-ui.js';
import { renderStarMap, renderMapLegend } from './star-chart.js';
import { renderSectorMap, renderSectorRegion } from '../../sector-map.js';
import { getCelestialBody, renderCelestialBody } from '../../celestial-art.js';
import { renderMapControls } from '../map-display.js';
import { renderTravelStatus } from './navigation-status.js';
import { getActiveContract } from '../../contracts.js';
import { renderContractTracker } from './contracts.js';
import { getOccupationInfo, isLocationServiceAvailable } from '../../campaign-pressure.js';
import { renderCampaignStatus, renderOccupationIntel, renderLocationEconomy, renderSectorOccupationIntel, renderRouteRisk } from './campaign-intel.js';

function mapTabs(state,ui){
 const locate=button('map-center','定位舰船','target','subtle');
 if(getCampaignConfig(state).mode==='single')return `${locate}<span class="tag">单星区远征</span>`;
 return `${locate}<div class="map-view-tabs" role="group" aria-label="星图层级">${[['local','本区星图'],['sectors','星区总览']].map(([view,label])=>`<button data-action="map-view" data-view="${view}" aria-pressed="${ui.mapView===view}">${label}</button>`).join('')}</div>`;
}

function destinationHeader({ name, context, description, art, kind }) {
  return `<header class="destination-art ${kind}-preview destination-identity">
    <div class="destination-caption"><small>${esc(context)}</small><h2>${esc(name)}</h2><span>${esc(description)}</span></div>
    ${art}
  </header>`;
}

// Preserve historical saves while omitting retired travel notices from the log.
function visibleLogEntry(entry) {
  return String(entry.message || entry.text || entry)
    .replace('应急帆航耗费了额外一天。','')
    .replace('港口已补满燃料，可以交易和整备。','港口开放，可以交易和整备。')
    .replace(/与 \d+ 格燃料。/,'。')
    .replace('，燃料已补满。','。');
}

function investigationButton(state, node) {
  const info = getInvestigationInfo(state,node);
  if (!info.eligible || info.blocked) return '';
  return info.ready
    ? button('investigate','调查','scan','primary',`data-site="${esc(node.id)}"`)
    : button('investigate',`${info.remainingDays} 日后可调查`,'scan','subtle','disabled');
}

function locationControls(state, traveling) {
  const here = currentNode(state);
  const place = traveling ? null : locationAtShip(state);
  const entry = state.encounter ? button('encounter-open','返回战斗准备','target','primary')
    : place === 'port' ? button('nav','进入星港','home','primary','data-page="commercial"')
    : place === 'gate' ? button('visit-facility','进入跃迁站','home','primary','data-facility="gate"') : traveling ? '' : investigationButton(state,here);
  return `<div class="chart-locality"><i class="signal-dot"></i><strong>${esc(here.name)}</strong>${entry}</div>`;
}

export function renderMapPage({state,ui,mapPreferences,travelState}){
 if(ui.mapView==='sectors')return renderSectorPage({state,ui,mapPreferences});
 const selected=state.map.nodes.find(n=>n.id===ui.node)||currentNode(state),sector=getLocationInfo(state,selected);
 const services=isLocationServiceAvailable(state),occupation=getOccupationInfo(state,selected);
 const route=findRoute(state.map,selected.id),hops=Math.max(0,(route?.length||1)-1);
 const gate=selected.type==='gate'?getGateAccess(state,selected):null;
 const destination=gate?getSectorInfo(gate.targetSector,state):null;
 const gateReady=gate?.open&&services;
 const gateLabel=!gate?.open?'星门未解锁':occupation.occupied&&!occupation.clearedVisit?'星门封锁':state.encounter?'遭遇处理中':`跃迁至 ${String(destination?.id).padStart(2,'0')} 星区`;
 const gateAction=gate?button('sector',gateLabel,'map','primary wide',gateReady?'':'disabled'):'';
 const job = getActiveContract(state);
 const site = getInvestigationInfo(state,selected);
 const searchStatus = !site.eligible ? '无调查目标' : site.ready ? '可调查' : `${site.remainingDays} 日后可调查`;
 const contactsHtml = travelState.active ? '' : renderContacts(contactsAt(state,null),{compact:true});
 return `${pageHead(ui,`SECTOR ${String(state.sector).padStart(2,'0')} / ${getSectorCount(state)}`,esc(sector.name),'',mapTabs(state,ui))}
 <div class="map-layout"><section class="panel galaxy-panel"><div class="map-topline local-topline">${locationControls(state,travelState.active)}<span class="chart-region">${esc(sector.region)} <b>难度 ${sector.difficulty} / 10 · 强度 ×${precise(sector.enemyScale)}</b></span><span>${state.map.nodes.filter(n=>n.visited).length} / ${state.map.nodes.length} 已到访</span></div>${renderCampaignStatus(state)}
 ${job&&!state.encounter&&!travelState.active?renderContractTracker(job,state):''}
 ${renderMapControls('local',mapPreferences.local)}${travelState.active?`<div class="map-route-status" role="status"><span data-travel-status>${renderTravelStatus({state,travel:travelState})}</span>${button('cancel-travel','取消航行','','subtle')}</div>`:''}${renderStarMap(state,selected.id,{...mapPreferences.local,contactsHtml,contractTarget:job?.sector===state.sector?job.target.id:null,routeIds:travelState.active?travelState.routeIds:route||[],travel:travelState.hopping?{fromId:travelState.fromId,toId:travelState.toId}:null})}${renderMapLegend()}</section>
 <aside class="map-detail right-stack"><section class="panel destination-panel">${destinationHeader({
   name: selected.name, context: `${selected.region || sector.region} · ${selected.visited ? '已到访' : '坐标已知'}`,
   description: getCelestialBody(state, selected).name, kind: 'celestial',
   art: renderCelestialBody(state, selected, { detail: true, instance: 'destination' }),
 })}<div class="destination-body"><div class="node-services">${(occupation.occupied&&!occupation.clearedVisit?['服务封锁']:({station:['贸易','维修'],combat:['巡逻舰群'],salvage:['残骸区',searchStatus],anomaly:['异常信号',searchStatus],gate:[gate?.direction==='backward'?'返回外缘':'深入内圈',gate?.open?'星门开放':'星门锁定']}[selected.type]||[])).map(service=>`<span class="tag">${service}</span>`).join('')}</div>
 ${gate?`<div class="gate-destination"><span>连接星区 ${String(destination.id).padStart(2,'0')}</span><strong>${esc(destination.name)}</strong><small>基础敌舰强度 ×${precise(destination.enemyScale)}</small></div>${gate.open?'':`<p class="gate-lock-reason">${esc(gate.reason)}</p>`}`:''}
 ${renderOccupationIntel(state,selected,{hops})}${['salvage','anomaly'].includes(selected.type)&&!site.eligible?'':renderLocationEconomy(state,selected)}
 ${selected.finalBoss?`<div class="final-objective">${icon('target',19)}<strong>${state.campaign.finalBossDefeated?'归零者已击败':'最终 Boss · 归零者'}</strong>${contextHelp('campaign','目标说明')}</div>`:''}<div class="destination-stat"><span>${occupation.occupied?'基础区域难度':'区域难度'}</span><b>${sector.difficulty} / 10</b></div><div class="destination-stat">${occupation.occupied?`<span>当前守军</span><b>${occupation.clearedVisit?'本次已突破':'10 级占领军'}</b>`:`<span>当地威胁</span><span class="danger-pips">${Array.from({length:3},(_,i)=>`<i class="${i<selected.danger?'on':''}"></i>`).join('')} ${['安全','低','中','高'][Math.min(3,selected.danger||0)]}</span>`}</div><div class="destination-stat"><span>规划航程</span><b>${selected.id===state.map.currentId?'已抵达':route?`${hops} 跳 · 每跳 1 日`:'无可用航路'}</b></div>${renderRouteRisk(state,route)}
</div><div class="destination-actions">${route&&hops>1?button('route-detail','查看航线详情','map','text-button'):''}
 ${state.encounter?button('nav','整备舱室','ship','primary wide','data-page="hangar"'):travelState.active?button('cancel-travel',travelState.cancelRequested?'本段到站后停止':'取消自动航行','close','subtle wide',travelState.cancelRequested?'disabled':''):selected.id===state.map.currentId?(gate?gateAction:button('nav','整备舱室','ship','primary wide','data-page="hangar"')):button('travel',hops>1?`自动航行 · ${hops} 跳`:'启程前往','engine','primary wide',route?'':'disabled')}</div></section>
 <section class="panel log-panel">${panelHead('航行日志')}${state.log.slice(0,4).map(l=>`<div class="log-entry"><i></i><span>${esc(visibleLogEntry(l))}</span></div>`).join('')||'<p class="muted">暂无记录</p>'}</section></aside></div>`;
}

export function renderSectorPage({state,ui,mapPreferences}){
 const selected=getSectorInfo(ui.sector,state),current=selected.id===state.sector,map=current?state.map:state.sectorMaps?.[selected.id];
 const visited=map?.nodes.filter(n=>n.visited).length||0;
 const target=state.sector+Math.sign(selected.id-state.sector);
 const gate=state.map.nodes.find(n=>n.type==='gate'&&n.targetSector===target);
 const access=gate?getGateAccess(state,gate):null;
 const links=[selected.id-1,selected.id+1].filter(id=>id>=1&&id<=getSectorCount(state));
 return `${pageHead(ui,'GALAXY / SPIRAL ARM','星区总览','',mapTabs(state,ui))}<div class="map-layout sector-overview-layout"><section class="panel galaxy-panel"><div class="map-topline"><span>银河悬臂 <b>边境 → 核心</b></span><span>${Object.keys(state.sectorMaps||{[state.sector]:state.map}).length} / ${getSectorCount(state)} 星区已抵达</span></div>${renderCampaignStatus(state)}${renderMapControls('sectors',mapPreferences.sectors)}${renderSectorMap(state,selected.id,mapPreferences.sectors)}</section>
 <aside class="map-detail right-stack"><section class="panel destination-panel sector-dossier">${destinationHeader({
   name: selected.name, context: current ? '舰船所在星区' : map ? '已抵达星区' : '未探索星区',
   description: `星区 ${String(selected.id).padStart(2, '0')} · ${selected.region}`, kind: 'sector',
   art: renderSectorRegion(state, selected.id, { detail: true, instance: 'dossier' }),
 })}<div class="destination-body"><div class="sector-threat-track" aria-label="星区难度 ${selected.difficulty} / 10">${Array.from({length:10},(_,i)=>`<i class="${i<selected.difficulty?'on':''}"></i>`).join('')}</div><div class="destination-stat"><span>难度等级</span><b>${selected.difficulty} / 10</b></div><div class="destination-stat"><span>敌舰强度</span><b>×${precise(selected.enemyScale)}</b></div><div class="destination-stat"><span>信用点收益</span><b>×${precise(selected.rewardScale)}</b></div><div class="destination-stat"><span>合金收益</span><b>×${precise(Math.sqrt(selected.rewardScale))}</b></div><div class="destination-stat"><span>探索记录</span><b>${map?`${visited} / ${map.nodes.length}`:'未抵达'}</b></div>
 ${renderSectorOccupationIntel(state,selected.id,map)}<div class="sector-connections"><h3>相邻星区</h3>${links.map(id=>`<button data-sector-select="${id}"><span>${id<selected.id?'↖ 外缘':'↘ 内圈'} · ${String(id).padStart(2,'0')}</span><b>${esc(getSectorInfo(id,state).name)}</b></button>`).join('')}</div>
</div><div class="destination-actions">${current?button('map-view','查看本区星图','map','primary wide','data-view="local"'):button('locate-gate',selected.id>state.sector?'定位内圈星门':'定位返程星门','scan','primary wide',gate?`data-node-id="${gate.id}"`:'disabled')}
 ${access&&!access.open?`<p class="gate-lock-reason">${esc(access.reason)}</p>`:''}</div></section><section class="panel sector-navigation-status"><span class="signal-dot"></span><div><small>当前舰船位置</small><strong>${String(state.sector).padStart(2,'0')} · ${esc(getSectorInfo(state.sector,state).name)}</strong><span>${esc(currentNode(state).name)}</span></div>${contextHelp('sectors','星区说明')}</section></aside></div>`;
}
