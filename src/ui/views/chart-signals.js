import { legendLayers } from '../map-display.js';
import { icon } from '../../art.js';
import { FACTIONS } from '../../factions.js';

const svg=(kind,body,box='0 0 32 32')=>`<svg class="chart-signal signal-${kind}" viewBox="${box}" fill="none" aria-hidden="true">${body}</svg>`;
const stationIcons={mining:'scrap',industrial:'upgrade',energy:'bolt',research:'cpu'};

// The same cut-corner warning beacon appears on both charts.
export function invasionWarning(imminent) {
  const edge=imminent?'#ff5146':'#e6b657',light=imminent?'#ffede0':'#ffe2a1';
  return svg(imminent?'imminent':'warning',`
    <path d="M14 3h4l13 23-2 3H3l-2-3Z" fill="${imminent?'#40141c':'#2b2011'}" stroke="${edge}" stroke-width="2.3" stroke-linejoin="round"/>
    <path d="M11 8.5 14 3h4l3 5.5M3.3 22 1 26l2 3h5m20.7-7 2.3 4-2 3h-5" stroke="${imminent?'#ffb39b':'#ffdc90'}" stroke-width="2"/>
    <path d="M13.6 10h4.8l-1 10h-2.8zM14 22h4v4h-4z" fill="${light}"/>`);
}

function port(kind) {
  return svg('port',`<path d="M16 1 29 8v16l-13 7-13-7V8Z" fill="#302413" stroke="#ffca65" stroke-width="2"/>
    <path d="M1 12v8m30-8v8M11 5l5-3 5 3M11 27l5 3 5-3" stroke="#fff1b5" stroke-width="2"/>
    <g transform="translate(7 7)" color="#fff2bf">${icon(stationIcons[kind]||'home',18)}</g>`);
}

// A flight of delta-wing interceptors flying in echelon. Larger ships have a
// split engine trail and a bright leading edge at normal chart scale.
const hostileFlight=svg('enemy',`
  <g stroke="#280c15" stroke-width="1.5" stroke-linejoin="round" fill="#ff524c">
    <path d="M8 10 15 25 8 22 1 25Z M32 10 39 25 32 22 25 25Z"/>
    <path d="M20 1 24 11 30 21 20 18 10 21 16 11Z" fill="#ff423c"/>
  </g>
  <path d="M4 21 8 12 8 20ZM28 21 32 12 32 20ZM13 18 20 3 20 15Z" fill="#ff9b78"/>
  <path d="m18 14 2-6 2 6-2-1Z" fill="#fff6dd"/>
  <path d="M17 21v4m6-4v4" stroke="#ff725b" stroke-width="2"/>`,'0 0 40 27');

const passingFlight=svg('passing',`
  <path d="M7 20 14 6l7 14-7-3zM21 23 28 9l7 14-7-3Z" fill="#132d34" stroke="#b6e4e9" stroke-width="2"/>
  <path d="M13 20h2m12 3h2" stroke="#c4f8e6" stroke-width="2"/>`,'0 0 40 27');

const ownFleet=svg('fleet',`
  <path d="M16 1 21 14 29 22V27L19 23 16 27 13 23 3 27V22L11 14Z" stroke="#072826" stroke-width="2" fill="#51ffc0"/>
  <path d="M16 5 19 16 25 22 16 18 7 22 13 16Z" fill="#0b6655"/>
  <path d="M16 2 18 15 16 19 14 15Z" fill="#e8fff2"/>
  <path d="M11 26v4m10-4v4" stroke="#65ffc8" stroke-width="2.5"/>`);
const gate=svg('gate',`<path d="M16 1 29 16 16 31 3 16Z" fill="#211738" stroke="#c9a5ff" stroke-width="2"/>
  <ellipse cx="16" cy="16" rx="6" ry="10" stroke="#f1e4ff" stroke-width="2"/><path d="M9 16h13m-5-5 5 5-5 5" stroke="#cfaaff" stroke-width="2"/>`);
const resource=svg('resource',`
  <g stroke-linejoin="round" stroke-linecap="round" fill="#302616">
    <path d="M6 24 3 12 10 15 15 2 22 9 21 15 30 11 26 24 16 30Z" stroke="#ffc869" stroke-width="2.4"/>
    <path d="m10 15 6 15 5-15m-8-3 9-3m-6 21-1-17" stroke="#ffe8ab" stroke-width="1.8"/>
  </g>`);
// Four curved arms draw the eye towards a dark throat at chart scale.
export const riftIcon=svg('rift',`
  <circle cx="16" cy="16" r="10" fill="#06292f"/>
  <g fill="none" stroke="#60e8d0" stroke-width="2.6" stroke-linecap="round">
    <path d="M2 13C6 1 23 2 23 15M19 2C31 6 30 23 17 23M30 19C26 31 9 30 9 17M13 30C1 26 2 9 15 9"/>
  </g>
  <circle cx="16" cy="16" r="4.5" fill="#041522" stroke="#b9fff4" stroke-width="2"/>`);
const survey=status=>svg('survey',`<circle cx="13" cy="13" r="11" fill="#062337" stroke="#62dfff" stroke-width="2.5"/>
  <path d="M21 21l7 7" stroke="#62dfff" stroke-width="5" stroke-linecap="round"/>
  ${status==='signal'?'':status==='ready'?'<path fill="#d2fbff" d="m13 5 2 6 6 2-6 2-2 6-2-6-6-2 6-2Z"/>':
    '<path d="m6 6 14 14" stroke="#ccd3d5" stroke-width="3.5"/>'}`);

// A target reticle marks a specific enemy, independent of who intercepts.
const target=svg('target',`<path d="M3 12V5h7m12 0h7v7m0 8v7h-7m-12 0H3v-7" stroke="#ff7766" stroke-width="2.5"/>`);

// Each channel has its own anchor and its own collision rectangle. A missing
// contact must never move the station, the player or a survey into its slot.
export function chartSignals(node,{rift:entrance,hostile,site,marked,current,factionId,recovering,known=true}) {
  const landmark=node.type==='station'?port(known?node.stationType:undefined):node.type==='gate'?gate:'';
  const faction=FACTIONS[factionId];
  const flag=faction?` data-faction="${factionId}" style="--flag:${faction.color}"`:'';
  return [
    marked && `<span data-chart-signal="target" aria-hidden="true">${target}</span>`,
    entrance && `<span data-chart-signal="rift" aria-hidden="true">${riftIcon}</span>`,
    landmark && `<span data-chart-signal="landmark" aria-hidden="true">${landmark}</span>`,
    (hostile || faction) && `<span data-chart-signal="${hostile?'hostile':'passing'}"${flag}${recovering?' data-recovering="true"':''} aria-hidden="true">${hostile?hostileFlight:passingFlight}</span>`,
    current && `<span class="starmap-player-pip" data-chart-signal="fleet" aria-hidden="true">${ownFleet}</span>`,
    site && (site.kind==='resource'
      ? `<span data-chart-signal="resource" aria-hidden="true">${resource}</span>`
      : `<span data-chart-signal="survey" data-investigation="${site.status}" aria-hidden="true">${survey(site.status)}</span>`),
  ].filter(Boolean).join('');
}

const legend={
  ports:[port(),'星港'],
  gates:[gate,'星门'],
  surveys:[survey('signal'),'待调查'],
  resources:[resource,'可采集'],
  rifts:[riftIcon,'临时航路'],
};

export function renderMapLegend(options={}) {
  const keys=legendLayers(options.instance).map(key=>{
    const [art,name]=legend[key];
    return `<button type="button" data-map-action="${key}" aria-pressed="${options[key]!==false}" title="显示或隐藏${name}标记">${art}<span>${name}</span></button>`;
  });
  return `<div class="starmap-legend" data-map-legend role="group" aria-label="星图标记"${options.markers===false?' hidden':''}>${keys.join('')}</div>`;
}
