/** Physical item construction shared by ownership, commerce and workshop output. */
import { normalizeItemInstance } from './equipment.js';
import { CATALOG } from './catalog.js';

/** Build a new physical record; source contributes customization, never identity or placement. */
export function makeItemInstance(type, {
  id, source = {}, x = null, y = null, cargoX = null, cargoY = null, rotation = 0,
} = {}) {
  const item = {
    ...(source.untradeable !== undefined ? { untradeable: source.untradeable } : {}),
    ...(source.protected !== undefined ? { protected: source.protected } : {}),
    ...(source.quantity !== undefined ? { quantity: source.quantity } : {}),
    id, type, x, y, cargoX, cargoY, rotation,
    upgradeLevel: source.upgradeLevel,
    statBonuses: source.statBonuses === undefined ? {} : source.statBonuses,
    enhancements: source.enhancements === undefined ? {} : source.enhancements,
    ...(source.affixes!==undefined?{affixes:source.affixes}:{}),
    ...(source.refit!==undefined?{refit:source.refit}:{}),
    mode: source.mode,
  };
  if (!normalizeItemInstance(item)) throw new TypeError(`Invalid item instance: ${type}`);
  return item;
}

/** Commands can reserve their complete ID budget before mutating any world state. */
export function canAllocateItems(state, count = 1) {
  return Number.isSafeInteger(state.nextId) && state.nextId >= 1 &&
    Number.isSafeInteger(count) && count >= 0 && Number.isSafeInteger(state.nextId + count);
}

/** Allocate only after construction succeeds, so invalid requests cannot consume IDs. */
export function createOwnedItem(state, type, x = null, y = null, rotation = 0, source = {}) {
  if (CATALOG[type]?.hullPart) throw new TypeError('Fleet parts cannot be stored in player cargo.');
  if (!canAllocateItems(state)) {
    throw new RangeError('Item instance ID capacity exhausted.');
  }
  const item = makeItemInstance(type, { id: `i-${state.seed}-${state.nextId}`, source, x, y, rotation });
  state.nextId++;
  return item;
}
