/** Shared, seeded loot selection for exploration, battle settlement and couriers. */
import { CATALOG } from './catalog.js';
import { rollAffixes } from './equipment.js';
import { isRefitCore } from './refit-data.js';
import { commodityCategory, LOOT_PROFILES } from './location-profiles.js';

// Direct rewards include courier claims and event payouts. Cores come from dismantling only.
export const isLootType = type => typeof type === 'string' && !isRefitCore(type) && Object.hasOwn(CATALOG, type) &&
  !CATALOG[type].legacy && !CATALOG[type].hullPart && !CATALOG[type].untradeable && CATALOG[type].rarity !== 'red';
export const equipmentPool = Object.keys(CATALOG).filter(type => isLootType(type) && !CATALOG[type].cargoOnly);
const commodities = Object.keys(CATALOG).filter(type => CATALOG[type].category === 'commodity');
const materials = Object.keys(CATALOG).filter(type => isLootType(type) && CATALOG[type].category === 'material');
const profileFamilies = {
  mining: ['armor', 'battery', 'thruster', 'booster', 'repairbot'],
  industrial: ['armor', 'thruster', 'booster', 'repairbot', 'pointdefense'],
  military: ['beam', 'cannon', 'railgun', 'missile', 'drone', 'emp', 'pointdefense'],
  research: ['battery', 'capacitor', 'reactor', 'shield', 'scanner', 'ai_basic', 'ai_tactical', 'ai_advanced', 'prism'],
};
const profileMaterials = {
  mining: ['refit_weave'], industrial: ['refit_actuator', 'refit_conductor', 'refit_weave'],
  military: ['refit_actuator', 'refit_weave'], research: ['refit_optics', 'refit_conductor'],
};
const profileCommodities = { mining: ['mineral'], industrial: ['industrial'], military: ['industrial', 'computing'], research: ['computing', 'energy'] };
const mix = (a, b, t) => a.map((value, index) => value + (b[index] - value) * t);
const level = value => Math.max(1, Math.min(10, Number(value) || 1));
export function chooseWeighted(random, entries) {
  let roll = random() * entries.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [value, weight] of entries) { roll -= weight; if (roll < 0) return value; }
  return entries.at(-1)[0];
}

export function matchesLootProfile(type, profile) {
  const item = CATALOG[type];
  if (!item || !Object.hasOwn(LOOT_PROFILES, profile)) return false;
  if (item.category === 'commodity') return profileCommodities[profile].includes(commodityCategory(type));
  if (item.category === 'material') return profileMaterials[profile].includes(type);
  if (item.weaponModifier || item.category === 'weapon') return profile === 'military';
  return profileFamilies[profile].includes(item.family);
}

/** Rarity and location preference are separate axes; red items remain event-only. */
export function lootRarityRates({ source = 'battle', difficulty = 1, danger = 1 } = {}) {
  const t = (level(difficulty) - 1) / 9;
  const low = source === 'salvage' ? [.70, .27, .03, 0, 0]
    : source === 'courier' ? [0, .745, .225, .025, .005]
    : danger >= 3 ? [.26, .445, .215, .07, .01] : [.55, .36, .08, .01, 0];
  const high = source === 'salvage' ? [.18, .43, .29, .09, .01]
    : source === 'courier' ? [0, .255, .455, .25, .04] : [.08, .31, .40, .17, .04];
  const rates = mix(low, high, t);
  return Object.fromEntries(['white', 'green', 'blue', 'purple', 'orange'].map((rarity, index) => [rarity, rates[index]]));
}

/** The chosen model travels through battle as a type ID. Only the reward
 * allocator rolls a physical item, so enemy loadouts cannot supply bonuses. */
export function rollLootAffixes(type, random, options) {
  if (!isLootType(type) || CATALOG[type].cargoOnly) return {};
  const rarity = chooseWeighted(random, Object.entries(lootRarityRates(options)));
  return rollAffixes(type, random, { rarity });
}

/** Inject the caller's dedicated loot stream; this never advances combat AI RNG. */
export function rollLoot(random, { source = 'battle', difficulty = 1, profile = null, equipmentOnly = false } = {}) {
  const kind = equipmentOnly ? 'equipment' : chooseWeighted(random, source === 'salvage' ? [['equipment', .55], ['material', .35], ['commodity', .10]]
    : source === 'courier' ? [['equipment', .65], ['material', .05], ['commodity', .30]]
    : [['equipment', .75], ['material', .18], ['commodity', .07]]);
  let pool = equipmentPool;
  if (kind !== 'equipment') {
    const t = (level(difficulty) - 1) / 9;
    // Keep each material tier's relative weight and the same number of RNG draws.
    const rates = kind === 'commodity' ? { blue: .50 - t * .40, purple: .50 + t * .15, orange: t * .25 }
      : { white: .65 - t * .35, green: .30 };
    const rarity = chooseWeighted(random, Object.entries(rates));
    pool = (kind === 'commodity' ? commodities : materials).filter(type => CATALOG[type].rarity === rarity);
  }
  const preferred = pool.filter(type => matchesLootProfile(type, profile));
  const candidates = random() < .7 && preferred.length ? preferred : pool;
  return candidates[Math.min(candidates.length - 1, Math.floor(random() * candidates.length))];
}
