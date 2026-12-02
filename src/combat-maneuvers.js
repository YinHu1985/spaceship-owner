const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const easeOut = t => 1 - (1 - t) ** 2;

/** Pure positions/tangents for finite flight paths. Screen y grows downwards. */
export function sampleCombatManeuver(flight, age, { width, height, retreat = null } = {}) {
  const t = age - flight.delay, dir = flight.direction;
  const result = (x, y, vx, vy, phase, canFire = false, done = false) => ({ x, y, heading: Math.atan2(-vx, vy), phase, canFire, done });
  if (t < 0) return result(dir > 0 ? -70 : width + 70, -80, 0, 1, 'approach');
  if (retreat) {
    const r = age - retreat.at;
    // Bank outward before climbing away. The tangent makes the retreat visible.
    const vx = dir * (100 + r * 100), vy = 30 - r * 210;
    return result(retreat.x + dir * (100 * r + 50 * r * r), retreat.y + 30 * r - 105 * r * r, vx, vy, 'retreat', false, r > 3.2);
  }
  if (flight.maneuver === 'flyby') {
    const vy = (height + 180) / flight.duration;
    return result(flight.startX + dir * 12 * t, flight.startY + vy * t, dir * 12, vy, 'flyby', false, t > flight.duration + 1);
  }
  if (flight.maneuver === 'cross') {
    const vx = dir * (width + 180) / flight.duration;
    const y = 105 + (flight.lane % 3) * 58 + t * 24 + Math.sin(t / flight.duration * Math.PI) * 35;
    return result((dir > 0 ? -90 : width + 90) + vx * t, y, vx, 24 + Math.cos(t / flight.duration * Math.PI) * 35 * Math.PI / flight.duration, 'cross', true, t > flight.duration + .3);
  }
  if (flight.maneuver === 'arc') {
    const p = clamp(t / flight.duration, 0, 1), q = 1 - p;
    const xs = dir > 0 ? [width * .22, -width * .25, width * .72, width + 85] : [width * .78, width * 1.25, width * .28, -85];
    const ys = [-75, height * .72, height * .12, height * .76];
    const point = values => q ** 3 * values[0] + 3 * q * q * p * values[1] + 3 * q * p * p * values[2] + p ** 3 * values[3];
    const tangent = values => 3 * q * q * (values[1] - values[0]) + 6 * q * p * (values[2] - values[1]) + 3 * p * p * (values[3] - values[2]);
    return result(point(xs), point(ys), tangent(xs), tangent(ys), 'arc', true, t >= flight.duration);
  }
  const arrival = flight.maneuver === 'dive' ? 1.65 : 1.85;
  const p = clamp(t / arrival, 0, 1), y = flight.startY + (flight.holdY - flight.startY) * easeOut(p);
  const drift = flight.maneuver === 'dive' ? dir * 32 * p : Math.sin(t * .7) * 12;
  return result(flight.startX + drift, y, flight.maneuver === 'dive' ? dir * 32 / arrival : Math.cos(t * .7) * 8.4,
    Math.max(30, (flight.holdY - flight.startY) * 2 * (1 - p) / arrival), p < 1 ? 'approach' : 'attack', t >= arrival - .2, t >= flight.duration);
}
