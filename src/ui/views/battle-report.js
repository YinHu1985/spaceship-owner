/** Battle reports contain facts only; display formatting never changes telemetry. */
import { CATALOG } from '../../domain.js';
import { energyValue } from '../../item-presentation.js';
import { esc, fmt, precise, button } from '../view-helpers.js';

const attacks = { beam: '光束', kinetic: '实弹', missile: '导弹', collision: '碰撞', other: '其他' };
const outcomes = { active: '战斗暂停', victory: '战斗胜利', defeat: '救援撤离', escaped: '成功撤离',
  'arena-victory':'对战获胜', 'arena-defeat':'对战失利', 'arena-draw':'平局', 'arena-forfeit':'已认输' };
const duration = seconds => `${Math.floor((seconds || 0) / 60)}:${String(Math.floor((seconds || 0) % 60)).padStart(2, '0')}`;

function renderEnergyReport(totals) {
  // The original energySpent field is still the sum of the weapon rows.
  // Only reports with recorded system usage need a separate breakdown.
  const systems=[
    ['推进',totals.driveEnergyUsed],
    ['护盾维持',totals.shieldUpkeepEnergyUsed],
    ['护盾恢复',totals.shieldRechargeEnergyUsed],
    ['近防开火',totals.interceptEnergyUsed],
  ].filter(([,cost])=>cost>0);
  if(!systems.length)return '';
  const rows=totals.energySpent>0?[['武器',totals.energySpent],...systems]:systems;
  const total=rows.reduce((sum,[,cost])=>sum+cost,0);
  return `<details class="combat-report-section"><summary>能耗明细 <span>全编队合计 ${energyValue(total)}</span></summary>
    <dl class="combat-report-summary combat-report-energy">${rows.map(([label,cost])=>
      `<div><dt>${label}</dt><dd>${energyValue(cost)}</dd></div>`).join('')}</dl>
  </details>`;
}

function renderDefenseReport(rows) {
  if(!rows?.length)return '';
  return `<details class="combat-report-section" open><summary>近防记录 <span>${rows.length} 门开火</span></summary>
    <div class="combat-report-table-scroll" tabindex="0" aria-label="各近防炮战斗统计">
      <table class="combat-report-table combat-report-incoming"><thead><tr>
        <th scope="col">近防炮</th><th scope="col">开火</th><th scope="col">击落</th><th scope="col">削减耐久</th><th scope="col">耗能</th>
      </tr></thead><tbody>${rows.map(row=>`<tr>
        <th scope="row">${esc(row.name || CATALOG[row.type]?.name || '近防炮')}<small>#${esc(String(row.id).slice(-8))}</small></th>
        <td>${fmt(row.shots)}</td><td>${fmt(row.kills)}</td><td>${precise(row.damage)}</td><td>${energyValue(row.energySpent)}</td>
      </tr>`).join('')}</tbody></table>
    </div>
  </details>`;
}

export function renderBattleReport(report, { returnToResult = false } = {}) {
  const totals = report.totals || {};
  const rows = report.weapons || [];
  const incoming = report.incoming || [];
  const lostHull = incoming.reduce((sum, row) => sum + row.hullDamage, 0);
  const lostShield = incoming.reduce((sum, row) => sum + row.shieldDamage, 0);
  return `<div class="eyebrow">COMBAT RECORD</div><h2>战斗统计</h2>
    <div class="combat-report-context"><span>${esc(report.location || '')}</span><span>${outcomes[report.outcome] || outcomes.active} · ${duration(report.elapsed)}</span></div>
    <dl class="combat-report-summary">
      <div><dt>有效伤害</dt><dd>${precise(totals.damage)}</dd></div><div><dt>武器击毁</dt><dd>${fmt(totals.kills)}</dd></div>
      <div><dt>损失护盾 / 船体</dt><dd>${precise(lostShield)} / ${precise(lostHull)}</dd></div>
      <div><dt>拦截 / 清弹</dt><dd>${fmt(report.intercepted)} / ${fmt(report.clearedProjectiles)}</dd></div>
    </dl>
    <details class="combat-report-section" open><summary>武器记录 <span>${rows.length} 件</span></summary>
      <div class="combat-report-table-scroll" tabindex="0" aria-label="各武器战斗统计，可横向滚动"><table class="combat-report-table"><thead><tr><th scope="col">武器实例</th><th scope="col">开火 / 弹体</th><th scope="col">命中 / 击毁</th><th scope="col">有效伤害</th><th scope="col">被固定减伤</th><th scope="col">耗能</th><th scope="col">供能等待</th></tr></thead><tbody>${rows.map(row => `<tr><th scope="row">${esc(row.name || CATALOG[row.type]?.name || row.type || '未知武器')}<small>${esc(attacks[row.attackType] || '')} · #${esc(String(row.id).slice(-8))}</small></th><td>${fmt(row.shots)} / ${fmt(row.projectiles)}</td><td>${fmt(row.hits)} / ${fmt(row.kills)}</td><td>${precise(row.damage)}<small>盾 ${precise(row.shieldDamage)} · 体 ${precise(row.hullDamage)}</small></td><td>${precise(row.blocked)}</td><td>${precise(row.energySpent)}</td><td>${precise(row.energyStarvedSeconds)}s</td></tr>`).join('') || '<tr><td colspan="7" class="combat-report-empty">没有已装备武器</td></tr>'}</tbody></table></div>
    </details>
    ${renderDefenseReport(report.pointDefenses)}
    ${renderEnergyReport(totals)}
    <details class="combat-report-section"><summary>受击记录 <span>盾 ${precise(lostShield)} · 体 ${precise(lostHull)}</span></summary>
      <div class="combat-report-table-scroll" tabindex="0" aria-label="按攻击来源统计受击"><table class="combat-report-table combat-report-incoming"><thead><tr><th scope="col">攻击来源</th><th scope="col">命中次数</th><th scope="col">护盾损失</th><th scope="col">船体损失</th><th scope="col">固定减伤</th></tr></thead><tbody>${incoming.map(row => `<tr><th scope="row">${attacks[row.type] || attacks.other}${row.source==='occupation'?'<small>封锁炮阵</small>':''}</th><td>${fmt(row.hits)}</td><td>${precise(row.shieldDamage)}</td><td>${precise(row.hullDamage)}</td><td>${precise(row.blocked)}</td></tr>`).join('') || '<tr><td colspan="5" class="combat-report-empty">本场尚未受击</td></tr>'}</tbody></table></div>
    </details>
    <details class="combat-report-section combat-report-definitions"><summary>统计口径</summary><p>武器与拦截记录涵盖全编队，受击与损失仅统计旗舰。每件武器单独记录，无人机的光束计入所属机舱。轴向粒子炮、过载冲撞和自带舰载机各自统计。每轮发射计一次开火。弹体数只统计实际生成的飞行弹体，持续光束与 EMP 不生成弹体。命中包括波纹击中的每个目标、持续光束的每次伤害结算和 EMP 命中的目标。</p><p>有效伤害只计实际扣除的护盾与船体，过量伤害不计。“被固定减伤”记录敌方防御抵消的伤害。供能等待按武器分别计时，只计自动武器冷却结束后因电量不足或等待能源分配而停火的时间，手动等待、关闭与暂停不计。每门近防炮按开火次数耗电，削减耐久只计实际扣除的部分。击落归最后一炮。拦截包括近防击落的导弹、环绕护盾和舰载机挡下的弹体。清弹来自 EMP。时间均为战斗内时间。</p></details>
    <div class="combat-report-actions">${button(returnToResult ? 'battle-report-back' : 'close-modal', returnToResult ? '返回战斗结果' : '关闭统计', '', 'subtle')}</div>`;
}
