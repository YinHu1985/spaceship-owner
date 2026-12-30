import { effectiveReduction } from '../../combat-damage.js';
import { POWER_PRIORITIES } from '../../combat-power.js';
/** Read-only view: explicit data in, HTML out. DOM ownership belongs to its controller. */
import { icon } from '../../art.js';
import { getEncounterPlan } from '../../encounter-plan.js';
import { TACTICS, MANUAL_ESCORT_POLICIES, getManualEscortPolicy } from '../../fleet-formation.js';
import { HULL_TYPES } from '../../hull-types.js';
import { abilityProfile } from '../../hull-abilities.js';
import { AI_NAMES } from '../../item-presentation.js';
import { renderBattleBay } from '../../battle-bay.js';
import { renderWeaponHotbar } from '../../weapon-controls.js';
import { button, contextHelp, currentNode, esc, fmt, pct, precise } from '../view-helpers.js';

export function renderPauseLabel(paused) {
  return paused ? icon('play',17) + '继续战斗' : icon('pause',17) + '暂停战斗';
}

const powerHints={
  balanced:'按实际需求供电，不预留电量',
  weapons:'为已开启武器中耗电最高的一次开火预留电量',
  defense:'为护盾维持和回充预留一秒电量，并为每门近防炮各预留一发电量',
  drive:'为一秒满速推进预留电量',
};

const escortPolicyHints={
  follow:'保持任务，尽量配合旗舰走位和集火。',
  independent:'保持任务，僚舰彼此配合，忽略旗舰。',
  free:'暂停编队任务，僚舰各自作战。',
};

function renderManualEscortPolicy(state) {
  if(!state.fleet?.wingIds?.length)return '';
  const selected=getManualEscortPolicy(state);
  return `<div class="power-priority manual-escort-policy" role="group" aria-label="本场手动驾驶时的僚舰策略">
    <span>手动驾驶时的僚舰策略 · 仅本场</span>
    ${Object.entries(MANUAL_ESCORT_POLICIES).map(([key,label])=>`<button type="button" data-action="manual-escort-policy" data-policy="${key}" data-hint="${escortPolicyHints[key]}" aria-pressed="${selected===key}">${label}</button>`).join('')}
    <small id="manual-escort-note" aria-live="polite">${escortPolicyHints[selected]}</small>
  </div>`;
}

export function renderEscortMeters({ship,player,hull,maxHull,maxShield,disabled,tactic,covering,withdrawing,guardTargets},i) {
  const width=(value,max)=>max>0?Math.min(100,Math.max(0,pct(value/max))):0;
  const hp=disabled?0:Math.max(0,hull),shield=disabled?0:player.shield;
  const status=disabled?'失能':fmt(Math.ceil(hp))+' / '+fmt(maxHull);
  const name=esc(ship.name)+'号';
  const callSign=index=>index===0?'旗舰':'僚舰 '+index;
  const order=TACTICS[tactic]||TACTICS.free;
  const current=withdrawing?'后撤避险':tactic==='guard'&&covering!=null&&!disabled?'掩护'+callSign(covering):order;
  const shortOrder=tactic==='guard'&&covering>0&&!disabled?'掩护 '+covering+' 号':current;
  const coverage=tactic==='guard'?' · 掩护范围 '+(guardTargets?.map(callSign).join('、')||'无'):'';
  const label=`AI 僚舰 ${i+1} · ${name} · ${HULL_TYPES[ship.hullType]?.name||''} · ${current}${coverage} · 船体 ${status}${maxShield?' · 护盾 '+fmt(shield)+' / '+fmt(maxShield):''}`;
  return `<div class="escort-readout${disabled?' disabled':''}" data-hint="${label}" role="group" aria-label="${label}">
      <b class="escort-number">${i+1}</b><span class="escort-name"><small>${shortOrder}</small>${name}</span><strong>${status}</strong>
      <div class="escort-bars" aria-hidden="true">
        ${maxShield?`<i class="escort-shield" style="width:${width(shield,maxShield)}%"></i>`:''}
        <i class="escort-hull" style="width:${width(hp,maxHull)}%"></i>
      </div>
    </div>`;
}

/** The call sign stays assigned to a disabled ship. Keep the two live command
 * buttons outside the meters so a changing shield cannot swallow a click. */
export function renderEscortStatus(escorts=[],meters=escorts.map(renderEscortMeters)) {
  return escorts.map(({ship,ability},i)=>{
    const {abilityName}=HULL_TYPES[ship.hullType];
    const {level,description}=abilityProfile(ship.hullType,ability?.level);
    return `<div class="escort-slot" data-escort-id="${esc(ship.id)}">
      <div class="escort-meters">${meters[i]}</div>
      <button type="button" class="escort-ability" data-action="escort-ability" data-escort-index="${i}" aria-keyshortcuts="${i+1}" aria-label="僚舰 ${i+1} · ${esc(abilityName)}" data-hint="按 ${i+1} 释放${esc(abilityName)} Lv.${level} · ${esc(description)}自动模式也可主动释放。" disabled>
        <span>${esc(abilityName)}</span><span class="escort-ability-state"></span>
      </button>
      <button type="button" class="escort-mode" data-action="escort-ability-mode" data-escort-index="${i}" aria-label="僚舰 ${i+1} 自动释放舰型能力" disabled></button>
    </div>`;
  }).join('');
}

export function escortAbilityLabel({disabled,ability},paused) {
  if(disabled||!ability)return '失能';
  if(paused)return '暂停';
  if(ability.charging)return '蓄力';
  if(ability.active&&!ability.canUse)return '余 '+ability.remaining.toFixed(1)+'s';
  if(!ability.canUse)return ability.cooldownRemaining>0?ability.cooldownRemaining.toFixed(1)+'s':ability.blockedReason;
  if(ability.type==='phase'||ability.type==='assault')return ability.charges+'/'+ability.maxCharges;
  if(ability.type==='arsenal')return ability.reserve+' 发';
  return '就绪';
}

export function renderBattlePage({state,ui,stats:st}) {
  const arena=ui.facility==='arena' && !state.encounter;
  return `<div class="battle-layout" id="flight-deck">
    <aside class="panel battle-side${arena?' arena-hud':''}">
      <div class="eyebrow">COMBAT</div><h1>${arena?'竞技对战':state.encounter?esc(getEncounterPlan(state.encounter).label):'接敌作战'} ${arena?contextHelp('arena','赛制'):contextHelp('enemies','敌舰识别')+contextHelp('battle','操作说明')}</h1>
      <p class="muted">${esc(currentNode(state).name)} · <span id="battle-scene">纵向突围</span></p>
      <div id="battle-wave" class="battle-wave">正在接近敌方空域</div>
      ${arena?'':`<div class="flagship-readout"><span>旗舰</span><b>${esc(state.ship.name)}号</b></div>`}
      <div class="battle-meters" id="flight-meters">
        ${[['hull','船体',arena?st.maxHull:state.hull,''],['shield','护盾',st.shield,'blue'],['energy','能量',st.energy,'amber']].map(([key,label,value,color])=>`<div><span>${label}</span><b id="hud-${key}">${fmt(value)}</b></div><div class="progress-track ${color}"><i id="bar-${key}"></i></div>`).join('')}
      </div>
      ${arena?'':'<div id="battle-escorts" aria-label="AI 僚舰" hidden></div>'}
      <div class="battle-defense"><span>光束减伤<b id="hud-shield-reduction">${precise(effectiveReduction(st,'beam'))}</b></span><span>实弹减伤<b id="hud-armor-reduction">${precise(effectiveReduction(st,'kinetic'))}</b></span><span>制导减伤<b id="hud-antiair-reduction">${precise(st.antiAirReduction)}</b></span></div><div class="battle-score"><span>${arena?'剩余时间':'击毁目标'}</span><strong id="hud-kills">0</strong><small id="hud-time">00:00</small></div>
      ${button('pause',renderPauseLabel(false),'','subtle wide','id="battle-pause-control"')}
      <div class="autopilot-panel" id="flight-autopilot">
        <div class="ai-panel-heading">${icon('cpu',18)}<h3>驾驶控制</h3><span class="ai-level-badge" id="hud-ai-level">${st.aiLevel?AI_NAMES[st.aiLevel]:'OFF'}</span></div>
        <button class="btn ai-toggle ${ui.autoPreferred?'primary':'subtle'} wide" id="auto-toggle" data-action="toggle-auto" aria-pressed="${!!ui.autoPreferred}" >${icon('cpu',17)}<span>${ui.autoPreferred?'自动驾驶中 · 手动接管':'开启自动驾驶'}</span></button>
        <div class="speed-controls" aria-label="战斗速度">${[1,2,4].map(n=>`<button data-action="battle-speed" data-speed="${n}" aria-pressed="${ui.battleSpeed===n}" ${ui.autoPreferred?'':'disabled'}>${n}×</button>`).join('')}</div>
        <p class="ai-status" id="ai-status">${st.aiLevel?AI_NAMES[st.aiLevel]:'手动控制'}</p>
        <div class="ai-decision" id="ai-decision">${ui.autoPreferred?'正在扫描战场':'等待手动操纵'}</div>
      </div>
      <div class="battle-tactical-status" id="flight-intel"><div id="boss-intel"></div><div class="encounter-progress"><span>${arena?'比赛进度':'航道清理进度'}</span><div class="progress-track"><i id="bar-progress"></i></div></div></div>

    </aside>
    <section class="combat-arena"><div class="arena-topline"><span id="arena-mode">FLIGHT CONTROL</span><span id="arena-speed">1× / LIVE</span></div><canvas id="combat-canvas" aria-label="纵版射击战场，方向键或拖动手动接管，Q E R T 快捷开火，P 暂停" tabindex="0"></canvas>${renderWeaponHotbar(state)}<div id="battle-pause" class="pause-cover" hidden>
      <div class="pause-console">
        <h2>战斗已暂停</h2>
        ${button('resume','继续战斗','play','primary wide')}
        <div class="power-priority" role="group" aria-label="旗舰供电优先">
          <span>供电优先</span>
          ${Object.entries(POWER_PRIORITIES).map(([key,label])=>`<button type="button" data-action="power-priority" data-priority="${key}" data-hint="${powerHints[key]}" aria-pressed="${key==='balanced'}">${label}</button>`).join('')}
        </div>
        ${arena?'':renderManualEscortPolicy(state)}
        <div class="pause-secondary">${button('battle-report','战斗统计','target','subtle')}${button('main-menu','返回主菜单','home','subtle')}</div>
        <div class="pause-secondary flight-compact">${button('battle-bay','舰载格仓','cargo','subtle')}${button('settings','设置','settings','subtle')}${contextHelp('battle','操作')}</div>
        ${arena?`<div class="pause-escape">
          <span>认输不退门票</span>${button('retreat','认输退赛','home','subtle')}
        </div><div class="pause-utility">${contextHelp('arena','竞技场规则')}</div>`:`<div class="pause-escape">
          <span>撤离概率 <b id="escape-probability">${pct(st.escapeChance)}%</b></span>
          ${button('retreat',state.encounter?.escapeAttempted?'航道已锁定':'尝试撤离','engine','subtle',state.encounter?.escapeAttempted?'disabled':'')}
        </div>
        <div class="pause-utility">${contextHelp('enemies','敌舰识别')}${button('rescue','呼叫救援','','text-button')}</div>`}
      </div>
    </div></section>
    <div id="flight-pad" class="flight-compact" role="group" aria-label="滑动操纵旗舰，按下接管自动驾驶">
      <div class="flight-gimbal" aria-hidden="true"><i></i>${icon('ship',24)}</div>
      <span>滑动操纵</span>
    </div>
    <button type="button" id="battle-bay-toggle" class="btn subtle flight-compact" data-action="battle-bay" aria-controls="battle-bay" aria-expanded="false">${icon('cargo',16)}<span>格仓</span></button>
    ${renderBattleBay(state,ui.battleSelected)}
  </div>`;
}

export function renderFlightOptions({ui,stats:st,testAutopilot=false}){
  const auto=ui.autoPreferred;
  return `<div class="flight-options">
    <div class="flight-options-heading">
      ${icon('cpu',18)}<span>驾驶模式</span>
      <div class="flight-help">${contextHelp('enemies','敌舰识别')}${contextHelp('battle','驾驶说明')}</div>
      <b>${AI_NAMES[st.aiLevel]||AI_NAMES[1]}</b>${auto&&testAutopilot?'<span class="test-pilot-badge">测试驾驶</span>':''}
    </div>
    ${renderFlightControls(ui)}
  </div>`;
}

export function renderFlightControls({autoPreferred:auto=true,battleSpeed=1}){
  return `<div class="mode-controls" role="group" aria-label="驾驶模式">
      <button data-action="flight-mode" data-mode="auto" aria-pressed="${!!auto}">${icon('cpu',16)}自动驾驶</button>
      <button data-action="flight-mode" data-mode="manual" aria-pressed="${!auto}">${icon('ship',16)}手动驾驶</button>
    </div>
    <div class="flight-speed-row"><span>观战速度</span><div class="speed-controls" role="group" aria-label="观战速度">
      ${[1,2,4].map(n=>`<button data-action="flight-speed" data-speed="${n}" aria-pressed="${(auto?battleSpeed:1)===n}" ${auto?'':'disabled'}>${n}×</button>`).join('')}
    </div></div>`;
}
