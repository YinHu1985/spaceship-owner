import { inspectShip } from './hull-inspection.js';
import { HULL_TYPES, normalizeHullType } from '../../hull-types.js';
import { icon, shipArt } from '../../art.js';
import { AI_NAMES, ITEM_STAT_LABELS, itemDisplayName, weaponVolleyText } from '../../item-presentation.js';
import { esc, fmt, pct, precise, contextHelp, button, pageHead, MODE_NAMES } from '../view-helpers.js';
import { serviceReturn } from '../../docking-ui.js';
import { shipPages } from '../tool-windows.js';
import { renderShipSelector } from './ship-selector.js';
import { renderEncounterIntel } from './encounter-intel.js';

// Round the displayed rate once, including half-cent values such as 43.875.
const rateFormatter = new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2});
export const formatDps = value => rateFormatter.format(value);

const damageTypes = [
  ['beamDps','光束','beam'],
  ['kineticDps','实弹','target'],
  ['missileDps','导弹','missile'],
];

function renderFirepower(stats) {
  return `<section class="output-readout" aria-label="预期每秒伤害">
    <div class="output-total"><h3>总预期 DPS${contextHelp('defense','DPS 与供能说明')}</h3><strong>${formatDps(stats.totalDps)}</strong></div>
    <div class="output-meter" aria-hidden="true">${damageTypes.filter(([key])=>stats[key]>0).map(([key]) =>
      `<i class="${key}" style="flex-grow:${stats[key]}"></i>`).join('')}</div>
    <dl class="output-channels">${damageTypes.map(([key,label,glyph]) =>
      `<div class="${key}"><dt>${icon(glyph,13)}${label}</dt><dd>${formatDps(stats[key])}</dd></div>`).join('')}</dl>
    <div class="output-auto"><span>仅自动 DPS</span><b>${formatDps(stats.autoDps)}</b></div>
  </section>`;
}

// Storage limits apply even with a positive average power balance.
export function powerBudget(stats, autoOnly = false) {
  const draw = autoOnly ? stats.fireEnergyPerSecond : stats.totalEnergyPerSecond;
  const balance = Number((stats.regen - draw).toFixed(4));
  const capacityLimited = autoOnly
    ? stats.weapons.some(w => w.mode==='auto' && w.energyCost>stats.energy)
    : stats.maxShotCost>stats.energy;
  const shortfall = balance < 0;
  const duration = shortfall ? Math.round(stats.energy / -balance) : 0;
  const endurance = capacityLimited ? '储能容量不足'
    : shortfall ? (duration ? `满电约 ${duration} 秒` : '满电不足 1 秒')
    : draw ? '持续供电' : '无需供电';
  const warning = capacityLimited ? '部分武器无法开火，达不到预期 DPS。'
    : shortfall ? '供能不足，储能耗尽后无法维持预期 DPS。' : '';
  return { balance, endurance, warning };
}

function renderPower(stats) {
  const { balance, endurance, warning } = powerBudget(stats);
  const auto=powerBudget(stats,true);
  return `<section class="power-readout" aria-label="全火力能源收支">
    <dl class="ship-flow">
      <div><dt>总预期耗能</dt><dd>${precise(stats.totalEnergyPerSecond)} <small>/ 秒</small></dd></div>
      <div><dt>总供能</dt><dd>${precise(stats.regen)} <small>/ 秒</small></dd></div>
      <div class="${balance<0?'flow-loss':'flow-gain'}"><dt>供能结余</dt><dd>${balance>0?'+':''}${precise(balance)} <small>/ 秒</small></dd></div>
      <div><dt>总储能</dt><dd>${precise(stats.energy)}</dd></div>
    </dl>
    ${warning ? `<div class="ship-power-warning"><b>${icon('bolt',13)}${endurance}</b>${warning}</div>` : ''}
    ${stats.weaponCount && stats.fireEnergyPerSecond!==stats.totalEnergyPerSecond?`
      <div class="output-auto">自动耗能 <b>${precise(stats.fireEnergyPerSecond)} / 秒</b></div>
      <div class="output-auto">自动火力收支 <b>${auto.balance>0?'+':''}${precise(auto.balance)} / 秒 · ${auto.endurance}</b></div>`:''}
  </section>`;
}

export function renderStatsPanel({state,stats}) {
  const defenses=[['shield','总护盾'],['armor','总装甲'],['antiAir','总防空']];
  const weaponRows=stats.weapons.map(w=>{
    const item=state.items.find(i=>i.id===w.id)||{type:w.type};
    return `<li><b>${esc(itemDisplayName(item))}</b><span>${MODE_NAMES[w.mode]} · ${weaponVolleyText(w)} · ${precise(w.interval)}s</span></li>`;
  });
  return `<div class="ship-overview" aria-label="舰船属性">
    ${renderFirepower(stats)}
    ${renderPower(stats)}
    <dl class="ship-defenses">
      ${defenses.map(([key,label])=>`<div><dt>${label}</dt><dd>${precise(stats[key])}</dd>
        <dd>每次固定减伤 <b>${precise(stats[key+'Reduction'])}</b></dd></div>`).join('')}
    </dl>
    <dl class="ship-systems">
      <div><dt>驾驶智能</dt><dd>${AI_NAMES[stats.aiLevel]||AI_NAMES[1]} · 火控 +${pct(stats.aiDamageBonus)}%</dd></div>
      <div><dt>推进性能</dt><dd>${precise(stats.speed)}</dd></div>
      <div><dt>基础逃离概率</dt><dd>${pct(stats.escapeChance)}%</dd></div>
      ${stats.repair?`<div><dt>战后修复</dt><dd>${precise(stats.repair)}</dd></div>`:''}
    </dl>
    <section class="ship-volley">
      <div><span>启用武器</span><b>${stats.weaponCount} / ${stats.installedWeaponCount}</b></div>
      <div><span>单轮合计火力</span><strong>${precise(stats.beam+stats.kinetic+stats.missile)} FP</strong></div>
      ${['beam','kinetic','missile'].map(key=>{
        const drones=key==='beam'&&stats.droneCount?' · 含 '+stats.droneCount+' 架僚机':'';
        return `<div><span>${ITEM_STAT_LABELS[key]}${drones}</span><strong>${precise(stats[key])}</strong></div>`;
      }).join('')}
      ${weaponRows.length?`<details class="weapon-list"><summary>查看武器明细</summary><ul>${weaponRows.join('')}</ul></details>`:''}
    </section>
  </div>`;
}

export function renderShipOverview({ state, ui, stats }) {
  const { ship, hull } = state;
  const type=HULL_TYPES[normalizeHullType(ship.hullType)];
  const seaworthy = hull/stats.maxHull > .6;
  return `<section class="panel ship-panel">
    <div class="ship-identity">
      <span class="tag" title="${type.abilityName} · ${type.description}">${type.name} · ${type.abilityName}</span>
      <span class="ship-condition ${seaworthy?'':'damaged'}">${seaworthy?'适航':'船体受损'}</span>
    </div>
    <h2 title="${esc(ship.name)}号">${esc(ship.name)}<span>号</span></h2>
    <div class="ship-visual"><div class="orbit orbit-one"></div><div class="orbit orbit-two"></div><div class="ship-axis"></div>${shipArt(ship)}${inspectShip(ship)}</div>
    <div class="hull-label"><span>船体</span><b>${fmt(hull)} <span>/ ${precise(stats.maxHull)}</span></b></div>
    <div class="progress-track"><i style="width:${Math.min(100,hull/stats.maxHull*100)}%"></i></div>
    ${renderStatsPanel({state,stats})}
    ${ui.lastBattleReport?button('battle-report','上次战斗统计','target','subtle wide'):''}
  </section>`;
}

export function renderShipWindow({state,campaign=state,ui,stats},content,details='') {
  const preparing=state.encounter?.phase==='preparation';
  const tabs=preparing?'':`<div class="ship-tools" role="group" aria-label="舰船管理">
    ${Object.entries(shipPages).map(([page,label])=>
      `<button type="button" data-action="nav" data-page="${page}" aria-pressed="${ui.page===page}">${label}</button>`).join('')}
  </div>`;
  return `${pageHead(ui,'','舰船','',serviceReturn(ui),tabs+renderShipSelector(campaign,state.ship))}
    ${preparing?renderEncounterIntel(state.encounter,{compact:true}):''}
    <div class="hangar-layout">
      <aside class="ship-inspector">${renderShipOverview({state,ui,stats})}${details}</aside>
      ${content}
    </div>`;
}
