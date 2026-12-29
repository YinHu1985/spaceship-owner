/** One-time conversion of the fixed-tier inventory. No ID is reallocated. */
import { CATALOG, currentModel, legacyModel } from './catalog.js';
import { normalizeItemInstance, rollAffixes } from './equipment.js';
import { rng } from './random.js';
import { canPlace } from './ship-layout.js';
import { getCargoSize, getCargoItems, validCargoLayout, packCargo, packCargoPartial } from './cargo.js';
import { computeStats } from './ship-stats.js';
import { shipBaySize } from './ship-config.js';
import { queueLoot, log } from './state-events.js';

export const EQUIPMENT_VERSION = 2;

// These single-model items used to have a fixed quality without a suffix.
const oldGrades = {
  scanner:'green', repairbot:'blue', prism:'purple',
  ai_basic:'green', ai_tactical:'blue', ai_advanced:'purple',
};

function convertItem(seed, item) {
  const type = typeof item?.type === 'string' && currentModel(item.type);
  if (!type || !Number.isInteger(item.rotation) || item.rotation < 0 || item.rotation > 3) return false;
  const old = legacyModel(item.type) ?? CATALOG[item.type], def = CATALOG[type];
  if (old.cargoOnly || type === 'siegebeam') return normalizeItemInstance(item);
  if (item.affixes === undefined && def.affixPool?.length) {
    const grade = oldGrades[item.type] ?? old.rarity;
    const random = rng(`${seed}:equipment-v2:${item.id}:${item.type}`);
    const rolled = rollAffixes(type, random, {rarity:grade === 'red' ? 'orange' : grade});
    // Former red series keep a full 2.5 points. The unique lance remains red.
    item.affixes = grade === 'red' ? Object.fromEntries(Object.keys(rolled).slice(0, 3)
      .map((key, index) => [key, index === 2 ? .5 : 1])) : rolled;
  }
  if (old.family === 'drone' && def.weapon.attackType !== 'beam' && item.statBonuses?.beam !== undefined) {
    const {beam, ...rest} = item.statBonuses;
    item.statBonuses = {...rest, [def.weapon.attackType]:beam};
  }
  // Spread, ripple and salvo mounts became independent weapons.
  if (old.legacy && def.weapon && item.mode === 'on') item.mode = def.defaultMode;
  item.type = type;
  return normalizeItemInstance(item);
}

function convertShip(state, entry) {
  const {ship, items} = entry, bay = shipBaySize(ship);
  if (!bay || ship.gridWidth !== 8 || ship.gridHeight !== bay.height || !Array.isArray(items)) return false;
  const installed = items.filter(item => item.x !== null || item.y !== null);
  if (installed.length > bay.usable || (entry !== state && items.length !== installed.length)) return false;
  if (!items.every(item => convertItem(state.seed, item))) return false;
  // Keep every module that still fits before looking for nearby alternatives.
  const view = {ship, items:[]}, displaced = [];
  for (const item of installed) {
    if (item.type === 'siegebeam') continue;
    if (!Number.isInteger(item.x) || !Number.isInteger(item.y) || CATALOG[item.type].cargoOnly) return false;
    if (canPlace(view, item, item.x, item.y, item.rotation)) view.items.push(item);
    else displaced.push(item);
  }
  const overflow = new Set();
  for (const item of displaced) {
    const cells = Array.from({length:8 * bay.height}, (_, i) => [i % 8, Math.floor(i / 8)]);
    const distance = ([x, y]) => Math.abs(x - item.x) + Math.abs(y - item.y);
    const spot = cells.sort((a, b) => distance(a) - distance(b)).find(([x, y]) => {
      for (let turn = 0; turn < 4; turn++) {
        const rotation = (item.rotation + turn) % 4;
        if (canPlace(view, item, x, y, rotation)) {
          Object.assign(item, {x, y, rotation});
          view.items.push(item);
          return true;
        }
      }
      return false;
    });
    if (!spot) { overflow.add(item); queueLoot(state, item); }
  }
  entry.items = items.filter(item => !overflow.has(item));
  if (entry !== state && Number.isFinite(entry.hull)) entry.hull = Math.min(entry.hull, computeStats(entry).maxHull);
  return true;
}

function resizeHold(state) {
  const size = getCargoSize(state), cargo = getCargoItems(state);
  if (validCargoLayout(cargo, size)) return true;
  if (cargo.length > size.width * size.height) return false;
  // Preserve contracts even in a full hold. Changed equipment may have grown.
  const fixed = cargo.filter(item => CATALOG[item.type].cargoOnly);
  if (!validCargoLayout(fixed, size)) return false;
  const modules = cargo.filter(item => !CATALOG[item.type].cargoOnly)
    .sort((a, b) => CATALOG[b.type].shape.length - CATALOG[a.type].shape.length);
  const exact = packCargo(modules, size, fixed) || packCargo(cargo, size);
  const {placements, rejected} = exact ? {placements:exact, rejected:[]} : packCargoPartial(modules, size, fixed);
  const byId = new Map(placements.map(p => [p.id, p]));
  for (const item of cargo) if (byId.has(item.id)) Object.assign(item, byId.get(item.id));
  state.items = state.items.filter(item => !rejected.includes(item));
  for (const item of rejected) queueLoot(state, item);
  return true;
}

export function migrateEquipment(state, legacyCargo) {
  if (state.equipmentVersion === EQUIPMENT_VERSION) return true;
  if (state.equipmentVersion !== undefined || !Array.isArray(state.fleet?.ships)) return false;
  const before = state.pendingLoot.length;
  if (!state.pendingLoot.every(item => convertItem(state.seed, item))) return false;
  for (const entry of [state, ...state.fleet.ships]) if (!convertShip(state, entry)) return false;
  if (!legacyCargo && !resizeHold(state)) return false;
  if (state.pendingLoot.length > 5000) return false;
  for (const [key, stock] of Object.entries(state.shops || {})) {
    if (!Array.isArray(stock) || stock.length > 5000 || !stock.every(item => convertItem(state.seed, item))) delete state.shops[key];
  }
  const count = state.pendingLoot.length - before;
  if (count && Array.isArray(state.log)) log(state, `装备外形有变，${count} 件放不下的装备已移入暂存区。`);
  state.equipmentVersion = EQUIPMENT_VERSION;
  return true;
}
