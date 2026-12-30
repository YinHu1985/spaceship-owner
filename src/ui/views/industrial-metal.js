// The offline renderer and views share a fixed atlas layout. Keep coordinates
// independent of catalog order, the player's rotation and equipment upgrades.
export const tile = 240;
export const columns = 10;
export const plates = [
  'battery', 'battery_solid', 'battery_dense', 'capacitor', 'capacitor_micro', 'capacitor_field', 'reactor', 'reactor_fusion', 'reactor_helium', 'reactor_cell',
  'reactor_field', 'armor', 'armor_tile', 'armor_titan', 'armor_ceramic', 'armor_mirror', 'armor_dense', 'shield', 'shield_micro', 'shield_magnetic',
  'shield_plasma', 'shield_gravity', 'shield_phase', 'pointdefense', 'pointdefense_short', 'pointdefense_far', 'pointdefense_burst', 'thruster', 'thruster_ion', 'thruster_cruise',
  'booster', 'booster_micro', 'booster_ram', 'repairbot', 'repairbot_hangar', 'ai_basic', 'ai_tactical', 'ai_advanced', 'prism', 'scanner',
  'beam_charge', 'swing_mount', 'missile_side', 'linked_fire', 'drone_autonomy', 'beam', 'beam_twin', 'beam_uv', 'beam_x', 'beam_gamma',
  'beam_red', 'wave_lance', 'wave_arc', 'wave_fan', 'mini_cannon', 'cannon', 'coil', 'magnetic', 'shotgun', 'flak',
  'howitzer', 'proximity', 'dual_heavy', 'mine', 'shock', 'railgun', 'missile_hunter', 'missile', 'swarm', 'cluster',
  'torpedo', 'loiter', 'drone', 'drone_pair', 'drone_sniper', 'drone_bomber', 'drone_fighter', 'drone_missile', 'emp_local', 'emp',
  'emp_line', 'emp_slow', 'emp_lock', 'emp_blast', 'siegebeam', 'ore_iron_nickel', 'ore_titanium', 'rare_earth', 'platinum_ingot', 'precision_bearing',
  'superconducting_coil', 'superconducting_magnet', 'nano_assembler', 'heavy_water', 'deuterium', 'helium3', 'antimatter_catalyst', 'photonic_memory', 'nav_chip', 'neural_processor',
  'quantum_processor', 'refit_conductor', 'refit_optics', 'refit_actuator', 'refit_weave', 'refit_core',
  'cradle', 'refit_singularity', 'servo_mount',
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
