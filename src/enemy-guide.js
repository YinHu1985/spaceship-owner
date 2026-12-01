import { icon } from './art.js';
import { ENEMY_MODELS, ENEMY_RANKS } from './enemy-types.js';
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
  return `<article class="enemy-guide-card${model.boss?' boss':''}${model.major?' major':''}${model.supply?' supply':''}" data-enemy-model="${model.id}">
    <div class="enemy-guide-model-art">${enemyArt(model.id,rank,{defenseType:model.defenseType,shieldActive:true})}<span class="enemy-guide-fire-type">${icon(model.supply?'cargo':model.attackType,13)}${model.supply?'战利品运输':ATTACK_NAMES[model.attackType]}</span>${model.major?`<span class="enemy-guide-class">${model.final?'最终 Boss':'大型 Boss'}</span>`:''}</div>
    <div class="enemy-guide-model-copy"><div class="enemy-guide-model-heading"><h4>${escape(model.name)}</h4><span>${escape(model.role)}</span></div>${embedded?'':`<p>${escape(model.description)}</p>`}<div class="enemy-guide-defense">${defenseLabel(model.defenseType)}</div>${embedded&&(model.major||model.supply)?`<details class="enemy-tactical-details"><summary>${model.major?'攻击阶段':'掉落规则'}</summary><p>${escape(model.description)}</p></details>`:''}</div>
  </article>`;
}

/** Shared combat silhouettes, recolored without changing their functional identity. */
export function renderEnemyGuide(rank=0,{embedded=false}={}) {
  const selected=ENEMY_RANKS[Number.isInteger(rank)&&rank>=0&&rank<ENEMY_RANKS.length?rank:0];
  const models=Object.values(ENEMY_MODELS);
  return `<div class="enemy-guide${embedded?' enemy-guide-embedded':''}" style="--enemy-rank-color:${selected.color}">${embedded?'':`<div class="enemy-guide-heading"><span class="eyebrow">COMBAT / IDENTIFICATION</span><h2>敌舰识别</h2><p>轮廓识别职能，机体涂装表示强度；弹丸颜色仍表示攻击类别。</p></div>`}
    <div class="enemy-guide-paint"><div class="enemy-guide-paint-label"><span>强度涂装</span><small>弱 → 强</small></div><div class="enemy-guide-ranks" role="group" aria-label="预览敌舰强度涂装">${ENEMY_RANKS.map(tier=>`<button type="button" data-action="enemy-guide-rank" data-rank="${tier.index}" style="--rank-color:${tier.color}" aria-pressed="${tier.index===selected.index}" aria-label="预览${escape(tier.name)}涂装"><i aria-hidden="true"></i><span>${escape(tier.name)}</span></button>`).join('')}</div></div>
    <div class="enemy-guide-defense-legend"><span>独立防御标识</span>${Object.keys(DEFENSES).map(defenseLabel).join('')}</div>
    ${[[false,'普通敌机','普通机可出现附带防御标识的特化版本；运输机携带额外物资。'],[true,'Boss 舰船','保留六类指挥舰；重型主炮舰与最终防卫中枢有独立攻击阶段。']].map(([boss,title,note])=>`<section class="enemy-guide-group" aria-label="${title}"><div class="enemy-guide-group-heading"><h3>${title}<b>${models.filter(model=>model.boss===boss).length}</b></h3><span>${embedded?(boss?'指挥舰 / 大型 / 最终':'巡逻机 / 运输机'):note}</span></div><div class="enemy-guide-grid">${models.filter(model=>model.boss===boss).map(model=>modelCard(model,selected.index,embedded)).join('')}</div></section>`).join('')}
    ${embedded?'':`<nav class="enemy-guide-footer" aria-label="相关说明"><button type="button" class="btn subtle context-help" data-action="context-help" data-topic="battle">${icon('help',15)}战斗操作说明</button></nav>`}
  </div>`;
}
