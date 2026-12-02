/** Stable production, procurement and recovery identities. No inventory or UI state. */
export const COMMODITY_CATEGORIES = Object.freeze({
  mineral: Object.freeze({ name: '矿物', types: Object.freeze(['ore_titanium']) }),
  industrial: Object.freeze({ name: '工业组件', types: Object.freeze(['superconducting_coil']) }),
  energy: Object.freeze({ name: '能源材料', types: Object.freeze(['helium3', 'antimatter_catalyst']) }),
  computing: Object.freeze({ name: '计算设备', types: Object.freeze(['nav_chip', 'quantum_processor']) }),
});

const station = (name, specialties, demandCategories) => Object.freeze({
  name, specialties: Object.freeze(specialties), demandCategories: Object.freeze(demandCategories),
});
/** Order follows a useful export chain, so neighbouring types trade with each other. */
export const STATION_TYPES = Object.freeze({
  mining: station('采掘站', ['ore_titanium'], ['computing']),
  industrial: station('机电制造站', ['superconducting_coil'], ['mineral']),
  energy: station('能源工程站', ['helium3', 'antimatter_catalyst'], ['industrial']),
  research: station('科研计算站', ['nav_chip', 'quantum_processor'], ['energy']),
});

export const LOOT_PROFILES = Object.freeze({
  mining: Object.freeze({ name: '矿业残骸', summary: '矿物货物 · 结构原料' }),
  industrial: Object.freeze({ name: '工业废墟', summary: '工业组件 · 改造原料 · 装甲与动力' }),
  military: Object.freeze({ name: '军械据点', summary: '武器 · 弹道挂件 · 防空' }),
  research: Object.freeze({ name: '科研遗迹', summary: '计算设备 · 能源 · 护盾与 AI 模块' }),
});

export function commodityCategory(type) {
  return Object.keys(COMMODITY_CATEGORIES).find(category => COMMODITY_CATEGORIES[category].types.includes(type)) || null;
}

export function getStationProfile(node) {
  return node?.type === 'station' && Object.hasOwn(STATION_TYPES, node.stationType) ? STATION_TYPES[node.stationType] : null;
}

export function getLootProfile(node) {
  return Object.hasOwn(LOOT_PROFILES, node?.lootProfile) ? LOOT_PROFILES[node.lootProfile] : null;
}

export function getCommodityMarketRelation(node, type) {
  const profile = getStationProfile(node);
  if (!profile || !commodityCategory(type)) return 'ordinary';
  if (profile.specialties.includes(type)) return 'supply';
  return profile.demandCategories.includes(commodityCategory(type)) ? 'demand' : 'ordinary';
}

export function commodityPriceMultiplier(node, type) {
  return { supply: .5, demand: 1.5, ordinary: 1 }[getCommodityMarketRelation(node, type)];
}

export function stationDemandGoods(node) {
  const profile = getStationProfile(node);
  return profile ? profile.demandCategories.flatMap(category => COMMODITY_CATEGORIES[category].types) : [];
}
