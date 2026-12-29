import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { moduleArt } from '../src/art.js';
import { plates, columns, rows, tile } from '../src/ui/views/industrial-metal.js';
import { CATALOG, RARITIES } from '../src/catalog.js';
import { renderSlotItem } from '../src/slot-grid.js';
import { renderCatalogRows } from '../src/ui/views/catalog.js';
import { renderBattleBay } from '../src/battle-bay.js';
import { createGame } from '../src/game.js';

const equipment = Object.entries(CATALOG).filter(([, def]) => def.category !== 'commodity'&&!def.hullPart);

test('the local miniature atlas has transparent tiles for every model', () => {
  const webp = readFileSync(new URL('../src/assets/industrial-parts.webp', import.meta.url));
  assert.equal(webp.toString('ascii', 8, 16), 'WEBPVP8X');
  assert.ok(webp[20] & 16, 'alpha channel required for irregular items');
  assert.equal(webp.readUIntLE(24, 3) + 1, tile * columns);
  assert.equal(webp.readUIntLE(27, 3) + 1, tile * rows);
  assert.equal(plates.length, new Set(plates).size);
  for (const [type,def] of Object.entries(CATALOG)) if(!def.hullPart)assert.ok(plates.includes(type), type);
});

test('all eight fleet parts show the matching hull miniature at the merchant',()=>{
  const offers=Object.entries(CATALOG).filter(([,def])=>def.hullPart);
  assert.equal(offers.length,8);
  for(const [type,def] of offers){
    const path='./src/assets/fleet/'+def.hullPart+'-teal.png';
    assert.ok(moduleArt(type).includes('href="'+path+'"'));
    assert.ok(readFileSync(new URL('../'+path, import.meta.url)).length>0);
  }
});

test('equipment and materials use local art matching their unrotated footprint', () => {
  for (const [type, { family, shape, color }] of equipment) {
    const svg = moduleArt(type);
    assert.doesNotMatch(svg, /undefined|NaN|<text|\bid=|url\(|href="(?!\.\/src\/assets\/)/, type);
    assert.match(svg, /<image href="\.\/src\/assets\/industrial-parts\.webp"/, type);
    assert.ok(svg.includes(`data-equipment="${family}"`), type);
    assert.ok(svg.includes(`data-cells="${shape.length}"`), type);
    assert.ok(svg.includes(color), type);
    const [, width, height] = /viewBox="0 0 (\d+) (\d+)"/.exec(svg);
    const cols = Math.max(...shape.map(([x]) => x)) + 1;
    const rows = Math.max(...shape.map(([, y]) => y)) + 1;
    assert.equal(width / height, cols / rows, type);
    const crop = /class="part-sprite" viewBox="(\d+) (\d+) (\d+) (\d+)"/.exec(svg);
    const [, x, y, w, h] = crop.map(Number);
    assert.equal(w / h, cols / rows, type);
    assert.ok(x + w <= tile * columns && y + h <= tile * Math.ceil(plates.length / columns), type);
  }
});

test('each equipment model has an individual sprite irrespective of quality', () => {
  const drawings = new Map();
  for (const [type, { family }] of equipment) {
    const svg = moduleArt(type);
    const drawing = svg.slice(svg.indexOf('>') + 1).replace(/#[a-f0-9]{6}/gi, '#');
    const variant = type;
    if (drawings.has(variant)) assert.equal(drawing, drawings.get(variant), type);
    else {
      assert.ok(![...drawings.values()].includes(drawing), type);
      drawings.set(variant, drawing);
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
  const examples = ['refit_core', 'ai_advanced', 'siegebeam', 'reactor', 'drone', 'beam_uv','beam_red','drone_autonomy','wave_fan',
    'missile', 'swarm', 'missile_side', 'cluster'];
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
