import test from 'node:test';
import assert from 'node:assert/strict';
import { moduleArt } from '../src/art.js';
import { CATALOG, RARITIES } from '../src/catalog.js';
import { renderSlotItem } from '../src/slot-grid.js';
import { renderCatalogRows } from '../src/ui/views/catalog.js';
import { renderBattleBay } from '../src/battle-bay.js';
import { createGame } from '../src/game.js';

const equipment = Object.entries(CATALOG).filter(([, def]) => def.category !== 'commodity');

test('equipment and materials have self-contained art matching their unrotated footprint', () => {
  for (const [type, { family, shape, color }] of equipment) {
    const svg = moduleArt(type);
    assert.doesNotMatch(svg, /undefined|NaN|<image|<text|\bid=|url\(/, type);
    assert.ok(svg.includes(`data-equipment="${family}"`), type);
    assert.ok(svg.includes(`data-cells="${shape.length}"`), type);
    assert.ok(svg.includes(color), type);
    const [, width, height] = /viewBox="0 0 (\d+) (\d+)"/.exec(svg);
    const cols = Math.max(...shape.map(([x]) => x)) + 1;
    const rows = Math.max(...shape.map(([, y]) => y)) + 1;
    assert.equal(width / height, cols / rows, type);
  }
});

test('each equipment and material family has a distinct drawing before tinting', () => {
  const drawings = new Map();
  for (const [type, { family }] of equipment) {
    const svg = moduleArt(type);
    const drawing = svg.slice(svg.indexOf('>') + 1).replace(/#[a-f0-9]{6}/gi, '#');
    assert.match(drawing, /<path d=/);
    if (drawings.has(family)) assert.equal(drawing, drawings.get(family), type);
    else {
      assert.ok(![...drawings.values()].includes(drawing), type);
      drawings.set(family, drawing);
    }
  }
  assert.doesNotMatch(moduleArt('"><script>'), /<script>/);
  assert.match(moduleArt('constructor'), /data-equipment="unknown"/);
});

test('rotated tiles, battle bay and catalog share the drawing and preserve tier backgrounds', () => {
  const state = createGame(31);
  const battle = renderBattleBay(state);
  const installed = state.items.filter(item => Number.isInteger(item.x));
  assert.ok(installed.length > 0);
  for (const item of installed) assert.ok(battle.includes(moduleArt(item.type)), item.type);
  const examples = ['refit_core', 'ai_advanced', 'siegebeam', 'reactor', 'drone', 'beam_green',
    'drone_autonomy_green', 'drone_autonomy_blue', 'drone_autonomy_purple'];
  const catalog = renderCatalogRows({ items: examples.map(type => [type, CATALOG[type]]) });
  for (const type of examples) {
    const tiles = [0, 1, 2, 3].map(rotation => {
      const tile = renderSlotItem({item: { type, rotation }, x: 0, y: 0});
      assert.ok(tile.includes(`rotate(${rotation*90}deg)`), type);
      return tile;
    });
    for (const html of [...tiles, catalog]) {
      assert.ok(html.includes(moduleArt(type)), type);
      assert.ok(html.includes(`--rarity-bg:${RARITIES[CATALOG[type].rarity].bg}`), type);
    }
  }
});
