import { DEFAULT_CELLS, TACTICS, guardTargets } from './fleet-formation.js';
import { COMBAT_WIDTH as W, COMBAT_HEIGHT as H, COMBAT_STEP as STEP } from './combat-world.js';
import { resolveHit } from './combat-damage.js';

const row = cell => Math.floor(cell / 3);
const column = cell => cell % 3;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const spacing = 132, depth = 112;

// A flight gets its own mutable orders. Never retain references into the save.
export function createTacticalFleet(formation, size) {
  const members = Array.from({ length: size }, (_, index) => {
    const order = formation?.[index];
    const cell = Number.isInteger(order?.cell) && order.cell >= 0 && order.cell < 9 ? order.cell : DEFAULT_CELLS[index];
    return {
      index, cell, tactic: typeof order?.tactic === 'string' && Object.hasOwn(TACTICS, order.tactic) ? order.tactic : 'free',
      abilityMode: index && order?.abilityMode === 'manual' ? 'manual' : 'auto',
      covering: null, switchedAt: 0, withdrawing: false,
    };
  });
  const deploy = members.some(m => m.tactic !== 'free' || m.cell !== DEFAULT_CELLS[m.index]);
  for (const m of members) {
    m.assignedTactic = m.tactic;
    m.guardTargets = m.tactic === 'guard' ? guardTargets(members, m.index) : [];
    if (deploy) m.start = { x: W / 2 + (column(m.cell) - 1) * spacing, y: H - 120 - (2 - row(m.cell)) * depth };
  }
  return members;
}

// Recompute from the assigned cells on every handoff. Changing the manual
// policy never edits the stored order or resets weapons, charges or modes.
export function applyEscortPolicy(fleet, policy, tick) {
  for (const m of fleet) {
    if (!m.index || m.policy === policy) continue;
    m.policy = policy;
    m.tactic = policy === 'free' ? 'free' : m.assignedTactic;
    m.guardTargets = m.tactic === 'guard' ? guardTargets(fleet, m.index, policy) : [];
    m.covering = null;
    m.withdrawing = false;
    m.switchedAt = tick;
    m.goal = null;
  }
}

function stationFor(fleet, member) {
  const leader = fleet[0];
  if (member === leader) return { ...leader.start };
  if (member.policy === 'independent') return { ...member.start };
  // When the flagship itself shuttles between two escorts, don't have the
  // escorts chase it in turn. Anchor the line on its assigned cruising post.
  const anchor = leader.tactic === 'guard' && (leader.covering !== null || leader.withdrawing) ? leader.start : leader.player;
  const dx = column(member.cell) - column(leader.cell), dy = row(member.cell) - row(leader.cell);
  return {
    x: clamp(anchor.x + dx * spacing, 60, W - 60),
    y: clamp(anchor.y + dy * depth, 110, H - 90),
  };
}

// Only ordinary shots are candidates. Beams that burn a whole lane are
// separate hazards and never enter this list, even during invulnerability.
function catchable(guard, b) {
  return !b.heavy && !b.barrage && b.type !== 'missile' && b.vy > 0 &&
    (guard.immune() || resolveHit(guard.player, b).effectiveDamage <= Math.min(36, guard.maxHull * .12));
}

function predicted(member, seconds) {
  const { player, goal, speed } = member;
  if (!goal) return player;
  const dx = goal.x - player.x, dy = goal.y - player.y;
  const fraction = Math.min(1, speed * seconds / (Math.hypot(dx, dy) || 1));
  return { x: player.x + dx * fraction, y: player.y + dy * fraction };
}

function coverPost(guard, { ward, mark, y }, bullets) {
  let x = mark.x, urgency = 0;
  for (const b of bullets) {
    if (b.y >= y || b.vy <= 0) continue;
    const t = (y - b.y) / b.vy;
    if (t > .85) continue;
    const interceptX = b.x + t * b.vx;
    const offset = Math.abs(interceptX + (mark.y - y) * b.vx / b.vy - mark.x);
    const radius = b.r + ward.radius(12);
    if (offset >= radius || !catchable(guard, b)) continue;
    const distance = Math.hypot(interceptX - guard.player.x, y - guard.player.y);
    if (distance > guard.speed * t + b.r + guard.radius(12)) continue;
    const score = (1 + resolveHit(ward.player, b).effectiveDamage) / (.35 + t);
    if (score > urgency) {
      urgency = score;
      // Stay on the gun line if a vertical round is already on course.
      x = Math.abs(interceptX - mark.x) <= guard.radius(12) ? mark.x : interceptX;
    }
  }
  return { index: ward.index, x, y, urgency, mark };
}

// A guard only commits to the lane it is screening. Dodge stray rounds
// during a crossing, and don't dodge straight out of a line of incoming fire.
function mustEvade(guard, cover, b) {
  if (!catchable(guard, b)) return true;
  if (guard.immune()) return false;
  const t = (cover.mark.y - b.y) / b.vy;
  return t < 0 || Math.abs(b.x + b.vx * t - cover.mark.x) > b.r + guard.radius(12) + 20;
}

function planCover(fleet, guard, bullets, tick) {
  const { player, maxHull, maxShield } = guard;
  const lowHull = player.hull < maxHull * .28;
  const lowShield = maxShield > 0 && player.shield < maxShield * (guard.withdrawing ? .42 : .08);
  guard.withdrawing = !guard.immune() && (lowHull || lowShield);
  if (guard.withdrawing) return null;
  const wards = guard.guardTargets.map(i => fleet[i]).filter(m => m.player.hull > 0).map(ward => {
    const mark = predicted(ward, .24);
    const rowsAhead = row(ward.cell) - row(guard.cell);
    return { ward, mark, y: Math.max(90, mark.y - rowsAhead * depth) };
  });
  if (!wards.length) return null;
  const sameLane = wards.length === 2 && column(wards[0].ward.cell) === column(wards[1].ward.cell);
  if (sameLane) {
    // Both marks share a front row. Leave room for the middle ship even
    // when the flagship pulls back before that ship has started to follow.
    const frontY = Math.min(wards[0].y, wards[1].y);
    for (const w of wards) w.y = frontY;
  }
  const posts = wards.map(w => coverPost(guard, w, bullets));
  const current = posts.find(p => p.index === guard.covering);
  let next = current || posts[0];
  if (posts.length === 2) {
    const other = posts.find(p => p !== next);
    const since = (tick - guard.switchedAt) * STEP;
    // Allow time to cross a lane. A reachable threat takes priority over
    // patrolling, but similar pressure on both lanes still calls for a swap.
    const urgent = (!current || since >= .5) && other.urgency > next.urgency * 1.2;
    const patrol = !sameLane && since >= 1.6 && other.urgency >= next.urgency * .8;
    if (urgent || patrol) next = other;
  }
  if (next.index !== guard.covering) guard.switchedAt = tick;
  return next;
}

// Discount only the shots that will cross a live guard's actual hitbox
// ahead of this ship. The world still advances and collides every projectile.
export function screenedBy(ward, guard, b) {
  if (guard.covering !== ward.index || guard.player.hull <= 0 || !catchable(guard, b)) return false;
  const t = (guard.player.y - b.y) / b.vy;
  if (t < 0 || t > .5) return false;
  const screen = predicted(guard, t);
  if (screen.y >= ward.player.y - 18 || screen.y < b.y) return false;
  const hitX = b.x + (screen.y - b.y) * b.vx / b.vy;
  return Math.abs(hitX - screen.x) < b.r + guard.radius(12) - 1;
}

function focusTarget(leader, enemies) {
  if (leader.goal?.target) return leader.goal.target.id;
  // With manual steering there is no AI lock. Use the flagship's forward line.
  let best = Infinity, id;
  for (const e of enemies) {
    if (e.dead || e.y < 0 || e.y >= leader.player.y) continue;
    const cost = Math.max(0, Math.abs(e.x - leader.player.x) - e.r) + .04 * (leader.player.y - e.y);
    if (cost < best) { best = cost; id = e.id; }
  }
  return id;
}

export function tacticalOrders(fleet, member, tick, enemies, bullets, station) {
  const { index, tactic } = member;
  const guards = fleet.filter(m => m.covering === index && m.player.hull > 0);
  if (guards.length) bullets = bullets.filter(b => !guards.some(g => screenedBy(member, g, b)));
  if (tactic === 'free') return { station, bullets };
  const post = stationFor(fleet, member);
  if (tactic === 'guard') {
    const cover = planCover(fleet, member, bullets, tick);
    member.covering = cover?.index ?? null;
    if (cover) return { tactic, station: cover, bullets: bullets.filter(b => mustEvade(member, cover, b)) };
    if (member.withdrawing) return { tactic: 'withdraw', station: { x: post.x, y: H - 105 }, bullets };
    return { tactic: 'hold', station: post, bullets };
  }
  if (tactic === 'focus') {
    // Detached escorts take their cue from the other wing, or pick one
    // local lead if both carry focus orders. Never consult the manual pilot.
    const leader = member.policy === 'independent'
      ? fleet.find(m => m.index && m.player.hull > 0 && m.tactic !== 'focus') ??
        fleet.find(m => m.index && m.player.hull > 0)
      : fleet[0];
    const focusId = leader && leader !== member ? focusTarget(leader, enemies) : enemies.find(e => e.boss && e.y > 0)?.id;
    return { tactic, focusId, station: post, bullets };
  }
  if (tactic === 'support') post.y = Math.max(H * .85, post.y);
  if (tactic === 'assault') post.y = Math.min(H * .57, post.y);
  return { tactic, station: post, bullets };
}
