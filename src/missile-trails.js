// Track logical coordinates before movement, independent of render rate.
// A projectile owns no mutable render data. Removing it also retires its trail.
export function createMissileTrails() {
  const history = new WeakMap();
  const coordinates = 10 * 2;
  function sample(body, tick) {
    let points = history.get(body);
    if (!points) {
      points = [];
      history.set(body, points);
    } else if (tick % 2) return;
    if (points.length === coordinates) {
      points.copyWithin(0, 2);
      points.length -= 2;
    }
    points.push(body.x, body.y);
  }
  function copy(body, mirrorHeight = 0) {
    const points = history.get(body);
    if (!points) return [];
    const snapshot = points.slice();
    if (mirrorHeight) {
      for (let i = 1; i < snapshot.length; i += 2) snapshot[i] = mirrorHeight - snapshot[i];
    }
    return snapshot;
  }
  return { sample, copy };
}
