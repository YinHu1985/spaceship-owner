import { icon } from '../../art.js';
import { button, esc, fmt } from '../view-helpers.js';

const percent=fraction=>(fraction*100).toFixed(1)+'%';

export function renderArenaResult(opponent, result, receipt) {
  const won=receipt.outcome==='victory', refund=receipt.outcome==='draw';
  const scores=result.arena?.scores;
  const decision={knockout:refund?'同时击毁':won?'击毁对手':'模拟船体耗尽',time:'限时判定',forfeit:'中途退赛'}[result.arena?.reason];
  return `<div class="result-symbol ${won?'':'defeat'}">${icon(won?'check':'shield',40)}</div>
    <div class="eyebrow">ARENA / 1 VS 1</div><h2>${receipt.title}</h2>
    <p>${esc(opponent.name)}号 · ${decision||'模拟对战'}${scores?` · 船体 ${percent(scores.own)} 对 ${percent(scores.rival)}`:''}</p>
    ${opponent.testOnly?'<p>测试对战 · 无门票与奖金</p>':`<div class="encounter-facts">
      <div><span>门票</span><strong>−${fmt(opponent.fee)}</strong></div>
      <div><span>${refund?'退票':'奖金'}</span><strong>${fmt(receipt.paid)}</strong></div>
      <div><span>净收益</span><strong>${receipt.net>0?'+':''}${fmt(receipt.net)}</strong></div>
    </div>`}
    <div class="loot-summary"><span>${icon('ship',18)} 实舰未受损</span></div>
    ${button('close-modal','返回竞技场','home','primary wide')}
    ${result.report?button('battle-report','查看战斗统计','','subtle wide result-report-button','data-report-source="result"'):''}`;
}

export function renderRivalIntel(rival) {
  const bar=(label,value,max,color)=>max>0?`<small>${label} ${fmt(value)} / ${fmt(max)}</small>
    <div class="progress-track ${color}"><i style="width:${100*value/max}%"></i></div>`:'';
  return `<div class="boss-card"><span>对手 · ${rival.level} 级</span><strong>${esc(rival.name)}号</strong>
    ${rival.ability?`<small class="boss-phase">${esc(rival.ability.name)} · ${rival.ability.active?'生效中':rival.ability.canUse?'就绪':Math.ceil(rival.ability.cooldownRemaining)+'s'}</small>`:''}
    ${bar('护盾',rival.shield,rival.maxShield,'blue')}${bar('船体',rival.hull,rival.maxHull,'')}</div>`;
}
