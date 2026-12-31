import { CATALOG } from '../../catalog.js';
import { getActiveContract, getActiveContracts, getContractBoard, getGateBounty } from '../../contracts.js';
import { getReputation, REPUTATION_RULES } from '../../reputation.js';
import { isLocationServiceAvailable } from '../../campaign-pressure.js';
import { findRoute } from '../../routes.js';
import { resolveLocation, sectorMapId, gateToward } from '../../world-links.js';
import { isKnownLocation } from '../../intel.js';
import { FACTIONS } from '../../factions.js';
import { renderJournalContent } from './voyage-log.js';
import { gateLocatorLabel } from '../chart-mode.js';
import { isDocked } from '../../location-access.js';
import { icon, moduleArt, npcPortrait } from '../../art.js';
import { button, currentNode, esc, fmt, typeNames } from '../view-helpers.js';

const labels = { freight:'货物运输', escort:'人员护送', purchase:'高价急购', mission:'基地勘探', liaison:'星区联络', hunt:'巢穴清剿', bounty:'星门悬赏' };
const glyphs = { freight:'cargo', escort:'shield', purchase:'trade', mission:'scan', liaison:'map', hunt:'target', bounty:'target' };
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
  if (!job.type) return job.kind === 'escort' ? '勘测员 · ' + job.passenger : job.title;
  return CATALOG[job.type].name;
}

function artwork(job) {
  if (job.kind === 'escort') return npcPortrait({ id:'surveyor-' + job.passenger, name:job.passenger, portrait:'scout', accent:'#a4bfcf' });
  return job.type ? moduleArt(job.type) : icon(glyphs[job.kind],36);
}

function sourcePrice(state,job) {
  const mapId = sectorMapId(job.originSector ?? job.sector);
  const source = resolveLocation(state,{mapId,nodeId:job.source.id});
  return source && isKnownLocation(state,source.node,source.map) ? fmt(job.sourcePrice) : null;
}

// Gate routes are public. The current chart supplies the next hop even if
// the ship has never visited the gate or scanned its local traffic.
export function contractRouteTarget(state,job) {
  if (job.targetMapId === state.map.mapId) return job.target;
  if (state.map.instanceId) return null;
  return gateToward(state,job.sector);
}

function nextAction(job) {
  if (job.kind === 'bounty') return job.canDeliver ? '领取赏金' : job.hunting ? '剿灭' + job.targetName : '返回星门领赏';
  if (job.hunting) return job.needsEntry ? '进入清剿区域' : '剿灭' + job.targetName;
  if (job.kind === 'hunt' && !job.canDeliver) return '返回委托港领赏';
  if (job.canDeliver) return '交付委托';
  if (job.canSurvey) return '开始勘测';
  if (job.needsEntry) return '进入勘探基地';
  if (job.sourcing) return '采购' + subject(job);
  if (job.surveying) return '前往勘测点';
  if (job.kind === 'escort') return '护送' + job.passenger + '前往交付港';
  return job.kind === 'mission' ? '交回勘测数据' : job.kind === 'liaison' ? job.title : '送达' + subject(job);
}

const ref = job => `data-contract="${esc(job.id)}"`;

function localCommand(state,job,style='primary') {
  if (job.canSurvey) return button('survey-site','开始勘测','tasks',style,ref(job));
  if (job.canDeliver) return button('deliver-contract',job.kind==='bounty'?'领取赏金':'交付委托','check',style,ref(job));
  if (job.sourcing && job.present && isLocationServiceAvailable(state,'trade'))
    return button('dispatch-market','前往商店街','trade',style,ref(job));
  return '';
}

export function renderGateBountyAction(state) {
  if (state.encounter || state.pendingLoot?.length || !isLocationServiceAvailable(state,'contracts')) return '';
  const gate=currentNode(state);
  if (gate.type!=='gate') return '';
  const offer=getGateBounty(state,gate);
  if (!offer) return '';
  const job=getActiveContract(state,offer.id);
  const style='subtle gate-bounty-action';
  if (!job) return button('contracts','星门悬赏','target',style);
  return localCommand(state,job,'primary gate-bounty-action') || button('task-journal','追踪悬赏','target',style,ref(job));
}

export function renderContractShortcut(state,job) {
  if (!job || state.pendingLoot?.length || !isLocationServiceAvailable(state)) return '';
  if (!job.present && state.contracts.active.length>1) {
    const local = getActiveContract(state);
    if (local?.present) job = local;
  }
  if (job.targetMapId !== state.map.mapId) return '';
  if (job.surveying && job.kind === 'escort' && job.destination.id === state.map.currentId)
    return button('task-journal','先去勘测','target','primary',ref(job));
  return localCommand(state,job);
}

export function renderDockDispatch(state) {
  if (!isLocationServiceAvailable(state,'contracts')) return '';
  const active = getActiveContract(state);
  const command = active ? localCommand(state,active,'port-dispatch ready') || renderContractTracker(active,state) : '';
  if (currentNode(state).type !== 'station') return command;
  const { offers } = getContractBoard(state);
  return `<button type="button" class="port-op port-board" data-action="contracts" aria-haspopup="dialog" aria-label="港口委托，可接 ${offers.length} 单">${icon('tasks')}委托<b>${offers.length}</b></button>${command}`;
}

export function renderContractTracker(job,state) {
  const ready = job.canDeliver || job.canSurvey;
  const other = job.targetMapId !== state.map.mapId;
  const location = (other ? '第 ' + job.sector + ' 星区 · ' : '') + job.target.name;
  const count = state.contracts.active.length;
  return `<button class="contract-tracker${ready?' ready':''}" data-action="task-journal" ${ref(job)}>
    ${icon(ready?'check':glyphs[job.kind],16)}<span>委托${count>1?' × '+count:''}</span>
    <strong>${esc(nextAction(job))}</strong><span class="contract-place">${esc(location)}</span>${icon('chevron',14)}
  </button>`;
}

function deadline(state,job) {
  if (job.kind==='bounty') return '常驻悬赏';
  if (job.deadline === null) return '长期有效';
  const left = job.deadline - state.day;
  return `主世界第 ${job.deadline} 周结束前 · ${left>0?'余 '+left+' 周':left===0?'本周截止':'已超时'}`;
}

function terms(state,job) {
  const faction=FACTIONS[job.factionId].name;
  const success=`个人声望 +${job.reputationBonus} · ${faction}声望 +${job.successBonus}`;
  const failure = ['放弃'];
  if (job.deadline !== null) failure.push('超时');
  if (job.kind === 'freight') failure.push('封存货物丢失');
  if (job.kind === 'mission' && !job.surveyed) failure.push('勘测前入口关闭');
  if (job.kind === 'hunt') {
    if (!job.defeated) failure.push('败给目标');
    failure.push('入口关闭');
  }
  const penalty=job.kind!=='bounty'?`${failure.join('、')} · 个人声望 −${job.reputationPenalty} · ${faction}声望 −${job.failurePenalty}`:
    job.defeated?'放弃将永久失去赏金':job.hunting?'放弃不扣声望，目标存活时可重新接取':'须先接单再击破，未接单击破无法领赏';
  return `<div class="journal-terms">
    <span class="${job.deadline!==null && job.deadline-state.day<=2?'journal-danger':''}">${deadline(state,job)}</span>
    <span>交付 · ${success}</span>
    <span>${penalty}</span></div>`;
}

function routeText(state,job) {
  if (job.kind === 'bounty') return job.site.name + ' → 返回本星门领赏';
  if (job.kind === 'hunt') return '本港虫洞 → 剿灭' + job.targetName + ' → 返回本港';
  if (job.kind === 'mission') return '本港虫洞 → 基地勘测 → 返回本港';
  if (job.kind === 'liaison') return '第 ' + job.destinationSector + ' 星区 · ' + job.destination.name;
  if (job.kind === 'freight') return '运至 ' + job.destination.name;
  if (job.kind === 'purchase') {
    const price = sourcePrice(state,job);
    return '货源 ' + job.source.name + (price ? ' · 购入 ' + price : ' · 进货价未知') + ' · 交付本港';
  }
  return job.site.name + ' 勘测 → ' + job.destination.name + ' 交付';
}

function renderOffer(state,job) {
  const mission = job.kind === 'mission', liaison = job.kind === 'liaison', hunt=job.kind==='hunt', bounty=job.kind==='bounty';
  const detail = bounty ? '' : hunt ? '只需击破指定守军。成功逃离后可再战。' :
    mission ? '接单后从本港出发，进入临时星区勘测。任务期间可重返。' :
    liaison ? '携带航路情报，穿过星门送至指定港口。' :
    job.kind === 'freight' ? '港口提供封存货物，占货仓 ' + CATALOG[job.type].shape.length + ' 格。' :
    job.kind === 'purchase' ? requests[job.type] :
    '在' + (isKnownLocation(state,job.site)?typeNames[job.site.type]:'目标星系') + '采集数据，再将人员送抵目的港。';
  const route = mission || hunt ? '临时星区' : liaison ? '跨星区' : job.kind === 'purchase' && job.stocked ? '货仓已有 · 可直接交付' :
    (job.kind === 'purchase' || bounty ? '往返 ' : '') + job.hops + ' 周';
  return `<article class="dispatch-order ${job.kind}">
    <div class="dispatch-art">${artwork(job)}</div>
    <div class="dispatch-info">
      <div class="dispatch-kind">${icon(glyphs[job.kind],14)}${labels[job.kind]}${grade(job)}<small>${route}</small></div>
      <h3>${esc(subject(job))}${job.type?' × 1':''}</h3>
      <strong>${esc(routeText(state,job))}</strong>
      ${detail?`<p>${esc(detail)}</p>`:''}${terms(state,job)}
    </div>
    <div class="dispatch-quote"><div><small>${job.kind==='purchase'?'收购总价':'报酬'}</small><b>${icon('credits',16)}${fmt(job.credits)}</b></div>
      ${job.full?button('dispatch-bay','整理货仓','cargo','subtle'):button('accept-contract',job.kind==='freight'?'装船接单':bounty?'接取悬赏':'接受委托','','primary',ref(job))}
      ${job.full?'<small class="dispatch-full">空间不足</small>':''}
    </div>
  </article>`;
}

const stages = {
  freight:['领取封存货物','目的港签收'], escort:['专员登舰','现场勘测','目的港交付'],
  purchase:['接单','备齐货物','委托港交付'], mission:['进入基地','遗迹勘测','本港交付'],
  liaison:['领取情报','跨区交付'], hunt:['进入巢穴','清剿守军','本港交付'],
  bounty:['接取悬赏','剿灭首领','星门领赏'],
};

function grade(job) {
  if (!job.difficulty) return '';
  return `<span class="dispatch-grade">${job.kind==='bounty'?'固定难度':'委托难度'} ${job.difficulty}</span>`;
}

function renderActive(state,job,readOnly) {
  const local = job.targetMapId === state.map.mapId;
  const steps = stages[job.kind];
  const current = job.needsEntry ? 0 : job.surveying || job.sourcing || job.hunting ? 1 : steps.length - 1;
  const target = contractRouteTarget(state,job);
  const route = target && findRoute(state.map,target.id);
  const distance = job.present ? '已抵达' : route ?
    (local?'还有 ':'距星门 ') + (route.length - 1) + ' 周' : state.map.instanceId ? '需先撤离' : '暂无航线';
  const destination = job.destination.name;
  const price = job.sourcing && sourcePrice(state,job);
  const returnToChart = !local && state.map.instanceId;
  const duty = job.canDeliver ? (job.kind==='bounty'?'已抵达发布星门，可以领取赏金。':'已抵达交付地点，可以交付。') :
    job.sourcing ? '带回一件' + subject(job) + '。' + (price ? '产地售价 ' + price + ' 信用点' : '进货价未知') + '，也可以自行收集。' :
    job.needsEntry ? (job.present ? '' : '先返回委托港。') + (job.present && !isDocked(state) ? '' : '在星港点击「出港」，') +
      '选择当前位置的「临时航路」进入「' + (state.instances.records[job.instanceId]?.name ?? '勘探基地') + '」。' :
    job.hunting ? '前往' + job.target.name + '，剿灭' + job.targetName + '。' :
    job.kind==='hunt' || job.kind==='bounty' ? '已击破' + job.targetName + '。' + (returnToChart?'撤离后':'') + '返回' + destination + '领赏。' :
    job.canSurvey ? '已抵达勘测点。点击「开始勘测」采集数据。' :
    job.surveying ? '先到' + job.target.name + '完成勘测，再前往' + destination + '交付。' :
    job.surveyed ? '勘测完成。' + (returnToChart?'在星图上方点击「撤离」，确认返航后':'') + '前往' + destination + '交付数据。' :
    job.kind === 'liaison' ? '把商路情报送达第 ' + job.sector + ' 星区。' :
    job.kind === 'freight' ? '封存货物已装船，送至' + destination + '签收。' : '货物已备齐，返回委托港交付一件。';
  const blocked = job.present && !isLocationServiceAvailable(state,job.sourcing?'trade':'contracts');
  const locate = returnToChart ? '返回星图撤离' : isDocked(state) ? '标记出港目标' : local ? '在星图定位' :
    gateLocatorLabel(state,target);
  const action = blocked ? '<span class="dispatch-full">当地服务未开放</span>' :
    localCommand(state,job) || (target || returnToChart ? button('track-contract',locate,'target','primary',ref(job)) : '<small>当前星区没有可用的连接星门</small>');
  return `<article class="dispatch-active ${job.kind}">
    <div class="dispatch-overview"><div class="dispatch-art">${artwork(job)}</div>
      <div><small>${labels[job.kind]} · ${esc(job.origin.name)}</small> ${grade(job)}<h3>${esc(subject(job))}</h3></div>
      <b>${icon('credits',16)}${fmt(job.credits)}</b>
    </div>
    <ol class="dispatch-steps">${steps.map((step,i)=>`<li class="${i===current?'now':i<current?'done':''}"${i===current?' aria-current="step"':''}>${i<current?icon('check',13):''}${step}</li>`).join('')}</ol>
    <p>${esc(duty)}</p>
    <div class="dispatch-target current-target"><span>${job.needsEntry?'虫洞入口':job.hunting?'剿灭地点':job.sourcing?'建议货源':job.surveying?'勘测点':'交付地点'}</span><strong>${local?'':'第 '+job.sector+' 星区 · '}${esc(job.target.name)}</strong><b>${distance}</b></div>
    ${!local && target?`<div class="dispatch-target"><span>本区星门</span><strong>${esc(target.name)} → 第 ${target.targetSector} 星区</strong></div>`:''}
    ${job.surveying||job.sourcing||job.hunting?`<div class="dispatch-target"><span>交付地点</span><strong>${esc(destination)}</strong></div>`:''}
    ${terms(state,job)}
    <div class="dispatch-actions">${readOnly ? `<small>${esc(readOnly)}</small>` : button('cancel-contract','放弃委托','','text-button',ref(job)) + action}</div>
  </article>`;
}

function renderHistory(state) {
  const rows = state.contracts?.history ?? [];
  return rows.map(row=>`<article class="journal-card">
    <h3>${row.status==='completed'?'已交付':'失败'} · ${esc(row.title)} ${grade(row)}</h3>
    <p>第 ${row.day} 周 · ${esc(row.reason || '获得 '+fmt(row.credits)+' 信用点')}
      ${row.reputationDelta==null?'':` · 个人声望 ${row.reputationDelta>0?'+':''}${row.reputationDelta}`}
      · ${FACTIONS[row.factionId].name}声望 ${row.delta>0?'+':''}${row.delta}</p>
  </article>`).join('') || '<p class="journal-empty">暂无已结算任务</p>';
}

function reputationSummary(state) {
  const {points,level}=getReputation(state);
  const {cap}=REPUTATION_RULES;
  return `<div class="dispatch-standing">
    <span>个人声望 <b>${points}</b> / ${cap}</span>
    <meter value="${points}" min="0" max="${cap}" aria-label="个人声望"></meter>
    <span>匹配难度 <b>${level}</b></span>
  </div>`;
}

const sections = [
  ['records','航行记录'],['contracts','任务'],['market','行情'],['story','主线'],['history','任务历史'],
  ['factions','阵营关系'],['rumors','情报与传闻'],['instances','临时星区'],
];

export function renderTaskJournal(state,sectionId,{pendingTrade=false,selectedId,ui}={}) {
  const jobs = getActiveContracts(state);
  const section = sections.find(([id])=>id===sectionId)?.[0] || 'contracts';
  const readOnly = pendingTrade ? '请先确认交易或清空交换区。' :
    state.encounter ? '请先处理当前遭遇。' : state.pendingLoot?.length ? '请先整理战利品。' : '';
  const tabs = sections.map(([id,title])=>`<button type="button" data-action="task-journal" data-section="${id}" aria-pressed="${section===id}">
    ${title}${id==='contracts'?'<b>'+jobs.length+'</b>':''}</button>`).join('');
  const selected = jobs.find(job=>job.id===selectedId) ?? jobs.find(job=>job.canSurvey || job.canDeliver) ?? jobs[0];
  const node=currentNode(state);
  const board = section === 'contracts' && !readOnly && !state.map.instanceId && isLocationServiceAvailable(state,'contracts');
  let content;
  if (section === 'contracts') {
    const list = jobs.length > 1 ? `<nav class="journal-jobs" aria-label="进行中的委托">${jobs.map(job=>
      `<button data-action="task-journal" data-section="contracts" ${ref(job)} aria-pressed="${job===selected}">
        <strong>${esc(job.title)}</strong><small>${esc(nextAction(job))} · ${esc(job.target.name)}<br>${job.difficulty?'难度 '+job.difficulty+' · ':''}${deadline(state,job)}</small></button>`).join('')}</nav>` : '';
    content = `<div class="journal-line"><strong>委托追踪 · ${jobs.length}</strong>
      ${!board ? '' : node.type==='station' ? button('contracts','查看港口委托','catalog','subtle') :
          node.type==='gate' && getContractBoard(state).offers.length ? button('contracts','查看星门悬赏','target','subtle') : ''}</div>
      <div class="journal-assignments">${list}${selected?renderActive(state,selected,readOnly):'<p class="journal-empty">暂无进行中的委托</p>'}</div>`;
  } else if (section==='history') content = renderHistory(state);
  else content = renderJournalContent(state,section,ui);
  return `<div class="journal-head"><h2>航行日志</h2><span>第 ${state.day} 周</span></div>
    <nav class="captain-tabs" aria-label="日志栏目">${tabs}</nav><div class="journal-body">
      ${['contracts','history','factions'].includes(section)?reputationSummary(state):''}${content}</div>`;
}

export function renderContractBoard(state) {
  const { offers, refreshIn } = getContractBoard(state);
  const count = state.contracts?.active.length ?? 0;
  const gate = currentNode(state).type==='gate';
  return `<h2>${gate?'星门悬赏':'港口委托'}</h2><div class="dispatch-subhead"><strong>${esc(currentNode(state).name)}</strong><span>${gate?'常驻 · 不随声望变化':refreshIn+' 周后换单 · 可接 '+offers.length+' 单'}</span></div>
    <div class="dispatch-list" role="region" aria-label="${gate?'星门悬赏':'港口委托'}列表" tabindex="0">
      ${reputationSummary(state)}
      ${count?button('task-journal','追踪进行中的委托 · '+count,'tasks','subtle'):''}
      ${offers.map(job=>renderOffer(state,job)).join('')||(gate?'<p>暂无可接悬赏。</p>':'<p>本批暂无可接委托，可到其他空港查看。</p>')}
    </div>`;
}

export function renderCancellation(job) {
  const consequence = job.kind === 'freight' ? '港务处会收回这份委托的封存货物。' :
    job.kind === 'mission' || job.kind==='hunt' ? '任务入口将关闭，已经取得的战利品保留。' :
    job.kind === 'purchase' ? '已购入的货物归你所有。' : '委托方会另行安排接驳。';
  const penalty=job.kind==='bounty'?(job.defeated?'目标已击破，放弃将永久失去赏金。放弃不扣声望。':
    '放弃不扣声望。目标存活期间可返回发布星门重新接取，未接单击破无法领赏。'):
    `${consequence}个人声望 −${job.reputationPenalty} · ${FACTIONS[job.factionId].name}声望 −${job.failurePenalty}`;
  return `<h2>放弃${labels[job.kind]}？</h2><p>${esc(subject(job))}</p>
    <p>${penalty}</p>
    <div class="modal-actions">${button('task-journal','保留委托','','subtle',ref(job))}${button('confirm-cancel-contract','确认放弃','','danger',ref(job))}</div>`;
}
