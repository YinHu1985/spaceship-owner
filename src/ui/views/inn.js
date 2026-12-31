import { icon } from '../../art.js';
import { canAwakenInvasion, getInnPreview, MAX_REST_WEEKS } from '../../inn.js';
import { button, currentNode, esc } from '../view-helpers.js';

const header = (state,title) => `<div class="eyebrow">${esc(currentNode(state).name)} · 第 ${state.day} 周</div><h2>${title}</h2>`;

export function renderRestReport({warnings}) {
  return warnings.length
    ? `<ul class="inn-warnings">${warnings.map(text=>`<li>${esc(text)}</li>`).join('')}</ul>`
    : `<div class="rest-clear">${icon('check',18)}休息期间暂无已知风险</div>`;
}

export function renderInn(state) {
  const preview=getInnPreview(state,1);
  if(!preview.ok)return `<h2>无法休息</h2><p>${esc(preview.message)}</p>`;
  return `<h2>${icon('rest',23)}星港休息</h2>
    <div class="rest-site">${esc(currentNode(state).name)} · 免费</div>
    <div class="rest-schedule">
      <div class="rest-date">当前<strong>第 ${state.day} 周</strong></div>
      <span class="rest-route" aria-hidden="true"></span>
      <div class="rest-date">预计醒来<strong id="rest-wake">第 ${preview.toDay} 周</strong></div>
    </div>
    <div class="rest-duration">
      <label for="rest-weeks">休息时长</label>
      <output for="rest-weeks">${preview.duration} 周</output>
    </div>
    <input type="range" id="rest-weeks" min="1" max="${MAX_REST_WEEKS}" step="1" value="1"
      aria-valuetext="1 周" aria-describedby="rest-wake rest-report">
    <div class="rest-marks" aria-hidden="true">${Array.from({length:MAX_REST_WEEKS},(_,i)=>`<span>${i+1}</span>`).join('')}</div>
    <div id="rest-report" aria-live="polite">${renderRestReport(preview)}</div>
    ${canAwakenInvasion(state)?button('inn-signal','辨认信号','scan','subtle'):''}
    <div class="modal-actions">${button('close-modal','取消','','subtle')}${button('inn-confirm-wait','确认休息 1 周','',preview.warnings.length?'danger':'primary')}</div>`;
}

export function renderWakeSignal(state) {
  if(!canAwakenInvasion(state))return '';
  return `${header(state,'接通旧航路信号？')}
    <p>这是沉睡的航路管理 AI 发出的自检请求。应答会唤醒它，${state.campaign.config.pressure.graceSteps} 周后第一批星系将失守。</p>
    <p class="inn-warnings">此操作不可撤销。封锁会扩散到所有星区，开放世界没有终战可以解除封锁。忽略信号就能继续自由探索。</p>
    <div class="modal-actions">${button('inn','返回休息','back','subtle')}${button('inn-confirm-signal','唤醒 AI','','danger')}</div>`;
}
