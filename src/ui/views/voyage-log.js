import { getCampaignRules, getSectorCount } from '../../campaign.js';
import { getCampaignPressureInfo } from '../../campaign-pressure.js';
import { getArrivalInfo } from '../../contacts.js';
import { enemyMarkerText } from './contact-intel.js';
import { renderMarketReport } from './market-report.js';
import { instanceSummary } from './instances.js';
import { getCurrentInstance, getInstances, hasFutureRefresh } from '../../instances.js';
import { FACTIONS, getFactionStanding, getFactionRelation } from '../../factions.js';
import { getIntelSource, getRumors, getScanRange, isKnownLocation, isLiveSource, isFogEnabled } from '../../intel.js';
import { resolveLocation } from '../../world-links.js';
import { chartDistances } from '../../routes.js';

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

export function renderVoyageLog(state,embedded=false) {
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
      ${embedded?'<strong>航行记录</strong>':'<h2>航行日志</h2>'}
      <span>${count} 条记录</span>
    </header>
    ${body ? `<div class="voyage-log-scroll" role="region" aria-label="航行记录" tabindex="0">${body}</div>` : '<p class="muted">暂无记录</p>'}`;
}

const card = (title,...lines) => `<article class="journal-card"><h3>${esc(title)}</h3>${lines.map(text=>`<p>${esc(text)}</p>`).join('')}</article>`;
const empty = label => `<p class="journal-empty">${label}</p>`;
const relationsText = {neutral:'中立',hostile:'敌对',friendly:'友好'};

function mainStory(state) {
  const pressure = getCampaignPressureInfo(state);
  if (pressure.completed) return card('主线已完成 · 静默中枢','归零者已被击败，AI 封锁已经解除。首次奖励已结算，可继续自由探索。');
  const report = pressure.enabled ? pressure.nextWaveIn === null ? '前线已推进到最后一批。' : '距下一批失守还有 ' + pressure.nextWaveIn + ' 周。' : '目前没有入侵推进。';
  if (getCampaignRules(state).objective !== 'core')
    return card('自由探索','暂无主线任务。' + report + '可在星港接取委托，或与商人、冒险者聊聊近况，听听航路传闻。');
  const last = getSectorCount(state);
  const direction = state.map.instanceId ? '先返回常驻星区。' : state.sector === last ? '前往静默中枢。' : '通过星门前往第 ' + last + ' 星区。';
  return card('主线 · 摧毁静默中枢',direction + '击败归零者，解除所有 AI 封锁。首次完成可获得快子光矛。任务无截止期限。') +
    card('前线情报', report + '击退封锁军可以延缓推进。');
}

function relations(state) {
  const known = new Set();
  if (getCampaignRules(state).objective==='core' || getCampaignPressureInfo(state).enabled) known.add('ai');
  for (const job of [...(state.contracts?.active ?? []),...(state.contracts?.history ?? [])]) known.add(job.factionId);
  for (const [id,score] of Object.entries(state.campaign.factions.standing)) if (score) known.add(id);
  const areas = new Map();
  const maps = Object.entries(state.sectorMaps);
  if (state.map.instanceId) maps.push([state.sector,state.map]);
  for (const [sector,map] of maps) {
    const distances = chartDistances(map,map.currentId);
    for (const node of map.nodes) {
      const source = getIntelSource(state,node,map,distances);
      const surveyed = isKnownLocation(state,node,map);
      if (surveyed && node.ownerId) known.add(node.ownerId);
      if (!isLiveSource(source)) continue;
      const {territory,occupation,troops} = getArrivalInfo(state,node,{sector:Number(sector)});
      const {controllerId} = territory;
      for (const troop of troops) if (troop.present) known.add(troop.factionId);
      if (!surveyed || !controllerId) continue;
      known.add(controllerId);
      if (!areas.has(controllerId)) areas.set(controllerId,[]);
      const restrictions = !occupation.servicesAvailable ? '封锁' : node.closedServices?.length ? '部分服务暂停' : '';
      areas.get(controllerId).push(node.name+(restrictions?'（'+restrictions+'）':''));
    }
  }
  return [...known].map(id=>{
    const faction = FACTIONS[id];
    const status = faction.permanentEnemy ? '永久敌对' :
      relationsText[getFactionRelation(state,id)]+' · 声望 '+getFactionStanding(state,id);
    const places = areas.get(id) ?? [];
    return `<article class="journal-card"><h3 style="color:${faction.color}">${faction.name} · ${status}</h3>
      <p>${isFogEnabled(state)?'视野内已探明的控制地点':'已知控制地点'} ${places.length} 处${places.length?' · '+esc(places.join('、')):''}</p></article>`;
  }).join('') || empty('尚未发现阵营');
}

function intelligence(state) {
  const rumors = getRumors(state).map(r=>card('第 '+r.day+' 周听闻 · 第 '+r.expiresDay+' 周失效',r.message));
  const distances = chartDistances(state.map,state.map.currentId);
  const scans = [], danger = [], targets = [];
  for (const node of state.map.nodes) {
    const hops = distances.get(node.id);
    const marked=enemyMarkerText(state,node);
    if (marked) targets.push(node.name+'　'+marked);
    const source = getIntelSource(state,node,state.map,distances);
    if (!isLiveSource(source)) continue;
    if (source==='scan') {
      const units = getArrivalInfo(state,node).troops.filter(t=>t.present).map(t=>
        FACTIONS[t.factionId].name+' · '+t.name+'（'+relationsText[t.relation]+'）');
      if (units.length || hops) scans.push(node.name+(units.length?'　'+units.join('、'):''));
    }
    if (!hops) continue;
    const forecast = getArrivalInfo(state,node,{day:state.day+hops});
    if (forecast.threat || (forecast.occupation.warning && isKnownLocation(state,node))) {
      const info = forecast.threat;
      const warning = (forecast.turningHostile?'委托超时后转为敌对 · ':'')+(forecast.recovering?'巡逻将恢复 · ':'');
      const risk = info ? warning + FACTIONS[info.factionId].name + ' · ' + info.difficulty + ' 级拦截' : '失守预警';
      danger.push(card(node.name+' · 距离 '+hops+' 周',risk));
    }
  }
  return (rumors.join('') || empty('暂无传闻')) +
    (targets.length?card('标记敌军',...targets):'') +
    (isFogEnabled(state)?card('扫描范围 · '+getScanRange(state)+' 跳',...(scans.length ? scans : ['暂无新增扫描信号。'])):'') +
    `<div class="journal-line"><strong>${isFogEnabled(state)?'视野内 · ':''}按最短航线预计的抵达风险</strong></div>${danger.join('') || empty('尚未发现明确威胁，未知地点仍有风险') }`;
}

function temporaryCharts(state) {
  const entries = getInstances(state);
  const current = getCurrentInstance(state);
  if (current?.closed) entries.unshift(current);
  return entries.map(record=>{
    const entry = resolveLocation(state,record.entry);
    if (!entry || !isKnownLocation(state,entry.node,entry.map) && current?.id!==record.id) return '';
    const job = state.contracts?.active.find(job=>job.id===record.contractId);
    const info = ['入口 · 第 '+entry.sector+' 星区 '+entry.node.name,
      record.closed ? '入口已关闭，请撤离' : record.reentrant ? '可重返' : '离开即关闭',
      record.clock==='local' ? '主世界暂停计时' : '与主世界同步',
      hasFutureRefresh(record) && (record.refreshDay<=state.day ? '撤离后刷新' : '第 '+record.refreshDay+' 周刷新'),
      record.expiresDay && !record.closed && '第 '+record.expiresDay+' 周关闭',
      job && '任务 · '+job.title];
    return card((current?.id===record.id?'当前 · ':'')+record.name,instanceSummary(record),info.filter(Boolean).join(' · '));
  }).join('') || empty('尚未发现可用的临时星区入口');
}

export function renderJournalContent(state,section,ui) {
  if (section==='market') return renderMarketReport(state,ui);
  if (section==='story') return mainStory(state);
  if (section==='factions') return relations(state);
  if (section==='rumors') return intelligence(state);
  if (section==='instances') return temporaryCharts(state);
  return renderVoyageLog(state,true);
}
