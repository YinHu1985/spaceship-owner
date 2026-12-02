import test from 'node:test';
import assert from 'node:assert/strict';
import { rollLoot, matchesLootProfile, lootRarityRates } from '../src/loot-rules.js';
import { CATALOG, RARITIES } from '../src/catalog.js';
import { LOOT_PROFILES } from '../src/location-profiles.js';
import { rng } from '../src/random.js';

test('all reward sources share deterministic, legal, non-red physical loot with useful material and commodity drops', () => {
  for (const source of ['battle', 'salvage', 'courier']) for (const difficulty of [1, 5, 10]) {
    const a = rng(`${source}:${difficulty}`), b = rng(`${source}:${difficulty}`), categories = new Set();
    for (let i = 0; i < 1000; i++) {
      const options = { source, difficulty, danger: 3, profile: 'research' };
      const type = rollLoot(a, options);
      assert.equal(type, rollLoot(b, options));
      assert.ok(CATALOG[type]); assert.equal(!!CATALOG[type].untradeable, false);
      assert.notEqual(CATALOG[type].rarity, 'red'); categories.add(CATALOG[type].category);
    }
    assert.ok(categories.has('commodity')); assert.ok(categories.has('material')); assert.ok(categories.has('weapon') || categories.has('energy'));
  }
});

test('location profiles produce a measurable preference while retaining off-profile discoveries', () => {
  for (const profile of Object.keys(LOOT_PROFILES)) {
    const random = rng(`profile:${profile}`); let preferred = 0, other = 0;
    for (let i = 0; i < 4000; i++) {
      if (matchesLootProfile(rollLoot(random, { source: 'battle', difficulty: 5, profile }), profile)) preferred++;
      else other++;
    }
    assert.ok(preferred > 2500, `${profile}: ${preferred}`);
    assert.ok(other > 200, `${profile} still has generic loot`);
  }
});

test('difficulty increases equipment quality across all sources without adding event-only red items', () => {
  for (const source of ['battle', 'salvage', 'courier']) {
    let previous = -1;
    for (let difficulty = 1; difficulty <= 10; difficulty++) {
      const rates = lootRarityRates({ source, difficulty, danger: 1 });
      assert.ok(Math.abs(Object.values(rates).reduce((a, b) => a + b, 0) - 1) < 1e-9);
      const expected = Object.entries(rates).reduce((sum, [rarity, chance]) => sum + RARITIES[rarity].order * chance, 0);
      assert.ok(expected > previous); previous = expected; assert.equal(rates.red, undefined);
    }
  }
});
