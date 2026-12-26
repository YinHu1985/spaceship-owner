import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG, RARITIES, familyVariant } from '../src/catalog.js';
import { getBaseWeaponProfile } from '../src/weapon-profiles.js';
import { resolveItem, normalizeItemInstance, isItemModeAllowed } from '../src/equipment.js';
import { createOwnedItem } from '../src/item-instances.js';
import { getRefitInfo, enhanceItem } from '../src/refit.js';
import { getShop, transact } from '../src/commerce.js';
import { getCommercialNpcs, getNpcRecord, npcStockKey } from '../src/npcs.js';
import { createGame, moveTo, completeBattle, autoArrangeCargo, collectLoot, validateState } from '../src/domain.js';
import { moduleArt } from '../src/art.js';
import { renderCargoGrid } from '../src/cargo-ui.js';

const variants = [
  { rarity: 'green', count: 3, damage: .45, energy: 1.2, price: 500 },
  { rarity: 'blue', count: 4, damage: .38, energy: 1.3, price: 1000 },
  { rarity: 'purple', count: 5, damage: .33, energy: 1.4, price: 5000 },
];
const modifierFamilies = ['missile_salvo', 'beam_ripple', 'kinetic_spread', 'missile_side',
  'beam_charge', 'missile_cluster', 'swing_mount', 'linked_fire', 'drone_autonomy'];

test('missile and wing drone profiles use separate damage types and energy costs at every tier', () => {
  const missileDamage = [60, 77, 99, 129, 168, 219], droneDamage = [15, 19, 25, 32, 42, 55];
  for (const [index, rarity] of Object.keys(RARITIES).entries()) {
    const missile = resolveItem(familyVariant('missile', rarity)), drone = resolveItem(familyVariant('drone', rarity));
    assert.equal(missile.stats.missile, missileDamage[index]);
    assert.equal(missile.weapon.interval, 1.2);
    assert.equal(missile.weapon.energyCost, [4, 5.12, 6.6, 8.6, 11.2, 14.6][index]);
    assert.equal(drone.category, 'drone');
    assert.equal(drone.weapon.attackType, 'beam');
    assert.equal(drone.stats.beam, droneDamage[index]);
    assert.equal(drone.weapon.interval, .3);
    assert.equal(drone.weapon.energyCost, [.9, 1.152, 1.485, 1.935, 2.52, 3.285][index]);
  }
});

test('salvo controllers have three tradeable, non-refittable tiers with independently switchable instances', () => {
  assert.equal(Object.values(CATALOG).filter(def => def.family === 'missile_salvo').length, 3);
  for (const { rarity, count, damage, energy, price } of variants) {
    const type = familyVariant('missile_salvo', rarity), definition = CATALOG[type], state = createGame(42);
    assert.equal(type, `missile_salvo_${rarity}`);
    assert.equal(definition.category, 'utility'); assert.equal(definition.price, price);
    assert.deepEqual(definition.shape, [[0, 0], [0, 1]]);
    assert.deepEqual(definition.stats, {});
    assert.deepEqual(definition.weaponModifier, { kind: 'missile_salvo', projectileCount: count, damageMultiplier: damage, intervalMultiplier: 1.15, energyMultiplier: energy });
    assert.equal(getBaseWeaponProfile(definition), null, 'a controller is not another firing weapon');
    assert.match(definition.description, /边相邻/); assert.match(definition.description, /不作用于无人机/);
    assert.match(definition.description, /最高稀有度生效，不叠加/); assert.match(definition.description, /独立结算减伤/);
    const item = createOwnedItem(state, type), sibling = createOwnedItem(state, type);
    state.items = [item, sibling]; assert.equal(autoArrangeCargo(state).ok, true);
    assert.equal(item.mode, 'on'); item.mode = 'off'; assert.equal(sibling.mode, 'on');
    assert.equal(isItemModeAllowed(type, 'off'), true); assert.equal(isItemModeAllowed(type, 'manual'), false);
    assert.equal(getRefitInfo(state, item.id).eligible, false);
    const before = JSON.stringify(state);
    assert.equal(enhanceItem(state, item.id, 'power').ok, false);
    assert.equal(JSON.stringify(state), before);
    assert.equal(normalizeItemInstance({ ...item, enhancements: { power: 1 } }), false);
    assert.equal(validateState(JSON.parse(JSON.stringify(state))), true);
  }
  for (const rarity of ['white', 'orange', 'red']) assert.equal(familyVariant('missile_salvo', rarity), null);
});

test('ripple, spread, side-launch and drone controllers declare independent modifiers without refit tracks', () => {
  const definitions = {
    beam_ripple: variants.map((_, i) => ({ kind: 'beam_ripple', rippleMaxWidth: [160, 220, 280][i], rippleMaxTargets: [3, 4, 5][i], rippleGrowthDistance: 360, intervalMultiplier: 1.3, energyMultiplier: 1.2 })),
    kinetic_spread: variants.map((_, i) => ({ kind: 'kinetic_spread', projectileCount: [3, 5, 7][i], damageMultiplier: [.6, .42, .34][i], spreadAngle: [36, 54, 72][i] * Math.PI / 180, intervalMultiplier: 1.35, energyMultiplier: [1.35, 1.5, 1.65][i] })),
    missile_side: variants.map((_, i) => ({ kind: 'missile_side', additionalProjectiles: i, intervalMultiplier: [1.05, 1.15, 1.25][i], energyMultiplier: [1.05, 1.7, 2.4][i] })),
    drone_autonomy: variants.map((_, i) => ({ kind: 'drone_autonomy', energyMultiplier: [1.8, 1.6, 1.4][i] })),
  };
  for (const [family, modifiers] of Object.entries(definitions)) {
    assert.equal(Object.values(CATALOG).filter(def => def.family === family).length, 3);
    for (const [index, { rarity, price }] of variants.entries()) {
      const type = familyVariant(family, rarity), definition = CATALOG[type], state = createGame(42);
      const item = createOwnedItem(state, type); state.items = [item]; assert.equal(autoArrangeCargo(state).ok, true);
      assert.deepEqual(definition.weaponModifier, modifiers[index]);
      assert.equal(definition.price, price); assert.equal(definition.category, 'utility');
      assert.deepEqual(definition.stats, {}); assert.deepEqual(definition.shape, [[0, 0], [0, 1]]);
      assert.equal(item.mode, 'on'); assert.equal(isItemModeAllowed(type, 'off'), true);
      assert.equal(getRefitInfo(state, item.id).eligible, false);
      assert.equal(normalizeItemInstance({ ...item, enhancements: { power: 1 } }), false);
      assert.equal(validateState(JSON.parse(JSON.stringify(state))), true);
      assert.match(definition.description, /边相邻/); assert.match(definition.description, /最高稀有度生效，不叠加/);
    }
    for (const rarity of ['white', 'orange', 'red']) assert.equal(familyVariant(family, rarity), null);
  }
  assert.match(CATALOG.beam_ripple_green.description, /不作用于轴向粒子炮或电磁脉冲/);
  assert.match(CATALOG.missile_side_green.description, /额外弹数相加/);
  assert.match(CATALOG.missile_side_green.description, /冷却倍率相乘/);
  assert.match(CATALOG.missile_side_green.description, /耗能的额外倍率相加/);
});

test('every normal shop offers the starter controller and a level-appropriate missile launcher', () => {
  for (const [level, missileType] of [[1, 'missile'], [5, 'missile_green'], [9, 'missile_blue']]) {
    const state = createGame(17), npc = getCommercialNpcs(state).find(person => person.kind === 'standard');
    getNpcRecord(state, npc.id).level = level; delete state.shops[npcStockKey(npc)];
    const stock = getShop(state, npc.id), controller = stock.find(item => item.type === 'missile_salvo_green');
    assert.ok(controller); assert.ok(stock.some(item => item.type === missileType));
    for (const family of modifierFamilies) assert.ok(stock.some(item => item.type === `${family}_green`));
    assert.ok(stock.filter(item => !CATALOG[item.type].cargoOnly).every(item => RARITIES[CATALOG[item.type].rarity].order <= 2));
    const result = transact(state, { npcId: npc.id, buyIds: [controller.id] });
    assert.equal(result.ok, true); assert.equal(result.buyTotal, 500); assert.equal(result.bought[0].mode, 'on');
    assert.equal(validateState(state), true);
  }
});

test('normal and adventurer random inventories expose blue and purple versions of every attachment family', () => {
  const blue = new Set(), purple = new Set();
  for (let seed = 0; seed < 400 && (blue.size < modifierFamilies.length || purple.size < modifierFamilies.length); seed++) {
    const state = createGame(seed), npcs = getCommercialNpcs(state), shopkeeper = npcs.find(npc => npc.kind === 'standard');
    getNpcRecord(state, shopkeeper.id).level = 9; delete state.shops[npcStockKey(shopkeeper)];
    for (const item of getShop(state, shopkeeper.id)) {
      const def = CATALOG[item.type]; if (def.weaponModifier && def.rarity === 'blue') blue.add(def.family);
    }
    for (const npc of npcs.filter(npc => npc.kind === 'traveler')) for (const item of getShop(state, npc.id)) {
      const def = CATALOG[item.type]; if (def.weaponModifier && def.rarity === 'purple') purple.add(def.family);
    }
  }
  assert.deepEqual([...blue].sort(), [...modifierFamilies].sort());
  assert.deepEqual([...purple].sort(), [...modifierFamilies].sort());
});

test('existing deterministic battle rewards include every attachment tier and preserve physical loot', () => {
  // All two-cell attachments fit alongside the initial cargo.
  const state = createGame(42);
  const initial=state.items.filter(i=>i.x===null).map(i=>i.id);
  assert.equal(moveTo(state, 'n2').ok, true);
  const encounter = { ...state.encounter, danger: 3 }, found = new Set();
  for (let seed = 0; seed < 4000 && found.size < modifierFamilies.length * variants.length; seed++) {
    state.encounter = { ...encounter, seed };
    const result = completeBattle(state, { victory: true, hull: 80, kills: 20, bosses: 1 });
    const controller = result.loot.find(item => CATALOG[item.type].weaponModifier && !found.has(item.type));
    if (controller) {
      assert.equal(state.pendingLoot.includes(controller), true);
      assert.equal(collectLoot(state, controller.id).ok, true);
      assert.equal(state.items.includes(controller), true); found.add(controller.type);
    }
    state.pendingLoot = [];
  }
  assert.deepEqual([...found].sort(), modifierFamilies.flatMap(family => variants.map(({ rarity }) => `${family}_${rarity}`)).sort());
  assert.ok(initial.every(id=>state.items.some(i=>i.id===id&&i.x===null)));
  assert.equal(validateState(JSON.parse(JSON.stringify(state))), true);
});

test('all attachment silhouettes are distinct and render in cargo at every rarity', () => {
  const silhouettes = new Set();
  for (const family of modifierFamilies) for (const { rarity } of variants) {
    const type = `${family}_${rarity}`, state = createGame(0), item = createOwnedItem(state, type);
    item.cargoX = 7; item.cargoY = 6;
    const art = moduleArt(type), html = renderCargoGrid({ id: 'controller-cargo', items: [item] });
    assert.match(html,/data-cols="8" data-rows="8"/);
    assert.ok(html.includes('grid-column:8/span 1;grid-row:7/span 2;'));
    assert.ok(art.includes('viewBox="0 0 60 120"'));
    assert.ok(art.includes(CATALOG[type].color));
    assert.ok(html.includes('viewBox="0 0 60 120"'));
    assert.ok(html.includes(CATALOG[type].name));
    if (rarity === 'green') silhouettes.add(art.replace(/mod-\d+/g, 'mod-ID'));
  }
  assert.equal(silhouettes.size, modifierFamilies.length);
});
