import { CATALOG } from '../../catalog.js';
import { FACTIONS } from '../../factions.js';
import { gearPreview, renderAffixSummary } from './equipment-stats.js';
import { icon } from '../../art.js';
import { officerScene, investigationScene } from './officer.js';
import { esc, fmt, precise, rarityStyle } from '../view-helpers.js';

const sources = {
  investigation: ['scan', '调查事件'],
  'npc-dialogue': ['ship', '通讯事件'],
  'location-enter': ['map', '抵达事件'],
};

function resources({ credits, scrap } = {}) {
  return [
    credits > 0 && `<span>${fmt(credits)} 信用点</span>`,
    scrap > 0 && `<span>${fmt(scrap)} 运行日志</span>`,
  ].filter(Boolean);
}

function rewards(choice) {
  const entries = resources(choice);
  const counts = new Map();
  for (const [i, type] of (choice.items || []).entries()) {
    const item = choice.itemRolls?.[i];
    const affixes = item && renderAffixSummary(item);
    if (!affixes) counts.set(type, (counts.get(type) || 0) + 1);
    else entries.push(`<span class="event-item" style="${rarityStyle(item)}" ${gearPreview(item)}>${esc(CATALOG[type].name)} ${affixes}</span>`);
  }
  for (const [type, count] of counts) {
    const name = esc(CATALOG[type]?.name || '未知物品');
    const preview = CATALOG[type] && !CATALOG[type].cargoOnly ? gearPreview({type}) : '';
    entries.push(`<span class="event-item" style="${rarityStyle(type)}" ${preview}>${name}${count > 1 ? ' × ' + fmt(count) : ''}</span>`);
  }
  if (choice.repair > 0) entries.push(`<span>恢复 ${precise(choice.repair)} 点舰体耐久</span>`);
  return entries;
}

function summary(kind, label, entries) {
  if (!entries.length) return '';
  return `<span class="event-terms ${kind}"><span>${label}</span><span>${entries.join('')}</span></span>`;
}

function choiceGlyph(choice) {
  if (choice.battle) return 'target';
  if (choice.repair != null) return 'armor';
  if (choice.items?.length) return 'cargo';
  if (choice.credits) return 'credits';
  return choice.scrap ? 'operations' : 'arrow';
}

function renderChoice(choice) {
  const disabled = Boolean(choice.disabledReason);
  return `<button type="button" class="event-choice${choice.battle ? ' battle' : ''}"
      data-action="event-choice" data-choice="${esc(choice.id)}"${disabled ? ' disabled' : ''}>
    ${icon(choiceGlyph(choice),22)}
    <span class="event-choice-body">
      <strong>${esc(choice.label)}</strong>
      ${summary('cost', '消耗', resources({credits:choice.cost?.credits}))}
      ${summary('gain', '收益', rewards(choice))}
      ${summary('gain','声望',Object.entries(choice.standing??{}).map(([id,delta])=>
        `<span class="${delta<0?'coral':''}">${esc(FACTIONS[id]?.name)} ${delta>0?'+':''}${delta}</span>`))}
      ${choice.contractTerms?`<small>${esc(choice.contractTerms)}</small>`:''}
      ${choice.repair === 0 && choice.disabledReason !== '舰体耐久已满' ? '<small>舰体耐久已满</small>' : ''}
      ${choice.battle ? '<small class="event-battle">进入战前准备</small>' : ''}
      ${disabled ? `<small class="event-reason">${esc(choice.disabledReason)}</small>` : ''}
    </span>
    ${disabled ? '' : icon('chevron',16)}
  </button>`;
}

export function renderEvent(event, flagship, {collecting=false}={}) {
  const [glyph, source] = collecting ? ['scrap','采集事件'] : sources[event.trigger];
  if (flagship && event.trigger === 'investigation') {
    return officerScene({
      hullType:flagship.hullType, scene:investigationScene(event.id),
      source, title:event.title, cue:event.id,
      copy:`<p>${esc(event.description)}</p>`,
      actions:`<div class="event-choices">${event.choices.map(renderChoice).join('')}</div>`,
    });
  }
  return `<div class="eyebrow event-source">${icon(glyph,16)}${source}</div>
    <h2>${esc(event.title)}</h2><p>${esc(event.description)}</p>
    <div class="event-choices">${event.choices.map(renderChoice).join('')}</div>`;
}
