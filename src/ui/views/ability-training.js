import { icon } from '../../art.js';
import { dockRestriction } from '../../fleet.js';
import { abilityMilestones, abilityUpgradeRows } from '../../hull-abilities.js';
import { HULL_TYPES } from '../../hull-types.js';
import { getOfficer } from '../../officers.js';
import { getUpgradeInfo } from '../../shipyard.js';
import { button, esc, fmt } from '../view-helpers.js';

function trainingDetails(state,confirming=false) {
  const info=getUpgradeInfo(state,'ability');
  const {level,maxed,scrap,ownedScrap}=info;
  const {hullType}=state.ship;
  const reason=dockRestriction(state,'训练舰载 AI');
  const blocked=maxed?'已满级':reason?'需港口服务':ownedScrap<scrap?'日志不足':'';
  const rows=abilityUpgradeRows(hullType,level).map(({label,current,next})=>
    `<div><dt>${label}</dt><dd>${current}${next?` → <b>${next}</b>`:''}</dd></div>`);
  const bonuses=abilityMilestones(hullType).filter(m=>!confirming||m.level===level+1).map(m=>{
    const unlocked=level>=m.level;
    const status=unlocked?'unlocked':m.level===level+1?'next':'';
    return `<div class="${status}"><b>Lv.${m.level}</b><span>${m.description}</span>${unlocked?icon('check',15):''}</div>`;
  });
  return {
    ...info,reason,blocked,officer:getOfficer(hullType),name:HULL_TYPES[hullType].abilityName,
    progress:`Lv.${level}${maxed?'':' → Lv.'+(level+1)}`,
    effects:`<dl class="training-values">${rows.join('')}</dl>`+
      (bonuses.length?`<div class="training-bonuses">${bonuses.join('')}</div>`:''),
  };
}

export function renderTrainingCard(state) {
  const {name,officer,progress,effects,blocked,reason,maxed,scrap,ownedScrap}=trainingDetails(state);
  return `<section class="panel ability-training" style="--voice:${officer.color}">
    <div>
      <header>
        <span class="officer-face"><img src="${officer.portrait}" alt=""></span>
        <div><small>舰载 AI 训练 · ${esc(officer.name)}</small><h2>${name} <span>${progress}</span></h2></div>
      </header>
      ${effects}
    </div>
    <div class="maintenance-action">
      ${maxed?'已完成全部训练':`<span class="training-cost${ownedScrap<scrap?' cost-short':''}" data-cost="ability">
        ${icon('operations',16)} 运行日志 <b>${fmt(ownedScrap)} / ${fmt(scrap)}</b>
      </span>`}
      ${button('upgrade',blocked||'训练 AI','cpu','subtle wide',`data-key="ability" ${blocked?'disabled':''} ${reason&&!maxed?`data-hint="${esc(reason)}"`:''}`)}
    </div>
  </section>`;
}

export function renderTrainingQuote(state) {
  const {name,officer,progress,effects,blocked,level,maxed,scrap,ownedScrap}=trainingDetails(state,true);
  const attrs=`data-key="ability" data-ship-id="${esc(state.ship.id)}" data-level="${level}" ${blocked?'disabled':''}`;
  return `<div class="eyebrow">${esc(state.ship.name)}号 · 舰载 AI 训练</div>
    <h2>${name} · ${progress}</h2>
    ${maxed?'':`<p>将 <b>${fmt(scrap)} 份运行日志</b>交给${esc(officer.name)}，提升本舰的「${name}」。</p>`}
    ${effects}
    ${maxed||blocked?'':`<p>剩余运行日志 · ${fmt(ownedScrap)} → ${fmt(ownedScrap-scrap)}</p>`}
    <div class="modal-actions">
      ${button('buy-upgrade',blocked||'确认训练','cpu','primary',attrs)}
      ${button('close-modal','取消','','subtle')}
    </div>`;
}
