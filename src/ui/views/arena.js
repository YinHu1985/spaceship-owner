import { inspectShip } from './hull-inspection.js';
/** The challenger card and its loadout both describe the ship used by the duel. */
import { getArenaOpponents, createArenaRival } from '../../arena-roster.js';
import { HULL_TYPES } from '../../hull-types.js';
import { ARENA_SECONDS } from '../../arena-combat.js';
import { icon, moduleArt, shipArt } from '../../art.js';
import { renderContactRail } from '../../docking-ui.js';
import { itemDisplayName } from '../../item-presentation.js';
import { gearPreview } from './equipment-stats.js';
import { computeStats } from '../../ship-stats.js';
import { renderFlightControls } from './battle.js';
import { esc, fmt, precise, button, panelHead, rarityStyle } from '../view-helpers.js';

function roster(current, opponents) {
  const cards=opponents.map(opponent=>{
    const selected=current.id===opponent.id;
    return `<button type="button" class="contact-person" data-action="arena-select"
      data-opponent="${esc(opponent.id)}" aria-pressed="${selected}">
      <span class="contact-face" aria-hidden="true">${shipArt(opponent)}</span>
      <span class="contact-copy">
        <strong>${esc(opponent.name)}号</strong>
        <span class="contact-role">${esc(opponent.style)}</span>
        <span class="arena-level">${opponent.testOnly?'测试 · '+HULL_TYPES[opponent.hullType].name:'难度 '+opponent.level}</span>
      </span>
      <span class="contact-open" aria-hidden="true">${selected?'已选':'选择'} ${icon(selected?'check':'chevron',12)}</span>
    </button>`;
  });
  return renderContactRail(cards,{title:'选择对手'});
}

function contender(ship) {
  return `<div class="arena-contender">
    <div class="arena-berth">${shipArt(ship)}${inspectShip(ship)}</div>
    <strong data-hint="${esc(ship.name)}号">${esc(ship.name)}号</strong>
  </div>`;
}

const attributes=[
  ['maxHull','船体上限'], ['shield','护盾容量'], ['shieldReduction','护盾减光束'], ['shieldKineticReduction','护盾减实弹'],
  ['armorReduction','装甲减实弹'], ['armorBeamReduction','装甲减光束'], ['antiAirReduction','制导减伤'], ['interceptDps','拦截威力/秒'], ['totalDps','账面 DPS'],
];
function matchup(player, rival) {
  return `<dl class="arena-stats">${attributes.map(([key,label])=>{
    const scale=Math.max(player[key],rival[key])||1;
    const side=value=>`<dd><span>${precise(value)}</span><i aria-hidden="true" style="--amount:${100*value/scale}%"></i></dd>`;
    return `<div><dt>${label}</dt>${side(player[key])}${side(rival[key])}</div>`;
  }).join('')}</dl>`;
}

function loadout(current, rival, stats) {
  const equipment=new Map();
  for (const item of rival.items) {
    if (!equipment.has(item.type)) equipment.set(item.type,{item,count:0});
    equipment.get(item.type).count++;
  }
  return `<aside class="panel arena-loadout">
    ${panelHead(current.name+'号 · '+current.style)}
    <p><b>${HULL_TYPES[rival.ship.hullType].name} · ${HULL_TYPES[rival.ship.hullType].abilityName}</b><br>${esc(current.description)}</p>
    <ul aria-label="对手舰装">${Array.from(equipment.values(),({item,count})=>`
      <li style="${rarityStyle(item)}" ${gearPreview(item)}>${moduleArt(item.type)} ${esc(itemDisplayName(item))}
        ${count>1?`<b>× ${count}</b>`:''}</li>`).join('')}
    </ul>
    <dl class="arena-systems">
      <div><dt>储能</dt><dd>${precise(stats.energy)}</dd></div>
      <div><dt>供能 / 秒</dt><dd>${precise(stats.regen)}</dd></div>
      <div><dt>推进性能</dt><dd>${precise(stats.speed)}</dd></div>
    </dl>
  </aside>`;
}

export function renderArena({state,ui,stats=computeStats(state),back=''}) {
  const opponents=getArenaOpponents(ui.testMode);
  const current=opponents.find(opponent=>opponent.id===ui.arenaOpponentId)||opponents[0];
  const rival=createArenaRival(current.id),rivalStats=computeStats(rival);
  const funded=state.credits>=current.fee;
  return `<div class="arena-lobby" aria-label="竞技场" role="region">
    <div class="facility-column">${back}${roster(current,opponents)}</div>
    <section class="panel arena-match" aria-label="模拟对战">
      <div class="arena-terms"><strong>限时 ${ARENA_SECONDS} 秒</strong><span>满船体开局 · 赛后无损 · 无掉落</span></div>
      <div class="arena-faceoff">${contender(state.ship)}<em aria-hidden="true">VS</em>${contender(rival.ship)}</div>
      ${matchup(stats,rivalStats)}
      <div class="arena-entry">
        <div class="arena-flight">${renderFlightControls(ui)}</div>
        <div>门票 <strong>${icon('credits',15)}${fmt(current.fee)}</strong></div>
        <div>胜利奖金 <strong>${icon('credits',15)}${fmt(current.prize)}</strong></div>
        ${button('arena-start',funded?'开始对战':'信用点不足','target','primary',
          `data-opponent="${esc(current.id)}"${funded?'':' disabled'}`)}
        <small>${current.testOnly?'测试对战 · 全橙配装 · 超时比剩余船体比例':'超时比剩余船体比例 · 平局退票 · 奖金含门票'}</small>
      </div>
    </section>
    ${loadout(current,rival,rivalStats)}
  </div>`;
}
