import { COMBAT_WIDTH as W, COMBAT_HEIGHT as H, COMBAT_STEP as STEP } from './combat-world.js';

// The countdown covers the barrage only. No random stream, player coordinates,
// elapsed wall time or successful shot counters feed back into the choreography.
export const SURVIVAL_TICKS = 25 / STEP;
const ARRIVAL = 1.5 / STEP;
const GATES = 7.5 / STEP;
const BINARY = 15.5 / STEP;
const TAU = 2 * Math.PI;

function shot(emit, pattern, type, x, y, vx, vy, scale) {
  // These shots never turn back. Drop them just past the edge instead of
  // consuming the shared projectile budget for another 100 offscreen pixels.
  const lifeX = vx ? ((vx > 0 ? W + 10 : -10) - x) / vx : Infinity;
  const lifeY = vy ? ((vy > 0 ? H + 10 : -10) - y) / vy : Infinity;
  emit({ pattern, barrage:true, type, x, y, vx, vy, r:5, life:Math.min(lifeX, lifeY), damage:8 * scale });
}

// A sweeping lattice of rays. The outer spokes curl around the ship and the
// closely spaced downward spokes form curved lanes that can be followed.
function spiral(ship, tick, tier, scale, emit) {
  const interval = 15 - tier;
  if (tick % interval) return;
  const bend = .24 * Math.sin(TAU * tick / 408);
  // More spokes span the wider field. Moderate the extra flight time without
  // changing the rhythm, so waves clear before the next pattern fills in.
  const speed = 270 + 10 * tier;
  const arms = 12 + tier;
  for (let i = 0; i < arms; i++) {
    const angle = (i - (arms - 1) / 2) * (1.92 / arms) + bend;
    const dx = Math.sin(angle), dy = Math.cos(angle);
    shot(emit, 'spiral', i % 3 === 0 ? 'kinetic' : 'beam',
      ship.x + 54 * dx, ship.y + 54 * dy, dx * speed, dy * speed, scale);
  }
  // Sweep the side and rear approaches too, so parking above the ship is unsafe.
  const angle = 1.25 + (tick / interval % 13) * .16;
  for (const side of [-1,1]) {
    const dx = side * Math.sin(angle), dy = Math.cos(angle);
    shot(emit, 'spiral', 'kinetic', ship.x + 54 * dx, ship.y + 54 * dy,
      dx * speed, dy * speed, scale);
  }
}

function gates(ship, tick, tier, scale, emit) {
  // Lock the next opening early. All rows descend at one speed, so the visible
  // channel never closes from behind. Its centre moves at most 128 px/s.
  const interval = 40, time = tick - 30;
  const row = Math.ceil(time / interval);
  if (GATES + 30 + row * interval >= BINARY) return;
  ship.gateX = W / 2 + 136 * Math.sin(TAU * row / 10);
  ship.gateWidth = 168 - 20 * tier;
  if (time !== row * interval || ship.suppressed) return;
  // Preserve 33 / 28 / 24 px column spacing and the original safe opening.
  const columns = 26 + 5 * tier, pitch = W / columns;
  const speed = 270 + 12 * tier;
  for (let i = 0; i < columns; i++) {
    const x = (i + (row % 2 ? .75 : .25)) * pitch;
    if (Math.abs(x - ship.gateX) < ship.gateWidth / 2) continue;
    shot(emit, 'curtain', row % 2 ? 'kinetic' : 'beam', x, 8, 0, speed, scale);
  }
}

// Alternating left and right emitters make two interleaving fans. Each source
// winds in the opposite direction; the player only has to read two colours.
function binary(ship, tick, tier, scale, emit) {
  // Let the last gate row move away before starting the second emitter.
  const interval = 11;
  if (tick < 0 || tick % interval) return;
  const side = (tick / interval) % 2 ? 1 : -1;
  const turn = .23 * Math.sin(TAU * tick / 320);
  const speed = 260 + 18 * tier;
  const rays = 8 + tier;
  for (let i = 0; i < rays; i++) {
    const angle = side * (-.24 + turn + (i - (rays - 1) / 2) * (2 / rays));
    const dx = Math.sin(angle), dy = Math.cos(angle);
    shot(emit, 'binary', side < 0 ? 'beam' : 'kinetic',
      ship.x + side * 86 + 22 * dx, ship.y + 22 * dy, dx * speed, dy * speed, scale);
  }
}

/** One 60 Hz step. The caller resolves death and any direct player damage. */
export function updateSurvival(ship, { difficulty, enemyScale, emitBullet }) {
  ship.survivalTick = (ship.survivalTick ?? 0) + 1;
  const active = ship.survivalTick - ARRIVAL;
  ship.survivalTicks = Math.max(0, SURVIVAL_TICKS - Math.max(active, 0));
  ship.gateX = null;
  ship.gateWidth = 0;
  if (active <= 0) {
    ship.survivalPhase = '阵列展开';
    return;
  }
  ship.hp = ship.survivalTicks ? Math.max(0, ship.hp - ship.maxHp / SURVIVAL_TICKS) : 0;
  if (!ship.hp) return;
  // Residual EMP slows only the pattern clock, never the survival timer.
  // Keep showing the gate warning when its clock repeats a frame.
  const tick = Math.max(0,active-1-Math.floor(ship.barrageDelay||0));
  if(ship.barrageDelay){
    if(ship.patternTick===tick)emitBullet=()=>{};
    ship.patternTick=tick;
  }
  const tier = difficulty >= 8 ? 2 : difficulty >= 4 ? 1 : 0;
  if (tick < GATES) {
    ship.survivalPhase = '旋臂';
    if (!ship.suppressed) spiral(ship, tick, tier, enemyScale, emitBullet);
  } else if (tick < BINARY) {
    ship.survivalPhase = '星门';
    gates(ship, tick - GATES, tier, enemyScale, emitBullet);
  } else {
    ship.survivalPhase = '双星';
    if (!ship.suppressed) binary(ship, tick - BINARY - 12, tier, enemyScale, emitBullet);
  }
}
