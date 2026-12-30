import { CATALOG } from '../../catalog.js';
import { getActiveContract, getContractBoard } from '../../contracts.js';
import { getOccupationInfo, isLocationServiceAvailable } from '../../campaign-pressure.js';
import { findRoute } from '../../routes.js';
import { isDocked } from '../../location-access.js';
import { icon, moduleArt, npcPortrait } from '../../art.js';
import { button, currentNode, esc, fmt, typeNames } from '../view-helpers.js';

const labels = { freight:'货物运输', escort:'人员护送', purchase:'高价急购' };
const glyphs = { freight:'cargo', escort:'shield', purchase:'trade' };
const requests = {
  ore_iron_nickel: '铸造厂要赶制一批船肋，铁镍矿库存告急。',
  ore_titanium: '船坞正在更换龙骨，缺一批高纯度矿料。',
  rare_earth: '晶体提纯线即将开工，缺少稀土精矿。',
  platinum_ingot: '催化网急需重铸，原料仓已无铂族金属锭。',
  precision_bearing: '循环泵磨损，维修组正在找备用轴承。',
  superconducting_coil: '磁悬浮船台停机检修，急需一套替换线圈。',
  superconducting_magnet: '约束场不稳定，反应堆需要更换磁体。',
  nano_assembler: '微型传感器缺货，产线急需一台纳米组装机。',
  heavy_water: '同位素工厂刚刚复工，需要补充重水。',
  deuterium: '点火试验临近，实验室的氘纯度不足。',
  photonic_memory: '巡航数据即将回传，档案库需要扩容。',
  nav_chip: '外围信标偏离轨道，维修艇需要新的导航芯片。',
  helium3: '备用堆即将点火，低温储罐还缺一批氦三。',
  antimatter_catalyst: '实验舱已完成隔离，正在等最后一批催化剂。',
  neural_processor: '自动分拣系统等待升级，缺少神经网络处理器。',
  quantum_processor: '港口计算阵列损毁，需要替换运算核心。',
};

function subject(job) {
  return job.kind === 'escort' ? '勘测员 · ' + job.passenger : CATALOG[job.type].name;
}

function artwork(job) {
  if (job.kind === 'escort') return npcPortrait({ id:'surveyor-' + job.passenger, name:job.passenger, portrait:'scout', accent:'#a4bfcf' });
  return moduleArt(job.type);
}

function nextAction(job) {
  if (job.canDeliver) return '交付委托';
  if (job.canSurvey) return '开始勘测';
  if (job.sourcing) return '采购' + subject(job);
  if (job.surveying) return '前往勘测点';
  if (job.kind === 'escort') return '护送' + job.passenger + '前往交付港';
  return '送达' + subject(job);
}

/** The board, chart and journal must agree on what can be done at this stop. */
function localCommand(job, style='primary') {
  const ref = `data-contract="${esc(job.id)}"`;
  if (job.canSurvey) return button('survey-site','开始勘测','tasks',style,ref);
  if (job.canDeliver) return button('deliver-contract','交付委托','check',style,ref);
  if (job.sourcing && job.present) return button('dispatch-market','前往商店街','trade',style);
  return '';
}

export function renderContractShortcut(state, job) {
  if (!job || job.sector !== state.sector || state.pendingLoot?.length || !isLocationServiceAvailable(state)) return '';
  if (job.surveying && job.destination.id === state.map.currentId) {
    return button('track-contract','先去勘测','target','primary');
  }
  return localCommand(job);
}

export function renderDockDispatch(state) {
  const active = getActiveContract(state);
  if (active?.canDeliver) return localCommand(active,'port-dispatch ready');
  if (active) return renderContractTracker(active, state);
  if (currentNode(state).type !== 'station') return '';
  const { offers } = getContractBoard(state);
  return `<button class="port-dispatch" data-action="contracts">${icon('catalog',16)}港口委托<span>${offers.length}</span>${icon('chevron',12)}</button>`;
}

export function renderContractTracker(job, state) {
  const ready = job.canDeliver || job.canSurvey;
  const location = (job.sector !== state.sector ? '第 ' + job.sector + ' 星区 · ' : '') + job.target.name;
  return `<button class="contract-tracker${ready?' ready':''}" data-action="task-journal">
    ${icon(ready?'check':glyphs[job.kind],16)}<span>委托</span>
    <strong>${esc(nextAction(job))}</strong><span class="contract-place">${esc(location)}</span>${icon('chevron',14)}
  </button>`;
}

function routeText(job) {
  if (job.kind === 'freight') return '运至 ' + job.destination.name;
  if (job.kind === 'purchase') return '货源 ' + job.source.name + ' · 购入 ' + fmt(job.sourcePrice) + ' · 交付本港';
  return job.site.name + ' 勘测 → ' + job.destination.name + ' 交付';
}

function renderOffer(job) {
  const terms = job.kind === 'freight' ? '港口提供封存货物，占货仓 ' + CATALOG[job.type].shape.length + ' 格。' :
    job.kind === 'purchase' ? requests[job.type] : '在' + typeNames[job.site.type] + '采集数据，再将人员送抵目的港。';
  const route = job.kind === 'purchase' && job.stocked ? '货仓已有 · 可直接交付' :
    (job.kind === 'purchase' ? '往返 ' : '') + job.hops + ' 周 · 基础难度 ' + job.difficulty;
  return `<article class="dispatch-order ${job.kind}">
    <div class="dispatch-art">${artwork(job)}</div>
    <div class="dispatch-info">
      <div class="dispatch-kind">${icon(glyphs[job.kind],14)}${labels[job.kind]}<small>${route}</small></div>
      <h3>${esc(subject(job))}${job.type?' × 1':''}</h3>
      <strong>${esc(routeText(job))}</strong>
      <p>${esc(terms)}</p>
    </div>
    <div class="dispatch-quote"><div><small>${job.kind==='purchase'?'收购总价':'报酬'}</small><b>${icon('credits',16)}${fmt(job.credits)}</b></div>
      ${job.full?button('dispatch-bay','整理货仓','cargo','subtle'):button('accept-contract',job.kind==='freight'?'装船接单':'接受委托','','primary',`data-contract="${job.id}"`)}
      ${job.full?'<small class="dispatch-full">空间不足</small>':''}
    </div>
  </article>`;
}

function renderActive(state, job, readOnly) {
  const local = job.sector === state.sector;
  const steps = job.kind === 'freight' ? ['领取封存货物','目的港签收'] :
    job.kind === 'escort' ? ['专员登舰','现场勘测','目的港交付'] : ['接单','备齐货物','委托港交付'];
  const current = job.surveying || job.sourcing ? 1 : steps.length - 1;
  const ref = `data-contract="${job.id}"`;
  const route = local && !job.present ? findRoute(state.map, job.target.id) : null;
  const distance = job.present ? '已抵达' : route ? '还有 ' + (route.length - 1) + ' 周' : '第 ' + job.sector + ' 星区';
  const duty = job.canDeliver ? (job.kind==='escort' ? '勘测完成，人员与数据均已送达。' : '货物已备齐，可以交付。') :
    job.sourcing ? '带回一件' + subject(job) + '。产地售价 ' + fmt(job.sourcePrice) + ' 信用点，也可以自行收集。' :
    job.canSurvey ? '已抵达勘测点。点击「开始勘测」采集数据。' :
    job.surveying ? '先到' + job.site.name + '完成委托勘测，再送往' + job.destination.name + '。' :
    job.kind === 'escort' ? '勘测完成，护送' + job.passenger + '和数据前往' + job.destination.name + '交付。' :
    job.kind === 'freight' ? '封存货物已装船，送至' + job.destination.name + '签收。' : '货物已备齐，返回委托港交付一件。';
  const blocked = job.present && !getOccupationInfo(state,job.target).servicesAvailable;
  const locate = isDocked(state) ? '标记出港目标' : local ? '在星图定位' : '定位返程星门';
  const action = blocked ? '<span class="dispatch-full">当地服务已封锁</span>' :
    localCommand(job) || button('track-contract',locate,'target','primary');
  return `<article class="dispatch-active ${job.kind}">
    <div class="dispatch-overview"><div class="dispatch-art">${artwork(job)}</div>
      <div><small>${labels[job.kind]} · ${esc(job.origin.name)}</small><h3>${esc(subject(job))}</h3></div>
      <b>${icon('credits',16)}${fmt(job.credits)}</b>
    </div>
    <ol class="dispatch-steps">${steps.map((step,i)=>`<li class="${i===current?'now':i<current?'done':''}"${i===current?' aria-current="step"':''}>${i<current?icon('check',13):''}${step}</li>`).join('')}</ol>
    <p>${esc(duty)}</p>
    <div class="dispatch-target current-target"><span>${job.sourcing?'建议货源':job.surveying?'勘测点':'交付地点'}</span><strong>${esc(job.target.name)}</strong><b>${distance}</b></div>
    ${job.surveying||job.sourcing?`<div class="dispatch-target"><span>交付地点</span><strong>${esc(job.destination.name)}</strong></div>`:''}
    <div class="dispatch-actions">${readOnly ? `<small>${esc(readOnly)}</small>` : button('cancel-contract','放弃委托','','text-button',ref) + action}</div>
  </article>`;
}

const sections = [
  {id:'contracts',title:'委托',glyph:'tasks',empty:'暂无进行中的委托'},
  {id:'story',title:'主线',glyph:'target',empty:'暂无主线任务'},
  {id:'rumors',title:'传闻',glyph:'scan',empty:'暂无传闻'},
];

export function renderTaskJournal(state, sectionId, {pendingTrade=false}={}) {
  const job = getActiveContract(state);
  const section = sections.find(entry=>entry.id===sectionId) || sections[0];
  const readOnly = pendingTrade ? '请先确认交易或清空交换区。' :
    state.encounter ? '请先处理当前遭遇。' : state.pendingLoot?.length ? '请先整理战利品。' : '';
  const tabs = sections.map(tab => `<button type="button" data-action="task-journal" data-section="${tab.id}" aria-pressed="${section===tab}">
    ${icon(tab.glyph,16)}${tab.title}${tab.id==='contracts'?'<b>'+(job?1:0)+'</b>':''}</button>`).join('');
  const contracts = section.id === 'contracts';
  const board = contracts && !job && !readOnly && currentNode(state).type==='station' && isLocationServiceAvailable(state);
  const content = contracts && job ? renderActive(state,job,readOnly) :
    `<div class="journal-empty">${icon(section.glyph,32)}<span>${section.empty}</span>
      ${board ? button('contracts','查看港口委托','catalog','subtle') : ''}</div>`;
  return `<h2>任务追踪</h2><div class="journal-tabs" role="group" aria-label="任务分类">${tabs}</div>${content}`;
}

export function renderContractBoard(state) {
  if (state.contracts?.active) return renderTaskJournal(state);
  const { offers, refreshIn } = getContractBoard(state);
  return `<h2>港口委托</h2><div class="dispatch-subhead"><strong>${esc(currentNode(state).name)}</strong><span>${refreshIn} 周后换单 · 可接 1 单</span></div>
    <div class="dispatch-list">${offers.map(renderOffer).join('')||'<p>本批委托已领完，可到其他空港查看。</p>'}</div>`;
}

export function renderCancellation(job) {
  const consequence = job.kind === 'freight' ? '港务处会收回封存货物。' : job.kind === 'purchase' ? '已购入的货物归你所有。' : '勘测队将另行安排接驳。';
  return `<h2>放弃${labels[job.kind]}？</h2><p>${esc(subject(job))} · ${esc(job.destination.name)}</p>
    <p>${consequence}这份委托无法重复领取。</p>
    <div class="modal-actions">${button('contracts','保留委托','','subtle')}${button('confirm-cancel-contract','确认放弃','','danger',`data-contract="${job.id}"`)}</div>`;
}
