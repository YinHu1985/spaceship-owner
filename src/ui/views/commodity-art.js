/**
 * Cargo pictograms are drawn on a 32-unit grid, down to 24 CSS pixels in a bay.
 * Facets, rotors, pressure flasks and contacts identify the four industries.
 * Large contrasting cores distinguish variants even without their pigment.
 * The two L-shaped drawings deliberately leave the lower-right quadrant empty.
 */
const ink = '#09151f';
const path = (d, fill, stroke = '', width = 1) =>
  `<path d="${d}" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="${width}"` : ''}/>`;
const line = (d, stroke, width) => path(d, 'none', stroke, width);
const disk = (x, y, r, fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;

// All four have an angular, dark foot with upward-facing reflective planes.
const minerals = {
  ore_iron_nickel:
    path('M1 19 4 11 12 8 16 3 25 7 27 14 31 18 28 26 18 30 7 28Z', '#703d37', ink, 1.4)
    + path('M1 19 9 23 17 21 27 14 31 18 28 26 18 30 7 28Z', '#432e31')
    + path('M4 11 12 8 18 15 9 23 1 19ZM16 3 25 7 27 14 18 15ZM17 21 24 19 28 26 18 30Z', '#bc6240')
    + path('M4 11 12 8 9 16 1 19ZM16 3 25 7 17 10 12 8ZM17 21 24 19 21 25Z', '#ffa45e')
    + path('M9 16 18 15 9 23ZM25 7 27 14 23 12ZM4 23 13 26 7 28Z', '#7294a8')
    + line('M4 12 11 9M15 5 23 7M10 17 16 16M18 21 23 20', '#ffe0af', 1.3),
  ore_titanium:
    path('M2 9 7 4 14 3 18 7 25 2 31 5 29 12 24 15 15 15 14 25 8 30 3 27 1 19Z', '#234372', ink, 1.4)
    + path('M2 9 7 4 14 3 18 7 10 18 1 19ZM18 7 25 2 31 5 24 15 15 15ZM4 21 12 16 14 25 8 30Z', '#458fc4')
    + path('M2 9 7 4 14 3 7 12 1 19ZM18 7 25 2 31 5 21 9 15 15ZM4 21 12 16 8 25 3 27Z', '#9be5ff')
    + path('M7 12 14 3 12 12 10 18ZM21 9 31 5 24 15ZM8 25 12 16 14 25Z', '#6dc5f3')
    + line('M3 9 8 5 13 4M19 7 25 3 29 5M5 21 11 17', '#eeffff', 1.4),
  rare_earth:
    path('M1 22 3 13 7 12 6 6 13 2 17 6 19 11 24 5 29 7 30 15 26 20 31 21 26 27 13 30 4 27Z', '#2a5144', ink, 1.4)
    + path('M1 22 3 13 7 12 14 22 9 26ZM6 6 13 2 17 6 18 17 14 22 9 16 7 12ZM19 11 24 5 29 7 24 17 16 24ZM14 27 22 22 31 21 26 27Z', '#6ba546')
    + path('M6 6 13 2 17 6 12 10ZM3 13 7 12 14 22 7 18ZM19 11 24 5 29 7 22 13 16 24ZM14 27 22 22 31 21 25 24Z', '#dbff82')
    + path('M6 6 12 10 14 22 9 16ZM22 13 29 7 24 17 16 24Z', '#a0dd54')
    + line('M7 6 13 3M20 11 24 6 28 7M4 14 9 21', '#f4ffd3', 1.4),
  platinum_ingot:
    path('M1 19 5 13 11 11 14 5 23 3 30 8 29 15 31 19 27 26 11 30 2 26Z', '#606788', ink, 1.4)
    + path('M2 19 19 15 27 19 11 24ZM5 13 16 10 24 14 10 17Z', '#c6cee1')
    + path('M11 11 14 5 23 3 30 8 28 14 18 17Z', '#8a94b1', ink)
    + path('M14 5 23 3 30 8 19 11ZM2 19 9 17 16 21 11 23Z', '#fff7dc')
    + path('M11 11 14 5 19 11 18 17ZM2 19 11 23 11 30 2 26Z', '#a3bbd7')
    + line('M19 11 28 8M11 23 29 18M13 27 26 24', '#f9faff', 1.6),
};

function rotor(color, face) {
  return path('M3 9 9 3H23L29 9V23L23 29H9L3 23Z', '#455966', ink, 1.6)
    + path('M3 9 9 3H23L29 9 23 6H9L6 10V23L3 23Z', '#aec0c7')
    + disk(16, 16, 12.6, ink) + disk(16, 16, 10.8, color) + face
    + line('M7 23A11.5 11.5 0 0 1 23 7', '#f0f8ff', 1.1);
}

const industrial = {
  precision_bearing: rotor('#90b3d1',
    disk(16, 16, 9, '#233749')
    + line('M16 9h.01M21 11h.01M23 16h.01M21 21h.01M16 23h.01M11 21h.01M9 16h.01M11 11h.01', '#e5f6ff', 3.5)
    + disk(16, 16, 4.8, '#83acbe') + disk(16, 16, 3.5, ink)),
  superconducting_coil: rotor('#e58d39',
    line('M16 5V12M16 20V27M5 16H12M20 16H27M8 8 13 13M19 19 24 24M24 8 19 13M13 19 8 24', '#743327', 2.2)
    + line('M12 7 14 11M20 7 18 11M7 12 11 14M25 12 21 14M7 20 11 18M21 18 25 20M14 21 12 25M18 21 20 25', '#ffda78', 2)
    + disk(16, 16, 5.4, '#5e3c31') + disk(16, 16, 4, ink)),
  superconducting_magnet: rotor('#472b44',
    path('M7 12H13V18A3 3 0 0 0 19 18V12H25V18A9 9 0 0 1 7 18Z', '#ff615f', ink)
    + path('M7 8H13V13H7ZM19 8H25V13H19Z', '#ffe5c9')
    + line('M9 15V19Q10 24 16 25M21 15V18', '#ffb799', 1.6)),
  nano_assembler:
    path('M10 5H22L25 2 31 4V11L24 14 21 11H11V21L14 24 11 31H4L2 25 5 22V10Z', '#466873', ink, 1.3)
    + line('M14 8H25M8 14V25', '#6beec5', 2.6)
    + path('M23 6 27 4 31 6 29 10 26 8 23 10ZM6 23 4 27 6 31 10 29 8 26 10 23Z', '#b1e3dc', ink)
    + '<g transform="translate(-2 -2) scale(.71)">' + rotor('#49d8ae',
      path('M16 7 24 21H8Z', ink)
      + path('M16 10 21 19H11Z', '#bafcea')
      + line('M16 7V3M24 21 27 23M8 21 5 23', ink, 3)) + '</g>',
};

function flask(tint, glass, mark) {
  return path('M11 2H21V5L26 9V26L23 30H9L6 26V9L11 5Z', '#38505e', ink, 1.6)
    + path('M11 3H21V6H11ZM6 9H26V11H6ZM6 24H26V27H6Z', '#9ab6bd')
    + path('M7 10H25V25H7Z', glass, ink)
    + path('M7 10H25V13H10V25H7ZM22 12H25V25H22Z', tint)
    + path('M9 28H23V30H9Z', tint)
    + line('M8 10H21M9 14V19M12 2H19M8 26H15', '#e1f7ff', 1.2)
    + mark;
}

const energy = {
  heavy_water: flask('#6bafff', '#204991',
    path('M16 12C15 15 11 17 12 20A4.2 4.2 0 0 0 20 20C21 17 17 15 16 12Z', '#caeeff')
    + path('M16 16 16 22Q22 21 16 16Z', '#73caff')),
  deuterium: flask('#39ebc6', '#145d57',
    disk(14, 20, 3.6, '#c0fff5') + disk(18, 16, 3.6, '#39ebc6')
    + disk(17, 15, 1.3, '#dbfff5')),
  helium3: flask('#ffbc49', '#824019',
    line('M12 22 16 16 20 22', '#ffb039', 1.5)
    + path('M16 12 21 21H11Z', '#fff2bc') + disk(16, 18, 1.9, '#ff902b')),
  antimatter_catalyst: flask('#f28afc', '#561e70',
    path('M16 11 18 16 23 18 18 20 16 25 14 20 9 18 14 16Z', '#ffd3ff')
    + disk(16, 18, 2.4, '#210d38')),
};

function chip(frame, base, glyph) {
  return line('M10 1V6M16 1V6M22 1V6M10 26V31M16 26V31M22 26V31M1 10H6M1 16H6M1 22H6M26 10H31M26 16H31M26 22H31', '#f3d59a', 2.4)
    + path('M4 8 8 4H28V24L24 28H4Z', frame, ink, 1.7)
    + path('M7 10 10 7H25V22L22 25H7Z', base)
    + line('M5 10 10 5H21', '#ecfaff', 1.3)
    + glyph;
}

const computing = {
  photonic_memory: chip('#ff9976', '#722f3a',
    path('M10 10H22V13H10ZM10 15H22V18H10ZM10 20H22V23H10Z', '#ffb785')
    + path('M10 10H15V13H10ZM17 15H22V18H17ZM10 20H15V23H10Z', '#fff3d3')),
  nav_chip: chip('#32e8f0', '#124467',
    path('M16 7 24 23 16 19 8 23Z', '#e2fffd') + path('M16 7 24 23 16 19Z', '#35dbef')),
  neural_processor: chip('#c494ff', '#462e6a',
    line('M11 12 21 12 16 21Z', '#ebcaff', 2.3)
    + disk(11, 12, 3, '#f8edff') + disk(21, 12, 3, '#f8edff') + disk(16, 21, 3, '#cb94ff')),
  quantum_processor: chip('#ffd24e', '#6e470d',
    path('M16 8 23 12V20L16 24 9 20V12Z', '#ffd269')
    + path('M16 16 23 12V20L16 24Z', '#e48916') + path('M16 8 23 12 16 16 9 12Z', '#fff7dd')),
};

// Flat, self-contained SVGs need no generated gradient IDs. A trade grid can
// reuse a template many times without sharing references between item instances.
const pictures = { ...minerals, ...industrial, ...energy, ...computing };

export function commodityArt(type, definition) {
  return `<svg class="module-art" data-commodity="${definition.commodityCategory}" data-cells="${definition.shape.length}" viewBox="0 0 32 32" fill="none" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${pictures[type]}</svg>`;
}
