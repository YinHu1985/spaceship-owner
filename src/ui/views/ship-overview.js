import { effectiveReduction } from '../../combat-damage.js';
import { shieldRecovery } from '../../combat-power.js';
import { inspectShip } from './hull-inspection.js';
import { HULL_TYPES, normalizeHullType } from '../../hull-types.js';
import { abilityProfile } from '../../hull-abilities.js';
import { icon, shipArt } from '../../art.js';
import { AI_NAMES, ITEM_STAT_LABELS, itemDisplayName, energyValue, statValue, weaponVolleyText } from '../../item-presentation.js';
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

// Both firing scenarios assume continuous movement and shield upkeep. Shield
// repair and interceptions depend on incoming fire and are quoted separately.
export function powerBudget(stats, autoOnly = false) {
  const draw = autoOnly ? Number((stats.fireEnergyPerSecond + stats.systemEnergyPerSecond).toFixed(4)) : stats.totalEnergyPerSecond;
  const balance = Number((stats.regen - draw).toFixed(4));
  const gunLimited = autoOnly
    ? stats.weapons.some(w => w.mode==='auto' && w.energyCost>stats.energy)
    : stats.maxShotCost>stats.energy;
  const blocked = [];
  if(gunLimited)blocked.push('部分武器无法开火');
  if(!stats.energy&&stats.driveEnergyPerSecond)blocked.push('只能以基础速度移动');
  if(!stats.energy&&stats.shieldEnergyPerPoint)blocked.push('护盾无法恢复');
  if(stats.maxInterceptCost>stats.energy){
    const partial=stats.pointDefenses.some(gun=>gun.interceptEnergyCost<=stats.energy);
    blocked.push(partial?'部分近防炮无法开火':'无法主动拦截');
  }
  const shortfall = balance < 0;
  const duration = shortfall ? Math.round(stats.energy / -balance) : 0;
  const endurance = blocked.length ? '储能容量不足'
    : shortfall ? (duration ? `满电约 ${duration} 秒` : '满电不足 1 秒')
    : draw ? '持续供电' : '无需持续供电';
  const warning = blocked.length ? blocked.join('，')+'。' : '';
  return { draw, balance, endurance, warning };
}

function renderEnergyDetails(stats) {
  const parts=[
    ['weaponEnergyPerSecond','武器'],
    ['driveEnergyPerSecond','满速推进'],
    ['shieldEnergyPerSecond','维盾'],
  ].filter(([key])=>stats[key]>0);
  const extra=[
    ['shieldEnergyPerPoint','回盾','点'],
    ['interceptEnergyCost',stats.pointDefenses.length>1?'近防开火平均':'近防开火','发'],
  ].filter(([key])=>stats[key]>0);
  const rates=parts.map(([key,name])=>`<span>${name} <b>${energyValue(stats[key])}</b></span>`);
  const costs=extra.map(([key,name,unit])=>`<span>${name} <b>${energyValue(stats[key])}</b>/${unit}</span>`);
  return `${rates.length?`<div class="power-parts" aria-label="每秒耗能明细">${rates.join('')}</div>`:''}
    ${costs.length?`<div class="power-parts power-extra"><span>按需另计</span>${costs.join('')}</div>`:''}`;
}

function renderPower(stats) {
  const { draw, balance, endurance, warning } = powerBudget(stats);
  const auto=stats.fireEnergyPerSecond!==stats.weaponEnergyPerSecond?powerBudget(stats,true):null;
  const signedRate=value=>(value>0?'+':'')+energyValue(value);
  return `<section class="power-readout" aria-label="全火力能源收支">
    <dl class="ship-flow">
      <div><dt>总预期耗能</dt><dd>${energyValue(draw)} <small>/ 秒</small></dd></div>
    </dl>
    ${renderEnergyDetails(stats)}
    <dl class="ship-flow power-balance">
      <div><dt>总供能</dt><dd>${energyValue(stats.regen)} <small>/ 秒</small></dd></div>
      <div class="${balance<0?'flow-loss':'flow-gain'}"><dt>供能结余</dt><dd>${signedRate(balance)} <small>/ 秒</small></dd></div>
      <div><dt>总储能</dt><dd>${precise(stats.energy)}</dd></div>
    </dl>
    ${warning ? `<div class="ship-power-warning"><b>${icon('bolt',13)}${endurance}</b>${warning}</div>`
      : draw ? `<div class="output-auto" data-hint="按满速移动、维持护盾、所有启用武器持续开火估算。回盾和拦截另计。">满载续航 <b>${endurance}</b></div>` : ''}
    ${auto?`
      <div class="output-auto">自动模式总耗能 <b>${energyValue(auto.draw)} / 秒</b></div>
      <div class="output-auto">自动火力收支 <b>${signedRate(auto.balance)} / 秒 · ${auto.endurance}</b></div>`:''}
  </section>`;
}

export function renderStatsPanel({state,stats}) {
  const defenses=[['shield','总护盾'],['armor','总装甲'],['antiAir','拦截威力']];
  const field=shieldRecovery(stats),arena=shieldRecovery(stats,true);
  const reduction=shielded=>['beam','kinetic'].map(type=>precise(effectiveReduction(stats,type,shielded))).join(' / ');
  const weaponRows=stats.weapons.map(w=>{
    const item=state.items.find(i=>i.id===w.id)||{type:w.type};
    return `<li><b>${esc(itemDisplayName(item))}</b><span>${MODE_NAMES[w.mode]} · ${weaponVolleyText(w)} · ${precise(w.interval)}s</span></li>`;
  });
  const defenseRows=stats.pointDefenses.map(gun=>{
    const item=state.items.find(i=>i.id===gun.id)||{type:gun.type};
    return `<li><b>${esc(itemDisplayName(item))}</b><span>威力 ${statValue('interceptPower',gun.interceptPower)} × ${statValue('antiAir',gun.antiAir)}</span><span>半径 ${precise(gun.interceptRange)} · ${energyValue(gun.interceptEnergyCost)} 电/发</span></li>`;
  });
  return `<div class="ship-overview" aria-label="舰船属性">
    ${renderFirepower(stats)}
    ${renderPower(stats)}
    <dl class="ship-defenses">
      ${defenses.map(([key,label])=>`<div><dt>${label}</dt><dd>${key==='antiAir'?formatDps(stats.interceptDps)+' / 秒':precise(stats[key])}</dd>
        <dd>${{armor:'实弹',shield:'光束',antiAir:'制导'}[key]}减伤 <b>${precise(stats[key+'Reduction'])}</b></dd></div>`).join('')}
    </dl>
    <dl class="ship-systems">
      ${stats.shield?'<div><dt>有盾减伤 · 光束 / 实弹</dt><dd>'+reduction(true)+'</dd></div>':''}
      <div><dt>无盾减伤 · 光束 / 实弹</dt><dd>${reduction(false)}</dd></div>
      ${stats.shield?`
        <div><dt>野外持续回盾</dt><dd>${precise(field.rate)} / 秒</dd></div>
        <div><dt>竞技场回盾</dt><dd>受击 ${precise(arena.delay)} 秒后 · ${precise(arena.rate)} / 秒</dd></div>`:''}
      ${stats.collisionReduction?'<div><dt>碰撞减伤</dt><dd>'+pct(stats.collisionReduction)+'%</dd></div>':''}
      ${defenseRows.length?`
        <div><dt>近防总射速</dt><dd>${statValue('antiAir',stats.antiAir)}</dd></div>
        <div><dt>最大拦截半径</dt><dd>${precise(stats.interceptRange)}</dd></div>
        <details class="weapon-list"><summary>查看近防明细 · ${defenseRows.length} 门</summary><ul>${defenseRows.join('')}</ul></details>`:''}
      <div><dt>驾驶智能</dt><dd>${AI_NAMES[stats.aiLevel]||AI_NAMES[1]} · 火控 +${pct(stats.aiDamageBonus)}%</dd></div>
      <div><dt>推进性能</dt><dd>${precise(stats.speed)}</dd></div>
      <div><dt>基础逃离概率</dt><dd>${pct(stats.escapeChance)}%</dd></div>
      ${stats.repair?`<div><dt>战后修复</dt><dd>${precise(stats.repair)}</dd></div>`:''}
    </dl>
    <section class="ship-volley">
      <div><span>启用武器</span><b>${stats.weaponCount} / ${stats.installedWeaponCount}</b></div>
      <div><span>单轮合计火力</span><strong>${precise(stats.beam+stats.kinetic+stats.missile)} FP</strong></div>
      ${['beam','kinetic','missile'].map(key=>{
        const count=stats.weapons.filter(w=>w.mode!=='off'&&w.family==='drone'&&w.attackType===key).reduce((n,w)=>n+w.droneCount,0);
        const drones=count?' · 含 '+count+' 架僚机':'';
        return `<div><span>${ITEM_STAT_LABELS[key]}${drones}</span><strong>${precise(stats[key])}</strong></div>`;
      }).join('')}
      ${weaponRows.length?`<details class="weapon-list"><summary>查看武器明细</summary><ul>${weaponRows.join('')}</ul></details>`:''}
    </section>
  </div>`;
}

export function renderShipOverview({ state, ui, stats }) {
  const { ship, hull } = state;
  const type=HULL_TYPES[normalizeHullType(ship.hullType)];
  const ability=abilityProfile(type.key,ship.upgrades?.ability);
  const seaworthy = hull/stats.maxHull > .6;
  return `<section class="panel ship-panel">
    <div class="ship-identity">
      <span class="tag" data-hint="${esc(type.abilityName)} · ${esc(ability.description)}">${type.name} · ${type.abilityName} Lv.${ability.level}</span>
      <span class="ship-condition ${seaworthy?'':'damaged'}">${seaworthy?'适航':'船体受损'}</span>
    </div>
    <h2 data-hint="${esc(ship.name)}号">${esc(ship.name)}<span>号</span></h2>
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
    ${preparing?renderEncounterIntel(state.encounter,{compact:true,state}):''}
    <div class="hangar-layout">
      <aside class="ship-inspector">${renderShipOverview({state,ui,stats})}${details}</aside>
      ${content}
    </div>`;
}
