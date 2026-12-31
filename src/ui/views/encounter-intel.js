import { renderInstalledGrid } from './installed-grid.js';
import { getSectorInfo } from '../../campaign.js';
import { REPULSE_STEPS } from '../../campaign-pressure.js';
/** Shared preflight intelligence; reads the same immutable plan as the simulation. */
import { getEncounterPlan } from '../../encounter-plan.js';
import { bossLoadout, PART_NAMES, recoverPart } from '../../boss-parts.js';
import { enemyArt } from '../../enemy-art.js';
import { HULL_TYPES } from '../../hull-types.js';
import { itemRarity } from '../../item-presentation.js';
import { gearPreview } from './equipment-stats.js';
import { CATALOG } from '../../catalog.js';
import { createEnemyLoadout } from '../../enemy-loadouts.js';
import { getEnemyModel, getEnemyRank } from '../../enemy-types.js';
import { icon } from '../../art.js';
import { esc } from '../view-helpers.js';
import { encounterIdentity } from './contact-intel.js';

const DEFENSES = Object.freeze({
  beam: { label: '护盾', icon: 'shield' },
  kinetic: { label: '装甲', icon: 'armor' },
  missile: { label: '防空', icon: 'target' },
});

function renderFittings(fit, model) {
  if(!fit)return '';
  const modules=new Map();
  for(const item of fit.items){
    if(!modules.has(item.type))modules.set(item.type,{item,count:0});
    modules.get(item.type).count++;
  }
  const names=[...modules.values()].map(({item,count})=>{
    const module=CATALOG[item.type],quality=itemRarity(item);
    return `<span ${gearPreview(item)} style="color:${quality.color}">${quality.label} · ${esc(module.name)}${count>1?' ×'+count:''}</span>`;
  }).join('');
  return `<details class="enemy-fitting">
    <summary>查看舰装</summary>
    <small>军用预设 · 舰装与词条不直接掉落</small>
    <div class="enemy-fitting-list">${names}</div>
    ${renderInstalledGrid({state:fit,stats:fit.stats,preview:model.name+' · 舰装扫描'})}
  </details>`;
}

export function renderEncounterIntel(encounter, { compact = false, state } = {}) {
  if (!encounter) return '';
  const plan = getEncounterPlan(encounter);
  const rank = getEnemyRank(encounter.sector,encounter.danger,encounter.difficulty).index;
  const identity = encounter.occupation ? `AI 占领军 · ${encounter.difficulty} 级` :
    encounterIdentity(encounter,state) || (compact ? '战斗准备' : '交战类型');
  const gate=!compact && encounter.troopId==='warden' && state?.map.nodes.find(n=>n.wardenId && n.wardenId===encounter.nodeId);
  const warning=gate && !state.contracts?.active.some(job=>job.kind==='bounty' && job.sector===state.sector && job.originId===gate.id)
    ? `<p class="journal-danger">尚未在${esc(gate.name)}接取悬赏。现在击破目标将无法领取赏金。</p>` : '';
  return `<section class="encounter-intel${compact ? ' encounter-intel-compact' : ''}" aria-label="战前情报"><div class="encounter-intel-heading"><span>${esc(identity)}</span><strong>${esc(plan.label)}</strong></div>${warning}${compact ? '' : `<p>${esc(plan.summary)}${encounter.occupation?` 跟随炮阵缺口移动，击毁两艘指挥舰。击退后入侵暂停，可安全通行 ${REPULSE_STEPS} 周。逃离只会撤回上一处地点。`:''}</p>`}<ol class="encounter-boss-list" aria-label="首领防护情报">${plan.bosses.map((boss, index) => {
    const defense = DEFENSES[boss.defenseType];
    const model=getEnemyModel(boss.modelId),parts=model.family?[]:bossLoadout(encounter,index,boss.modelId);
    const marked=parts.find(p=>p.tagged);
    const fit=compact||model.family?null:createEnemyLoadout({modelId:model.id,parts,difficulty:encounter.difficulty??getSectorInfo(encounter.sector||1).difficulty});
    const hull=HULL_TYPES[fit?.ship.hullType];
    const salvage=recoverPart(parts);
    const hint=model.family?model.role+' · '+(model.family==='beasts'?'扑空后反击':'避开折射点'):model.survival?'展开后 25 秒自毁 · 无需击中':(hull?hull.name+' · ':'')+model.role+' · '+parts.length+' 个部件';
    const art=compact?'':enemyArt(model.id,rank,{parts,defenseType:boss.defenseType});
    const detail=compact?'':`<small>${esc(hint)}</small>${marked?`<small class="salvage-tag">◇ 可回收 · ${PART_NAMES[marked.kind]} · ${esc(CATALOG[salvage].name)}（独立抽取词条）</small>`:''}`;
    return `<li><div class="encounter-boss-line"><span class="encounter-boss-order">${String(index + 1).padStart(2, '0')}</span>${art}<span class="encounter-boss-name">${esc(model.name)}${detail}</span><strong class="encounter-defense defense-${boss.defenseType}">${icon(defense.icon, 14)}${defense.label}${model.final ? '主导 · 复合防御' : plan.battleType === 'fortified' ? '特化' : '防护'}</strong></div>${renderFittings(fit,model)}</li>`;
  }).join('')}</ol></section>`;
}
