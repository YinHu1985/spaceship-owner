import { footprint, plateArt } from './industrial-metal.js';

// Long transport cradles extend beyond the center emblem only in a physical
// inventory slot. Keep square quote badges focused on the actual goods.
function cradle(cols, rows) {
  const length = Math.max(cols, rows);
  if (length === 1 || Math.min(cols, rows) !== 1) return '';
  const x = length === 2 ? -35 : -70;
  const jaw = `<g transform="translate(${x} 0) scale(${(14-x)/60} 1)">${plateArt('cradle')}</g>`;
  return `<g class="cargo-cradle" display="none" transform="rotate(${rows === 1 ? 0 : 90} 30 30)">${jaw}<g transform="translate(60 0) scale(-1 1)">${jaw}</g></g>`;
}

export function commodityArt(type, definition) {
  const { shape } = definition;
  const { cols, rows } = footprint(shape);
  return `<svg class="module-art" data-commodity="${definition.commodityCategory}" data-cells="${shape.length}" viewBox="0 0 60 60" fill="none" aria-hidden="true">${cradle(cols, rows)}${plateArt(type)}</svg>`;
}
