/** Weapon attachments work in simulation time on both sides of the field. */
export function swingOffset(weapon, elapsed) {
  if (!weapon.swingAngle) return 0;
  // Mirrored barrels cover both flanks. Toggling cannot reset the sweep.
  const side = weapon.offset < 0 ? -1 : 1;
  return side * weapon.swingAngle * Math.sin(elapsed * Math.PI * 2 / (weapon.swingPeriod || 1.6));
}

/** Split once. No tracking or further split state passes to the pellets. */
export function clusterFragments(missile, target) {
  const {x, y, friendly, weaponId, damage, clusterCount, clusterAngle} = missile;
  if (!Number.isInteger(clusterCount) || clusterCount < 2 || clusterCount > 7
    || !Number.isFinite(clusterAngle) || clusterAngle <= 0 || clusterAngle > Math.PI) return [];
  const heading = target && (target.x !== x || target.y !== y)
    ? Math.atan2(target.y - y, target.x - x)
    : Math.atan2(missile.vy ?? (friendly ? -1 : 1), missile.vx ?? 0);
  const speed = missile.fragmentSpeed || (friendly ? 640 : 230);
  return Array.from({length:clusterCount}, (_, index) => {
    const angle = heading + (index / (clusterCount - 1) - .5) * clusterAngle;
    return { x, y, friendly, weaponId, ...(missile.escortId?{escortId:missile.escortId}:{}), type:'kinetic', damage, r:4, life:4,
      ...(friendly ? {model:missile.model,range:missile.fragmentRange||220, travelled:0, pierce:missile.pierce, splashRadius:missile.splashRadius,
        ...(missile.pierceOverflow?{pierceOverflow:missile.pierceOverflow}:{}),splashFactor:missile.splashFactor} : {}),
      vx:Math.cos(angle)*speed, vy:Math.sin(angle)*speed };
  });
}

/** Called after a successful shot. Only the ordinary scheduler can fire the
 * next shot, consuming its actual cost. Never call another emitter here. */
export function triggerLinkedFire(weapon, weapons, tick) {
  if (!weapon.linkId || !weapon.linkBoost) return;
  function shorten(other) {
    if (other.mode !== 'auto' || other.nextTick <= tick || other.linkedShot === other.shots) return;
    other.nextTick = tick + (other.nextTick - tick) * (1 - weapon.linkBoost);
    other.linkedShot = other.shots;
    other.nextSaving = other.linkSaving || 0;
  }
  weapon.linkTick = tick;
  for (const other of weapons) {
    if (other === weapon || other.mode === 'off' || other.linkId !== weapon.linkId) continue;
    shorten(other);
    // Two guns firing in the same tick must benefit in either iteration order.
    if (other.linkTick === tick) shorten(weapon);
  }
}
