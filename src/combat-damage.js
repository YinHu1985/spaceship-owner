const nonnegative = value => Math.max(0, Number(value) || 0);

/** One logical impact, shared by player ships and enemies. Never mutates inputs. */
export function resolveHit(target, hit) {
  const hull = nonnegative(target.hull ?? target.hp);
  const shield = nonnegative(target.shield);
  const incoming = nonnegative(hit.damage);
  const type = hit.attackType ?? hit.type;
  const reduction = type === 'beam' ? (shield > 0 ? nonnegative(target.shieldReduction) : 0)
    : type === 'kinetic' ? nonnegative(target.armorReduction)
      : type === 'missile' ? nonnegative(target.antiAirReduction) : 0;
  const blocked = Math.min(incoming, reduction);
  const remaining = incoming - blocked;
  const shieldDamage = Math.min(shield, remaining);
  const hullDamage = Math.min(hull, remaining - shieldDamage);
  return { hull: hull - hullDamage, shield: shield - shieldDamage, blocked, shieldDamage, hullDamage, effectiveDamage: remaining };
}

/** Estimated damage per volley; every projectile meets reduction separately. */
export function effectiveVolleyDamage(weapons, target) {
  let remainingTarget = { ...target }, total = 0;
  for (const weapon of weapons || []) {
    const count = Number.isInteger(weapon.projectileCount) ? Math.max(1, Math.min(7, weapon.projectileCount)) : 1;
    for (let i = 0; i < count; i++) {
      const hit = resolveHit(remainingTarget, weapon);
      total += hit.effectiveDamage;
      remainingTarget = { ...remainingTarget, hull: hit.hull, shield: hit.shield };
    }
  }
  return total;
}
