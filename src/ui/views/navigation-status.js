import {findRoute} from '../../navigation.js';
import {esc,button,typeNames,currentNode} from '../view-helpers.js';
import { getOccupationInfo } from '../../campaign-pressure.js';
import { isDocked } from '../../location-access.js';
import { getStationProfile, getLootProfile } from '../../location-profiles.js';

export function travelButton(route) {
  const hops = route?.length ? route.length - 1 : 0;
  const label = hops > 1 ? '自动航行 · ' + hops + ' 跳' : hops ? '启程前往' : '无可用航路';
  return button('travel',label,'engine','primary',hops?'':'disabled');
}

export function routeActions(state,route) {
  const depart = !isDocked(state) && !state.encounter && route?.length > 1;
  return '<div class="modal-actions chart-dialog-actions">' +
    button('close-modal','返回星图','',depart?'subtle':'primary') +
    (depart ? travelButton(route) : '') + '</div>';
}

export function renderRouteDetails({state,ui}){
 const selected=state.map.nodes.find(n=>n.id===ui.node)||currentNode(state),route=findRoute(state.map,selected.id)||[];
 return `<div class="eyebrow">NAVIGATION / ROUTE</div><h2>航线详情</h2><p>${esc(selected.name)} · ${Math.max(0,route.length-1)} 跳</p><ol class="route-itinerary">${route.map((id,index)=>{
   const node=state.map.nodes.find(n=>n.id===id),intel=getOccupationInfo(state,node,state.sector,{steps:(state.npcs?.steps||0)+index});
   const profile=getStationProfile(node)||getLootProfile(node),risk=intel.occupied?'抵达时已沦陷 · 难度 10':intel.warning?`抵达后 ${intel.remainingSteps} 步失守`:'';
   return `<li class="route-step ${intel.occupied?'occupied':intel.warning?'warning':''}"><span>${esc(node?.name||id)}${risk?`<em>${risk}</em>`:''}</span><small>${esc(profile?.name||typeNames[node?.type]||'')}<br>${index===0?'当前位置':`第 ${index} 跳`}</small></li>`;
 }).join('')}</ol>${routeActions(state,route)}`;
}
export function renderTravelStatus({state,travel}){
 const name=state.map.nodes.find(n=>n.id===travel.destinationId)?.name||'';
 return `${travel.cancelRequested?'正在结束当前航段':`自动航行 · ${esc(name)}`}<small>${travel.completed} / ${travel.total} 跳 · ${travel.cancelRequested?'到站后停止':'任意键取消'}</small>`;
}
