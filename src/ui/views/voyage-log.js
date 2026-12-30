import { esc } from '../view-helpers.js';

// Hide retired travel notices and legacy roll scores without rewriting old saves.
function visibleLogEntry(entry) {
  return String(typeof entry === 'string' ? entry : entry?.message ?? entry?.text ?? '')
    .replace('应急帆航耗费了额外一天。', '')
    .replace(/(入侵额外暂停 \d+) 步/g, '$1 周')
    .replace(/(区域仍在恢复，约 \d+) 天后/g, '$1 周后')
    .replace('港口已补满燃料，可以交易和整备。', '港口开放，可以交易和整备。')
    .replace(/与 \d+ 格燃料。/, '。')
    .replace(/消耗 \d+ 合金[，。]/g, '')
    .replace(/(\d+) 合金/g, '$1 运行日志')
    .replace(/( · 重铸[^。]+) \d\.\d{2} → \d\.\d{2}。$/, '$1。')
    .replace('已超限至 1.20，无法再次改造。', '已超限，无法再次改造。')
    .replace('，燃料已补满。', '。')
    .trim();
}

export function renderVoyageLog(state) {
  const groups = [];
  let count = 0;
  for (const entry of (state.log ?? []).slice(0, 30)) {
    const message = visibleLogEntry(entry);
    if (!message) continue;
    const day = Number.isFinite(entry.day) ? entry.day : null;
    if (groups.at(-1)?.day !== day) groups.push({ day, messages: [] });
    groups.at(-1).messages.push(message);
    count++;
  }

  const body = groups.map(({day, messages}) => `
    <section class="voyage-log-day">
      <h3>${day === null ? '日期不详' : `航行第 ${day} 周`}</h3>
      <ol>${messages.map(message => `<li>${esc(message)}</li>`).join('')}</ol>
    </section>`).join('');
  return `
    <header class="voyage-log-heading">
      <div class="eyebrow">VOYAGE LOG</div>
      <h2>航行日志</h2>
      <span>${count} 条记录</span>
    </header>
    ${body ? `<div class="voyage-log-scroll" role="region" aria-label="航行记录" tabindex="0">${body}</div>` : '<p class="muted">暂无记录</p>'}`;
}
