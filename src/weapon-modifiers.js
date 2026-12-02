import { RARITIES } from './catalog.js';

const compatibleFamilies = {
  beam_ripple: ['beam'],
  kinetic_spread: ['cannon', 'railgun'],
  missile_salvo: ['missile'],
  missile_side: ['missile'],
};
const order = ['beam_ripple', 'kinetic_spread', 'missile_salvo', 'missile_side'];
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
  let weapon = { ...base };
  const sources = order.filter(kind => chosen.has(kind)).map(kind => chosen.get(kind));
  for (const { def } of sources) {
    const m = def.weaponModifier;
    weapon.damage *= m.damageMultiplier ?? 1;
    weapon.interval *= m.intervalMultiplier ?? 1;
    weapon.energyCost *= m.energyMultiplier ?? 1;
    if (m.projectileCount) weapon.projectileCount = m.projectileCount;
    if (m.kind === 'beam_ripple') {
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
