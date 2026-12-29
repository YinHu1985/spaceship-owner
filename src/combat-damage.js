const nonnegative = value => Math.max(0, Number(value) || 0);
export const MAX_PIERCE = .55;
export const pierceLimit = hit => Math.min(1,MAX_PIERCE+nonnegative(hit.pierceOverflow));

/** Cross-resistance follows its source: armor persists, a broken shield contributes nothing. */
export function effectiveReduction(target,type,shielded=target.shield>0) {
  if(type==='beam')return nonnegative(target.armorBeamReduction)+(shielded?nonnegative(target.shieldReduction):0);
  if(type==='kinetic')return nonnegative(target.armorReduction)+(shielded?nonnegative(target.shieldKineticReduction):0);
  return type==='missile'?nonnegative(target.antiAirReduction):0;
}

/** One logical impact, shared by player ships and enemies. Never mutates inputs. */
export function resolveHit(target, hit, damageScale = 1) {
  const hull = nonnegative(target.hull ?? target.hp);
  const shield = nonnegative(target.shield);
  const incoming = nonnegative(hit.damage);
  const type = hit.attackType ?? hit.type;
  const collision=hit.source==='collision'||type==='collision';
  const reduction=effectiveReduction(target,type)*(1-Math.min(pierceLimit(hit),nonnegative(hit.pierce)));
  const impact=collision?Math.min(.6,nonnegative(target.collisionReduction)):0;
  const blocked=Math.min(incoming, reduction+incoming*impact);
  // Simulation rounds scale only the damage left after per-projectile protection.
  const remaining = (incoming - blocked) * damageScale;
  const shieldDamage = Math.min(shield, remaining);
  const hullDamage = Math.min(hull, remaining - shieldDamage);
  return { hull: hull - hullDamage, shield: shield - shieldDamage, blocked, shieldDamage, hullDamage, effectiveDamage: remaining };
}

/** Estimated damage per volley; every projectile meets reduction separately. */
export function effectiveVolleyDamage(weapons, target) {
  let remainingTarget = { ...target }, total = 0;
  for (const weapon of weapons || []) {
    const count = weapon.clusterCount ?? (Number.isInteger(weapon.projectileCount) ? Math.max(1, Math.min(7, weapon.projectileCount)) : 1);
    for (let i = 0; i < count; i++) {
      const hit = resolveHit(remainingTarget, weapon.clusterCount ? {...weapon,attackType:"kinetic"} : weapon);
      total += hit.effectiveDamage;
      remainingTarget = { ...remainingTarget, hull: hit.hull, shield: hit.shield };
    }
  }
  return total;
}
