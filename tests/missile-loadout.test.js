import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG, createGame, computeStats, resolveItem, setItemMode, placeItem, toCargo, canPlace, hullDimensions } from '../src/domain.js';
import { makeItemInstance } from '../src/item-instances.js';
import { previewLoadout } from '../src/loadout-preview.js';
import { effectiveVolleyDamage } from '../src/combat-damage.js';

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < .0003, `${actual} versus ${expected}`);
const item = (id, type, x, y, source = {}) => makeItemInstance(type, { id, x, y, source,
  ...(x === null ? { cargoX: 0, cargoY: 0 } : {}),
});
function game(items) {
  const state = createGame(739);
  state.ship.upgrades.grid=3;
  state.ship.gridHeight=hullDimensions(state.ship.hullType,3).main.height;
  state.items = items;
  state.pendingLoot = [];
  for (const module of items.filter(module => module.x !== null)) {
    assert.equal(canPlace(state, module, module.x, module.y, module.rotation), true, `${module.id} has a valid fixture footprint`);
  }
  return state;
}
const weapon = (stats, id = 'launcher') => stats.weapons.find(entry => entry.id === id);

test('different missile launchers retain their own projectile counts and payloads on a side rail', () => {
  for (const [type,count,damage,draw] of [['missile',1,60,4],['swarm',5,16,5.6],['cluster',6,18,5.4]]) {
    const launcher = item('launcher', type, 2, 2);
    const modifier = item('modifier', 'missile_side', 1, 2);
    const state = game([launcher, modifier]), before = structuredClone(state);
    const definition = resolveItem(launcher), stats = computeStats(state), profile = weapon(stats);
    assert.equal(definition.stats.missile, damage);
    assert.equal(profile.projectileCount||profile.clusterCount||1, count);
    assert.deepEqual(profile.modifierFamilies, ['missile_side']);
    close(profile.damage,damage);
    close(profile.interval,definition.weapon.interval);
    close(profile.energyCost,draw*1.1);
    close(stats[type==='cluster'?'kinetic':'missile'],damage*count);
    close(stats.fireEnergyPerSecond, profile.energyCost / profile.interval);
    assert.equal(stats.weaponCount, 1);
    assert.deepEqual(state, before);
    assert.equal(CATALOG[type].weapon.launchMode,undefined);
    assert.equal(resolveItem(launcher).weapon.launchMode,undefined);
  }
});

test('a disabled, cargo-held, diagonal, or separated side rail never affects a launcher', () => {
  const configurations = [
    { x: 4, y: 2, mode: 'off' },
    { x: null, y: null, mode: 'on' },
    { x: 4, y: 4, mode: 'on' },
    { x: 5, y: 2, mode: 'on' },
  ];
  const launcher = item('launcher', 'missile', 2, 2);
  const baseline = computeStats(game([launcher]));
  for (const configuration of configurations) {
    const modifier = item('modifier', 'missile_side', configuration.x, configuration.y, { mode: configuration.mode });
    const stats = computeStats(game([launcher, modifier]));
    assert.deepEqual(weapon(stats), weapon(baseline), JSON.stringify(configuration));
    close(stats.missile, baseline.missile);
    close(stats.fireEnergyPerSecond, baseline.fireEnergyPerSecond);
  }
});

test('side rails affect only the compatible missile models and never duplicate a drone volley', () => {
  for (const [type, definition] of Object.entries(CATALOG).filter(([,d])=>!d.legacy&&d.weapon?.attackType==='missile')) {
    const launcher=item('launcher',type,2,2);
    const baseline=computeStats(game([launcher]));
    const stats=computeStats(game([launcher,item('modifier','missile_side',1,2)]));
    if(!definition.weapon.compatible.includes('missile_side'))assert.deepEqual(weapon(stats),weapon(baseline));
    else {
      assert.equal(weapon(stats).launchMode,'side',definition.name);
      assert.equal(weapon(stats).projectileCount,weapon(baseline).projectileCount);
      assert.equal(weapon(stats).damage,weapon(baseline).damage);
    }
  }
});

test('duplicate rails select by position and fall back on shutdown, regardless of affix score', () => {
  const state=game([
    item('launcher','missile',2,2),
    item('right','missile_side',4,2,{affixes:{bank:1,sideTurn:1}}),
    item('bottom','missile_side',3,4),
    item('top','missile_side',3,0,{affixes:{bank:.25}}),
    item('left','missile_side',1,2,{affixes:{bank:.5}}),
  ]);
  for(const [id,expected] of [['top',83.25],['left',76.5],['right',63],['bottom',90]]){
    const stats=computeStats(state),profile=weapon(stats);
    assert.deepEqual(stats.synergies.map(s=>s.sourceId),[id]);
    close(profile.sideDistance,expected);
    close(profile.energyCost,4.4);
    close(profile.interval,1.2);
    assert.ok(setItemMode(state,id,'off').ok);
  }
  const profile=weapon(computeStats(state));
  assert.equal(profile.launchMode,undefined);
  assert.equal(profile.damage,60);
  assert.equal(profile.energyCost,4);
});

test('side rail affixes compose with refits, guidance and AI without affecting siblings', () => {
  const launcher=item('launcher','swarm',2,2,{
    affixes:{power:.8,turn:.2},enhancements:{power:2,cooldown:1,efficiency:2},
  });
  const sibling=item('sibling','swarm',null,null);
  const state=game([launcher,sibling,item('modifier','missile_side',1,2,{affixes:{sideTurn:1,sideSaving:.5}}),
    item('scanner','scanner',2,1),item('ai','ai_basic',0,3)]);
  const before=structuredClone(state),base=resolveItem(launcher),stats=computeStats(state),profile=weapon(stats);
  close(profile.damage,base.stats.missile*1.08*1.04);
  close(profile.interval,base.weapon.interval);
  close(profile.turnRate,base.weapon.turnRate*1.2);
  close(profile.energyCost,base.weapon.energyCost*1.07);
  close(stats.missile,profile.damage*5);
  close(stats.fireEnergyPerSecond,profile.energyCost/profile.interval);
  assert.deepEqual(state,before);
  assert.equal(resolveItem(sibling).stats.missile,CATALOG.swarm.stats.missile);
  assert.equal(resolveItem(sibling).weapon.projectileCount,5);
});

test('firepower sums complete active rounds while auto energy sums one cost per round', () => {
  const state = game([
    item('auto', 'swarm', 1, 1), item('auto-modifier', 'missile_side', 4, 1),
    item('manual', 'missile', 4, 4, { mode: 'manual' }), item('manual-modifier', 'missile_side', 6, 4),
    item('off', 'missile', 5, 1, { mode: 'off' }), item('drone', 'drone', 1, 4),
  ]);
  const stats = computeStats(state), automatic = weapon(stats, 'auto'), manual = weapon(stats, 'manual'), drone = weapon(stats, 'drone');
  close(stats.missile, automatic.damage * 5 + manual.damage);
  close(stats.beam, drone.damage);
  close(stats.fireEnergyPerSecond, automatic.energyCost / automatic.interval + drone.energyCost / drone.interval);
  assert.equal(stats.installedWeaponCount, 4);
  assert.equal(stats.weaponCount, 3);
  assert.equal(stats.autoWeaponCount, 2);
  assert.equal(stats.manualWeaponCount, 1);
});

test('combat mode changes preserve the salvo without moving items or turning manual rounds into continuous draw', () => {
  const state = game([item('launcher', 'swarm', 2, 2), item('modifier', 'missile_side', 1, 2)]);
  state.encounter = { danger: 1 };
  const before = state.items.map(({ mode, ...physical }) => structuredClone(physical));
  const initial = computeStats(state);
  assert.equal(setItemMode(state, 'launcher', 'manual').ok, true);
  const manual = computeStats(state);
  close(manual.missile, initial.missile);
  assert.equal(weapon(manual).projectileCount, 5);
  assert.equal(manual.fireEnergyPerSecond, 0);
  assert.equal(setItemMode(state, 'launcher', 'off').ok, true);
  assert.equal(computeStats(state).missile, 0);
  assert.equal(setItemMode(state, 'launcher', 'auto').ok, true);
  assert.equal(setItemMode(state, 'modifier', 'off').ok, true);
  assert.equal(weapon(computeStats(state)).projectileCount, 5);
  assert.equal(weapon(computeStats(state)).launchMode,undefined);
  assert.equal(setItemMode(state, 'modifier', 'on').ok, true);
  assert.deepEqual(computeStats(state), initial);
  assert.deepEqual(state.items.map(({ mode, ...physical }) => physical), before);
});

test('placement and removal previews show side launch costs without modifying the save', () => {
  const modifier = item('modifier', 'missile_side', null, null);
  const state = game([item('launcher', 'missile', 2, 2), modifier]);
  const original = structuredClone(state);
  const separated = previewLoadout(state, modifier.id, { x: 5, y: 2 });
  assert.equal(separated.ok, true);
  assert.equal(weapon(separated.after).launchMode, undefined);
  const placement = previewLoadout(state, modifier.id, { x: 4, y: 2 });
  assert.equal(placement.ok, true);
  assert.equal(weapon(placement.before).launchMode, undefined);
  assert.equal(weapon(placement.after).launchMode, 'side');
  close(placement.after.missile, 60);
  close(placement.after.fireEnergyPerSecond, 4.4 / 1.2);
  assert.deepEqual(state, original);
  assert.equal(placeItem(state, modifier.id, 4, 2).ok, true);
  assert.deepEqual(computeStats(state), placement.after);
  const installed = structuredClone(state), removal = previewLoadout(state, modifier.id, { remove: true });
  assert.equal(removal.ok, true);
  assert.equal(weapon(removal.after).launchMode, undefined);
  close(removal.after.missile, 60);
  assert.deepEqual(state, installed);
  assert.equal(toCargo(state, modifier.id).ok, true);
  assert.deepEqual(computeStats(state), removal.after);
});

test('volley estimates apply fixed reduction to each missile, with omitted counts remaining one impact', () => {
  const target = { hull: 200, shield: 0, antiAirReduction: 5 };
  const salvo = { attackType: 'missile', damage: 10, projectileCount: 3 };
  assert.equal(effectiveVolleyDamage([salvo], target), 15);
  assert.equal(effectiveVolleyDamage([salvo, { attackType: 'missile', damage: 20 }], target), 30);
  assert.equal(effectiveVolleyDamage([{ ...salvo, damage: 4, projectileCount: 5 }], target), 0);
  assert.deepEqual(target, { hull: 200, shield: 0, antiAirReduction: 5 });
});
