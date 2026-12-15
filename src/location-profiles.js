/** Stable production, procurement and recovery identities. No inventory or UI state. */
import { COMMODITIES, COMMODITY_TYPES } from './commodity-data.js';
import { hash } from './random.js';

const category = (id, name) => Object.freeze({
  name, types:Object.freeze(COMMODITY_TYPES.filter(type => COMMODITIES[type].category === id)),
});
export const COMMODITY_CATEGORIES = Object.freeze({
  mineral: category('mineral','矿物'),
  industrial: category('industrial','工业组件'),
  energy: category('energy','能源材料'),
  computing: category('computing','计算设备'),
});

function station(id, name, production, mainDemand) {
  // The primary buyer takes an entire category. Other buyers may compete on individual goods.
  const primary = COMMODITY_CATEGORIES[mainDemand].types;
  const extras = COMMODITY_TYPES.filter(type => !primary.includes(type) && COMMODITIES[type].quotes[id][1] >= 80);
  return Object.freeze({
    name, specialties:COMMODITY_CATEGORIES[production].types,
    demandCategories:Object.freeze([mainDemand]), demandGoods:Object.freeze([...primary,...extras]),
  });
}
export const STATION_TYPES = Object.freeze({
  mining: station('mining','采掘站','mineral','computing'),
  industrial: station('industrial','机电制造站','industrial','mineral'),
  energy: station('energy','能源工程站','energy','industrial'),
  research: station('research','科研计算站','computing','energy'),
});

export const LOOT_PROFILES = Object.freeze({
  mining: Object.freeze({ name: '矿业残骸', summary: '矿物货物 · 结构原料' }),
  industrial: Object.freeze({ name: '工业废墟', summary: '工业组件 · 改造原料 · 装甲与动力' }),
  military: Object.freeze({ name: '军械据点', summary: '武器 · 弹道挂件 · 防空' }),
  research: Object.freeze({ name: '科研遗迹', summary: '计算设备 · 能源 · 护盾与 AI 模块' }),
});

export function commodityCategory(type) {
  return Object.hasOwn(COMMODITIES, type) ? COMMODITIES[type].category : null;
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
  return profile.demandGoods.includes(type) ? 'demand' : 'ordinary';
}

export function stationDemandGoods(node) {
  return getStationProfile(node)?.demandGoods || [];
}

/** Each product has a fixed local preference on each side of the market.
 * A station without a market seed represents its unadjusted industry benchmark. */
export function commodityPriceMultiplier(node, type, side = 'buy') {
  const index = side === 'sell' ? 1 : 0;
  if (!getStationProfile(node) || !Object.hasOwn(COMMODITIES, type)) return index ? .6 : 1;
  const rates = COMMODITIES[type].quotes[node.stationType];
  const offset = Number.isInteger(node.marketSeed) ? hash(`${node.marketSeed}:${type}:${side}`) % 7 - 3 : 0;
  return (rates[index] + offset) / 100;
}

export function getCommodityPrice(node, type, side = 'buy') {
  if (!Object.hasOwn(COMMODITIES, type) || !['buy','sell'].includes(side)) return 0;
  return Math.round(COMMODITIES[type].price * commodityPriceMultiplier(node, type, side));
}
