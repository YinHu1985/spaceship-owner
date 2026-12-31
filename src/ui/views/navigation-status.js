import {findRoute} from '../../navigation.js';
import {esc,button,typeNames,currentNode} from '../view-helpers.js';
import { getArrivalInfo } from '../../contacts.js';
import { isKnownLocation, isLiveLocation, publicLandmark } from '../../intel.js';
import { chartDistances } from '../../routes.js';
import { factionName, interceptionAlert, enemyMarkerText } from './contact-intel.js';
import { isReadonlyChart } from '../chart-mode.js';
import { getCurrentInstance } from '../../instances.js';
import { getStationProfile, getLootProfile } from '../../location-profiles.js';

export function travelButton(route) {
  const hops = route?.length ? route.length - 1 : 0;
  const label = hops > 1 ? '自动航行 · ' + hops + ' 周' : hops ? '启程前往' : '无可用航路';
  return button('travel',label,'engine','primary',hops?'':'disabled');
}

export function routeActions(state,route,ui) {
  const readOnly = isReadonlyChart(state,ui);
  const depart = !readOnly && !state.encounter && !getCurrentInstance(state)?.closed && route?.length > 1;
  return '<div class="modal-actions chart-dialog-actions">' +
    button('close-modal',readOnly?'返回只读星图':'返回航行地图','',depart?'subtle':'primary') +
    (depart ? travelButton(route) : '') + '</div>';
}

function routeLandmark(node) {
  const facility=publicLandmark(node);
  return node?.type==='gate' ? `${facility} → 第 ${node.targetSector} 星区` : facility;
}

function stopDescription(node,contact,known) {
  const landmark=routeLandmark(node);
  if (!known) {
    const fleets=contact?.troops.filter(t=>t.present).map(t=>factionName(t.factionId)+' · '+t.name) || [];
    return [landmark,'未探明',...fleets].filter(Boolean).join(' · ');
  }
  if (landmark) return [landmark,getStationProfile(node)?.name].filter(Boolean).join(' · ');
  if (node.type==='combat'&&!contact?.threat) return '巡逻区';
  return getStationProfile(node)?.name || getLootProfile(node)?.name || typeNames[node.type] || '';
}

function routeItinerary(state,route,compact=false) {
  const distances=chartDistances(state.map,state.map.currentId);
  const steps=route.map((id,index)=>{
    const node=state.map.nodes.find(n=>n.id===id);
    const known=isKnownLocation(state,node);
    const contact=isLiveLocation(state,node,state.map,distances)?getArrivalInfo(state,node,{day:state.day+index}):null;
    const marked=contact?'':enemyMarkerText(state,node);
    const kind=esc([stopDescription(node,contact,known),marked&&'标记敌军 · '+marked].filter(Boolean).join(' · '));
    const name=esc(node?.name||id);
    const hop=index===0?'当前位置':`第 ${index} 跳`;
    const intel=contact?.occupation;
    const safe=intel?.clearedVisit||intel?.protectedPassage;
    const alert=contact && index && interceptionAlert(contact);
    const front=!intel?'视野外 · 风险未知':
      safe?'可安全通行':intel.occupied?`抵达时已沦陷 · 难度 ${intel.difficulty}`:
      intel.imminent?'抵达一周后失守':intel.warning?`抵达 ${intel.remainingSteps} 周后失守`:'';
    const risk=[alert,front].filter(Boolean).join(' · ');
    const warning=risk?`<em>${esc(risk)}</em>`:'';
    const contents=compact
      ? `<small>${hop}</small><b>${name}</b><span>${kind}</span>${warning}`
      : `<span>${name}${warning}</span><small>${kind}<br>${hop}</small>`;
    const status=!intel?'warning':safe?'passage':intel.occupied||alert?'occupied':intel.imminent?'imminent':intel.warning?'warning':'';
    return `<li class="route-step ${status}">${contents}</li>`;
  });
  return `<ol class="route-itinerary">${steps.join('')}</ol>`;
}

export function renderChartRoute(state,route) {
  const hops=route?.length>1?route.length-1:0;
  return `<section class="chart-route"><h3>航线详情<span>${hops?`${hops} 跳 · ${hops} 周`:'无可用航路'}</span></h3>
    ${hops?routeItinerary(state,route,true):''}</section>`;
}

export function renderRouteDetails({state,ui}){
 const selected=state.map.nodes.find(n=>n.id===ui.node)||currentNode(state),route=findRoute(state.map,selected.id)||[];
 return `<div class="eyebrow">NAVIGATION / ROUTE</div><h2>航线详情</h2><p>${esc(selected.name)} · ${Math.max(0,route.length-1)} 周</p>${routeItinerary(state,route)}${routeActions(state,route,ui)}`;
}
export function renderTravelStatus({state,travel}){
 const target=state.map.nodes.find(n=>n.id===travel.destinationId);
 const landmark=routeLandmark(target);
 const name=[target?.name||'未探明星系',landmark,landmark&&!isKnownLocation(state,target)&&'未探明'].filter(Boolean).join(' · ');
 return `${travel.cancelRequested?'正在结束当前航段':`自动航行 · ${esc(name)}`}<small>${travel.completed} / ${travel.total} 周 · ${travel.cancelRequested?'到站后停止':'任意键取消'}</small>`;
}
