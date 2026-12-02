/** Friendly missile rules. Drone and enemy guidance remain separate behaviors. */
export const MISSILE_SPEED = 340;
export const MISSILE_TURN_RATE = Math.PI * 1.15;

export function isGuidedMissile(weapon) {
  return weapon.attackType === 'missile' && weapon.family !== 'drone'
    && weapon.type !== 'drone' && !(typeof weapon.type === 'string' && weapon.type.startsWith('drone_'));
}

export function weaponProjectilesPerShot(weapon) {
  return (isGuidedMissile(weapon) || weapon.projectilePattern === 'spread') && Number.isInteger(weapon.projectileCount)
    && weapon.projectileCount >= 1 && weapon.projectileCount <= 7 ? weapon.projectileCount : 1;
}

const angleDelta = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export function missileTargetAvailable(enemy, width, height) {
  return enemy && !enemy.dead && enemy.hp > 0 && enemy.y + enemy.r >= 0
    && enemy.y - enemy.r <= height && enemy.x + enemy.r >= 0 && enemy.x - enemy.r <= width;
}

/** Prefer unassigned targets, then reachable targets near this launch direction.
 * Stable entity IDs and array order resolve ties without consuming combat RNG.
 */
export function selectMissileTarget(missile, enemies, projectiles, width, height) {
  const reservations = new Map();
  for (const projectile of projectiles) {
    if (projectile === missile || projectile.dead || !projectile.friendly || !projectile.guided || projectile.targetId == null) continue;
    const reserved = reservations.get(projectile.targetId) || { count: 0, damage: 0 };
    reserved.count++; reserved.damage += projectile.damage;
    reservations.set(projectile.targetId, reserved);
  }
  let target = null, best = Infinity;
  const heading = Math.atan2(missile.vy, missile.vx);
  for (const enemy of enemies) {
    if (!missileTargetAvailable(enemy, width, height)) continue;
    const dx = enemy.x - missile.x, dy = enemy.y - missile.y;
    const angle = Math.abs(angleDelta(heading, Math.atan2(dy, dx)));
    // Do not acquire something directly behind a newly launched missile.
    // A retained lock may pass behind it: turning back still costs time/range.
    if (angle > Math.PI * .8) continue;
    const reserved = reservations.get(enemy.id);
    const overcommitted = reserved && reserved.damage >= enemy.hp + (enemy.shield || 0);
    const sidePenalty = missile.launchMode === 'side' && Math.abs(dx) < 110 ? 800 : 0;
    const score = (reserved?.count || 0) * 1200 + (overcommitted ? 1600 : 0) + sidePenalty
      + Math.hypot(dx, dy) + angle * 180;
    if (score < best) { best = score; target = enemy; }
  }
  return target;
}

/** Constant speed with bounded turning; unlike horizontal nudging, both axes turn. */
export function steerMissile(missile, target, dt) {
  if (!target) return;
  const heading = Math.atan2(missile.vy, missile.vx);
  const desired = Math.atan2(target.y - missile.y, target.x - missile.x);
  const turn = Math.max(-MISSILE_TURN_RATE * dt, Math.min(MISSILE_TURN_RATE * dt, angleDelta(heading, desired)));
  missile.vx = Math.cos(heading + turn) * MISSILE_SPEED;
  missile.vy = Math.sin(heading + turn) * MISSILE_SPEED;
}

export function updateMissileGuidance(missile, enemies, projectiles, width, height, tick, dt) {
  let target = enemies.find(enemy => enemy.id === missile.targetId);
  if (!missileTargetAvailable(target, width, height)) {
    target = selectMissileTarget(missile, enemies, projectiles, width, height);
    missile.targetId = target?.id ?? null;
  }
  if (tick >= missile.guidanceTick || missile.x < 50 || missile.x > width - 50) {
    steerMissile(missile, target || (missile.launchMode === 'side' ? { x: missile.x, y: missile.y - height } : null), dt);
  }
}
