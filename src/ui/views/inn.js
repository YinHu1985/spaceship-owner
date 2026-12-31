import { canAwakenInvasion, getInnPreview } from '../../inn.js';
import { getRumors, getScanRange, isFogEnabled, isKnownLocation, RUMOR_WEEKS } from '../../intel.js';
import { button, currentNode, esc } from '../view-helpers.js';

const back = () => button('inn','返回旅店','back','subtle');
const header = (state,title) => `<div class="eyebrow">${esc(currentNode(state).name)} · 第 ${state.day} 周</div><h2>${title}</h2>`;

export function renderInn(state) {
  const news=getRumors(state).find(r=>r.day===state.day);
  const complete=state.map.nodes.every(node=>isKnownLocation(state,node));
  const line=news?`<p>${esc(news.message)}</p><small>已记入航行日志 · 第 ${news.expiresDay} 周失效 · 到访后可查地点详情</small>`:
    complete?'<p>本星区的星系资料已齐全，领航员没有新的坐标可分享。</p>':
    `<p>值班的领航员正摊开一张旧航图，愿意与你分享一处远方的坐标。</p>
     ${button('inn-news','打听消息','scan','subtle')}<small>每周一次 · 线索保留 ${RUMOR_WEEKS} 周 · 到访后可查地点详情</small>`;
  return `${header(state,'星港旅店')}
    <section class="inn-section"><h3>领航员的桌边</h3>${line}</section>
    <section class="inn-section"><h3>船员休息间</h3>
      <p>住宿费由港务处承担。</p>
      <div class="inn-duration">${[1,3,6,12].map(n=>button('inn-wait',n+' 周','','subtle',`data-weeks="${n}"`)).join('')}</div>
    </section>
    ${canAwakenInvasion(state)?`<section class="inn-section inn-signal"><h3>来自旧航路的呼叫</h3>
      <p>墙角的接收机反复播放一段无人应答的求援信号。</p>${button('inn-signal','辨认信号','scan','subtle')}</section>`:''}
    ${isFogEnabled(state)?`<p class="muted">当前扫描范围 ${getScanRange(state)} 跳</p>`:''}
    <div class="modal-actions">${button('close-modal','返回星港','home','primary')}</div>`;
}

export function renderInnWait(state,weeks) {
  const preview=getInnPreview(state,weeks);
  if(!preview.ok)return `<p>${esc(preview.message)}</p><div class="modal-actions">${back()}</div>`;
  const {duration,toDay,warnings}=preview;
  return `${header(state,'确认休息')}
    <p>休息 ${duration} 周，第 ${toDay} 周醒来。</p>
    ${warnings.length?`<ul class="inn-warnings">${warnings.map(text=>`<li>${esc(text)}</li>`).join('')}</ul>`:''}
    <div class="modal-actions">${back()}${button('inn-confirm-wait',`休息 ${duration} 周`,'',warnings.length?'danger':'primary')}</div>`;
}

export function renderWakeSignal(state) {
  if(!canAwakenInvasion(state))return '';
  return `${header(state,'接通旧航路信号？')}
    <p>这是沉睡的航路管理 AI 发出的自检请求。应答会唤醒它，${state.campaign.config.pressure.graceSteps} 周后第一批星系将失守。</p>
    <p class="inn-warnings">此操作不可撤销。封锁会扩散到所有星区，开放世界没有终战可以解除封锁。忽略信号就能继续自由探索。</p>
    <div class="modal-actions">${back()}${button('inn-confirm-signal','唤醒 AI','','danger')}</div>`;
}
