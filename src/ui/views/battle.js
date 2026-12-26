/** Read-only view: explicit data in, HTML out. DOM ownership belongs to its controller. */
import { icon } from '../../art.js';
import { getEncounterPlan } from '../../encounter-plan.js';
import { AI_NAMES } from '../../item-presentation.js';
import { renderBattleBay } from '../../battle-bay.js';
import { renderWeaponHotbar } from '../../weapon-controls.js';
import { button, contextHelp, currentNode, esc, fmt, pct, precise } from '../view-helpers.js';

export function renderPauseLabel(paused) {
  return paused ? icon('play',17) + '继续战斗' : icon('pause',17) + '暂停战斗';
}

export function renderBattlePage({state,ui,stats:st}) {
  const arena=ui.facility==='arena' && !state.encounter;
  return `<div class="battle-layout">
    <aside class="panel battle-side${arena?' arena-hud':''}">
      <div class="eyebrow">COMBAT</div><h1>${arena?'竞技对战':state.encounter?esc(getEncounterPlan(state.encounter).label):'接敌作战'} ${arena?contextHelp('arena','赛制'):contextHelp('enemies','敌舰识别')+contextHelp('battle','操作说明')}</h1>
      <p class="muted">${esc(currentNode(state).name)} · <span id="battle-scene">纵向突围</span></p>
      <div id="battle-wave" class="battle-wave">正在接近敌方空域</div>
      <div class="battle-meters">
        ${[['hull','船体',arena?st.maxHull:state.hull,''],['shield','护盾',st.shield,'blue'],['energy','能量',st.energy,'amber']].map(([key,label,value,color])=>`<div><span>${label}</span><b id="hud-${key}">${fmt(value)}</b></div><div class="progress-track ${color}"><i id="bar-${key}"></i></div>`).join('')}
      </div>
      <div class="battle-defense"><span>护盾减伤<b id="hud-shield-reduction">${precise(st.shieldReduction)}</b></span><span>装甲减伤<b id="hud-armor-reduction">${precise(st.armorReduction)}</b></span><span>防空减伤<b id="hud-antiair-reduction">${precise(st.antiAirReduction)}</b></span></div><div class="battle-score"><span>${arena?'剩余时间':'击毁目标'}</span><strong id="hud-kills">0</strong><small id="hud-time">00:00</small></div>
      ${button('pause',renderPauseLabel(false),'','subtle wide','id="battle-pause-control"')}
      <div class="autopilot-panel">
        <div class="ai-panel-heading">${icon('cpu',18)}<h3>驾驶控制</h3><span class="ai-level-badge" id="hud-ai-level">${st.aiLevel?AI_NAMES[st.aiLevel]:'OFF'}</span></div>
        <button class="btn ai-toggle ${ui.autoPreferred?'primary':'subtle'} wide" id="auto-toggle" data-action="toggle-auto" aria-pressed="${!!ui.autoPreferred}" >${icon('cpu',17)}<span>${ui.autoPreferred?'自动驾驶中 · 手动接管':'开启自动驾驶'}</span></button>
        <div class="speed-controls" aria-label="战斗速度">${[1,2,4].map(n=>`<button data-action="battle-speed" data-speed="${n}" aria-pressed="${ui.battleSpeed===n}" ${ui.autoPreferred?'':'disabled'}>${n}×</button>`).join('')}</div>
        <p class="ai-status" id="ai-status">${st.aiLevel?AI_NAMES[st.aiLevel]:'手动控制'}</p>
        <div class="ai-decision" id="ai-decision">${ui.autoPreferred?'正在扫描战场':'等待手动操纵'}</div>
      </div>
      <div class="battle-tactical-status"><div id="boss-intel"></div><div class="encounter-progress"><span>${arena?'比赛进度':'航道清理进度'}</span><div class="progress-track"><i id="bar-progress"></i></div></div></div>

    </aside>
    <section class="combat-arena"><div class="arena-topline"><span id="arena-mode">FLIGHT CONTROL</span><span id="arena-speed">1× / LIVE</span></div><canvas id="combat-canvas" aria-label="纵版射击战场，方向键或拖动手动接管，Q E R T 快捷开火，P 暂停" tabindex="0"></canvas>${renderWeaponHotbar(state)}<div id="battle-pause" class="pause-cover" hidden>
      <div class="pause-console">
        <h2>战斗已暂停</h2>
        ${button('resume','继续战斗','play','primary wide')}
        <div class="pause-secondary">${button('battle-report','战斗统计','target','subtle')}${button('main-menu','返回主菜单','home','subtle')}</div>
        ${arena?`<div class="pause-escape">
          <span>认输不退门票</span>${button('retreat','认输退赛','home','subtle')}
        </div><div class="pause-utility">${contextHelp('arena','竞技场规则')}</div>`:`<div class="pause-escape">
          <span>撤离概率 <b id="escape-probability">${pct(st.escapeChance)}%</b></span>
          ${button('retreat',state.encounter?.escapeAttempted?'航道已锁定':'尝试撤离','engine','subtle',state.encounter?.escapeAttempted?'disabled':'')}
        </div>
        <div class="pause-utility">${contextHelp('enemies','敌舰识别')}${button('rescue','呼叫救援','','text-button')}</div>`}
      </div>
    </div></section>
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
    <div class="mode-controls">
      <button data-action="flight-mode" data-mode="auto" aria-pressed="${!!auto}">${icon('cpu',16)}自动驾驶</button>
      <button data-action="flight-mode" data-mode="manual" aria-pressed="${!auto}">${icon('ship',16)}手动驾驶</button>
    </div>
    <div class="flight-speed-row"><span>观战速度</span><div class="speed-controls" role="group" aria-label="观战速度">
      ${[1,2,4].map(n=>`<button data-action="flight-speed" data-speed="${n}" aria-pressed="${(auto?ui.battleSpeed:1)===n}" ${auto?'':'disabled'}>${n}×</button>`).join('')}
    </div></div>
  </div>`;
}
