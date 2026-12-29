import { getOfficer, officerLine } from '../../officers.js';
import { HULL_TYPES } from '../../hull-types.js';
import { icon } from '../../art.js';
import { esc, button } from '../view-helpers.js';

// The player may inspect another ship in the shipyard. Story calls always
// pass the campaign flagship instead of that temporary inspection target.
export function officerBadge(hullType, preview = false) {
  const o = getOfficer(hullType);
  const title = preview ? '查看' + HULL_TYPES[o.hullType].name + '副官' : '联系旗舰副官';
  return `<button type="button" class="officer-link ${preview?'preview-officer':'bridge-officer'}"
      data-action="officer" ${preview?`data-officer="${o.hullType}"`:''}
      style="--voice:${o.color}" data-hint="${title} · ${esc(o.name)}" aria-label="${title} · ${esc(o.name)}">
    <span class="officer-face"><img src="${o.portrait}" alt="" draggable="false"></span>
    <span class="officer-label"><small>AI 副官</small><b>${esc(o.name)}</b></span>
    ${icon('chevron',13)}
  </button>`;
}

const investigationScenes = new Map([
  ['depressurized_hold','wreck'], ['drydock','yard'], ['bonded_container','market'],
  ['broken_telescope','wreck'], ['ship_breaker','yard'], ['mail_pod','wreck'],
  ['crystal_furnace','yard'], ['spinning_tug','wreck'], ['black_box','wreck'],
  ['false_distress','wreck'], ['repair_swarm','yard'], ['double_star','chart'],
  ['ghost_shift','market'], ['phase_buoys','gate'], ['echo_chamber','gate'], ['frozen_moment','gate'],
]);

export function investigationScene(id) {
  return investigationScenes.get(id) || 'chart';
}

// Reusable stage for story beats and events. Only trusted view fragments go
// into copy/actions. The source, title, speaker and dialogue are plain text.
export function officerScene({ hullType, scene, source, title, cue, copy = '', actions, profile = false }) {
  const o = getOfficer(hullType);
  const background = profile ? `ships/${o.hullType}` : `scenes/${scene}`;
  const line = profile && !cue ? o.intro : officerLine(o.hullType, cue);
  return `<article class="transmission${profile?' officer-profile':''}" style="--voice:${o.color}" data-speaker="${o.hullType}">
    <div class="transmission-art" aria-hidden="true">
      <img class="transmission-plate" src="./src/assets/${background}.webp" alt="">
      <img class="transmission-person" src="${o.portrait}" alt="">
    </div>
    <header class="transmission-header">
      <span>${icon('scan',16)}${esc(source)}</span>
      <h2>${esc(title)}</h2>
    </header>
    <div class="transmission-desk">
      <div class="transmission-script">
        <div class="transmission-speaker"><strong>${esc(o.name)}</strong><span>AI 副官 · ${esc(o.role)}</span></div>
        <p class="transmission-line">${esc(line)}</p>
        ${copy}
      </div>
      <div class="transmission-actions">${actions}</div>
    </div>
  </article>`;
}

const localComms = new Map([
  ['station', 'station'], ['salvage', 'wreck'], ['anomaly', 'signal'], ['combat', 'hazard'],
]);

export function renderOfficerProfile(hullType, flagship = null, node = null) {
  const o = getOfficer(hullType), hull = HULL_TYPES[o.hullType];
  return officerScene({
    hullType:o.hullType, profile:true, cue:flagship && localComms.get(node?.type),
    source:flagship ? '旗舰通讯 · ' + flagship.name + '号' : '舰型档案',
    title:hull.name,
    copy:`<p class="officer-trait"><b>${esc(hull.abilityName)}</b> ${esc(hull.description)}</p>`,
    actions:button('close-modal',flagship?'结束通讯':'返回','chevron','primary'),
  });
}

// Brief inline communications keep the existing preflight and reward actions.
export function officerCall(hullType, cue) {
  const o = getOfficer(hullType);
  return `<div class="officer-call" data-speaker="${o.hullType}" style="--voice:${o.color}">
    <span class="officer-face"><img src="${o.portrait}" alt=""></span>
    <div><b>${esc(o.name)} · ${esc(o.role)}</b><p>${esc(officerLine(o.hullType,cue))}</p></div>
  </div>`;
}
