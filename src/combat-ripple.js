/** Pure geometry for an expanding elliptical stroke. One contact per hull. */
const CONTACT_EPSILON = 1e-6;
const DEFAULTS = Object.freeze({ maxWidth: 160, initialWidth: 24, growthDistance: 360, heightRatio: .22, thickness: 6 });

function settings(options) {
  const values = { ...DEFAULTS, ...options };
  for (const key of Object.keys(DEFAULTS)) {
    if (!Number.isFinite(values[key]) || (key==='initialWidth' ? values[key]<0 : values[key]<=0)) throw new RangeError(`Invalid ripple ${key}`);
  }
  if (values.maxWidth < values.initialWidth || values.heightRatio > 1) throw new RangeError('Invalid ripple proportions');
  return values;
}
function shapeAt(distance, config) {
  const progress = Math.max(0, Math.min(1, distance / config.growthDistance));
  const width = config.initialWidth + (config.maxWidth - config.initialWidth) * progress;
  const height = width * config.heightRatio;
  return { width, height, radiusX: width / 2, radiusY: height / 2, thickness: config.thickness };
}

export function getRippleShape(distance = 0, options = {}) {
  if (!Number.isFinite(distance)) throw new RangeError('Invalid ripple distance');
  return shapeAt(distance, settings(options));
}

// Euclidean distance to the ellipse perimeter, not to its filled interior.
// Work in the first quadrant with a >= b, solving the monotone closest-point
// equation. The horizontal-axis case also covers interior points whose nearest
// perimeter lies above/below them rather than at the far left/right endpoint.
function boundaryDistance(x, y, a, b) {
  if(a===0)return Math.hypot(x,y);
  x = Math.abs(x); y = Math.abs(y);
  if (x === 0) return Math.abs(y - b);
  if (y === 0) {
    const difference = a * a - b * b;
    if (difference > 0 && a * x < difference) {
      const closestX = a * a * x / difference;
      const closestY = b * Math.sqrt(Math.max(0, 1 - (closestX / a) ** 2));
      return Math.hypot(x - closestX, closestY);
    }
    return Math.abs(x - a);
  }
  const ratio = (a / b) ** 2, zx = x / a, zy = y / b;
  const inside = zx * zx + zy * zy < 1;
  let lower = zy - 1, upper = inside ? 0 : Math.hypot(ratio * zx, zy) - 1;
  for (let i = 0; i < 48; i++) {
    const middle = (lower + upper) / 2;
    const excess = (ratio * zx / (middle + ratio)) ** 2 + (zy / (middle + 1)) ** 2 - 1;
    if (excess > 0) lower = middle; else upper = middle;
  }
  const root = (lower + upper) / 2;
  return Math.hypot(x - ratio * x / (root + ratio), y - y / (root + 1));
}
const validCircle = circle => circle && [circle.x, circle.y, circle.r].every(Number.isFinite) && circle.r >= 0;
const validPosition = position => position && [position.x, position.y, position.distance].every(Number.isFinite);

export function rippleIntersectsCircle(ripple, circle) {
  if (!validPosition(ripple) || !validCircle(circle)) return false;
  const shape = getRippleShape(ripple.distance, ripple);
  return boundaryDistance(circle.x - ripple.x, circle.y - ripple.y, shape.radiusX, shape.radiusY)
    <= circle.r + shape.thickness / 2 + CONTACT_EPSILON;
}

/**
 * Return each target's earliest contact in [0, 1], in chronological order.
 * `from` and `to` contain {x, y, distance}; targets contain {id, x, y, r}.
 * Distances measure travel since emission. Inputs and target records stay intact.
 */
export function sweepRippleHits(sweep, targets = []) {
  if (!validPosition(sweep?.from) || !validPosition(sweep?.to)) return [];
  const config = settings(sweep), { from, to } = sweep;
  const dx = to.x - from.x, dy = to.y - from.y, travel = to.distance - from.distance;
  const movement = Math.hypot(dx, dy);
  const initial = shapeAt(from.distance, config), final = shapeAt(to.distance, config);
  const maxX = Math.max(initial.radiusX, final.radiusX) + config.thickness / 2;
  const maxY = Math.max(initial.radiusY, final.radiusY) + config.thickness / 2;
  function radiusAt(time) { return shapeAt(from.distance + travel * time, config).radiusX; }
  function contactTime(circle) {
    if (!validCircle(circle) || circle.x + circle.r < Math.min(from.x, to.x) - maxX
      || circle.x - circle.r > Math.max(from.x, to.x) + maxX
      || circle.y + circle.r < Math.min(from.y, to.y) - maxY
      || circle.y - circle.r > Math.max(from.y, to.y) + maxY) return null;
    const threshold = circle.r + config.thickness / 2;
    const separation = (time, radius) => boundaryDistance(circle.x - from.x - dx * time,
      circle.y - from.y - dy * time, radius, radius * config.heightRatio) - threshold;
    // Perimeter distance can change no faster than translation plus the maximum
    // change of either semi-axis. This bound prunes entire intervals, including
    // ones whose endpoints are both clear but whose middle crosses the ring.
    function search(left, right, leftRadius, rightRadius, leftGap, rightGap, depth) {
      if (leftGap <= CONTACT_EPSILON) return left;
      const reach = movement * (right - left) + Math.abs(rightRadius - leftRadius);
      if (Math.min(leftGap, rightGap) > reach + CONTACT_EPSILON) return null;
      const middle = (left + right) / 2, middleRadius = radiusAt(middle);
      const middleGap = separation(middle, middleRadius);
      const middleReach = Math.max(movement * (middle - left) + Math.abs(middleRadius - leftRadius),
        movement * (right - middle) + Math.abs(rightRadius - middleRadius));
      if (middleGap > middleReach + CONTACT_EPSILON) return null;
      if (reach <= CONTACT_EPSILON || depth >= 40) return left;
      return search(left, middle, leftRadius, middleRadius, leftGap, middleGap, depth + 1)
        ?? search(middle, right, middleRadius, rightRadius, middleGap, rightGap, depth + 1);
    }
    return search(0, 1, initial.radiusX, final.radiusX,
      separation(0, initial.radiusX), separation(1, final.radiusX), 0);
  }
  return targets.map((target, index) => ({ id: target.id, time: contactTime(target), index }))
    .filter(hit => hit.time !== null).sort((a, b) => a.time - b.time || a.index - b.index)
    .map(({ id, time }) => ({ id, time }));
}
