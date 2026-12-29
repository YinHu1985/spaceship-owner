import test from 'node:test';
import assert from 'node:assert/strict';
import { renderBattleReport } from '../src/ui/views/battle-report.js';
import { renderBattleOutcome } from '../src/ui/views/battle-outcome.js';
import { createCombatTelemetry } from '../src/combat-telemetry.js';
import { createUIState, resetGameSelection } from '../src/ui/model.js';

test('battle reports render independent instances, actual damage and expandable definitions without advice or accuracy estimates', () => {
  const telemetry = createCombatTelemetry([{ id: 'first', type: 'beam', attackType: 'beam' }, { id: 'second', type: 'beam', attackType: 'beam' }]);
  telemetry.recordHit('first', { hullDamage: 7, shieldDamage: 3 });
  const report = { ...telemetry.snapshot(80), location: '<bad>& sector', outcome: 'escaped' };
  report.weapons[0].name = '<renamed>';
  const before = structuredClone(report), html = renderBattleReport(report);
  assert.match(html, /&lt;bad&gt;&amp; sector/);
  assert.match(html, /&lt;renamed&gt;/);
  assert.match(html, /#first/); assert.match(html, /#second/);
  assert.match(html, /成功撤离 · 1:20/);
  assert.match(html, /<details[^>]*><summary>统计口径/);
  assert.match(html, /<details[^>]*><summary>受击记录/);
  assert.doesNotMatch(html, /命中率|建议|评价/);
  assert.deepEqual(report, before);
});

test('result report links are optional for adapters without telemetry and can return to results', () => {
  const args = { state: { credits: 3, scrap: 0 }, before: { credits: 3, scrap: 0 }, result: { victory: true, kills: 1, bosses: 1 }, settlement: { message: 'ok' } };
  assert.doesNotMatch(renderBattleOutcome(args), /data-action="battle-report"/);
  const report = createCombatTelemetry().snapshot();
  assert.match(renderBattleOutcome({ ...args, result: { ...args.result, report } }), /data-report-source="result"/);
  assert.match(renderBattleReport(report, { returnToResult: true }), /data-action="battle-report-back"/);
});

test('energy breakdown is a fleet total of weapon fire and actual system usage, without empty categories',()=>{
  const report={totals:{energySpent:24.25,driveEnergyUsed:2,shieldUpkeepEnergyUsed:1.5,shieldRechargeEnergyUsed:0,interceptEnergyUsed:1.2}};
  const html=renderBattleReport(report);
  assert.match(html,/能耗明细 <span>全编队合计 28\.95/);
  assert.match(html,/武器<\/dt><dd>24\.25.*推进<\/dt><dd>2.*护盾维持<\/dt><dd>1\.5.*近防开火<\/dt><dd>1\.2/);
  assert.doesNotMatch(html,/护盾恢复|NaN|undefined/);
  const telemetry=createCombatTelemetry();
  telemetry.recordSystemEnergy('shieldRechargeEnergyUsed',.0021);
  const recharge=renderBattleReport(telemetry.snapshot());
  assert.match(recharge,/护盾恢复<\/dt><dd>0\.0021/);
  assert.doesNotMatch(recharge,/<dt>武器<\/dt>/);
  assert.doesNotMatch(renderBattleReport({totals:{energySpent:24.25}}),/能耗明细|NaN|undefined/);
});

test('recent report is UI-only and resets when starting or loading another campaign', () => {
  const state = { map: { currentId: 'n1' }, sector: 1 }, ui = createUIState(state);
  assert.equal(ui.lastBattleReport, null);
  ui.lastBattleReport = createCombatTelemetry().snapshot();
  resetGameSelection(ui, state);
  assert.equal(ui.lastBattleReport, null);
  assert.equal(state.lastBattleReport, undefined);
});
