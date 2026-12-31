import { icon, shipArt } from '../../art.js';
import { button, esc, fmt } from '../view-helpers.js';

const saveDate = new Intl.DateTimeFormat('zh-CN', {
  year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',
});

function timestamp(value) {
  if (!Number.isFinite(value) || value <= 0 || value > 8640000000000000) return '<span>时间未知</span>';
  const date = new Date(value);
  return `<time datetime="${date.toISOString()}">${saveDate.format(date)}</time>`;
}

const readable = slot => slot.status === 'loaded' && !!slot.state;
const writable = slot => slot.kind === 'manual' && readable(slot);

function summary(slot,active=false) {
  const state = readable(slot) ? slot.state : null;
  const kind = slot.kind === 'auto' ? '自动存档' : slot.kind === 'manual' ? '手动存档' : '旧存档';
  const mode = slot.ruleset === 'open' ? '<span class="slot-mode open">开放世界</span>'
    : slot.ruleset === 'invasion' ? '<span class="slot-mode invasion">逃亡模式</span>' : '';
  const map = state?.map;
  const location = map?.nodes?.find(n => n.id === map.currentId)?.name;
  const sector = map?.instanceId ? map.name || '临时星区' : `第 ${state?.sector} 星区`;
  const ship = state ? `${state.ship.name}号` : '';
  const name = slot.name?.trim();
  return `<div class="slot-preview" aria-hidden="true">${state ? shipArt(state.ship) : icon('save',28)}</div>
    <div class="slot-info">
      <div class="slot-meta">${mode}<span>${kind}</span>${slot.forked ? '<b>另存副本</b>' : ''}${active ? '<b>当前</b>' : ''}${timestamp(slot.savedAt)}</div>
      <h3>${esc(name || ship || '无法读取的存档')}</h3>
      ${state ? `<div class="slot-location">${name ? esc(ship)+' · ' : ''}第 ${esc(state.day)} 周 · ${esc(sector)} · ${esc(location || '位置未知')}${Number.isFinite(state.credits)?' · '+fmt(state.credits)+' 信用点':''}</div>`
        : '<div class="slot-error">存档已损坏或与当前版本不兼容</div>'}
    </div>`;
}

export function renderSaveStatus(status) {
  if(status==='unsaved')return `<strong>${icon('save',16)}进度未保存</strong>
    <span>自动保存失败。请先导出备份，再刷新或关闭页面。</span>
    ${button('retry-save','重试保存','','subtle')}${button('export','导出存档','','subtle')}`;
  if(status==='forked')return `<strong>${icon('save',16)}当前进度已另存</strong>
    <span>原存档已变动或在其他页面使用。可在「读取存档」中查看副本。</span>
    ${button('acknowledge-save','知道了','','subtle')}`;
  return '';
}

export function renderUnsavedConfirm(action) {
  return `<h2>当前进度还没有保存</h2>
    <p>${esc(action)}会丢失未保存的进度。可以先导出存档，或取消后重试保存。</p>
    <div class="modal-actions">
      ${button('close-modal','取消','','subtle')}${button('export','导出存档','','subtle')}
      ${button('discard-unsaved','放弃进度并'+esc(action),'','danger')}
    </div>`;
}

function row(slot,saving,active,unavailable) {
  const id = `data-slot="${esc(slot.id)}"`;
  const disabled = unavailable ? ' disabled' : '';
  let action = '';
  if (!saving) action = button('load-slot','读取','play','subtle',id + (readable(slot) ? disabled : ' disabled'));
  else if (writable(slot)) action = button('overwrite-slot','覆盖','save','subtle',id + disabled);
  return `<li class="save-slot"${active ? ' aria-current="true"' : ''}>
    ${summary(slot,active)}
    <div class="slot-actions">${action}${button('delete-slot','删除','','slot-delete',id + disabled)}</div>
  </li>`;
}

export function renderSaveSlots({slots=[],mode,activeId,unavailable=false}) {
  const saving = mode === 'save';
  const tools = saving ? '' : `${button('import','导入存档','upload','subtle')}
    <input id="save-import" type="file" accept="application/json,.json" hidden>`;
  const create = saving ? `<div class="slot-create">
    <input id="save-name" type="text" maxlength="28" placeholder="存档名称（选填）" aria-label="存档名称（选填）" autocomplete="off"${unavailable ? ' disabled' : ''}>
    ${button('create-slot','新建存档','plus','primary',unavailable ? 'disabled' : '')}
  </div>` : '';
  const list = slots.length ? `<ul class="save-slot-list" aria-label="本地存档">
    ${slots.map(slot => row(slot,saving,slot.id === activeId,unavailable)).join('')}
  </ul>` : unavailable ? '' : '<p class="slot-empty">暂无本地存档</p>';
  return `<header class="slot-header"><h2>${icon('save',21)}${saving ? '手动存档' : '读取存档'}</h2>${tools}</header>
    ${create}${unavailable ? '<p class="slot-error" role="alert">本地存储不可用</p>' : ''}${list}`;
}

export function renderSlotConfirm({slot,action,mode}) {
  const deleting = action === 'delete';
  const allowed = deleting || (action === 'overwrite' && mode === 'save' && writable(slot));
  return `<header class="slot-header"><h2>${deleting ? '删除这份存档？' : '覆盖这份存档？'}</h2></header>
    <div class="save-slot">${summary(slot)}</div>
    <p class="slot-warning">${deleting ? '删除后无法恢复。' : '当前进度将替换这份存档，原进度无法恢复。'}</p>
    <div class="modal-actions">${button('cancel-slot','取消','','subtle')}
      ${button('confirm-slot',deleting ? '确认删除' : '确认覆盖','',deleting ? 'danger' : 'primary',allowed ? '' : 'disabled')}
    </div>`;
}
