import { inspectShip } from './hull-inspection.js';
import { HULL_TYPES, normalizeHullType } from '../../hull-types.js';
import { icon, shipArt } from '../../art.js';
import { AI_NAMES } from '../../item-presentation.js';
import { esc, fmt, precise, contextHelp, button } from '../view-helpers.js';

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
  return `<section class="power-readout" aria-label="全火力能源收支">
    <dl class="ship-flow">
      <div><dt>总预期耗能</dt><dd>${precise(stats.totalEnergyPerSecond)} <small>/ 秒</small></dd></div>
      <div><dt>总供能</dt><dd>${precise(stats.regen)} <small>/ 秒</small></dd></div>
      <div class="${balance<0?'flow-loss':'flow-gain'}"><dt>供能结余</dt><dd>${balance>0?'+':''}${precise(balance)} <small>/ 秒</small></dd></div>
    </dl>
    ${warning ? `<div class="ship-power-warning"><b>${icon('bolt',13)}${endurance}</b>${warning}</div>` : ''}
  </section>`;
}

export function renderShipOverview({ state, ui, stats, preparing }) {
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
    <div class="ship-overview">
      ${renderFirepower(stats)}
      ${renderPower(stats)}
      <dl class="ship-reserves">
        ${[['energy','总储能','bolt'],['shield','总护盾','shield'],['armor','总装甲','armor'],['antiAir','总防空','target']].map(([key,label,glyph]) =>
          `<div><dt>${icon(glyph,13)}${label}</dt><dd>${precise(stats[key])}</dd></div>`).join('')}
      </dl>
    </div>
    <div class="ship-info"><span>启用武器</span><strong>${stats.weaponCount} / ${stats.installedWeaponCount}</strong></div>
    <div class="ship-info"><span>驾驶核心</span><strong>${AI_NAMES[stats.aiLevel]||AI_NAMES[1]}</strong></div>
    ${preparing?'':button('nav','维修 / 改装','upgrade','subtle wide','data-page="upgrade"')}
    ${ui.lastBattleReport?button('battle-report','上次战斗统计','target','subtle wide'):''}
  </section>`;
}
