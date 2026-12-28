/** Only the chart itself pans. Scene actions and camera controls stay in
 * the same places when switching chart levels or opening the viewer. */
import { button, currentNode, esc, sceneTools } from '../view-helpers.js';
import { icon } from '../../art.js';
import { getCampaignConfig, getSectorInfo, getLocationInfo, getSectorCount } from '../../campaign.js';
import { findRoute } from '../../navigation.js';
import { contactsAt } from '../locations.js';
import { isDocked } from '../../location-access.js';
import { isReadonlyChart } from '../chart-mode.js';
import { renderContacts, serviceReturn } from '../../docking-ui.js';
import { renderStarMap, renderMapLegend } from './star-chart.js';
import { renderSectorMap } from '../../sector-map.js';
import { renderMapControls } from '../map-display.js';
import { renderTravelStatus } from './navigation-status.js';
import { getActiveContract } from '../../contracts.js';
import { renderContractTracker } from './contracts.js';
import { renderCampaignStatus } from './campaign-intel.js';
import { renderNodeMenu, renderSectorMenu } from './map-menu.js';

function mapTabs(state,kind) {
  const locate = button('map-center','定位舰船','target','subtle','aria-label="定位舰船" title="定位舰船"');
  if (getCampaignConfig(state).mode==='single') return `${locate}<span class="tag">单星区远征</span>`;
  const tabs = [['local','本区星图'],['sectors','星区总览']];
  return `${locate}<div class="map-view-tabs" role="group" aria-label="星图层级">${tabs.map(([view,label])=>
    `<button data-action="map-view" data-view="${view}" aria-pressed="${kind===view}">${label}</button>`).join('')}</div>`;
}

function chartHeading(state,ui,eyebrow,title,readOnly,progress) {
  const hint=isDocked(state)?'在星港点击「出港」后可航行':'关闭后回到原界面，航行地图可操作舰船';
  const badge = readOnly ? `<span class="tag chart-readonly" title="${hint}">只读星图</span>`
    : '<span class="tag chart-flight">航行地图</span>';
  const log=button('voyage-log','航行日志','catalog','subtle chart-log','aria-label="航行日志" title="航行日志"');
  return `<div class="chart-header">
    <div class="chart-title">${icon('map',18)}<h1>${esc(title)}</h1><span class="eyebrow">${esc(eyebrow)}</span></div>
    ${badge}<span class="chart-progress">${progress}</span>
    ${renderCampaignStatus(state)}
    ${sceneTools(ui.mapView==='sectors'?'sectors':'map',log)}
    ${readOnly?serviceReturn(ui):''}
  </div>`;
}

function chartTools(state,kind,prefs) {
  return `<div class="chart-tools" role="group" aria-label="星图操作">
    ${mapTabs(state,kind)}
    ${renderMapControls(kind,prefs)}
  </div>`;
}

function travelOverlay(state,travel) {
  return `<div class="map-route-status" role="status">
    <span data-travel-status>${renderTravelStatus({state,travel})}</span>
    ${button('cancel-travel',travel.cancelRequested?'本段到站后停止':'取消航行','close','subtle',travel.cancelRequested?'disabled':'')}
  </div>`;
}

export function renderMapPage({state,ui,mapPreferences,travelState}) {
  if (ui.mapView==='sectors') return renderSectorPage({state,ui,mapPreferences});
  const here = currentNode(state), sector = getLocationInfo(state,here);
  const selected = state.map.nodes.find(n=>n.id===ui.node) || here;
  const readOnly = isReadonlyChart(state,ui);
  const job = getActiveContract(state), moving = !readOnly && travelState.active;
  const progress = `<span>${esc(sector.region)} · 难度 ${sector.difficulty}</span>${state.map.nodes.filter(n=>n.visited).length} / ${state.map.nodes.length} 已到访`;
  const chart = renderStarMap(state,selected.id,{
    ...mapPreferences.local,
    readOnly,
    contactsHtml:readOnly||moving?'':renderContacts(contactsAt(state,null),{onChart:true}),
    contractTarget:job?.sector===state.sector?job.target.id:null,
    routeIds:moving?travelState.routeIds:findRoute(state.map,selected.id)||[],
    travel:moving&&travelState.hopping?{fromId:travelState.fromId,toId:travelState.toId}:null,
  });
  const heading = `SECTOR ${String(state.sector).padStart(2,'0')} / ${getSectorCount(state)}`;
  return `${chartHeading(state,ui,heading,sector.name,readOnly,progress)}
    <div class="map-layout chart-layout"><section class="panel galaxy-panel">
      ${job&&!state.encounter&&!moving&&!readOnly?renderContractTracker(job,state):''}
      ${chart}
      ${moving?travelOverlay(state,travelState):renderNodeMenu(state,ui,selected,job)}
      ${renderMapLegend()}
      ${chartTools(state,'local',mapPreferences.local)}
    </section></div>`;
}

export function renderSectorPage({state,ui,mapPreferences}) {
  const selected = getSectorInfo(ui.sector,state);
  const count = getSectorCount(state);
  const progress = `<span>当前星区 ${String(state.sector).padStart(2,'0')} · ${esc(getSectorInfo(state.sector,state).name)}</span>${Object.keys(state.sectorMaps||{[state.sector]:state.map}).length} / ${count} 星区已抵达`;
  return `${chartHeading(state,ui,'GALAXY / SPIRAL ARM','星区总览',isReadonlyChart(state,ui),progress)}
    <div class="map-layout chart-layout sector-overview-layout"><section class="panel galaxy-panel">
      ${renderSectorMap(state,selected.id,mapPreferences.sectors)}
      ${renderSectorMenu(state,ui,selected)}
      ${chartTools(state,'sectors',mapPreferences.sectors)}
    </section></div>`;
}
