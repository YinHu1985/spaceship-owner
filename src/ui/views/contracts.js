import { CATALOG } from '../../catalog.js';
import { getActiveContract, getContractBoard } from '../../contracts.js';
import { getOccupationInfo } from '../../campaign-pressure.js';
import { icon, moduleArt, npcPortrait } from '../../art.js';
import { button, currentNode, esc, fmt, typeNames } from '../view-helpers.js';

const labels = { freight:'货物运输', escort:'人员护送', purchase:'高价急购' };
const glyphs = { freight:'cargo', escort:'shield', purchase:'trade' };
const requests = {
  ore_titanium: '船坞正在更换龙骨，缺一批高纯度矿料。',
  superconducting_coil: '磁悬浮船台停机检修，急需一套替换线圈。',
  nav_chip: '外围信标偏离轨道，维修艇需要新的导航芯片。',
  helium3: '备用堆即将点火，低温燃料罐还缺一批氦三。',
  antimatter_catalyst: '实验舱已完成隔离，正在等最后一批催化剂。',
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
  if (job.surveying) return '护送勘测员';
  return '送达' + subject(job);
}

export function renderDockDispatch(state) {
  const active = getActiveContract(state);
  if (active) return renderContractTracker(active, state);
  if (currentNode(state).type !== 'station') return '';
  const { offers } = getContractBoard(state);
  return `<button class="port-dispatch" data-action="contracts">${icon('catalog',16)}港口委托<span>${offers.length}</span>${icon('chevron',12)}</button>`;
}

export function renderContractTracker(job, state) {
  const ready = job.canDeliver || job.canSurvey;
  const location = (job.sector !== state.sector ? '第 ' + job.sector + ' 星区 · ' : '') + job.target.name;
  return `<button class="contract-tracker${ready?' ready':''}" data-action="contracts">
    ${icon(ready?'check':glyphs[job.kind],16)}<span>委托</span>
    <strong>${esc(nextAction(job))}</strong><span class="contract-place">${esc(location)}</span>${icon('chevron',14)}
  </button>`;
}

function routeText(job) {
  if (job.kind === 'freight') return '运至 ' + job.destination.name;
  if (job.kind === 'purchase') return '货源 ' + job.source.name + ' · 交付本港';
  return job.site.name + ' 勘测 → ' + job.destination.name;
}

function renderOffer(job) {
  const terms = job.kind === 'freight' ? '港口提供封存货物，占货仓 ' + CATALOG[job.type].shape.length + ' 格。' :
    job.kind === 'purchase' ? requests[job.type] : '在' + typeNames[job.site.type] + '采集数据，再将人员送抵目的港。';
  const route = job.kind === 'purchase' && job.stocked ? '货仓已有 · 可直接交付' :
    (job.kind === 'purchase' ? '往返 ' : '') + job.hops + ' 跳 · 基础难度 ' + job.difficulty;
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

function renderActive(state, job) {
  const local = job.sector === state.sector;
  const steps = job.kind === 'freight' ? ['领取封存货物','目的港签收'] :
    job.kind === 'escort' ? ['专员登舰','现场勘测','送达空港'] : ['接单','备齐货物','本港交付'];
  const current = job.surveying || job.sourcing ? 1 : steps.length - 1;
  const ref = `data-contract="${job.id}"`;
  const atSupplier = job.sourcing && job.present;
  const duty = job.sourcing ? '带回一件' + subject(job) + '。产地售价 ' + fmt(job.sourcePrice) + ' 信用点，也可以自行收集。' :
    job.surveying ? job.passenger + '已登舰。到达勘测点后，在委托面板开始勘测。' :
    job.kind === 'escort' ? '勘测完成，护送' + job.passenger + '和采集到的数据返港。' :
    job.kind === 'freight' ? '封存货物已装船，抵达后在委托面板办理签收。' : '货物已备齐，返回委托港交付一件。';
  const blocked = job.present && !getOccupationInfo(state,job.target).servicesAvailable;
  const action = job.canDeliver ? button('deliver-contract','交付委托','check','primary',ref) :
    job.canSurvey ? button('survey-site','开始勘测','scan','primary',ref) :
    blocked ? '<span class="dispatch-full">当地服务已封锁</span>' :
    atSupplier ? button('dispatch-market','查看当地商店','trade','primary') :
    button('track-contract',local?'在星图定位':'定位返程星门','target','primary');
  return `<article class="dispatch-active ${job.kind}">
    <div class="dispatch-overview"><div class="dispatch-art">${artwork(job)}</div>
      <div><small>${labels[job.kind]} · ${esc(job.origin.name)}</small><h3>${esc(subject(job))}</h3></div>
      <b>${icon('credits',16)}${fmt(job.credits)}</b>
    </div>
    <ol class="dispatch-steps">${steps.map((step,i)=>`<li class="${i===current?'now':i<current?'done':''}">${i<current?icon('check',13):''}${step}</li>`).join('')}</ol>
    <p>${esc(duty)}</p>
    <div class="dispatch-target"><span>${job.sourcing?'建议货源':job.surveying?'勘测点':'交付地点'}</span><strong>${local?'':'第 '+job.sector+' 星区 · '}${esc(job.target.name)}</strong></div>
    ${job.surveying||job.sourcing?`<div class="dispatch-target"><span>交付地点</span><strong>${esc(job.destination.name)}</strong></div>`:''}
    <div class="dispatch-actions">${button('cancel-contract','放弃委托','','text-button',ref)}${action}</div>
  </article>`;
}

export function renderContractBoard(state) {
  const job = getActiveContract(state);
  if (job) return `<h2>当前委托</h2>${renderActive(state,job)}`;
  const { offers, refreshIn } = getContractBoard(state);
  return `<h2>港口委托</h2><div class="dispatch-subhead"><strong>${esc(currentNode(state).name)}</strong><span>${refreshIn} 步后换单 · 可接 1 单</span></div>
    <div class="dispatch-list">${offers.map(renderOffer).join('')||'<p>本批委托已领完，可到其他空港查看。</p>'}</div>`;
}

export function renderCancellation(job) {
  const consequence = job.kind === 'freight' ? '港务处会收回封存货物。' : job.kind === 'purchase' ? '已购入的货物归你所有。' : '勘测队将另行安排接驳。';
  return `<h2>放弃${labels[job.kind]}？</h2><p>${esc(subject(job))} · ${esc(job.destination.name)}</p>
    <p>${consequence}这份委托无法重复领取。</p>
    <div class="modal-actions">${button('contracts','保留委托','','subtle')}${button('confirm-cancel-contract','确认放弃','','danger',`data-contract="${job.id}"`)}</div>`;
}
