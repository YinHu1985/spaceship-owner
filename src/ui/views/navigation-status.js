import {findRoute} from '../../navigation.js';
import {esc,button,typeNames,currentNode} from '../view-helpers.js';

export function renderRouteDetails({state,ui}){
 const selected=state.map.nodes.find(n=>n.id===ui.node)||currentNode(state),route=findRoute(state.map,selected.id)||[];
 return `<div class="eyebrow">NAVIGATION / ROUTE</div><h2>航线详情</h2><p>${esc(selected.name)} · ${Math.max(0,route.length-1)} 跳</p><ol class="route-itinerary">${route.map(id=>{const node=state.map.nodes.find(n=>n.id===id);return `<li><span>${esc(node?.name||id)}</span><small>${esc(typeNames[node?.type]||'')}</small></li>`;}).join('')}</ol><div class="modal-actions">${button('close-modal','返回星图','','primary')}</div>`;
}
export function renderTravelStatus({state,travel}){
 const name=state.map.nodes.find(n=>n.id===travel.destinationId)?.name||'';
 return `${travel.cancelRequested?'正在结束当前航段':`自动航行 · ${esc(name)}`}<small>${travel.completed} / ${travel.total} 跳 · ${travel.cancelRequested?'到站后停止':'任意键取消'}</small>`;
}
