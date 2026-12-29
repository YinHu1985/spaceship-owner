import { COMBAT_WIDTH as W, COMBAT_HEIGHT as H } from './combat-world.js';

const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const CRUISE_SPEED = 7; // world units per 60 Hz step, below a carrier sortie's 10

// Limit acceleration as well as speed. In particular a lost lock or a switched
// off controller must not snap the gun back to the pilot's firing lane.
export function flyTo(drone, x, y) {
  const dx = x - drone.x, dy = y - drone.y;
  const scale = Math.min(.18, (drone.cruise || CRUISE_SPEED) / Math.max(1, Math.hypot(dx, dy)));
  drone.vx += (dx * scale - drone.vx) * .32;
  drone.vy += (dy * scale - drone.vy) * .32;
  drone.x = clamp(drone.x + drone.vx, 14, W - 14);
  drone.y = clamp(drone.y + drone.vy, 16, H - 16);
  drone.bank += (drone.vx / CRUISE_SPEED - drone.bank) * .25;
}

// One assignment pass per fleet. Pilots and their bays move in stable order
// each step. The opposing arena fleet has its own observations and claims.
export function createDroneGuidance(arena = false) {
  const claims = new Map();
  let observedAt, assigned;
  return function guide(drone, enemies, elapsed, bay={}, player) {
    if (observedAt !== elapsed) {
      observedAt = elapsed;
      assigned = 0;
      claims.clear();
    }
    let target = null, best = Infinity;
    for (const e of enemies) {
      if (e.dead || e.hp <= 0 || e.x < 0 || e.x > W || e.y < 0 || e.y + e.r > H - (arena ? 48 : 220)) continue;
      if (bay.droneSeekRadius && player && Math.hypot(player.x-e.x,player.y-e.y)>bay.droneSeekRadius+e.r) continue;
      // Keep a useful lock through small course changes. Don't chase a
      // fly-by to the bottom of the screen or abandon a ship to shoot debris.
      const gap = drone.y - e.y - e.r;
      const score = (claims.get(e.id) || 0) * 1100 + Math.abs(e.x - drone.x)
        + Math.abs(gap - 240) * .22 + (gap < 135 ? 390 : 0)
        + (e.modelId === 'rock' ? 1300 : 0) - (e.id === drone.targetId ? 145 : 0);
      if (score < best) { best = score; target = e; }
    }
    if (!target) return false;
    const order = assigned++;
    const slot = claims.get(target.id) || 0;
    claims.set(target.id, slot + 1);

    // Aim by moving the airframe. Estimate a little lateral lead from the
    // last observation only. The actual projectile still travels straight.
    const lead = drone.targetId === target.id ? clamp((target.x - drone.trackX) * 13, -46, 46) : 0;
    drone.targetId = target.id;
    drone.trackX = target.x;
    // A boss can accommodate three shooting lanes. Stagger smaller contacts
    // in depth, including drones crossing paths as they switch targets.
    const wide = (target.coreRadius ?? target.r) >= 34;
    const row = wide ? Math.floor(slot / 3) : Math.min(order, slot + 3);
    const lane = slot % 3 === 0 ? 0 : slot % 3 === 1 ? -1 : 1;
    const phase = elapsed * 2.2 + order * .8;
    const x = target.x + lead + lane * (wide ? 29 : target.r * .6) + Math.sin(phase) * 6;
    // In a duel, hold a range-relative firing position on either side of midfield.
    // In campaign encounters, keep the wing near the pilot as targets fly past.
    const standOff = Math.min(arena ? H/3 : 225,(bay.range||600)*.45);
    const y = Math.max(arena ? 0 : H*.42, target.y + target.r + standOff)
      + row * 37 + (wide && lane ? 18 : 0) + Math.cos(phase) * 6;
    flyTo(drone, clamp(x, 18, W - 18), Math.min(y, H - 48));
    return true;
  };
}
