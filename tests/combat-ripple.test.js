import test from 'node:test';
import assert from 'node:assert/strict';
import { getRippleShape, rippleIntersectsCircle, sweepRippleHits } from '../src/combat-ripple.js';

const close = (actual, expected, tolerance = 1e-6) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} versus ${expected}`);
const circle = (x, y, r = 1, id = 'target') => ({ id, x, y, r });
const ring = (x = 0, y = 0, distance = 360, maxWidth = 160) => ({ x, y, distance, maxWidth });
const sweep = (from, to, options = {}) => ({ from, to, ...options });

test('ripple growth is clamped by travel distance with independent width tiers', () => {
  for (const maxWidth of [160, 220, 280]) {
    const start = getRippleShape(0, { maxWidth }), half = getRippleShape(180, { maxWidth });
    const end = getRippleShape(360, { maxWidth }), beyond = getRippleShape(10000, { maxWidth });
    assert.equal(start.width, 24);
    close(start.height, 24 * .22);
    close(half.width, (24 + maxWidth) / 2);
    assert.equal(end.width, maxWidth);
    close(end.height, maxWidth * .22);
    assert.equal(end.radiusX, maxWidth / 2);
    assert.equal(end.thickness, 6);
    assert.deepEqual(beyond, end);
    assert.deepEqual(getRippleShape(-10, { maxWidth }), start);
  }
});

test('only the elliptical stroke hits: central holes and bounding-box corners stay empty', () => {
  const ripple = ring();
  assert.equal(rippleIntersectsCircle(ripple, circle(0, 0)), false);
  assert.equal(rippleIntersectsCircle(ripple, circle(45, 0, 2)), false);
  assert.equal(rippleIntersectsCircle(ripple, circle(79, 17, .2)), false);
  assert.equal(rippleIntersectsCircle(ripple, circle(80, 0, 0)), true);
  assert.equal(rippleIntersectsCircle(ripple, circle(0, 17.6, 0)), true);
  assert.equal(rippleIntersectsCircle(ripple, circle(80 / Math.SQRT2, 17.6 / Math.SQRT2, .1)), true);
});

test('circle sizes and exact tangencies are respected on both thin and long axes', () => {
  const ripple = ring();
  assert.equal(rippleIntersectsCircle(ripple, circle(84, 0)), true);
  assert.equal(rippleIntersectsCircle(ripple, circle(84.01, 0)), false);
  assert.equal(rippleIntersectsCircle(ripple, circle(-84, 0)), true);
  assert.equal(rippleIntersectsCircle(ripple, circle(0, 21.6)), true);
  assert.equal(rippleIntersectsCircle(ripple, circle(0, -21.61)), false);
  assert.equal(rippleIntersectsCircle(ripple, circle(0, 0, 14.6)), true, 'large circles can reach the ring from its hole');
  assert.equal(rippleIntersectsCircle(ripple, circle(0, 0, 14.59)), false);
  assert.equal(rippleIntersectsCircle(ripple, circle(0, 0, 100)), true, 'a target containing the whole stroke still intersects');
  assert.equal(rippleIntersectsCircle(ring(0, 0, 0), circle(0, 0, 0)), true, 'the initial 5.28px-high ring is narrower than its 6px stroke');
});

test('fast forward movement detects a passed ring even when both endpoint frames miss', () => {
  const from = ring(0, 100), to = ring(0, -100, 560), target = circle(0, 0);
  assert.equal(rippleIntersectsCircle(from, target), false);
  assert.equal(rippleIntersectsCircle(to, target), false);
  const hits = sweepRippleHits(sweep(from, to), [target]);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].id, target.id);
  close(hits[0].time, (100 - 17.6 - 3 - 1) / 200);
});

test('horizontal sweeps find side-band contacts without treating the moving hole as solid', () => {
  const target = circle(0, 0, 0);
  const hits = sweepRippleHits(sweep(ring(-300, 0), ring(300, 0, 960)), [target]);
  assert.equal(hits.length, 1, 'start, midpoint and end all miss; the intermediate side band must still be found');
  close(hits[0].time, (300 - 80 - 3) / 600);
  assert.deepEqual(sweepRippleHits(sweep(ring(-5, 0), ring(5, 0, 370)), [target]), []);
  assert.deepEqual(sweepRippleHits(sweep(ring(0, -5), ring(0, 5, 370)), [target]), []);
});

test('a widening stationary ring detects growth-only contact and respects the maximum-size boundary', () => {
  const target = circle(45, 0);
  assert.equal(rippleIntersectsCircle(ring(0, 0, 0), target), false);
  assert.equal(rippleIntersectsCircle(ring(0, 0, 360), target), false);
  const hits = sweepRippleHits(sweep(ring(0, 0, 0), ring(0, 0, 360)), [target]);
  assert.equal(hits.length, 1);
  close(hits[0].time, (45 - 3 - 1 - 12) / (80 - 12));
  const afterClamp = sweepRippleHits(sweep(ring(0, 100, 300), ring(0, -100, 600)), [circle(0, 0)]);
  close(afterClamp[0].time, (100 - 17.6 - 3 - 1) / 200);
  assert.deepEqual(sweepRippleHits(sweep(ring(0, 0, 360), ring(0, 0, 1000)), [circle(85, 0)]), []);
});

test('sweeps retain grazing contacts and reject close passes outside the stroke', () => {
  const travel = sweep(ring(0, 100), ring(0, -100, 560));
  const tangent = sweepRippleHits(travel, [circle(84, 0)]);
  assert.equal(tangent.length, 1);
  close(tangent[0].time, .5, .001);
  assert.deepEqual(sweepRippleHits(travel, [circle(84.01, 0)]), []);
  const highSpeed = sweepRippleHits(sweep(ring(0, 5000), ring(0, -5000, 10360)), [circle(0, 0, .01)]);
  assert.equal(highSpeed.length, 1);
  close(highSpeed[0].time, (5000 - 17.6 - 3 - .01) / 10000);
});

test('contacts are ordered by first impact, ties are stable, and one sweep reports a target only once', () => {
  const travel = sweep(ring(0, 100), ring(0, -100, 560));
  const targets = [circle(0, -40, 1, 'far'), circle(0, 40, 1, 'near-b'), circle(0, 40, 1, 'near-a')];
  const original = structuredClone({ travel, targets });
  const hits = sweepRippleHits(travel, targets);
  assert.deepEqual(hits.map(hit => hit.id), ['near-b', 'near-a', 'far']);
  close(hits[0].time, (100 - 40 - 17.6 - 3 - 1) / 200);
  close(hits[2].time, (100 + 40 - 17.6 - 3 - 1) / 200);
  assert.equal(hits.filter(hit => hit.id === 'far').length, 1, 'entering the front and back of the ellipse remains one target contact');
  assert.deepEqual({ travel, targets }, original);
  assert.deepEqual(Object.keys(hits[0]).sort(), ['id', 'time'], 'results do not retain mutable target objects');
});

test('zero movement detects existing overlaps and invalid geometry cannot produce spurious hits', () => {
  const point = ring();
  assert.deepEqual(sweepRippleHits(sweep(point, point), [circle(80, 0)]), [{ id: 'target', time: 0 }]);
  assert.deepEqual(sweepRippleHits(sweep(point, point), [circle(0, 0)]), []);
  assert.deepEqual(sweepRippleHits(sweep({ ...point, x: NaN }, point), [circle(80, 0)]), []);
  assert.equal(rippleIntersectsCircle(point, circle(80, 0, -1)), false);
  assert.throws(() => getRippleShape(Infinity), RangeError);
  assert.throws(() => getRippleShape(10, { growthDistance: 0 }), RangeError);
  assert.throws(() => getRippleShape(10, { maxWidth: 10 }), RangeError);
});
