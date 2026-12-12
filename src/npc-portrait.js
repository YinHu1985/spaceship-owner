/** Small, self-contained crew illustrations. Identity is stable across visits and saves. */
import { rng } from './random.js';

const complexions = [
  ['#ffdca8', '#d79871', '#a95c47', '#643b39'],
  ['#e9b482', '#b97451', '#88483b', '#492c31'],
  ['#ce936e', '#97583e', '#683632', '#39242b'],
  ['#ffe4c3', '#e1ac8c', '#b36d58', '#784540'],
  ['#ad785c', '#764739', '#522f2c', '#34202b'],
];
const hairColors = [
  ['#18212e', '#354559', '#778da1'],
  ['#502831', '#934530', '#d88451'],
  ['#34232a', '#613933', '#ad7054'],
  ['#425261', '#98a6a8', '#e7e4d0'],
  ['#634232', '#b6814b', '#f6cf89'],
  ['#231f31', '#4c435c', '#9a8098'],
];
const uniforms = {
  vendor: ['#283d54', '#66859a', '#d3bb85'],
  scout: ['#254459', '#668995', '#8dd7ce'],
  mechanic: ['#514139', '#ad6a38', '#efbe74'],
  pilot: ['#35444a', '#61777a', '#c9d2b4'],
  smuggler: ['#363348', '#6f597b', '#b49ac6'],
};
let sequence = 0;
const escape = text => String(text).replace(/[&<>"']/g, char => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
})[char]);

function identity(npc) {
  const random = rng(npc.id || npc.name || npc.portrait);
  const pick = list => list[Math.floor(random() * list.length)];
  const role = Object.hasOwn(uniforms, npc.portrait) ? npc.portrait : 'vendor';
  const [fabric, trim, insignia] = uniforms[role];
  const accent = /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(npc.accent) ? npc.accent : insignia;
  const [sun, skin, shade, shadow] = pick(complexions);
  const [hair, middle, shine] = pick(hairColors);
  const style = pick(['crop', 'quiff', 'knot', 'bob', 'braids', 'sweep']);
  const beard = ['crop', 'quiff', 'sweep'].includes(style) && random() < .52;
  const gearChoices = {
    vendor: ['spectacles', 'comms', 'comms'],
    pilot: ['visor', 'comms', 'goggles'],
    mechanic: ['lamp', 'goggles', 'lamp'],
    scout: ['scope', 'spectacles', 'hood'],
    smuggler: ['visor', 'scope', 'hood'],
  };
  const gear = pick(gearChoices[role]);
  return {
    role, fabric, trim, insignia, accent, sun, skin, shade, shadow, hair, middle, shine,
    style, beard, gear, mirrored: random() < .5,
    wide: .91 + random() * .21, scar: random() < .22,
    smile: random() < .42, aged: random() < .35,
  };
}

function backdrop({accent, id}) {
  return `<defs>
    <linearGradient id="${id}-wall" x2=".9" y2="1">
      <stop stop-color="#253943"/><stop offset="1" stop-color="#0b1522"/>
    </linearGradient>
    <radialGradient id="${id}-sun" cx=".72" cy=".32" r=".68">
      <stop stop-color="${accent}" stop-opacity=".44"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <path fill="url(#${id}-wall)" d="M0 0h240v270H0z"/>
  <path fill="url(#${id}-sun)" d="M0 0h240v270H0z"/>
  <path fill="#091422" opacity=".45" d="M0 0h36L6 66v204H0ZM240 0h-14l-33 89v116h47Z"/>
  <path fill="none" stroke="${accent}" opacity=".28" d="M41 0 11 65v183m3-172V66L44 0m187 0-32 90v137m4-131v101"/>
  <path fill="${accent}" opacity=".6" d="M12 82h2v29h-2Zm186 40h2v13h-2Zm0 18h2v7h-2Z"/>
  <path fill="none" stroke="#ecf6e6" opacity=".22" d="M16 178 205 18m-178 164L207 28"/>
  <path fill="none" stroke="${accent}" opacity=".42" d="M20 172H9m11-5h-5m5-5h-5m5-5h-5m204-60h13m-13 6h5m-5 6h5m-5 6h5"/> `;
}

function coat({role, fabric, trim, insignia, accent}) {
  const uniform = role === 'vendor';
  return `<path fill="#111e2a" stroke="#101922" stroke-width="4" d="M-12 278 3 236q5-21 23-28l45-21 8-20 64-6 27 9 15 23 37 16q12 5 22 37l9 32Z"/>
  <path fill="${fabric}" d="M0 270 5 233q3-14 19-22l53-23 23 21 36 7 37-31 47 25q12 7 20 39v21Z"/>
  <path fill="${trim}" d="m3 261 6-34 14-13 38-17 23 16-47 9-13 11Zm181-62 34 15 13 14-17-7-26-3Z"/>
  <path fill="#101f2d" opacity=".78" d="m22 270 9-29 32-20 41 24 7 25Zm126 0 25-44 24-6 18 50Z"/>
  <path fill="#14202b" stroke="${trim}" d="m61 181 7-21 45-9 58 9 11 26-30 45-47 3Z"/>
  <path fill="#14212c" d="m77 171 9-9 71 4 16 15-29 48-25 5-38-21Z"/>
  <path fill="${trim}" d="m65 187 4-25 28 12-7 42 40 26-31-4-26-27Zm100-18 11 7 6 12-12 22-28 26 20-37Z"/>
  <path fill="${uniform ? '#ffe2a4' : '#e5ded0'}" opacity=".72" d="m72 166 18 7-2 5-18-8Zm-47 48 27-13 7 3-32 13Z"/>
  <path fill="none" stroke="${trim}" stroke-width="2" d="m36 270 6-24 29-18m102-8 20 14 8 36m-65 0v-24l27-29"/>
  ${uniform ? `<path fill="${insignia}" d="m70 185 14 6-1 6-14-7Zm-1 9 14 7-1 4-14-7Zm-30 44 18-9 6 3-20 10Zm2 8 26-13 6 4-29 13Z"/>
    <path fill="#101f2d" stroke="#80939b" d="m160 241 34 5 2 14-39-6Z"/>
    <path fill="${accent}" d="m162 245 10 2-1 5-11-2Zm14 2 10 2 1 5-11-2Z"/>`
  : `<path fill="#17222c" stroke="#6c838b" stroke-width="1.4" d="m34 206 17-8 16 15 9 57H55l-7-49Zm132 64 10-57 13-13 13 6-11 16-5 48Z"/>
    <path fill="${trim}" d="m42 207 8-4 12 14 8 53h-4l-8-51Zm132 63 8-54 10-11 4 2-11 13-7 50Z"/>
    <path fill="#97a5a2" stroke="#101d29" stroke-width="2" d="m46 227 25-5 4 16-26 5Zm123 12 3-14 24 4-3 14Z"/>
    <path fill="#15212c" d="m51 230 16-3 2 7-16 3Zm123 5 1-6 15 2-1 7Z"/>
    <path fill="${accent}" d="m26 235 2-7 8-4-2 7Zm-6 12 2-7 8-4-2 7Zm184-13 11 6v4l-11-6Z"/>`}
  <path fill="none" stroke="${accent}" stroke-width="2" d="M2 249q3-26 14-32l39-19m134 0 30 14 12 14" opacity=".8"/>`;
}

function face({sun, skin, shade, shadow, hair, accent, beard, scar, style, smile, aged}) {
  const broad = beard || style === 'crop';
  const jaw = broad ? '157 158 147 174 127 174 87 149' : '158 154 144 172 132 173 91 146';
  const brow = smile ? 'm98 94 12-7 16 2 6 4-20-2Zm49-1 12-7 10 2-2 3-8-1-10 6Z'
    : 'm98 95 12-6 20 5 3 6-21-5Zm49 2 13-8 10-1-2 5-7-1-13 8Z';
  return `<path fill="${shade}" stroke="#21232e" stroke-width="3" d="M85 128 144 149l5 39-19 26-26-6-24-25Z"/>
  <path fill="${shadow}" d="m85 134 63 17-3 26-24 13-29-29Z"/>
  <path fill="${skin}" d="m131 187 10-5-3 14-8 9Z"/>
  <path fill="${skin}" stroke="#23242d" stroke-width="2.5" d="M65 93Q60 48 116 39q43-7 56 31l-3 33-1 28-5 14L${jaw}l-17-21Z"/>
  <path fill="${shade}" d="m66 90 15-29 46-13 28 15-2 18-29 4-8 17-12 10-6 16 10 19 22 25-37-26-21-25Z"/>
  <path fill="${sun}" d="m136 63 20 2 11 15-3 9-22-2-9 8-11-3Z" opacity=".55"/>
  <path fill="${shade}" d="m97 94 20-4 17 12-5 11-19 4-10-6Zm49 5 16-9 6 3-2 16-13 3Z"/>
  <path fill="${sun}" opacity=".58" d="m109 119 21-4-4 11-16 4Zm46-4 12-3-9 11Zm-13-12 9 24-8-3Z"/>
  <path fill="${shadow}" opacity=".85" d="m139 107 3 18 9 4-11 4-9-4 6-5Zm17-7 12-8-2 8Z"/>
  <path fill="${hair}" d="${brow}"/>
  <path fill="#f9e8ce" d="m104 105 9-4 12 3 3 4-13 2Zm45 1 7-6 9 1-4 5-6 2Z"/>
  <path fill="#23323a" d="M112 101q-2 10 8 8 4-2 2-6Zm42-1q-1 9 6 6l1-6Z"/>
  <path fill="#171c25" d="m100 101 11-2 11 2 7 6-16-4-9 2Zm48 5 8-8 11 1-2 3-8-1Z"/>
  <path fill="white" d="M118 103h2v2h-2Zm40-2h1.7v2H158Z"/>
  <path fill="${shadow}" d="${smile ? 'm119 136 15 4 7-1 14-1-10 6h-13Z' : 'm123 141 11-3 6 1 6-1 9 1-10 5-11 1Z'}"/>
  ${aged ? `<path fill="none" stroke="${shadow}" stroke-width="1.5" opacity=".68" d="m97 110 13 5 11-1m-20-8-8-2m61 8 7-1 5-4m-44 22-6 6-1 9m32-64-23 1m6-7h24"/>` : ''}
  <path fill="${sun}" d="m129 145 14 1 6-3-7 6-9-1Zm-5 14 11-4 13 1-5 8-7 1Z" opacity=".5"/>
  <path fill="${shade}" d="m70 103-9-6-6 5 3 16 8 11 14-4-3-14Z" stroke="#282533" stroke-width="2"/>
  <path fill="none" stroke="${shadow}" stroke-width="2.5" d="m61 105 6 2 5 10-4 4"/>
  <path fill="none" stroke="${accent}" stroke-width="1.8" d="m166 68 5 8-2 24-1 30-8 20"/>
  ${scar ? `<path fill="${sun}" opacity=".7" d="m112 85 4 4 9 35-6-11Z"/>` : ''}`;
}

function haircut({style, hair, middle, shine, beard, gear}) {
  let cut;
  // Keep strands inside the brim and the hood silhouette, even on tall cuts.
  const covered = gear === 'hood' || gear === 'lamp';
  switch (covered ? 'covered' : style) {
    case 'covered':
      cut = `<path fill="${hair}" d="M61 94 63 57 109 30 155 39 175 69 148 58 114 75 96 76 81 92 76 113Z"/>
        <path fill="${middle}" d="m74 84 12-31 39-14 31 1-46 16-5 9Z"/>`;
      break;
    case 'knot':
      cut = `<path fill="${hair}" d="M66 29Q41 1 22 31 9 68 49 73L65 113 78 120 90 79 136 55 175 72Q175 30 126 23L96 25Z"/>
        <path fill="${middle}" d="M26 36Q38 7 56 32L35 29 27 54ZM54 55Q78 10 133 30L98 36l-30 27Zm20 35 20-29 42-18 20 8-28-1Z"/>
        <path fill="${shine}" d="M58 52Q77 17 122 29L89 35ZM29 30Q34 21 48 23L32 27Z"/>
        <path stroke="#dbb979" stroke-width="5" d="M54 57 65 34"/>`;
      break;
    case 'braids':
      cut = `<path fill="${hair}" d="M42 111 42 61 65 30 104 13 145 20 172 40 183 75 165 73 142 56 99 77 79 122 70 105 60 99 54 113 51 161 38 176Z"/>
        <path fill="none" stroke="${middle}" stroke-width="9" stroke-linecap="round" d="M36 125Q19 19 116 23M48 139Q35 45 124 28M61 84Q71 42 139 31M84 76q48-41 74-32M142 44l36 16"/>
        <path fill="none" stroke="${shine}" stroke-width="2" d="M31 81Q31 40 92 25M47 84Q52 50 107 33M79 61Q103 41 137 32"/>
        <path fill="none" stroke="#dabc79" stroke-width="6" d="M27 108h14m0 14h14m-12 9h13"/>`;
      break;
    case 'bob':
      cut = `<path fill="${hair}" d="M56 171Q28 129 45 63 61 11 132 23L164 39Q192 64 174 124L163 68 145 58 128 81 92 92 102 83 85 89 82 125 66 163 67 143Z"/>
        <path fill="${middle}" d="M45 97Q42 29 126 29L101 44 78 73 88 50 64 77 53 127Zm40-17 31-36 22-7-18 26-11 8 8-13Zm58-42 18 9 15 24Z"/>
        <path fill="${shine}" d="M49 72 74 43 101 32 67 58Zm29-8 32-29-12 16Zm40-12 18-15-7 12Z"/>`;
      break;
    case 'quiff':
      cut = `<path fill="${hair}" d="M74 113 56 95 50 62 62 65 59 41 103 17 145 23 175 12 170 25 193 23 171 55 143 67 100 65 80 84Z"/>
        <path fill="${middle}" d="M59 60 68 42 109 24 149 30 166 20 148 43 98 52 71 77Zm43-1 48-12 35-21-20 26-22 10Z"/>
        <path fill="${shine}" d="m72 43 35-17 34 6-38 1Z"/>`;
      break;
    case 'sweep':
      cut = `<path fill="${hair}" d="M72 107 48 92 47 51 61 54 72 32 87 37 124 13 134 24 176 36 183 66 164 72 135 56 103 74 82 76Z"/>
        <path fill="${middle}" d="M58 79 54 58 68 64 74 39 82 46 122 23 108 42 144 28 170 43 128 39 77 67Zm27-9 45-24 32 4-33 1Z"/>
        <path fill="${shine}" d="m66 57 10-19 7 10 27-17-18 20Z"/>`;
      break;
    default:
      cut = `<path fill="${hair}" d="M72 109 51 95 46 72 59 46 77 32 122 20 158 28 177 54 169 72 138 51 91 67 78 78Z"/>
        <path fill="${middle}" d="M50 78 61 50 82 36 125 26 157 35 115 35 75 51Zm18 14 11-21 19-13-24 8Z"/>
        <path fill="${shine}" d="M64 50 81 37 126 25 99 37ZM61 82l13-25 8-3Z"/>`;
  }
  return cut + (beard ? `<path fill="${hair}" d="m75 105 25 31 19 4 9-6 20-1 12 5 6-16-3 28-14 30-27 4-37-25-10-26Z"/>
    <path fill="${middle}" d="m82 132 14 16 30 11 9 16-20-6 4 6-20-15 2 6-12-14Zm56 29 16-10-5 18-10 6Z"/>
    <path fill="${shine}" d="m89 144 14 11-10-4Zm21 15 19 12-9-2Z"/>
    <path fill="#bf7e69" d="m120 145 21-5 14 2-10 6-15 1Z"/><path fill="${hair}" d="m120 144 22-2 13 1-15 2Z"/>` : '');
}

function equipment({gear, accent, trim, insignia}) {
  const headset = `<path d="m53 88 18-4 13 17-3 28-22 3-12-11V99Z" fill="#142332" stroke="#738b94" stroke-width="2"/>
    <path fill="${trim}" d="M53 98 66 90 75 99 74 122 60 126 52 118Z"/>
    <path fill="#1c303e" d="m58 101 11-3-1 18-10 3Z"/>
    <path fill="${accent}" d="m59 102 3-1v13l-3 1Z"/>
    <path fill="none" stroke="#142331" stroke-width="5" d="m69 124 13 16 25 10"/>
    <path fill="none" stroke="#9da9a7" stroke-width="2" d="m69 124 13 16 25 10"/>
    <path fill="#223344" stroke="#78939b" d="m98 144 14 3 3 6-6 4-12-6Z"/>`;
  switch (gear) {
    case 'lamp':
      return `<path fill="${trim}" stroke="#17232b" stroke-width="3" d="M44 93Q24 21 113 17 169 14 181 72l12 9-11 9-67-9-49 14Z"/>
        <path fill="#273541" d="m38 75 6-21 10 1 6-14 21-15 43-8 11 3-34 9-11 18 7 17L57 78ZM47 85l84-14 51 6 10 5-44-1-68 6-17 9H44Z"/>
        <path fill="${insignia}" d="M45 64 57 35 86 24 76 33 62 39Zm58-35 25-8 17 5-32 6-6 15Z"/>
        <path fill="#21353f" stroke="#c7b6a3" stroke-width="2" d="m112 44 34-4 10 11v16l-38 3-7-8Z"/>
        <path fill="${accent}" d="m119 48 24-2 6 6v9l-26 3-4-5Z"/>
        <path fill="#fff4d7" d="m122 50 19-2 2 7-20 2Z"/>${headset}`;
    case 'visor':
      return `<path fill="#1a3140" fill-opacity=".94" stroke="#101c28" stroke-width="3" d="m64 88 46-6 67 4-2 25-13 8-14-1-6-9-12 12-31 1-20-18-14-4Z"/>
        <path fill="${accent}" opacity=".7" d="m86 92 45-5 39 3-1 12-29-4-15 10-24 1Z"/>
        <path fill="#e4f7ed" d="m91 93 41-4-21 3-12 10Zm22 14 23-16 4 2-21 14Zm39-15 15 1v5Z"/>${headset}`;
    case 'goggles':
      return `<path fill="#17232c" stroke="#7c8b88" stroke-width="2" d="m45 64 52-14 30 1 15 8 12-6 21 3 5 19-13 13-21-5-7-12-14 13-27 2-13-17-42 10Z"/>
        <path fill="${trim}" stroke="${insignia}" stroke-width="2" d="m94 59 26-3 12 8-10 13-20 1Zm54 4 10-5 14 3 3 11-8 9-14-4Z"/>
        <path fill="#d1f3ef" d="m99 62 19-2-14 11Zm55 3 12-2-10 9Z"/>${headset}`;
    case 'spectacles':
      return `<path fill="#456579" fill-opacity=".18" stroke="#172534" stroke-width="3" d="m93 99 14-4 26 3-2 14-11 6-18-2-6-6Zm55 0 15-5 12 3-3 13-10 5-11-2Z"/>
        <path fill="none" stroke="#2b3441" stroke-width="3" d="M94 101 66 94m66 9q7-5 17-1"/>
        <path fill="none" stroke="#eedcaf" stroke-width="1.5" d="M95 99l9-2 26 2m20 0 12-4h10"/>
        <path fill="#ffcb7a" d="m66 122 5 1 2 9-5 5-4-7Z"/>`;
    case 'scope':
      return `<path fill="#26353f" stroke="#8da3a5" stroke-width="2" d="m44 101 29-9 29 1 13-9 18 8 8 16-7 15-22 5-17-18-43 2Z"/>
        <circle cx="118" cy="105" r="17" fill="#0d2030" stroke="#526a77" stroke-width="4"/>
        <circle cx="118" cy="105" r="11" fill="#214355" stroke="${accent}" stroke-width="2"/>
        <path fill="${accent}" d="m110 110 5-12 8 1Z"/><path stroke="#f0ffea" d="M115 101h6m-3-3v6"/>`;
    case 'hood':
      return `<path fill="${trim}" stroke="#1e303e" stroke-width="2" d="M62 213 36 168 27 80 56 26 99 7 145 14 181 41 196 94 180 171 158 191 177 135 178 81 133 36 80 57 60 100 71 156 105 218Z"/>
        <path fill="#253a49" d="M74 211 46 165 41 76 67 37 116 16 98 38 67 52 52 93 67 159 96 210Zm112-105-3-49 11 38-17 78Z"/>
        <path fill="none" stroke="${accent}" stroke-width="2" d="m57 190-19-36-6-68 26-58 35-16m-6 40 40-20 30 23"/>`;
    default: return headset;
  }
}

export function npcPortrait(npc = {}) {
  if (typeof npc === 'string') npc = { portrait:npc };
  const person = identity(npc);
  const name = escape(npc.name || '空间站联系人');
  const id = `crew-${++sequence}`;
  const transform = person.mirrored ? 'translate(240 0) scale(-1 1)' : '';
  return `<svg class="npc-portrait-svg" viewBox="0 0 240 270" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${name}">
    ${backdrop({...person,id})}
    <g transform="${transform}" stroke-linejoin="round">
      ${coat(person)}
      <g transform="translate(120 0) scale(${person.wide.toFixed(3)} 1) translate(-120 0)">
        ${face(person)}
        ${haircut(person)}
        ${equipment(person)}
      </g>
    </g>
  </svg>`;
}

export function captainPortrait(accent) {
  return `<svg class="portrait-art" viewBox="0 0 80 92" role="img" aria-label="舰长头像">
    <path fill="#16313c" d="M0 0h80v92H0Z"/>
    <path fill="#415762" stroke="#101b24" stroke-width="2" d="m-3 93 5-18 23-12 4-12h27l4 12 19 12 5 18ZM10 40Q7 6 43 6q27 0 29 23l-5 27-19 17-26-10-12-14Z"/>
    <path fill="#98acb0" d="m12 24 7-9 19-7 18 2-14 1-9 7-8 13Zm34-10 12-1 12 13-29-5Z"/>
    <path fill="#0e2230" stroke="#94a5a6" d="m27 29 21-5 23 4-5 21-13 7-17-4-9-12Z"/>
    <path fill="${accent}" d="m31 33 24-5 14 2-4 10-6 4-20-1Zm-8 41 10 6-2 7-10-4ZM61 25l-17-4-7 2 10-9Z"/>
    <path fill="#ecfefa" d="m34 34 19-3-13 9Zm18 7 9-10h6l-9 10Z"/>
    <path fill="#293f4b" stroke="#728792" d="m10 33 13-3 3 24-11 1-8-7Z"/>
    <path fill="${accent}" d="M14 37h4l2 12h-4Zm28 20 13 2-6 6Z"/>
    <path fill="#1a2934" d="m8 73 6-4 9 22H15Zm23-1 15 6 22-11-9 17-18 3Zm34 11 6-9 5 3-6 14h-7Z"/>
  </svg>`;
}
