import { evadeWildHazards } from './combat-wildlife.js';
import { COMBAT_WIDTH, COMBAT_HEIGHT } from './combat-world.js';
import { ARENA_APPROACH_GAP } from './arena-combat.js';
import { effectiveVolleyDamage } from './combat-damage.js';
import { isDrone, droneLane } from './combat-drones.js';

/**
 * Deterministic flight planner. It reads only the currently observed battlefield.
 * Goals are movement requests, never teleports: the combat controller applies
 * the same ship speed limit used for manual flight.
 */
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const length = (x, y) => Math.hypot(x, y);
// Evasion ends exactly where the return-to-target movement clamp starts.
// Even a two-unit gap lets some engine speeds oscillate through a locked beam.
export const beamClearance = hazard => hazard.width / 2 + 32;
const directions = [
  [1, 0], [-1, 0], [0, -1], [0, 1],
  [.7071067811865476, -.7071067811865476], [-.7071067811865476, -.7071067811865476],
  [.7071067811865476, .7071067811865476], [-.7071067811865476, .7071067811865476],
];

// Simulation ticks, not wall time: accelerated play has the same reaction limits.
// The test pilot retains the previous ten decisions per simulated second.
export function autopilotDecisionTicks(level = 1, testAutopilot = false) {
  return testAutopilot === true ? 6 : [24, 24, 18, 14][clamp(Math.floor(level || 1), 1, 3)];
}

function within(point, width, height) {
  return { x: clamp(point.x, 35, width - 35), y: clamp(point.y, 80, height - 52) };
}
function approach(from, to, distance) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const scale = Math.min(1, distance / (length(dx, dy) || 1));
  return { x: from.x + dx * scale, y: from.y + dy * scale };
}
function targetPoint(target) {
  return target ? { x: target.x, y: target.y, ...(target.id != null ? { id: target.id } : {}) } : null;
}
function selectTarget(level, player, enemies, stats, width, height, station, focusId) {
  let target = null, best = Infinity;
  const candidates=level>=2 || focusId<0 ? enemies.flatMap(e=>e.parts?[...e.parts,e]:[e]) : enemies;
  for (const enemy of candidates) {
    if (enemy.dead || enemy.hp <= 0 || enemy.y < 0 || enemy.y > height || enemy.x < 0 || enemy.x > width) continue;
    // A rival that crossed behind us is still in the duel. Back up to face it again.
    if (enemy.modelId !== 'rival' && enemy.y > player.y + 35) continue;
    if (focusId != null && enemy.id === focusId) return enemy;
    let score = Math.abs(enemy.x - player.x) * .75 + Math.abs(enemy.y - player.y) * .055 - (enemy.boss ? 28 : 0);
    if(station)score+=Math.abs(enemy.x-station.x)*.54;
    if(enemy.modelId==='rock')score+=180;
    if(enemy.kind){
      const urgent=['relay','rack','hangar','engine'].includes(enemy.kind);
      score-=level===3&&urgent?68:22;
      if(level===3&&enemy.tagged)score+=42;
    }
    if(level>=2&&enemy.modelId==='warhead')score-=80;
    if (level >= 3) {
      const effectiveFire = Math.max(1, effectiveVolleyDamage((stats.weapons || []).filter(w => w.mode !== 'off'), enemy));
      // Prefer targets the loadout can efficiently damage. A boss remains a
      // priority once its immediate escort has been cleared.
      score += Math.min(170, (enemy.hp + (enemy.shield || 0)) / effectiveFire * 13);
    }
    if (score < best) { best = score; target = enemy; }
  }
  return target;
}
function relevantBullets(bullets, player, horizon, speed, limit = 64) {
  return bullets.filter(b => !b.friendly && !b.dead).map((bullet, index) => {
    const dx = bullet.x - player.x, dy = bullet.y - player.y;
    const v2 = bullet.vx * bullet.vx + bullet.vy * bullet.vy;
    const t = v2 > 0 ? clamp(-(dx * bullet.vx + dy * bullet.vy) / v2, 0, horizon) : 0;
    const distance = length(dx + bullet.vx * t, dy + bullet.vy * t);
    return { bullet, distance, index };
  }).filter(entry => entry.distance < speed * horizon + 180)
    .sort((a, b) => a.distance - b.distance || a.index - b.index)
    .slice(0, limit).map(entry => entry.bullet);
}
function routeFor(player, first, second, speed, horizon) {
  const route = [{ x: player.x, y: player.y, t: 0 }];
  let time = 0, current = player;
  for (const point of second ? [first, second] : [first]) {
    const distance = length(point.x - current.x, point.y - current.y);
    if (distance < .01) continue;
    const dt = Math.min(horizon - time, distance / speed);
    if (dt <= 0) break;
    const end = approach(current, point, speed * dt);
    time += dt;
    route.push({ ...end, t: time });
    current = end;
  }
  if (time < horizon) route.push({ x: current.x, y: current.y, t: horizon });
  return route;
}
function threatAlongRoute(route, threat, radius, horizon, isEnemy = false) {
  let closest = Infinity, at = 0;
  const vx = threat.vx || 0, vy = threat.vy || 0;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i], duration = b.t - a.t;
    if (duration <= 0) continue;
    const rx = threat.x + vx * a.t - a.x, ry = threat.y + vy * a.t - a.y;
    const rvx = vx - (b.x - a.x) / duration, rvy = vy - (b.y - a.y) / duration;
    const v2 = rvx * rvx + rvy * rvy;
    const near = v2 > 0 ? clamp(-(rx * rvx + ry * rvy) / v2, 0, duration) : 0;
    const distance = length(rx + rvx * near, ry + rvy * near);
    if (distance < closest) { closest = distance; at = a.t + near; }
  }
  // Missile headings can change: enlarge their uncertainty region with time.
  const collision = radius + (threat.type === 'missile' ? at * 9 : 0);
  const safety = collision + (isEnemy ? 30 : 36);
  if (closest >= safety) return 0;
  const immediate = 1 - .3 * at / horizon;
  const nearPenalty = Math.pow((safety - closest) / safety, 2) * (isEnemy ? 90 : 30);
  const collisionPenalty = closest < collision ? (1 - closest / collision) * (isEnemy ? 1400 : 750) + (isEnemy ? 260 : 180) : 0;
  return (nearPenalty + collisionPenalty) * immediate;
}
function riskFor(route, bullets, enemies, horizon, level, missileHitRadius) {
  let risk = 0;
  for (const b of bullets) {
    const radius=b.barrage?5:b.type==='missile'?missileHitRadius:12;
    risk+=threatAlongRoute(route,b,radius+(b.r||4)+(level>=3?9:5),horizon);
  }
  for (const e of enemies) {
    if (e.dead || e.surface || e.y < -50) continue;
    risk += threatAlongRoute(route, { x: e.x, y: e.y, vx: 0, vy: e.boss ? 0 : e.speed || 0 }, (e.r || 18) + 18, horizon, true);
  }
  return risk;
}
// Center on the hull guns when available. With only wing fire and guided
// missiles, lining the hull up with a small target can miss on both sides.
function attackLine(player, target, weapons, width, station) {
  if (!target) return width / 2;
  let bestX, cost = Infinity, bayIndex = 0, independent = false;
  for (const w of weapons) {
    const wing = isDrone(w);
    let offset = wing ? droneLane(bayIndex) : 0;
    if(wing)bayIndex+=w.droneCount||1;
    if (w.mode === 'off' || w.mode === 'manual' || w.attackType === 'missile' || w.behavior === 'emp') continue;
    if (!wing) {
      if(w.beamSpacing && (target.coreRadius??target.r) < w.beamSpacing / 2)
        return target.x + Math.sign(player.x-target.x || 1) * w.beamSpacing / 2;
      return target.x;
    }
    if(w.model==='drone_pair')offset=player.x>target.x?-110:110;
    if(w.model==='drone_sniper'||w.model==='drone_bomber')offset=0;
    // Reserve its original bay index but let the detached drone do the aiming.
    if (w.autonomous) { independent = true; continue; }
    const x = clamp(target.x - offset, 35, width - 35);
    const score = Math.abs(x - player.x) + 10 * Math.abs(x + offset - target.x);
    if (score < cost) { bestX = x; cost = score; }
  }
  return bestX ?? (independent ? station?.x ?? player.x : target.x);
}

// Close until most of the battery can actually reach the mark. A small
// filler gun does not force a stand-off fleet into point-blank combat.
// In particular, a single missile tube never holds a beam out of range
// against a flagship whose point defense can stop every isolated launch.
function attackDistance(weapons,enemy) {
  let total=0;
  const ranges=[];
  for(const w of weapons){
    if(!w.range||w.mode==='off'||w.mode==='manual'||w.behavior==='emp')continue;
    let distance=w.range;
    if(w.autonomous)distance=w.droneSeekRadius||w.range;
    else if(w.model==='drone_bomber')distance+=140;
    else if(w.model==='drone_sniper')distance-=56;
    else if(w.loiterTime)distance=Math.min(w.range,200+w.seekRadius*.8);
    if(w.launchMode==='side')distance*=.72;
    const guided=w.attackType==='missile';
    const weight=(w.damage||1)*(w.projectileCount||w.clusterCount||1)/(w.interval||1);
    const exposed=Math.max(0,(enemy.interceptRange||0)-(w.splitRange||0))/(w.projectileSpeed||340);
    const stopped=guided&&!w.projectileCount&&enemy.interceptDps*exposed>=w.missileHp;
    const output=stopped?weight*.2:weight;
    total+=output;
    ranges.push({distance,output});
  }
  let available=0;
  for(const {distance,output} of ranges.sort((a,b)=>b.distance-a.distance)){
    available+=output;
    if(available>=total*.8)return distance*.88+24;
  }
  return Infinity;
}

function assistance(player, target, bullets, enemies, speed, width, height, testAutopilot, aimX, cruiseY) {
  const desired = { x: aimX, y: cruiseY };
  let dx = clamp(desired.x - player.x, -100, 100), dy = clamp(desired.y - player.y, -50, 50);
  let evading = false;
  const awareness = testAutopilot ? 112 : 82;
  const observed = testAutopilot ? bullets : bullets.filter(b => !b.friendly && !b.dead)
    .sort((a,b) => length(a.x-player.x,a.y-player.y)-length(b.x-player.x,b.y-player.y)).slice(0,3);
  for (const b of observed) {
    if (b.friendly || b.dead) continue;
    const rx = player.x - b.x, ry = player.y - b.y;
    const distance = length(rx, ry);
    if (distance >= awareness || b.y > player.y + 40) continue;
    evading = true;
    const push = (awareness - distance) * (testAutopilot ? 2.7 : 2.1);
    dx += (Math.abs(rx) < 4 ? (player.x < width / 2 ? 1 : -1) : rx / Math.max(1, distance)) * push;
    dy += ry / Math.max(1, distance) * push * .3;
  }
  for (const e of enemies) {
    if (e.dead || e.surface) continue;
    const rx = player.x - e.x, ry = player.y - e.y, distance = length(rx, ry);
    if (distance > (e.r || 18) + 65) continue;
    evading = true;
    dx += (Math.abs(rx) < 3 ? 1 : rx / Math.max(1, distance)) * 160;
    dy += ry / Math.max(1, distance) * 100;
  }
  const goal = within(approach(player, { x: player.x + dx, y: player.y + dy }, speed * .36), width, height);
  return { ...goal, evading, decision: evading ? '辅助驾驶 · 局部避弹' : target ? '辅助驾驶 · 对齐目标' : '辅助驾驶 · 保持巡航', target: targetPoint(target), path: [goal] };
}

/** Selects a bounded movement goal from current observations. No input is mutated. */
export function planAutopilot({ level = 0, player, enemies = [], bullets = [], pickups = [], hazards = [], stats = {}, speed = 260, missileHitRadius = 12, width = COMBAT_WIDTH, height = COMBAT_HEIGHT, station = null, tactic = 'free', focusId, previous = null, testAutopilot = false } = {}) {
  testAutopilot = testAutopilot === true;
  level = clamp(Math.floor(level || 0), 0, 3);
  speed = Math.max(1, Number(speed) || 260);
  if (!player) throw new TypeError('Autopilot requires the current player position');
  if (!level) return { x: player.x, y: player.y, decision: '手动驾驶', target: null, path: [] };
  const target = selectTarget(level, player, enemies, stats, width, height, station, focusId);
  // A locked beam lane is a visible warning, not knowledge of future spawns.
  // Every pilot can leave it; modules retain their richer bullet planning.
  if (hazards.some(h=>h.kind)) {
    const escape = evadeWildHazards(player,hazards.filter(h=>h.kind),width,height);
    if (escape) return {...escape,target:targetPoint(target)};
  }
  const lane=hazards.find(h=>!h.kind&&['locked','firing'].includes(h.phase)&&player.y>=h.y-25&&Math.abs(player.x-h.x)<beamClearance(h));
  if(lane){
    const left=lane.x-lane.width/2-48,right=lane.x+lane.width/2+48;
    const x=left<35?right:right>width-35?left:Math.abs(player.x-left)<=Math.abs(player.x-right)?left:right;
    const goal=within({x,y:player.y},width,height);
    return {...goal,decision:'规避已锁定的轴炮航道',target:targetPoint(target),path:[goal]};
  }

  let aimX = station && !target ? station.x : attackLine(player, target, stats.weapons || [], width, station);
  let cruiseY = station?.y ?? height * (level===1?.84:.82);
  if(target && tactic !== 'withdraw')cruiseY=Math.min(cruiseY,target.y+attackDistance(stats.weapons||[],target));
  if (station && (tactic === 'hold' || tactic === 'guard')) {
    const slack = tactic === 'guard' ? 0 : 36;
    aimX = clamp(aimX, station.x - slack, station.x + slack);
    cruiseY = Math.max(station.y - slack, cruiseY);
  }
  if (target && tactic === 'assault') cruiseY = Math.min(cruiseY, target.y + (target.r || 18) + 135);
  if(target?.modelId==='rival')cruiseY=Math.max(cruiseY,target.y+ARENA_APPROACH_GAP);
  if (level === 1) return assistance(player, target, bullets, enemies, speed, width, height, testAutopilot, aimX, cruiseY);
  const horizon = testAutopilot ? (level === 3 ? 1.2 : .65) : (level === 3 ? .42 : .28);
  const threats = relevantBullets(bullets, player, horizon, speed, testAutopilot ? 64 : level === 3 ? 8 : 5);
  const relevantEnemies = enemies.filter(e => !e.dead && !e.surface && e.y > player.y - speed * horizon - 150 && e.y < player.y + 140).slice(0, 24);
  let desired = within({ x: aimX, y: cruiseY }, width, height);
  let seekingPickup = null;
  if (level === 3 && tactic !== 'guard' && tactic !== 'hold' && tactic !== 'withdraw') {
    for (const pickup of pickups) {
      const useful = pickup.type === 'equipment' || (pickup.type === 'hull' ? player.hull < (stats.maxHull || 120) * .72 : player.energy < (stats.energy || 100) * .32);
      if (!useful || pickup.life <= 0 || pickup.y < 0 || pickup.y > height - 45) continue;
      const distance = length(pickup.x - player.x, pickup.y - player.y);
      if (distance < 260 && (!seekingPickup || distance < seekingPickup.distance)) seekingPickup = { ...pickup, distance };
    }
    if (seekingPickup) desired = within({ x: seekingPickup.x, y: seekingPickup.y + 28 }, width, height);
  }
  const candidates = [];
  const add = (first, second = null) => {
    first = within(first, width, height);
    if (second) second = within(second, width, height);
    candidates.push({ first, second });
  };
  const firstDistance = speed * (testAutopilot ? (level === 3 ? .34 : .48) : (level === 3 ? .26 : .24));
  add(approach(player, desired, firstDistance));
  add({ x: player.x, y: player.y });
  if (previous && Number.isFinite(previous.x) && Number.isFinite(previous.y)) add(approach(player, previous, firstDistance));
  for (const [dx, dy] of !testAutopilot && level === 2 ? directions.slice(0,4) : directions) {
    const first = within({ x: player.x + dx * firstDistance, y: player.y + dy * firstDistance }, width, height);
    if (level === 3 && testAutopilot) {
      add(first, approach(first, desired, speed * .55));
      add(first, { x: first.x + dx * speed * .55, y: first.y + dy * speed * .55 });
    } else add(first);
  }
  if (level === 3 && testAutopilot) {
    add(approach(player, desired, firstDistance), desired);
    if (target) add({ x: aimX, y: player.y }, { x: aimX, y: cruiseY });
  }
  let best = null, bestScore = Infinity;
  for (const candidate of candidates) {
    const route = routeFor(player, candidate.first, candidate.second, speed, horizon);
    const end = route[route.length - 1];
    const risk = riskFor(route, threats, relevantEnemies, horizon, level, missileHitRadius);
    const alignment = Math.abs(end.x - desired.x) * .14 + Math.abs(end.y - desired.y) * .18;
    const edge = Math.max(0, 70 - end.x) * .9 + Math.max(0, end.x - width + 70) * .9 + Math.max(0, end.y - height + 95) * .7;
    const lengthCost = length(candidate.first.x - player.x, candidate.first.y - player.y) * .008;
    const continuity = previous ? Math.min(90, length(candidate.first.x - previous.x, candidate.first.y - previous.y)) * .012 : 0;
    const priority = tactic === 'guard' ? 4 : tactic === 'hold' ? 2 : 1;
    const score = risk + alignment * priority + edge + lengthCost + continuity;
    if (score < bestScore) { bestScore = score; best = { ...candidate, risk, route }; }
  }
  const baseline = routeFor(player, player, null, speed, horizon);
  const stayingRisk = riskFor(baseline, threats, relevantEnemies, horizon, level, missileHitRadius);
  const evading = stayingRisk > 15 || best.risk > 8;
  const decision = level === 3
    ? evading ? '预测规划 · 绕开危险弹道' : seekingPickup ? '预测规划 · 安全回收补给' : target ? '预测规划 · 选择有效火力目标' : '预测规划 · 巡航扫描'
    : evading ? '战术规避 · 预判来袭弹道' : target ? '战术规避 · 保持攻击航线' : '战术规避 · 保持安全航线';
  return { ...best.first, evading, decision, target: targetPoint(target), path: best.route.slice(1).filter((point, i, points) => !i || point.x !== points[i - 1].x || point.y !== points[i - 1].y).map(({ x, y }) => ({ x, y })) };
}
