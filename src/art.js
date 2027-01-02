/** UI glyphs and local recognition textures. */
import { CATALOG } from './catalog.js';
import { commodityArt } from './ui/views/commodity-art.js';
import { equipmentArt } from './ui/views/equipment-art.js';
import { renderPlayerShip } from './player-art.js';

let svgId = 0;

export function icon(name, size = 20) {
  const paths = {
    exit: '<path d="M10 3H4v18h6m5-14 5 5-5 5m5-5H8" stroke-width="2"/>',
    back: '<path d="M20 12H4m7-7-7 7 7 7"/>',
    cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4"/><path d="M10 10h4v4h-4Z"/>',
    catalog: '<path d="M4 3h16v18H4Zm4 0v18M11 7h6m-6 5h6m-6 5h4"/>',
    tasks: '<path d="M8 5H4v16h16V5h-4M8 3h8v4H8zM7 12l2 2 3-4m2 2h3M8 18h9"/>',
    fast: '<path d="m3 5 8 7-8 7Zm9 0 8 7-8 7ZM22 5v14"/>',
    fleet: '<path d="m12 2 4 9-4-2-4 2 4-9ZM5 12l3 9-3-2-3 2 3-9Zm14 0 3 9-3-2-3 2 3-9Z"/>',
    ship: '<path d="m12 2 4 8 4 7-5-1-3 6-3-6-5 1 4-7Z"/><path d="M12 7v8m-4 4-1 3m9-3 1 3"/>',
    map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3Z"/><path d="M9 3v15m6-12v15"/><circle cx="15" cy="11" r="2"/>',
    trade: '<path d="M4 8h16m-4-4 4 4-4 4M20 16H4m4-4-4 4 4 4"/>',
    upgrade: '<path d="m6 11 6-7 6 7M12 4v16M5 20h14"/>',
    settings: '<path d="m10 3-1 3-3 1-3-1-1 3 2 2v3l-2 2 2 3 3-1 2 2 1 3h4l1-3 2-2 3 1 2-3-2-2v-3l2-2-2-3-3 1-3-1-1-3Z" transform="translate(0 -1) scale(1 .96)"/><circle cx="12" cy="12" r="3"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 8.5a2.5 2.5 0 0 1 5 .5c0 2-2.5 2-2.5 4m0 3h.01"/>',
    chevron: '<path d="m8 4 8 8-8 8"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    rotate: '<path d="M4 11a8 8 0 1 1 2 7M4 4v7h7"/>',
    cargo: '<path d="m3 7 9-4 9 4v11l-9 4-9-4Z"/><path d="m3 7 9 4 9-4M12 11v11M7 5l10 4"/>',
    bolt: '<path d="m13 2-9 12h7l-1 8 10-13h-8Z"/>',
    shield: '<path d="M12 2 3 6v6c0 5 9 10 9 10s9-5 9-10V6Z"/><path d="m8 12 3 3 5-6"/>',
    target: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/>',
    rest: '<path d="M20.8 14.1A9 9 0 0 1 9.9 3.2a9 9 0 1 0 10.9 10.9Z"/><path d="m17 2 .9 3.1L21 6l-3.1.9L17 10l-.9-3.1L13 6l3.1-.9Z" stroke-width="1.25"/>',
    engine: '<path d="M8 3h8l2 12H6ZM8 15l-2 5m6-5v7m4-7 2 5M9 7h6m-5 4h4"/>',
    credits: '<path d="m12 2 9 5v10l-9 5-9-5V7Z"/><path d="M15 8h-4a4 4 0 0 0 0 8h4"/>',
    scrap: '<path d="m4 7 6-4 10 6-2 10-7 2-8-7Z"/><path d="m4 7 7 5 9-3m-9 3v9m-6-7 5 3m3-12 4 4"/>',
    operations: '<path d="M15 2H5v20h14V6zM15 2v5h4M8 12h2l1-3 2 6 1-3h2M8 18h8"/>',
    reputation: '<path d="m12 2 3 6.5 7 1-5 5 1 7-6-3.5-6 3.5 1-7-5-5 7-1Z"/>',
    fuel: '<path d="M5 3h10v18H5Zm0 7h10m-7-4h4m3 7h3v5a2 2 0 0 0 4 0V8l-4-4M3 21h14"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
    pause: '<path d="M8 5v14m8-14v14" stroke-width="4"/>',
    play: '<path d="m8 4 12 8-12 8Z"/>',
    home: '<path d="m3 10 9-7 9 7M5 9v12h14V9m-10 12v-8h6v8"/>',
    volume: '<path d="M4 9h4l5-5v16l-5-5H4Zm12-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
    save: '<path d="M4 3h13l4 4v14H3V3Zm3 0v6h9V3M7 21v-8h10v8"/>',
    reset: '<path d="M3 11a9 9 0 1 1 3 8M3 4v7h7"/>',
    beam: '<path d="M12 2v20M7 7v10m10-10v10M3 10v4m18-4v4"/>',
    missile: '<path d="M14 3c4-1 7 0 7 0s1 3 0 7L10 18l-4-4Z"/><path d="m14 3-6 1-4 5 5 1m12 0-1 6-5 4-1-5m-6 1-5 5m2-8-3 3m10 3-3 3"/><circle cx="16" cy="8" r="2"/>',
    kinetic: '<path d="M9 9 12 2l3 7v12H9Zm0 9h6M5 9v12M19 9v12"/>',
    armor: '<path d="m12 2 9 5v10l-9 5-9-5V7Z"/><path d="m12 6 5 3v6l-5 3-5-3V9Zm0 0v12M7 9l10 6m0-6L7 15"/>',
    antiAir: '<path d="m4 20 4-7 4 7m-7-3h6m1-10 5-5 5 5M17 2v11M3 5l2 2m4-5v3m10 12 2 2m-7 0v3"/>',
    expand: '<path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6M3 3l6 6m12-6-6 6M3 21l6-6m12 6-6-6"/>',
    scan: '<path d="M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M3 12h18"/><circle cx="12" cy="12" r="4"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
    upload: '<path d="M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5"/>',
  };
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.cargo}</svg>`;
}

export function moduleArt(type) {
  const definition = CATALOG[type];
  if (definition?.hullPart) {
    const hull=definition.hullPart;
    return `<svg class="module-art" viewBox="0 0 60 60" data-hull-part="${hull}" aria-hidden="true">
      <path d="M5 17V5H17M43 5H55V17M55 43V55H43M17 55H5V43" fill="none" stroke="${definition.color}" stroke-width="3"/>
      <image href="./src/assets/fleet/${hull}-teal.png" x="4" y="1" width="52" height="51"/>
      <path d="M45 32l11 6v12l-11 6-11-6V38Z" fill="#162942" stroke="#91d2ff" stroke-width="2"/>
      <circle cx="45" cy="44" r="4" stroke="#91d2ff" stroke-width="3" fill="#091828"/>
    </svg>`;
  }
  if (definition?.category === 'commodity') return commodityArt(type, definition);
  return equipmentArt(definition?.family || type, definition);
}

export function shipArt(ship = {}) { return renderPlayerShip(ship); }

export function portraitArt(kind = 'captain') {
  const id = `portrait-${++svgId}`;
  const accent = kind === 'blackmarket' ? '#bb8ede' : kind === 'traveler' ? '#dcaa73' : '#80cfc4';
  return `<svg class="portrait-art" viewBox="0 0 100 100" role="img" aria-label="${kind === 'captain' ? '舰长' : '交易员'}头像"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#203e4a"/><stop offset="1" stop-color="#101e2b"/></linearGradient></defs><rect width="100" height="100" rx="16" fill="url(#${id})"/><path d="M0 78 23 69l15-8h24l15 8 23 9v22H0Z" fill="#435e69"/><path d="m26 70 12-9h24l12 9-7 30H33Z" fill="#263e4c"/><path d="M30 40c0-19 8-29 20-29s20 10 20 29v18l-8 17H38l-8-17Z" fill="#6c8791" stroke="#92aab0"/><path d="M31 38h38v19l-9 9H40l-9-9Z" fill="#102b3e" stroke="${accent}"/><path d="M36 43h28v7H36Z" fill="${accent}" opacity=".5"/><path d="M37 43h12v2H37Z" fill="#cae6df"/><path d="M24 38h7v22h-7Zm45 0h7v22h-7Z" fill="#384f5d" stroke="#829ca6"/><path d="M43 72h14v9H43Z" fill="#829aa0"/><path d="M13 83h14m46 0h14" stroke="${accent}" stroke-width="3"/><path d="M42 88h16m-16 5h16" stroke="#77949e" stroke-width="2"/><circle cx="73" cy="55" r="2" fill="${accent}"/></svg>`;
}

export { npcPortrait } from './npc-portrait.js';
