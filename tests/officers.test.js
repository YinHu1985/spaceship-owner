import test from 'node:test';
import assert from 'node:assert/strict';
import { HULL_TYPES } from '../src/hull-types.js';
import { EVENT_CATALOG } from '../src/event-catalog.js';
import { OFFICERS, getOfficer, officerLine } from '../src/officers.js';

test('each flagship class has its own officer, portrait and story reactions', () => {
  const hulls = Object.keys(HULL_TYPES);
  assert.deepEqual(Object.keys(OFFICERS).sort(), [...hulls].sort());
  const names = new Set();
  const cues = ['start', 'warning', 'advance', 'core', 'final', 'victory',
    'station', 'wreck', 'signal', 'cache', 'hazard', 'event',
    ...EVENT_CATALOG.filter(event => event.trigger === 'investigation').map(event => event.id)];
  for (const hull of hulls) {
    const officer = getOfficer(hull);
    names.add(officer.name);
    assert.equal(officer.hullType, hull);
    assert.equal(officer.portrait, `./src/assets/officers/${hull}.webp`);
    assert.ok(officer.role && officer.intro.includes(officer.name));
    for (const cue of cues) {
      assert.ok(officer.lines[cue]?.trim(), `${hull} missing cue ${cue}`);
      assert.equal(officerLine(hull, cue), officer.lines[cue]);
    }
  }
  assert.equal(names.size, hulls.length);
});

test('changing the active hull selects its officer without carrying over the previous voice', () => {
  const original = getOfficer('phase');
  assert.notEqual(officerLine('energy', 'final'), original.lines.final);
  assert.equal(getOfficer('phase'), original);
  assert.equal(getOfficer('unknown'), OFFICERS.spinal);
  for (const cue of [undefined, 'future-event', '__proto__', 'toString']) {
    assert.equal(officerLine('phase', cue), original.lines.event);
  }
});
