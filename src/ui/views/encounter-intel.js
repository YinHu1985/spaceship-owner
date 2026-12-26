import { renderInstalledGrid } from './installed-grid.js';
import { getSectorInfo } from '../../campaign.js';
/** Shared preflight intelligence; reads the same immutable plan as the simulation. */
import { getEncounterPlan } from '../../encounter-plan.js';
import { bossLoadout, PART_NAMES } from '../../boss-parts.js';
import { enemyArt } from '../../enemy-art.js';
import { HULL_TYPES } from '../../hull-types.js';
import { CATALOG } from '../../catalog.js';
import { createEnemyLoadout } from '../../enemy-loadouts.js';
import { ENEMY_MODELS, getEnemyRank } from '../../enemy-types.js';
import { icon } from '../../art.js';
import { esc } from '../view-helpers.js';

const DEFENSES = Object.freeze({
  beam: { label: '护盾', icon: 'shield' },
  kinetic: { label: '装甲', icon: 'armor' },
  missile: { label: '防空', icon: 'target' },
});

function renderFittings(fit, model) {
  if(!fit)return '';
  const modules=new Map();
  for(const item of fit.items)modules.set(item.type,(modules.get(item.type)||0)+1);
  const names=[...modules].map(([type,count])=>{
    const module=CATALOG[type];
    return `<span style="color:${module.color}">${esc(module.name)}${count>1?' ×'+count:''}</span>`;
  }).join('');
  return `<details class="enemy-fitting">
    <summary>查看舰装</summary>
    <div class="enemy-fitting-list">${names}</div>
    ${renderInstalledGrid({state:fit,stats:fit.stats,preview:model.name+' · 舰装扫描'})}
  </details>`;
}

export function renderEncounterIntel(encounter, { compact = false } = {}) {
  if (!encounter) return '';
  const plan = getEncounterPlan(encounter);
  const rank = getEnemyRank(encounter.sector,encounter.danger,encounter.difficulty).index;
  return `<section class="encounter-intel${compact ? ' encounter-intel-compact' : ''}" aria-label="战前情报"><div class="encounter-intel-heading"><span>${encounter.occupation?'AI 占领军 · 10 级':compact ? '战斗准备' : '交战类型'}</span><strong>${esc(plan.label)}</strong></div>${compact ? '' : `<p>${esc(plan.summary)}${encounter.occupation?' 胜利后可安全停靠本次；逃离将撤回上一处航行地点。':''}</p>`}<ol class="encounter-boss-list" aria-label="首领防护情报">${plan.bosses.map((boss, index) => {
    const defense = DEFENSES[boss.defenseType];
    const model=ENEMY_MODELS[boss.modelId],parts=bossLoadout(encounter,index,boss.modelId);
    const marked=parts.find(p=>p.tagged);
    const fit=compact?null:createEnemyLoadout({modelId:model.id,parts,difficulty:encounter.difficulty??getSectorInfo(encounter.sector||1).difficulty});
    const hull=HULL_TYPES[fit?.ship.hullType];
    const salvage=fit?.hardpoints.find(slot=>slot.index===parts.indexOf(marked));
    const hint=model.survival?'展开后 25 秒自毁 · 无需击中':(hull?hull.name+' · ':'')+model.role+' · '+parts.length+' 个部件';
    const art=compact?'':enemyArt(model.id,rank,{parts,defenseType:boss.defenseType});
    const detail=compact?'':`<small>${esc(hint)}</small>${marked?`<small class="salvage-tag">◇ 可回收 · ${PART_NAMES[marked.kind]}${salvage?' · '+CATALOG[salvage.itemType].name:''}</small>`:''}`;
    return `<li><div class="encounter-boss-line"><span class="encounter-boss-order">${String(index + 1).padStart(2, '0')}</span>${art}<span class="encounter-boss-name">${esc(ENEMY_MODELS[boss.modelId]?.name || boss.modelId)}${detail}</span><strong class="encounter-defense defense-${boss.defenseType}">${icon(defense.icon, 14)}${defense.label}${encounter.finalBoss ? '主导 · 复合防御' : plan.battleType === 'fortified' ? '特化' : '防护'}</strong></div>${renderFittings(fit,model)}</li>`;
  }).join('')}</ol></section>`;
}
