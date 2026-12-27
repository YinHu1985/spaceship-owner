import test from 'node:test';
import assert from 'node:assert/strict';
import { moduleArt } from '../src/art.js';
import { CATALOG, COMMODITY_TYPES, RARITIES } from '../src/catalog.js';
import { renderCatalogRows } from '../src/ui/views/catalog.js';
import { renderCargoGrid, renderLootChoices } from '../src/cargo-ui.js';
import { makeItemInstance } from '../src/item-instances.js';

test('every commodity has a distinct drawing independently of color, size and industry labels', () => {
  const shapes = new Set();
  for (const type of COMMODITY_TYPES) {
    const art = moduleArt(type);
    assert.doesNotMatch(art, /undefined|NaN|<text|\bid=|url\(|href="(?!\.\/src\/assets\/industrial-parts\.webp")/, type);
    assert.match(art, /<image href="\.\/src\/assets\/industrial-parts\.webp"/, type);
    // Last tile is the actual product, without any retaining jaws.
    const drawing = [...art.matchAll(/class="part-sprite" viewBox="([^"]+)"/g)].at(-1)[1];
    assert.ok(!shapes.has(drawing), type);
    shapes.add(drawing);
  }
});

test('transport jaws stay on straight, multi-cell cargo and are hidden on square price badges', () => {
  for (const type of COMMODITY_TYPES) {
    const { shape } = CATALOG[type];
    const straight = shape.length > 1 && (shape.every(([x]) => !x) || shape.every(([,y]) => !y));
    assert.equal(moduleArt(type).includes('class="cargo-cradle" display="none"'), straight, type);
  }
});

test('cargo, trade, loot and catalog reuse the same pictogram and preserve rarity backgrounds', () => {
  const catalog = renderCatalogRows({ items:COMMODITY_TYPES.map(type => [type,CATALOG[type]]) });
  for (const type of COMMODITY_TYPES) {
    const art = moduleArt(type), def = CATALOG[type];
    const item = makeItemInstance(type, { id:type, cargoX:0, cargoY:0 });
    assert.ok(art.includes(`data-commodity="${def.commodityCategory}"`));
    assert.ok(art.includes(`data-cells="${def.shape.length}"`));
    const trade = renderCargoGrid({items:[item], interaction:'trade', prices:{[type]:12345}});
    assert.match(trade, /class="cargo-price"[^>]*>12,345</);
    for (const markup of [catalog, trade, renderCargoGrid({items:[item]}), renderLootChoices([item])]) {
      assert.ok(markup.includes(art), type);
      assert.ok(markup.includes(def.name), type);
      assert.ok(markup.includes(`--rarity-bg:${RARITIES[def.rarity].bg}`), type);
    }
  }
});
