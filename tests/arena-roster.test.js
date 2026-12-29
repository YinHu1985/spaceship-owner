import test from 'node:test';
import assert from 'node:assert/strict';
import { ARENA_OPPONENTS, createArenaRival } from '../src/arena-roster.js';
import { createGame } from '../src/domain.js';
import { enemyHullDimensions } from '../src/ship-config.js';
import { SHIP_COLORS } from '../src/ship-identity.js';
import { canPlace } from '../src/ship-layout.js';
import { resolveItem } from '../src/equipment.js';
import { computeStats } from '../src/ship-stats.js';

test('arena opponents have legal bays, independent equipment and sustained automatic fire', () => {
  const ids = new Set();
  for (const { id, name, level } of ARENA_OPPONENTS) {
    const rival = createArenaRival(id);
    const { ship, items } = rival;
    const { main } = enemyHullDimensions(ship.hullType,ship.upgrades.grid);
    assert.equal(ship.name, name);
    assert.ok(Object.hasOwn(SHIP_COLORS, ship.color));
    assert.deepEqual([ship.gridWidth, ship.gridHeight], [main.width, main.height]);
    for (const item of items) {
      assert.ok(!ids.has(item.id), item.id);
      assert.equal(item.untradeable,true);
      const def=resolveItem(item);
      assert.equal(def.rarity,['white','green','blue','blue','purple','orange'][level-1]);
      assert.equal(Object.keys(def.affixes).length,[0,2,3,3,3,3][level-1]);
      assert.ok(!def.legacy&&def.affixScore<=2.5);
      ids.add(item.id);
      assert.ok(canPlace(rival, item, item.x, item.y), `${name} / ${item.type}`);
    }
    const stats = computeStats(rival);
    assert.equal(rival.hull, stats.maxHull);
    assert.ok(stats.weaponCount > 0);
    assert.equal(stats.autoWeaponCount, stats.installedWeaponCount);
    assert.ok(stats.energy >= stats.maxShotCost && stats.regen > 0);
    assert.ok(stats.energy + stats.regen * 20 >= stats.totalEnergyPerSecond * 20, name);
    const fresh = createArenaRival(id);
    assert.deepEqual(rival, fresh);
    ship.upgrades.hull++;
    items[0].mode = 'off';
    assert.deepEqual(fresh, createArenaRival(id));
    assert.notDeepEqual(rival, fresh);
  }
  for (const id of [null, undefined, '', '__proto__', 'unknown']) assert.equal(createArenaRival(id), null);
});

test('arena progression starts below the starter ship and scales rewards, firepower and durability', () => {
  const starter = createGame(42), base = computeStats(starter);
  const first = computeStats(createArenaRival(ARENA_OPPONENTS[0].id));
  assert.ok(first.autoDps < base.autoDps);
  assert.ok(first.maxHull + first.shield < base.maxHull + base.shield);
  assert.ok(ARENA_OPPONENTS[0].fee < starter.credits);
  let level = 0, net = 0, dps = 0, health = 0;
  for (const opponent of ARENA_OPPONENTS) {
    const stats = computeStats(createArenaRival(opponent.id));
    assert.ok(Number.isSafeInteger(opponent.fee) && opponent.fee > 0);
    assert.ok(Number.isSafeInteger(opponent.prize) && opponent.prize - opponent.fee > net);
    assert.ok(opponent.level > level && stats.autoDps > dps && stats.maxHull + stats.shield > health);
    level = opponent.level;
    net = opponent.prize - opponent.fee;
    dps = stats.autoDps;
    health = stats.maxHull + stats.shield;
  }
});

test('each specialist actually fires the advertised patterns via its mounted modules', () => {
  const weapons = id => computeStats(createArenaRival(id)).weapons;
  assert.ok(weapons('bulwark').every(w => w.projectilePattern === 'spread'));
  assert.equal(weapons('pincer').filter(w => w.attackType === 'missile').reduce((n,w) => n + (w.projectileCount||1), 0), 6);
  assert.equal(weapons('hive').filter(w => w.family === 'drone').length, 3);
  assert.ok(weapons('prism').some(w => w.projectilePattern === 'ripple'));
  assert.ok(weapons('prism').some(w => w.attackType === 'beam' && !w.projectilePattern));
  assert.deepEqual(new Set(weapons('sovereign').map(w => w.attackType)), new Set(['beam','kinetic','missile']));
});


test('arena shields and armor cover the opposing damage type only when their source is available',()=>{
  const pincer=computeStats(createArenaRival('pincer'));
  const bulwark=computeStats(createArenaRival('bulwark'));
  assert.ok(pincer.shieldKineticReduction>pincer.shieldReduction);
  assert.ok(bulwark.armorBeamReduction>0&&bulwark.shield===0);
});
