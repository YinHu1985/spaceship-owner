/** Dockside diorama. All distances are relative to the port's central spindle. */
import { rng } from './random.js';

const horizons = {
  mining:     ['#d3ac81', '#6e5a48', '#28232a'],
  industrial: ['#9cbacf', '#406580', '#182839'],
  energy:     ['#9edaca', '#397b77', '#162d32'],
  research:   ['#b7bddb', '#526291', '#232839'],
};

function starField() {
  const random = rng('docking-sky');
  let field = '';
  for (let i = 0; i < 3; i++) {
    let stars = '';
    for (let j = 0; j < 85 - i * 35; j++) {
      stars += `M${Math.round(random() * 600)} ${Math.round(random() * 180)}h.1`;
    }
    field += `<path d="${stars}" stroke-width="${.7 + i * .45}" opacity="${.36 + i * .22}"/>`;
  }
  return `<pattern id="port-stars" width="600" height="180" patternUnits="userSpaceOnUse"
    stroke="#cde1f1" stroke-linecap="round">${field}</pattern>`;
}

// Projection of the annular decks. The foreground rim occludes the lower hub.
function point(angle, radius, height = 0) {
  const radians = angle * Math.PI / 180;
  return `${(radius * Math.cos(radians)).toFixed(1)} ${(radius * .29 * Math.sin(radians) + height).toFixed(1)}`;
}

function ringSection(start, end) {
  const farSide = start >= 180;
  const wall = farSide ? 126 : 156;
  const faces = new Map();
  function panel(color, ...corners) {
    faces.set(color, (faces.get(color) || '') + 'M' + corners.join(' ') + 'Z');
  }
  for (let a = start; a < end; a += 12) {
    const b = a + 12;
    const index = a / 12;
    const lit = Math.cos(a * Math.PI / 180) < 0;
    const rim = (angle, depth) => point(angle, wall, depth);
    const deck = (angle, radius) => point(angle, radius, -7);
    const windows = farSide ? '#ffc886' : '#d4fbf1';

    panel('#0b1823', rim(a, -7), rim(b, -7), rim(b, 10), rim(a, 10));
    panel(lit ? '#456273' : '#253c4b', rim(a, 6), rim(b - .6, 6), rim(b - .6, 8), rim(a, 8));
    panel(lit ? '#959e97' : '#566c74', rim(a, -6), rim(b - .6, -6), rim(b - .6, -4), rim(a, -4));
    for (let i = 0; i < 4; i++) {
      const from = a + 1 + 2.5 * i;
      panel(i === 2 ? '#527385' : windows, rim(from, -2), rim(from + 1.8, -2), rim(from + 1.8, -.6), rim(from, -.6));
    }
    panel('#213441', deck(a, 125), deck(b, 125), deck(b, 157), deck(a, 157));
    panel(lit ? '#abc0c3' : '#6f8895', deck(a, 126), deck(b - .55, 126), deck(b - .55, 155), deck(a, 155));
    panel(lit ? '#627f8d' : '#415966', deck(a + 1, 130), deck(b - 1.6, 130), deck(b - 1.6, 150), deck(a + 1, 150));
    panel(index % 4 === 0 ? '#f5b365' : '#233b47', deck(a + 2, 136), deck(b - 2, 136), deck(b - 2, 145), deck(a + 2, 145));
    if (index % 3 === 0) {
      panel('#b1bbb8', rim(a, -7), rim(a + 1.5, -7), rim(a + 1.5, 9), rim(a, 9));
    }
  }
  return Array.from(faces, ([color, path]) => `<path fill="${color}" d="${path}"/>`).join('');
}

function orbitalStation() {
  return `<g transform="rotate(-11)" stroke-linejoin="round">
    ${ringSection(180, 360)}
    <g fill="none" stroke="#131e26" stroke-width="7">
      <path d="M-116 -17L116 16M-62 -32L68 31M-121 9L122 -8M14 1L66 -34"/>
      <path d="M-116 -20L116 13M-62 -35L68 28M-121 6L122 -11M14 -2L66 -37" stroke="#91a5ac" stroke-width="3"/>
      <path d="M-113 -19L115 14M-118 7L122 -10" stroke="#e8be85" stroke-width=".8" stroke-dasharray="7 6 2 1"/>
    </g>
    <use href="#port-spindle"/>
    <g transform="translate(-36 3)">
      <path fill="#122432" stroke="#1b2731" stroke-width="2" d="M-11 -15L7 -17L19 -10V12L6 17L-16 15L-22 10V-9Z"/>
      <path fill="#94a3a1" d="M-11 -16L8 -17L17 -11L-20 -7Z"/>
      <path fill="#3f5358" d="M-20 -7L6 -9V16L-18 14Z"/>
      <path fill="#101f25" d="M-17 -5H2V11H-17Z"/>
      <path fill="url(#port-bay)" d="M-15 -3H0V10H-15Z"/>
      <path fill="#152631" d="M-15 -1H0V1H-15ZM-10 -3H-9V7H-10Z"/>
      <path fill="#213847" d="M-18 10L8 10L-65 43L-112 48V41Z"/>
      <path fill="#6d7d82" d="M-18 9H7L-67 38L-112 41Z"/>
      <path fill="#263b42" d="M-15 9H2L-70 34L-101 37Z"/>
      <path stroke="#ffd281" d="M-18 10L-103 38M1 10L-69 36" stroke-width="1.4" stroke-dasharray="2 4"/>
      <ellipse cx="-8" cy="7" rx="43" ry="18" fill="url(#port-flare)" opacity=".58"/>
    </g>
    ${ringSection(0, 108)}
    ${ringSection(156, 180)}
    <path fill="#c3b292" d="M-48 36L-39 27V44L-48 53ZM-142 11L-115 8V25L-142 28Z"/>
    <path fill="#2e414a" d="M-140 13L-117 10V23L-140 26Z"/>
    <path fill="#fed489" d="M-138 15L-121 13V15L-138 17ZM-46 39L-42 35V41L-46 45Z"/>
    <use href="#port-pylon" transform="translate(103 28) scale(.82)"/>
    <use href="#port-pylon" transform="translate(-147 -4) scale(.63)"/>
    <use href="#port-pylon" transform="translate(76 -36) scale(.42)"/>
    <path fill="#d2f8ff" d="M-148 -16h2v2h-2zM101 9h2v2h-2z"/>
  </g>`;
}

// Each port's industry is visible in silhouette, even without the location label.
function facility(type) {
  switch (type) {
    case 'mining':
      return `<g transform="translate(-143 17) rotate(-11)">
        <path fill="#193040" stroke="#66808d" d="M-58 -7H12V8H-52Z"/>
        <path fill="#52717e" d="M-58 -7L-51 -14H6L8 -7Z"/>
        <use href="#port-container" x="-53"/><use href="#port-container" x="-35"/>
        <use href="#port-container" x="-17"/>
        <path fill="#152836" d="M-51 -18H6V-14H-51ZM-51 -24H-44V-10H-51Z"/>
        <path stroke="#e7ca8c" stroke-width="1.8" d="M-51 -18H-41M-25 -18H-20"/>
      </g>`;
    case 'industrial':
      return `<g transform="translate(-125 6) rotate(-6)">
        <path stroke="#203543" fill="none" stroke-width="4" d="M0 8V-31H-7V7M-12 -25L-68 -45H-31L-4 -35V-25Z"/>
        <path stroke="#788e96" fill="none" stroke-width="1.5" d="M-11 3L-4 -7L-12 -16L-5 -28M-73 -46H-28L-4 -36M-66 -44L-11 -26M-49 -39L-42 -45L-36 -35L-27 -44L-18 -29"/>
        <path stroke="#e2ab62" fill="none" stroke-width="2" d="M-12 8V-11M-55 -43H-48M-7 -12V-29H8"/>
        <path stroke="#67828b" d="M-58 -43V-22M-54 -43V-22"/>
        <use href="#port-container" transform="translate(-63 -13) scale(.85)"/>
      </g>`;
    case 'energy':
      return `<g transform="rotate(-11)">
        <use href="#port-array" x="-145"/><use href="#port-array" transform="translate(145) scale(-1 1)"/>
      </g>`;
    case 'research':
      return `<g>
        <use href="#port-dish" transform="translate(-131 13) scale(1.2)"/>
        <use href="#port-dish" transform="translate(142 -26) scale(-.85 .85)"/>
      </g>`;
    default:
      return '';
  }
}

const sky = starField();
const station = orbitalStation();

function definitions([rim, air, shadow]) {
  return `<defs>
    ${sky}
    <linearGradient id="port-shade">
      <stop stop-color="#0c1c28" stop-opacity=".94"/><stop offset=".34" stop-color="#0c1a24" stop-opacity=".64"/>
      <stop offset=".64" stop-color="#060c15" stop-opacity="0"/>
      <stop offset="1" stop-color="#09121c" stop-opacity=".45"/>
    </linearGradient>
    <radialGradient id="port-gas">
      <stop stop-color="${air}" stop-opacity=".75"/><stop offset="1" stop-color="${shadow}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="port-orbit">
      <stop offset=".78" stop-color="#09121b"/><stop offset=".89" stop-color="${shadow}"/>
      <stop offset=".975" stop-color="${air}"/><stop offset=".995" stop-color="${rim}"/><stop offset="1" stop-color="#edf5ec"/>
    </radialGradient>
    <radialGradient id="port-flare">
      <stop stop-color="#fffad5"/><stop offset=".15" stop-color="#ffd197" stop-opacity=".75"/>
      <stop offset=".47" stop-color="#ed9847" stop-opacity=".32"/><stop offset="1" stop-color="#db742e" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="port-bay" x2="0" y2="1">
      <stop stop-color="#db802f"/><stop offset="1" stop-color="#fff4c9"/>
    </linearGradient>
    <linearGradient id="port-metal">
      <stop stop-color="#ddd6bf"/><stop offset=".16" stop-color="#8da1a8"/><stop offset=".32" stop-color="#5f7b89"/>
      <stop offset=".38" stop-color="#304958"/><stop offset=".73" stop-color="#162939"/><stop offset=".85" stop-color="#09121d"/>
      <stop offset="1" stop-color="#445663"/>
    </linearGradient>
    <g id="port-container" stroke-width=".8">
      <path fill="#b78042" stroke="#232b2e" d="M0 -6H14V6H0Z"/>
      <path fill="#f1c27c" d="M0 -6L4 -10H17L14 -6Z"/>
      <path fill="#5d4032" d="M14 -6L17 -10V2L14 6Z"/>
      <path stroke="#794826" d="M3 -5V5M6 -5V5M9 -5V5M12 -5V5"/>
    </g>
    <g id="port-dish">
      <path stroke="#1a2733" d="M0 8L-10 -22" stroke-width="5"/>
      <path fill="url(#port-metal)" stroke="#c8c8b3" d="M6 -14Q-19 -4 -28 -37Z"/>
      <path stroke="#a5b5b8" fill="none" d="M-28 -37L-4 -37L6 -14M-12 -25L-4 -37"/>
      <circle cx="-4" cy="-37" r="1.8" fill="#ffb772"/>
    </g>
    <g id="port-array" transform="skewX(-16)">
      <path stroke="#7394a0" stroke-width="3" d="M-84 0H8"/>
      <path fill="#193348" stroke="#7997a6" d="M-83 -14H-12V-3H-83ZM-83 3H-12V14H-83Z"/>
      <path stroke="#557a8a" stroke-width="10" stroke-dasharray="1 5" d="M-81 -8H-12M-81 8H-12"/>
      <path stroke="#8da1a6" stroke-width="28" stroke-dasharray="1 23" d="M-59 0H-28"/>
    </g>
    <g id="port-pylon">
      <path stroke="#24343f" stroke-width="1.5" d="M0 0V-30M-4 -1V-23M4 -4V-29"/>
      <path fill="url(#port-metal)" d="M-8 7V-7L-5 -10V-16H5V-9L8 -6V7Z"/>
      <path stroke="#ffbf6b" stroke-dasharray="1 2" d="M-5 -5H7M-6 -2H4"/>
      <circle cy="-30" r="1.6" fill="#ff9875"/>
    </g>
    <g id="port-spindle" stroke="#142432" stroke-width=".9">
      <use href="#port-pylon" transform="translate(-9 -45) scale(.79 1.3)"/>
      <use href="#port-pylon" transform="translate(9 -32) scale(.6)"/>
      <path fill="url(#port-metal)" d="M-22 -26L-15 -31V-46L-9 -52H2L9 -35L20 -27V29L7 49V64H-6V50L-22 25Z"/>
      <path stroke="#ffe4a1" stroke-width="2" stroke-dasharray="2 2 5 3" d="M-15 -40H7M-12 -36H6M-18 19H16M-12 31H11"/>
      <path d="M-20 -27L-34 -23V-17L-26 -10V8L-16 12L14 11L26 8V-11L32 -18V-24L16 -28Z" fill="url(#port-metal)"/>
      <path fill="#a0afb2" d="M-34 -23L-14 -30L16 -30L32 -24L19 -21H-21Z"/>
      <ellipse cy="-27" rx="19" ry="3" fill="#324956"/>
      <path d="M-33 -19L-21 -17H21L31 -21M-26 -9L-16 -7H19L25 -10" stroke="#ffe4ac" stroke-width="1.8" stroke-dasharray="3 1 2 2 6 5" fill="none"/>
      <path fill="url(#port-metal)" d="M-36 -3L-20 -2H22L33 -5L34 11L18 14H-27L-36 10Z"/>
      <path stroke="#b4e8e8" stroke-width="1.7" stroke-dasharray="2 3 7 2" d="M-31 5L-19 7H22L32 4"/>
      <path stroke="#132330" stroke-width="3" d="M0 54V82"/>
      <path stroke="#d8b274" stroke-width="1.8" d="M-5 56H7"/>
    </g>
    <g id="port-tender">
      <path fill="#203f55" opacity=".5" d="M-92 -3L-12 -6V0ZM-70 6L-13 2V7Z"/>
      <path fill="#82ddf8" d="M-47 -3L-23 -5V-1ZM-39 5L-23 3V6Z"/>
      <path fill="#0a1420" d="M-26 -7L-11 -7L-10 -11H0L9 -5L23 -2L29 3L15 7H-23Z"/>
      <path fill="#bdccd1" d="M-25 -7L-12 -7L-19 -4H-26ZM-9 -10H0L8 -5H-12ZM-13 -3H14L21 -1L-6 1Z"/>
      <path fill="#627888" d="M-15 1L-1 -1L-7 8L-24 9ZM4 -3L13 -7H17L15 -3Z"/>
      <path stroke="#ddb076" stroke-width="2" d="M-16 -2H-10M12 1H20"/>
      <path stroke="#cdeffa" stroke-width="1.5" d="M-26 -5V-1M-24 3V6"/>
    </g>
  </defs>`;
}

function relay() {
  return `<g transform="rotate(22)">
    <path fill="#0c1924" stroke="#476173" stroke-width="2" d="M-94 -3H100V3H-94Z"/>
    <path stroke="#b3c3c9" d="M-99 -2H102M-60 -29V25M52 -29V25"/>
    <path fill="#213e58" stroke="#8eabb2" d="M-104 -24H-28V-5H-104ZM-104 5H-28V24H-104ZM28 -24H104V-5H28ZM28 5H104V24H28Z"/>
    <path stroke="#57768b" fill="none" stroke-width="18" stroke-dasharray="1 8" d="M-100 -15H-29M-100 15H-29M31 -15H103M31 15H103"/>
    <path stroke="#a8b2ae" stroke-dasharray="1 37" stroke-width="49" d="M-67 0H-30M64 0H100"/>
    <use href="#port-spindle" transform="scale(.75)"/>
    <use href="#port-dish" transform="translate(-17 -10)"/>
  </g>`;
}

// Chart markers and labelled HTML controls share the same 1000 × 480 coordinate system.
export function portOverviewArt(node, facilities) {
  const palette = Object.hasOwn(horizons, node.stationType) ? horizons[node.stationType] : horizons.industrial;
  return `<svg class="port-chart-art" viewBox="0 0 1000 480" aria-hidden="true" focusable="false" overflow="visible">
    ${definitions(palette)}
    <rect x="-800" y="-500" width="2600" height="1500" fill="url(#port-stars)"/>
    <ellipse cx="600" cy="290" rx="950" ry="420" fill="url(#port-gas)" opacity=".58"/>
    <circle cx="960" cy="1660" r="1390" fill="url(#port-orbit)" opacity=".88"/>
    <ellipse cx="258" cy="327" rx="530" ry="245" fill="url(#port-flare)" opacity=".42"/>
    <g transform="translate(500 243) rotate(-11)" fill="none" stroke="${palette[0]}">
      <ellipse rx="418" ry="127" opacity=".34" stroke-width="1" stroke-dasharray="2 6"/>
      <ellipse rx="357" ry="105" opacity=".21"/>
      <ellipse rx="353" ry="101" opacity=".14" stroke-width="3" stroke-dasharray="1 10"/>
    </g>
    <use href="#port-tender" transform="translate(814 215) scale(-.58 .58) rotate(10)"/>
    <use href="#port-tender" transform="translate(90 267) rotate(6) scale(.98)"/>
    <use href="#port-tender" transform="translate(900 261) scale(-1.2 1.2) rotate(-4)"/>
    <g transform="translate(500 243) scale(1.76)">${facility(node.stationType)}${station}</g>
    <use href="#port-tender" transform="translate(373 353) rotate(-13) scale(1.1)"/>
    <use href="#port-tender" transform="translate(341 372) rotate(-13) scale(.52)"/>
    ${facilities.map(({x,y,narrow:[nx,ny],anchor:[ax,ay]})=>`<g class="facility-leader" fill="none" stroke="#e9cb91">
      <path class="leader-wide" d="M${ax} ${ay} L${ax+Math.sign(x-ax)*Math.min(Math.abs(y-ay),Math.abs(x-ax))} ${y} H${x}" stroke-width="1.4"/>
      <path class="leader-narrow" d="M${ax} ${ay} L${nx} ${ny}" stroke-width="2"/>
      <circle cx="${ax}" cy="${ay}" r="10" opacity=".66"/><circle cx="${ax}" cy="${ay}" r="5" fill="#14212a" stroke-width="2.5"/>
    </g>`).join('')}
  </svg>`;
}

export function portArt(node = {}) {
  const isPort = node.type === 'station';
  const palette = isPort && Object.hasOwn(horizons, node.stationType) ? horizons[node.stationType] : horizons.industrial;
  // The nested viewport scales with the banner's height, so even an ultrawide
  // window shows the same horizon, while a phone crops the surrounding sky.
  return `<svg class="port-art" width="100%" height="100%" overflow="hidden" aria-hidden="true" focusable="false">
    ${definitions(palette)}
    <rect width="100%" height="100%" fill="#070e18"/>
    <rect width="100%" height="100%" fill="url(#port-stars)"/>
    <svg x="72%" width="100%" height="100%" viewBox="0 -80 1 160" preserveAspectRatio="xMinYMid meet" overflow="visible">
      <ellipse cy="-20" rx="620" ry="182" fill="url(#port-gas)"/>
      <ellipse cx="-143" cy="54" rx="205" ry="130" fill="url(#port-flare)" opacity=".48"/>
      <circle cx="-147" cy="57" r="12" fill="#fff5d5"/>
      <circle cx="258" cy="765" r="816" fill="url(#port-orbit)"/>
      <g fill="none" stroke="#e7fde9" opacity=".2">
        <path d="M-345 214A828 828 0 0 1 611 16" stroke-width="1.4"/>
        <path d="M-345 214A828 828 0 0 1 611 16" stroke-width="5" opacity=".26"/>
        <path d="M-195 147A786 786 0 0 1 611 61M-259 224A769 769 0 0 1 552 85" stroke-width="1.8" opacity=".42" stroke-dasharray="28 21 5 2 11 3 100 59 20 6"/>
      </g>
      <ellipse cx="-147" cy="57" rx="136" ry="2.6" fill="url(#port-flare)" opacity=".94"/>
      <circle cx="-147" cy="57" r="34" fill="url(#port-flare)"/>
      <use href="#port-tender" transform="translate(193 22) scale(-.41 .41) rotate(5)"/>
      ${isPort ? facility(node.stationType) + station : relay()}
      <use href="#port-tender" transform="translate(-238 2) rotate(8) scale(1.1)"/>
      <use href="#port-tender" transform="translate(-176 23) rotate(-6) scale(.48)"/>
    </svg>
    <rect width="100%" height="100%" fill="url(#port-shade)"/>
  </svg>`;
}
