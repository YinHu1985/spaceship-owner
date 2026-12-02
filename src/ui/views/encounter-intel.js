/** Shared preflight intelligence; reads the same immutable plan as the simulation. */
import { getEncounterPlan } from '../../encounter-plan.js';
import { ENEMY_MODELS } from '../../enemy-types.js';
import { icon } from '../../art.js';
import { esc } from '../view-helpers.js';

const DEFENSES = Object.freeze({
  beam: { label: '护盾', icon: 'shield' },
  kinetic: { label: '装甲', icon: 'armor' },
  missile: { label: '防空', icon: 'target' },
});

export function renderEncounterIntel(encounter, { compact = false } = {}) {
  if (!encounter) return '';
  const plan = getEncounterPlan(encounter);
  return `<section class="encounter-intel${compact ? ' encounter-intel-compact' : ''}" aria-label="战前情报"><div class="encounter-intel-heading"><span>${compact ? '战斗准备' : '交战类型'}</span><strong>${esc(plan.label)}</strong></div>${compact ? '' : `<p>${esc(plan.summary)}</p>`}<ol class="encounter-boss-list" aria-label="首领防护情报">${plan.bosses.map((boss, index) => {
    const defense = DEFENSES[boss.defenseType];
    return `<li><span class="encounter-boss-order">${String(index + 1).padStart(2, '0')}</span><span class="encounter-boss-name">${esc(ENEMY_MODELS[boss.modelId]?.name || boss.modelId)}</span><strong class="encounter-defense defense-${boss.defenseType}">${icon(defense.icon, 14)}${defense.label}${encounter.finalBoss ? '主导 · 复合防御' : plan.battleType === 'fortified' ? '特化' : '防护'}</strong></li>`;
  }).join('')}</ol></section>`;
}
