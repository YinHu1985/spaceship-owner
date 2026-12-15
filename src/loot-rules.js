/** Shared, seeded loot selection for exploration, battle settlement and couriers. */
import { CATALOG } from './catalog.js';
import { commodityCategory, LOOT_PROFILES } from './location-profiles.js';

const equipment = Object.keys(CATALOG).filter(type => !CATALOG[type].cargoOnly && !CATALOG[type].untradeable && CATALOG[type].rarity !== 'red');
const commodities = Object.keys(CATALOG).filter(type => CATALOG[type].category === 'commodity');
const materials = Object.keys(CATALOG).filter(type => CATALOG[type].category === 'material');
const profileFamilies = {
  mining: ['armor', 'battery', 'thruster', 'booster', 'repairbot'],
  industrial: ['armor', 'thruster', 'booster', 'repairbot', 'pointdefense'],
  military: ['beam', 'cannon', 'railgun', 'missile', 'drone', 'emp', 'pointdefense', 'beam_ripple', 'kinetic_spread', 'missile_side', 'missile_salvo'],
  research: ['battery', 'capacitor', 'reactor', 'shield', 'scanner', 'ai_basic', 'ai_tactical', 'ai_advanced', 'prism'],
};
const profileMaterials = {
  mining: ['refit_weave', 'refit_core'], industrial: ['refit_actuator', 'refit_conductor', 'refit_weave'],
  military: ['refit_actuator', 'refit_weave'], research: ['refit_optics', 'refit_conductor', 'refit_core'],
};
const profileCommodities = { mining: ['mineral'], industrial: ['industrial'], military: ['industrial', 'computing'], research: ['computing', 'energy'] };
const mix = (a, b, t) => a.map((value, index) => value + (b[index] - value) * t);
const level = value => Math.max(1, Math.min(10, Number(value) || 1));
function chooseWeighted(random, entries) {
  let roll = random() * entries.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [value, weight] of entries) { roll -= weight; if (roll < 0) return value; }
  return entries.at(-1)[0];
}

export function matchesLootProfile(type, profile) {
  const item = CATALOG[type];
  if (!item || !Object.hasOwn(LOOT_PROFILES, profile)) return false;
  if (item.category === 'commodity') return profileCommodities[profile].includes(commodityCategory(type));
  if (item.category === 'material') return profileMaterials[profile].includes(type);
  return profileFamilies[profile].includes(item.family);
}

/** Rarity and location preference are separate axes; red items remain event-only. */
export function lootRarityRates({ source = 'battle', difficulty = 1, danger = 1 } = {}) {
  const t = (level(difficulty) - 1) / 9;
  const low = source === 'salvage' ? [.70, .24, .06, 0, 0]
    : source === 'courier' ? [0, .75, .23, .02, 0]
    : danger >= 3 ? [.26, .39, .25, .09, .01] : [.55, .32, .12, .01, 0];
  const high = source === 'salvage' ? [.18, .32, .35, .14, .01]
    : source === 'courier' ? [0, .15, .45, .36, .04] : [.08, .18, .40, .30, .04];
  return Object.fromEntries(['white', 'green', 'blue', 'purple', 'orange'].map((rarity, index) => [rarity, mix(low, high, t)[index]]));
}

/** Inject the caller's dedicated loot stream; this never advances combat AI RNG. */
export function rollLoot(random, { source = 'battle', difficulty = 1, danger = 1, profile = null, equipmentOnly = false } = {}) {
  const kind = equipmentOnly ? 'equipment' : chooseWeighted(random, source === 'salvage' ? [['equipment', .55], ['material', .35], ['commodity', .10]]
    : source === 'courier' ? [['equipment', .65], ['material', .05], ['commodity', .30]]
    : [['equipment', .75], ['material', .18], ['commodity', .07]]);
  const t = (level(difficulty) - 1) / 9;
  const rates = kind === 'commodity' ? { blue: .50 - t * .40, purple: .50 + t * .15, orange: t * .25 }
    : kind === 'material' ? { white: .65 - t * .35, green: .30, blue: .05 + t * .35 }
    : lootRarityRates({ source, difficulty, danger });
  const rarity = chooseWeighted(random, Object.entries(rates));
  const all = kind === 'commodity' ? commodities : kind === 'material' ? materials : equipment;
  const pool = all.filter(type => CATALOG[type].rarity === rarity);
  const preferred = pool.filter(type => matchesLootProfile(type, profile));
  const candidates = random() < .7 && preferred.length ? preferred : pool;
  return candidates[Math.min(candidates.length - 1, Math.floor(random() * candidates.length))];
}
