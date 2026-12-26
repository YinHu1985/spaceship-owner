import { RARITIES } from './catalog.js';

const compatibleFamilies = {
  beam_ripple: ['beam'],
  kinetic_spread: ['cannon', 'railgun'],
  missile_salvo: ['missile'],
  missile_side: ['missile'],
  beam_charge: ['beam'],
  missile_cluster: ['missile'],
  swing_mount: ['beam', 'cannon', 'railgun'],
  linked_fire: ['beam', 'cannon', 'railgun', 'missile'],
  drone_autonomy: ['drone'],
};
const order = Object.keys(compatibleFamilies);
const round = value => Math.round(value * 10000) / 10000;

/** Neighbors are resolved installed modules. A result is a firing profile, not a saved item. */
export function applyWeaponModifiers(base, neighbors) {
  const chosen = new Map();
  for (const neighbor of neighbors) {
    const modifier = neighbor.def.weaponModifier;
    if (!modifier || neighbor.def.mode === 'off' || !compatibleFamilies[modifier.kind]?.includes(base.family)) continue;
    const current = chosen.get(modifier.kind);
    if (!current || RARITIES[neighbor.def.rarity].order > RARITIES[current.def.rarity].order) chosen.set(modifier.kind, neighbor);
  }
  // A single guided carrier replaces the entire launch pattern. Wavefronts
  // have a fixed orientation and cannot tilt with a sweeping barrel.
  if (chosen.has('missile_cluster')) {
    chosen.delete('missile_salvo');
    chosen.delete('missile_side');
  }
  if (chosen.has('beam_ripple')) chosen.delete('swing_mount');
  let weapon = { ...base };
  const sources = order.filter(kind => chosen.has(kind)).map(kind => chosen.get(kind));
  for (const { def, item } of sources) {
    const m = def.weaponModifier;
    weapon.damage *= m.damageMultiplier ?? 1;
    weapon.interval *= m.intervalMultiplier ?? 1;
    weapon.energyCost *= m.energyMultiplier ?? 1;
    if (m.projectileCount) weapon.projectileCount = m.projectileCount;
    if (m.kind === 'beam_charge') {
      weapon.chargeTime = m.chargeTime;
    } else if (m.kind === 'missile_cluster') {
      // Damage is per kinetic fragment. Only the carrier is a guided missile.
      Object.assign(weapon, { clusterCount:m.clusterCount, clusterAngle:m.clusterAngle, splitRange:m.splitRange });
    } else if (m.kind === 'swing_mount') {
      weapon.swingAngle = m.swingAngle;
    } else if (m.kind === 'linked_fire') {
      weapon.linkId = item?.id ?? def.id;
      weapon.linkBoost = m.linkBoost;
    } else if (m.kind === 'drone_autonomy') {
      weapon.autonomous = true;
    } else if (m.kind === 'beam_ripple') {
      Object.assign(weapon, { projectilePattern: 'ripple', rippleMaxWidth: m.rippleMaxWidth,
        rippleMaxTargets: m.rippleMaxTargets, rippleGrowthDistance: m.rippleGrowthDistance });
    } else if (m.kind === 'kinetic_spread') {
      Object.assign(weapon, { projectilePattern: 'spread', spreadAngle: m.spreadAngle });
    } else if (m.kind === 'missile_side') {
      weapon.launchMode = 'side';
      const salvoCount = weapon.projectileCount || 1;
      weapon.projectileCount = salvoCount + m.additionalProjectiles;
      const salvo = chosen.get('missile_salvo')?.def.weaponModifier;
      if (salvo) {
        // Side tubes add their own damage budget; splitting the combined volley
        // must not reduce the contribution of those tubes a second time.
        weapon.damage = (weapon.damage * salvoCount + base.damage * m.additionalProjectiles) / weapon.projectileCount;
        weapon.energyCost = base.energyCost * (salvo.energyMultiplier + m.energyMultiplier - 1);
      }
    }
  }
  if (sources.length) {
    weapon = { ...weapon, damage: round(weapon.damage), interval: round(weapon.interval),
      energyCost: round(weapon.energyCost), modifierFamilies: sources.map(source => source.def.weaponModifier.kind) };
  }
  return { weapon, sources };
}
