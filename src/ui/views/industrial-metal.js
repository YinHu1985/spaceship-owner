// The offline renderer and views share a fixed atlas layout. Keep coordinates
// independent of catalog order, the player's rotation and equipment upgrades.
export const tile = 240;
export const columns = 8;
export const plates = [
  'beam', 'cannon', 'railgun', 'missile', 'drone', 'battery', 'capacitor', 'reactor',
  'armor', 'shield', 'thruster', 'pointdefense', 'booster', 'scanner', 'repairbot', 'prism',
  'ai_basic', 'ai_tactical', 'ai_advanced', 'missile_salvo', 'beam_ripple', 'kinetic_spread', 'missile_side', 'beam_charge',
  'missile_cluster', 'swing_mount', 'linked_fire', 'drone_autonomy', 'emp', 'siegebeam', 'ore_iron_nickel', 'ore_titanium',
  'rare_earth', 'platinum_ingot', 'precision_bearing', 'superconducting_coil', 'superconducting_magnet', 'nano_assembler', 'heavy_water', 'deuterium',
  'helium3', 'antimatter_catalyst', 'photonic_memory', 'nav_chip', 'neural_processor', 'quantum_processor', 'refit_conductor', 'refit_optics',
  'refit_actuator', 'refit_weave', 'refit_core', 'beam_green', 'beam_blue', 'beam_purple', 'beam_orange', 'beam_red',
  'cradle',
];
export const rows = Math.ceil(plates.length / columns);

export function footprint(shape) {
  return {
    cols: Math.max(...shape.map(([x]) => x)) + 1,
    rows: Math.max(...shape.map(([, y]) => y)) + 1,
  };
}

export function plateArt(name, w = 1, h = 1) {
  const index = plates.indexOf(name);
  if (index < 0) return '';
  const unit = tile / Math.max(w, h);
  const x = (index % columns) * tile + (tile - unit * w) / 2;
  const y = Math.floor(index / columns) * tile + (tile - unit * h) / 2;
  // Clip the atlas before the outer SVG receives its slot rotation or shadow.
  // Size the nested viewport explicitly so catalog and badges can size the outer one freely.
  return `<svg class="part-sprite" viewBox="${x} ${y} ${unit * w} ${unit * h}" style="all:initial;pointer-events:none;overflow:hidden;width:${60*w}px;height:${60*h}px"><image href="./src/assets/industrial-parts.webp" width="${tile * columns}" height="${tile * rows}"/></svg>`;
}
