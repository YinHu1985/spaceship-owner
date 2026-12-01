import test from 'node:test';
import assert from 'node:assert/strict';
import { createFlightSettings, FLIGHT_STORAGE_KEY } from '../src/flight-settings.js';

function storage(value) {
  const values = new Map(value === undefined ? [] : [[FLIGHT_STORAGE_KEY, value]]);
  return { values, getItem: key => values.get(key), setItem: (key, next) => values.set(key, next) };
}

test('test piloting is opt-in and malformed preferences cannot enable it', () => {
  for (const value of [undefined, 'broken', 'null', 'true', '[]', '{"testAutopilot":"true"}', '{"testAutopilot":1}', '{}']) {
    const source = storage(value), settings = createFlightSettings({ storage: source });
    assert.equal(settings.getSettings().testAutopilot, false);
    assert.equal(source.values.get(FLIGHT_STORAGE_KEY), value, 'reading never writes or repairs game data');
  }
});

test('test piloting persists independently and returned settings cannot mutate the preference', () => {
  const source = storage();
  source.values.set('frontier-drifter-save', 'existing voyage');
  const settings = createFlightSettings({ storage: source });
  const changed = settings.setTestAutopilot(true);
  changed.testAutopilot = false;
  assert.equal(settings.getSettings().testAutopilot, true);
  assert.equal(createFlightSettings({ storage: source }).getSettings().testAutopilot, true);
  settings.setTestAutopilot(false);
  assert.equal(createFlightSettings({ storage: source }).getSettings().testAutopilot, false);
  assert.equal(source.values.get('frontier-drifter-save'), 'existing voyage');
});

test('unavailable storage leaves normal defaults and supports a session-only test switch', () => {
  for (const source of [null, { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('full'); } }]) {
    const settings = createFlightSettings({ storage: source });
    assert.equal(settings.getSettings().testAutopilot, false);
    assert.equal(settings.setTestAutopilot(true).testAutopilot, true);
    assert.equal(settings.getSettings().testAutopilot, true);
    assert.equal(settings.setTestAutopilot('true').testAutopilot, false);
  }
});
