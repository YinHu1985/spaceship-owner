/** Star charts use a common control strip. Overlays are siblings of the
 * viewport, so the camera never scales action buttons with the stars. */
import { button, currentNode, esc, pageHead } from '../view-helpers.js';
import { getCampaignConfig, getSectorInfo, getLocationInfo, getSectorCount } from '../../campaign.js';
import { findRoute } from '../../navigation.js';
import { contactsAt } from '../locations.js';
import { isDocked } from '../../location-access.js';
import { renderContacts, serviceReturn } from '../../docking-ui.js';
import { renderStarMap, renderMapLegend } from './star-chart.js';
import { renderSectorMap } from '../../sector-map.js';
import { renderMapControls } from '../map-display.js';
import { renderTravelStatus } from './navigation-status.js';
import { getActiveContract } from '../../contracts.js';
import { renderContractTracker } from './contracts.js';
import { renderCampaignStatus } from './campaign-intel.js';
import { renderNodeMenu, renderSectorMenu } from './map-menu.js';

function mapTabs(state,ui) {
  const locate = button('map-center','定位舰船','target','subtle','aria-label="定位舰船"');
  if (getCampaignConfig(state).mode==='single') return `${locate}<span class="tag">单星区远征</span>`;
  const tabs = [['local','本区星图'],['sectors','星区总览']];
  return `${locate}<div class="map-view-tabs" role="group" aria-label="星图层级">${tabs.map(([view,label])=>
    `<button data-action="map-view" data-view="${view}" aria-pressed="${ui.mapView===view}">${label}</button>`).join('')}</div>`;
}

function chartHeading(state,ui,eyebrow,title,readOnly) {
  const badge = readOnly ? '<span class="tag teal chart-readonly" title="在星港点击「出港」后可航行">只读<span> · 出港后可航行</span></span>' : '';
  return pageHead(ui,eyebrow,title,'',mapTabs(state,ui)+(readOnly?serviceReturn(ui):''),badge);
}

function chartTools(state,kind,prefs,progress) {
  return `<div class="chart-tools">${renderMapControls(kind,prefs)}
    <span class="chart-progress">${progress}</span>
    ${renderCampaignStatus(state)}
    ${button('voyage-log','航行日志','catalog','subtle chart-log','aria-label="航行日志" title="航行日志"')}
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
  const readOnly = isDocked(state);
  const job = getActiveContract(state), moving = !readOnly && travelState.active;
  const progress = `<span>${esc(sector.region)} · 难度 ${sector.difficulty}</span>${state.map.nodes.filter(n=>n.visited).length} / ${state.map.nodes.length} 已到访`;
  const chart = renderStarMap(state,selected.id,{
    ...mapPreferences.local,
    readOnly,
    contactsHtml:readOnly||moving?'':renderContacts(contactsAt(state,null),{compact:true}),
    contractTarget:job?.sector===state.sector?job.target.id:null,
    routeIds:moving?travelState.routeIds:findRoute(state.map,selected.id)||[],
    travel:moving&&travelState.hopping?{fromId:travelState.fromId,toId:travelState.toId}:null,
  });
  const heading = `SECTOR ${String(state.sector).padStart(2,'0')} / ${getSectorCount(state)}`;
  return `${chartHeading(state,ui,heading,sector.name,readOnly)}
    <div class="map-layout chart-layout"><section class="panel galaxy-panel">
      ${chartTools(state,'local',mapPreferences.local,progress)}
      ${job&&!state.encounter&&!moving&&!readOnly?renderContractTracker(job,state):''}
      ${chart}
      ${moving?travelOverlay(state,travelState):renderNodeMenu(state,ui,selected,job)}
      ${renderMapLegend()}
    </section></div>`;
}

export function renderSectorPage({state,ui,mapPreferences}) {
  const selected = getSectorInfo(ui.sector,state);
  const count = getSectorCount(state);
  const progress = `<span>当前星区 ${String(state.sector).padStart(2,'0')} · ${esc(getSectorInfo(state.sector,state).name)}</span>${Object.keys(state.sectorMaps||{[state.sector]:state.map}).length} / ${count} 星区已抵达`;
  return `${chartHeading(state,ui,'GALAXY / SPIRAL ARM','星区总览',isDocked(state))}
    <div class="map-layout chart-layout sector-overview-layout"><section class="panel galaxy-panel">
      ${chartTools(state,'sectors',mapPreferences.sectors,progress)}
      ${renderSectorMap(state,selected.id,mapPreferences.sectors)}
      ${renderSectorMenu(state,ui,selected)}
    </section></div>`;
}
