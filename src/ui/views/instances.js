import { getCurrentInstance, getInstances, hasFutureRefresh } from '../../instances.js';
import { resolveLocation } from '../../world-links.js';
import { isKnownLocation } from '../../intel.js';
import { riftIcon } from './chart-signals.js';
import { esc, button } from '../view-helpers.js';

export function entrancesAt(state,node) {
  if (state.map.instanceId || !isKnownLocation(state,node)) return [];
  return getInstances(state).filter(r=>r.entry.mapId===state.map.mapId && r.entry.nodeId===node.id);
}

export function renderRiftEntry() {
  return button('instance-prompt',riftIcon+'临时航路','','rift-trigger rift-enter','aria-haspopup="dialog"');
}

export function instanceSummary(record) {
  return [record.map.theme,record.map.nodes.length+' 个地点',record.difficulty && '委托难度 '+record.difficulty]
    .filter(Boolean).join(' · ');
}

export function renderEntrances(state,node,{canEnter=false}={}) {
  return entrancesAt(state,node).map(r=>{
    const access=r.reentrant?'可重返':'仅可进入一次';
    const clock=r.clock==='local'?'主世界暂停':'同步计时';
    const end=r.expiresDay===null?'':` · 第 ${r.expiresDay} 周关闭`;
    const refresh=hasFutureRefresh(r)?` · ${r.refreshDay-state.day} 周后刷新`:'';
    const action=canEnter?button('enter-instance','进入'+esc(r.name),'arrow','primary',`data-instance="${esc(r.id)}"`):'';
    return `<div class="rift-summary">${canEnter?'':`<strong>${esc(r.name)}</strong>`}
      <span>${esc(instanceSummary(r))}</span><span>${access} · ${clock}${end}${refresh}</span>${action}</div>`;
  }).join('');
}

export function renderInstancePrompt(state,node) {
  const active=getCurrentInstance(state);
  if(active) {
    const target=resolveLocation(state,active.returnTo)?.node;
    const final=active.closed||!active.reentrant;
    const returnHint=final?'本次撤离后入口消失。':active.refreshDay!==null&&active.refreshDay<=state.day
      ?'已到刷新期，离开后这里的驻军与调查点将重置。':'本次探索进度保留，入口有效期内可重返。';
    return `<div class="eyebrow">RETURN BEACON</div><h2>撤离${esc(active.name)}？</h2>
      <p>将返回${esc(target?.name??'常驻星区')}，已获得的战利品全部保留。${returnHint}</p>
      <div class="modal-actions">${button('exit-instance','确认撤离','exit','primary')}${button('close-modal','留在此处','','subtle')}</div>`;
  }
  return `<div class="eyebrow">TRANSIENT SECTOR</div><h2>${esc(node.name)} · 临时航路</h2>
    <div class="rift-choices">${renderEntrances(state,node,{canEnter:true})}
    ${button('close-modal','取消','','subtle')}</div>`;
}
