import { CATALOG } from './catalog.js';
import { rng } from './random.js';
import { COMBAT_STEP, COMBAT_WIDTH } from './combat-world.js';

// Freeze the launcher's profile at launch. Pilot damage multipliers and
// battle difficulty never implicitly change the missile's hull.
export function missileBody(gun) {
  const base=CATALOG[gun?.model]?.weapon??CATALOG[gun?.clusterCount?'cluster':'missile'].weapon;
  const hp=gun?.missileHp??base.missileHp;
  return {model:gun?.model??base.model,missileClass:gun?.missileClass??base.missileClass,hp,maxHp:hp};
}

export const MISSILE_SPEED = 340;
export const MISSILE_TURN_RATE = Math.PI * 1.15;
const MAX_CORRECTION = Math.PI / 2;
const TERMINAL_RANGE = 64;
const TERMINAL_SECONDS = .2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

// Separate streams per pilot and side. Permute the distances within one tick
// so even two identical racks firing together get distinct boost phases.
export function createLaunchDistance(seed) {
  const random = rng(seed);
  const strides = [4, 5, 7, 8];
  let lastTick, phase, stride, index;
  return (tick, sideLaunch = false) => {
    if (tick !== lastTick) {
      lastTick = tick;
      phase = random();
      stride = strides[Math.floor(random() * strides.length)];
      index = 0;
    }
    // Every stride is coprime to both band counts.
    const bands = sideLaunch ? 9 : 13;
    return 30 + 6 * ((Math.floor(phase * bands) + stride * index++) % bands);
  };
}

export function guidanceStart(tick, missile, distance) {
  return tick + Math.ceil(distance / (Math.hypot(missile.vx, missile.vy) * COMBAT_STEP) - 1e-9);
}

// Assign an individual flight profile once, without drawing from the encounter
// director's RNG. The outer rounds leave first and take the longer route.
export function shapeMissileLaunch(m, target, lane, side, distance, random, width) {
  const dx = target ? target.x - m.x : 0;
  const range = Math.max(1, target ? m.y - target.y : m.y);
  const bearing = Math.atan2(dx, range);
  const spread = clamp((range - 140) / 380, 0, 1);
  const jitter = () => random() * 2 - 1;
  // Small differences within each pair keep missiles from overtaking one
  // another. Give the inner rounds a little more speed to close the salvo.
  m.speed ??= MISSILE_SPEED * (1 + (.5 - Math.abs(lane)) * .075 + jitter() * .025);
  m.turnRate ??= MISSILE_TURN_RATE * (1 + jitter() * .12);
  let angle;
  if (m.launchMode === 'side') {
    // A flanking lock takes priority over crossing the whole ship. Otherwise
    // use both sides, and give the inner tubes a shorter outward run.
    if (Math.abs(dx) >= 110 && Math.abs(bearing) > .8) side = Math.sign(dx);
    m.x = clamp(m.x + side * 12, 20, width - 20);
    const room = Math.max(0, (side < 0 ? m.x : width - m.x) - 12);
    const radius = m.speed / m.turnRate;
    const maxAngle = Math.acos(1 - Math.min(1, room / (radius + 6)));
    const open = clamp((range - 115) / 235, 0, 1);
    angle = clamp(bearing, -.9, .9) * (1 - open) + side * open * Math.PI / 2;
    if (angle * side > maxAngle) angle = side * maxAngle;
    distance = Math.min(m.sideDistance ?? distance * (.52 + .48 * Math.abs(lane)), Math.max(0, room - radius - 6));
    lane = side * Math.abs(lane);
  } else {
    const room = lane < 0 ? m.x : width - m.x;
    const splay = (lane * 38 + jitter() * 4) * Math.PI / 180;
    const centre = clamp(bearing, -.65, .65);
    angle = clamp(centre + splay * spread * clamp((room - 14) / 140, 0, 1), -1.12, 1.12);
  }
  m.vx = Math.sin(angle) * m.speed;
  m.vy = Math.abs(angle) === Math.PI / 2 ? 0 : -Math.cos(angle) * m.speed;
  m.launchRange = range;
  m.launchY = m.y;
  m.arcOffset = lane * Math.min(172, Math.max(0, range - 140) * .33) * (1 + jitter() * .12);
  // At short range a full boost would take the round past its target.
  return Math.min(distance, range * .22);
}

export function isGuidedMissile(weapon) {
  return weapon.attackType === 'missile';
}

export function weaponProjectilesPerShot(weapon) {
  return Number.isInteger(weapon.projectileCount)
    && weapon.projectileCount >= 1 && weapon.projectileCount <= 7 ? weapon.projectileCount : 1;
}

export function missileTargetAvailable(enemy, width, height) {
  return enemy && !enemy.dead && enemy.hp > 0 && enemy.y + enemy.r >= 0
    && enemy.y - enemy.r <= height && enemy.x + enemy.r >= 0 && enemy.x - enemy.r <= width;
}

// Arena pilots both use local coordinates looking up. The side rail's
// programmed inward bend is separate from the seeker's forward field of view.
export function aheadOfMissile(missile, target) {
  const dx = target.x - missile.x, dy = target.y - missile.y;
  return dy < 0 && (missile.banking || dx * missile.vx + dy * missile.vy > 0);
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
  const heading = Math.atan2(missile.vx, -missile.vy);
  for (const enemy of enemies) {
    if (!missileTargetAvailable(enemy, width, height) || !aheadOfMissile(missile, enemy)) continue;
    if (enemy.focused && Math.hypot(enemy.x - missile.x, enemy.y - missile.y) <= (missile.range ?? Infinity) + enemy.r) return enemy;
    const dx = enemy.x - missile.x, dy = enemy.y - missile.y;
    const angle = Math.abs(heading - Math.atan2(dx, -dy));
    const reserved = reservations.get(enemy.id);
    const overcommitted = reserved && reserved.damage >= enemy.hp + (enemy.shield || 0);
    const sidePenalty = missile.launchMode === 'side' && Math.abs(dx) < 110 ? 800 : 0;
    const score = (reserved?.count || 0) * 1200 + (overcommitted ? 1600 : 0) + sidePenalty
      + Math.hypot(dx, dy) + angle * 180;
    if (score < best) { best = score; target = enemy; }
  }
  return target;
}

function coast(missile) {
  missile.ballistic = true;
  missile.targetId = null;
}

// Close passes are final. A missile that has committed to its terminal line
// cannot re-lock, even if the pilot crosses its nose again.
function committed(missile, dx, dy) {
  // Use the actual launch speed, including affixes and adjacent scanners.
  // A speed upgrade shortens exposure to flak but preserves the final dodge.
  // Scripted patrol shots have their own steering and fixed commit distance.
  // A carrier makes its last correction before the split, not at impact.
  const coastDistance=Math.max(TERMINAL_RANGE,(missile.speed??MISSILE_SPEED)*TERMINAL_SECONDS);
  const range=missile.guided?coastDistance+(missile.splitRange||0):TERMINAL_RANGE;
  return dx * dx + dy * dy <= range ** 2 || dx * missile.vx + dy * missile.vy <= 0;
}

// Count all corrections, including turns towards replacement targets. A
// turn-rate cap alone still lets a missile eventually make a full circle.
function correction(missile, requested) {
  const remaining = missile.correctionLeft ?? MAX_CORRECTION;
  const turn = clamp(requested, -remaining, remaining);
  missile.correctionLeft = remaining - Math.abs(turn);
  if (missile.correctionLeft <= 0) coast(missile);
  return turn;
}

// Only the steering aim point moves sideways. Proximity, passing a target,
// collisions and interception still use the real target (or bomber lane).
function arcBias(missile, targetX, distance, width) {
  if (!missile.arcOffset) return 0;
  const travel = Math.abs(missile.y - missile.launchY);
  const fraction = Math.min(distance, missile.launchRange - travel) / missile.launchRange;
  missile.arcOffset = clamp(missile.arcOffset, Math.min(0, 12 - targetX), Math.max(0, width - 12 - targetX));
  if (missile.friendly) return missile.arcOffset * clamp((fraction - .32) / .36, 0, 1);
  // Patrol missiles turn more slowly and need a longer final approach.
  const weight = clamp((fraction - .48) / .35, 0, 1);
  return missile.arcOffset * weight * weight * (3 - 2 * weight);
}

export function steerMissile(missile, target, dt, width = COMBAT_WIDTH) {
  if (missile.ballistic) return;
  const heading = Math.atan2(missile.vx, -missile.vy);
  const step = (missile.turnRate ?? MISSILE_TURN_RATE) * dt;
  const speed = missile.speed ?? MISSILE_SPEED;
  const dx = target ? target.x - missile.x : 0, dy = target ? missile.y - target.y : 0;
  const bias = target ? arcBias(missile, target.x, dy, width) : 0;
  const desired = target ? Math.atan2(dx + bias, dy) : 0;
  let turn;
  if (missile.banking && Math.abs(heading) > step && (!target || Math.abs(desired - heading) > Math.PI / 6)) {
    turn = clamp(-heading, -step, step);
  } else {
    if (!target && !missile.launchRange && !missile.banking) return;
    missile.banking = false;
    if (target && (dy <= 0 || committed(missile, dx, -dy))) return coast(missile);
    turn = correction(missile, clamp(desired - heading, -step, step));
  }
  missile.vx = Math.sin(heading + turn) * speed;
  missile.vy = -Math.cos(heading + turn) * speed;
}

export function updateMissileGuidance(missile, enemies, projectiles, width, height, tick, dt) {
  if (missile.ballistic) return;
  if(missile.loiterTime){
    if(missile.banking){
      if(tick>=missile.guidanceTick)steerMissile(missile,null,dt,width);
      return;
    }
    if(!missile.orbit){
      if(missile.launchY-missile.y<200)return;
      missile.orbit=true;
      missile.centerX=missile.x;
      missile.centerY=missile.y;
      missile.waited=0;
    }
    const lock=enemies.filter(e=>missileTargetAvailable(e,width,height))
      .map(e=>({e,d:Math.hypot(e.x-missile.x,e.y-missile.y)}))
      .filter(t=>t.d<=missile.seekRadius).sort((a,b)=>a.d-b.d)[0];
    if(!lock){
      // Waiting consumes time, but no range. Keep it vulnerable to AA.
      missile.waited+=dt;
      if(missile.waited>=missile.loiterTime)missile.dead=true;
      missile.x=clamp(missile.centerX+28*Math.sin(missile.waited*5),10,width-10);
      missile.y=clamp(missile.centerY+18*(1-Math.cos(missile.waited*5)),10,height-10);
      return;
    }
    missile.orbit=false;
    missile.loiterTime=0;
    missile.targetId=lock.e.id;
    missile.diving=true;
    const angle=Math.atan2(lock.e.x-missile.x,missile.y-lock.e.y);
    missile.vx=missile.speed*Math.sin(angle);
    missile.vy=-missile.speed*Math.cos(angle);
  }
  if(missile.diving){
    const target=enemies.find(e=>e.id===missile.targetId);
    if(!missileTargetAvailable(target,width,height))return coast(missile);
    const dx=target.x-missile.x,dy=target.y-missile.y;
    if(committed(missile,dx,dy))return coast(missile);
    const heading=Math.atan2(missile.vy,missile.vx);
    const delta=Math.atan2(dy,dx)-heading;
    const step=missile.turnRate*dt;
    const turn=correction(missile,clamp(Math.atan2(Math.sin(delta),Math.cos(delta)),-step,step));
    missile.vx=Math.cos(heading+turn)*missile.speed;
    missile.vy=Math.sin(heading+turn)*missile.speed;
    return;
  }
  let target = enemies.find(enemy => enemy.id === missile.targetId);
  if (!missileTargetAvailable(target, width, height) || (missile.banking && target.y >= missile.y)) {
    if (missile.targetId != null) missile.arcOffset = 0;
    target = selectMissileTarget(missile, enemies, projectiles, width, height);
    missile.targetId = target?.id ?? null;
  }
  if (target && !aheadOfMissile(missile,target)) return coast(missile);
  const wall = missile.banking && (missile.vx < 0 ? missile.x < 50 : missile.x > width - 50);
  if (tick >= missile.guidanceTick || wall) steerMissile(missile, target, dt, width);
}

// Patrols retain their slower lateral guidance and distinct bomber lanes.
// Forward speed never reverses and a missed shot cannot follow a retreat.
export function guideHostileMissile(missile, target, tick, dt) {
  if (missile.ballistic) return;
  const laneX = target.x + (missile.laneOffset || 0);
  const dx = laneX - missile.x;
  const dy = target.y - missile.y;
  if (dy <= 0 || committed(missile, dx, dy)) return coast(missile);
  if (tick < missile.guidanceTick) return;
  const bias = arcBias(missile, laneX, dy, COMBAT_WIDTH);
  const desiredVx = clamp((dx + bias) * 3, -220, 220);
  const next = missile.vx + (desiredVx - missile.vx) * dt * .8;
  const heading = Math.atan2(missile.vx,missile.vy);
  const turn = correction(missile, Math.atan2(next,missile.vy) - heading);
  missile.vx = missile.ballistic ? Math.tan(heading + turn) * missile.vy : next;
}
