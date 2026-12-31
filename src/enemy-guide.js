import { inspectEnemy } from './ui/views/hull-inspection.js';
import { SALVAGE_HULLS } from './fleet-rules.js';
import { icon } from './art.js';
import { ENEMY_HULL_TYPES, ENEMY_MODELS, ENEMY_RANKS, WILD_MODELS } from './enemy-types.js';
import { HULL_TYPES } from './hull-types.js';
import { enemyArt, defenseBadgeArt } from './enemy-art.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const ATTACK_NAMES = {beam:'光束',kinetic:'实弹',missile:'导弹'};
const DEFENSES = {
  beam:{name:'护盾特化',color:'#7cf5ee'},
  kinetic:{name:'装甲特化',color:'#ffcb7b'},
  missile:{name:'防空特化',color:'#ff857b'},
};

function defenseLabel(type) {
  const defense=DEFENSES[type];
  return defense?`<span class="enemy-defense-key" style="--defense-color:${defense.color}">${defenseBadgeArt(type)}${defense.name}</span>`:'<span class="enemy-defense-none">基础减伤 0</span>';
}

function modelCard(model,rank,embedded=false) {
  const hull=HULL_TYPES[ENEMY_HULL_TYPES[model.id]];
  const recovered=HULL_TYPES[SALVAGE_HULLS[model.id]];
  const drop=recovered?'　可回收 '+recovered.name+'零件':'';
  const badge=model.family?(model.boss?'首领':''):model.major?(model.final?'最终 Boss':'大型 Boss'):hull?.name;
  return `<article class="enemy-guide-card${model.boss?' boss':''}${model.major?' major':''}${model.supply?' supply':''}${model.surface?' surface':''}" data-enemy-model="${model.id}">
    <div class="enemy-guide-model-art">${enemyArt(model.id,rank,{defenseType:model.defenseType,shieldActive:true})}${model.family?'':inspectEnemy(model,rank)}<span class="enemy-guide-fire-type">${icon(model.supply?'cargo':model.attackType,13)}${model.family==='beasts'?'冲撞':model.supply?'战利品运输':ATTACK_NAMES[model.attackType]}</span>${badge?`<span class="enemy-guide-class">${badge}</span>`:''}</div>
    <div class="enemy-guide-model-copy"><div class="enemy-guide-model-heading"><h4>${escape(model.name)}</h4><span>${escape(model.role)}</span></div>${embedded?'':`<p>${escape(model.description+drop)}</p>`}<div class="enemy-guide-defense">${defenseLabel(model.defenseType)}</div>${embedded?`<details class="enemy-tactical-details"><summary>${model.major?'攻击阶段':model.surface?'地面行为':model.supply?'掉落规则':'攻击方式'}</summary><p>${escape(model.description+drop)}</p></details>`:''}</div>
  </article>`;
}

/** Shared combat silhouettes, recolored without changing their functional identity. */
export function renderEnemyGuide(rank=0,{embedded=false}={}) {
  const selected=ENEMY_RANKS[Number.isInteger(rank)&&rank>=0&&rank<ENEMY_RANKS.length?rank:0];
  const models=Object.values(ENEMY_MODELS);
  const groups=[
    {title:'普通敌机',short:'巡逻机 / 运输机',note:'空中单位是敌军主力；普通机可附带特化防御，运输机携带额外物资。',models:models.filter(model=>!model.boss&&!model.surface&&!model.object&&!model.support)},
    {title:'战场支援与障碍',short:'支援艇 / 可破坏目标',note:'部分敌机为友军提供支援。航道障碍和大型弹头可以直接击毁。',models:models.filter(model=>model.support||model.object)},
    {title:'地面防御',short:'固定炮台 / 机动车辆',note:'少量部署于平台或陆地，舰船可从上空飞越；底座固定，炮塔追踪目标。',models:models.filter(model=>model.surface)},
    {title:'Boss 舰船',short:'指挥舰 / 大型 / 最终',note:'战前可扫描舰装。保留标记部件可回收独立配装，摧毁后仅回收改造材料。',models:models.filter(model=>model.boss)},
    {title:'太空生物',short:'扑击 / 围猎',note:'收翼后锁定，横向躲避。巨兽扑空后会暴露弱点。',models:Object.values(WILD_MODELS).filter(m=>m.family==='beasts')},
    {title:'晶核怪物',short:'晶刺 / 折射',note:'金色尖端预告晶刺，紫色分叉预告折射光束。',models:Object.values(WILD_MODELS).filter(m=>m.family==='crystal')},
  ];
  return `<div class="enemy-guide${embedded?' enemy-guide-embedded':''}" style="--enemy-rank-color:${selected.color}">${embedded?'':`<div class="enemy-guide-heading"><span class="eyebrow">COMBAT / IDENTIFICATION</span><h2>敌舰识别</h2><p>轮廓识别职能，机体涂装表示强度，弹丸颜色表示攻击类别。盾牌标识主防护方向，装甲也可能削弱光束，护盾在生效时也可削弱实弹。</p></div>`}
    <div class="enemy-guide-paint"><div class="enemy-guide-paint-label"><span>强度涂装</span><small>弱 → 强</small></div><div class="enemy-guide-ranks" role="group" aria-label="预览敌舰强度涂装">${ENEMY_RANKS.map(tier=>`<button type="button" data-action="enemy-guide-rank" data-rank="${tier.index}" style="--rank-color:${tier.color}" aria-pressed="${tier.index===selected.index}" aria-label="预览${escape(tier.name)}涂装"><i aria-hidden="true"></i><span>${escape(tier.name)}</span></button>`).join('')}</div></div>
    <div class="enemy-guide-defense-legend"><span>独立防御标识</span>${Object.keys(DEFENSES).map(defenseLabel).join('')}</div>
    ${groups.map(group=>`<section class="enemy-guide-group" aria-label="${group.title}"><div class="enemy-guide-group-heading"><h3>${group.title}<b>${group.models.length}</b></h3><span>${embedded?group.short:group.note}</span></div><div class="enemy-guide-grid">${group.models.map(model=>modelCard(model,selected.index,embedded)).join('')}</div></section>`).join('')}
    ${embedded?'':`<nav class="enemy-guide-footer" aria-label="相关说明"><button type="button" class="btn subtle context-help" data-action="context-help" data-topic="battle">${icon('help',15)}战斗操作说明</button></nav>`}
  </div>`;
}
