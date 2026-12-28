/** NPC inventories, local prices and atomic two-sided cargo exchanges. */
import { CATALOG, RARITIES, COMMODITY_TYPES } from './catalog.js';
import { COMMODITIES } from './commodity-data.js';
import { getCargoItems, getCargoSize, SHOP_CARGO, NPC_CARGO, packCargo, packCargoPartial, validCargoLayout } from './cargo.js';
import { getCommercialNpcs, getNpc, getNpcRecord, ensureNpcState, npcStockKey } from './npcs.js';
import { resolveItem, normalizeItemInstance } from './equipment.js';
import { makeItemInstance, createOwnedItem, canAllocateItems } from './item-instances.js';
import { countUnits, itemQuantity, planMaterialStacks } from './material-stacks.js';
import { clearWeaponBinding } from './weapon-bindings.js';
import { rng } from './random.js';
import { getStationProfile, getCommodityPrice, stationDemandGoods } from './location-profiles.js';
import { isLocationServiceAvailable } from './campaign-pressure.js';
import { chartDistances } from './routes.js';

export { getCommodityPrice };
export const SHOP_CATALOG_VERSION = 7;
const knownType = type => typeof type === 'string' && Object.hasOwn(CATALOG, type);
const fail = message => ({ ok: false, message });
const cargoSizeFor = npc => npc?.kind === 'standard' ? SHOP_CARGO : NPC_CARGO;
const rarityPools = Object.fromEntries(Object.keys(RARITIES).map(rarity => [rarity,
  Object.keys(CATALOG).filter(type => CATALOG[type].rarity === rarity && !CATALOG[type].cargoOnly && !CATALOG[type].untradeable),
]));
const starterAttachments = rarityPools.green.filter(type => CATALOG[type].weaponModifier);

function resolveTrader(state, reference = 'standard') {
  if (reference === 'blackmarket') return getCommercialNpcs(state).filter(npc => npc.kind === 'traveler')[3] || null;
  if (reference === 'traveler') return getCommercialNpcs(state).find(npc => npc.kind === 'traveler') || null;
  if (['standard', 'commodity'].includes(reference)) return getCommercialNpcs(state).find(npc => npc.stockRule === reference) || null;
  return typeof reference === 'string' ? getNpc(state, reference) : null;
}

export function getShopCargoSize(state, npcId = 'standard') {
  return { ...cargoSizeFor(resolveTrader(state, npcId)) };
}

function allowedStock(type, rule) {
  if (!knownType(type) || CATALOG[type].untradeable) return false;
  const item = CATALOG[type];
  if (rule === 'commodity') return item.category === 'commodity';
  if (rule === 'standard') return !item.cargoOnly && RARITIES[item.rarity].order <= 2;
  return item.cargoOnly || item.rarity !== 'red';
}

function filterStock(stock, rule) {
  for (let i = stock.length - 1; i >= 0; i--) {
    if (!allowedStock(stock[i]?.type, rule) || !normalizeItemInstance(stock[i]) || stock[i].untradeable) stock.splice(i, 1);
  }
  return stock;
}

export function getStationSpecialties(state, nodeId = state.map.currentId) {
  const node = state.map.nodes.find(n => n.id === nodeId);
  return [...(getStationProfile(node)?.specialties || [])];
}

export function getStationDemandGoods(state, nodeId = state.map.currentId) {
  return stationDemandGoods(state.map.nodes.find(n => n.id === nodeId));
}

function cargoPrice(node, resolved, side) {
  if (resolved.category === 'commodity') return getCommodityPrice(node, resolved.type, side);
  return (side === 'sell' ? Math.floor(resolved.price * .6) : resolved.price) * itemQuantity(resolved);
}

/** Published unit prices only. Browsing a remote port never creates an NPC or a stock record. */
export function getCommodityMarkets(state, item) {
  const resolved = resolveItem(item);
  if (resolved?.category !== 'commodity' || resolved.untradeable) return [];
  const distances = chartDistances(state.map, state.map.currentId);
  return state.map.nodes.filter(node => getStationProfile(node) && distances.has(node.id))
    .map(node => ({ node, hops:distances.get(node.id), price:cargoPrice(node, resolved, 'sell'), buyPrice:cargoPrice(node, resolved, 'buy') }))
    .sort((a,b) => b.price - a.price || a.hops - b.hops);
}

function resolvedTradePrice(state, itemOrType, resolved, side, npc) {
  if (resolved.cargoOnly) return cargoPrice(state.map.nodes.find(n => n.id === state.map.currentId), resolved, side);
  if (side === 'sell') return Math.floor(resolved.price * .6);
  if (!npc || npc.kind === 'standard') return resolved.price;
  const id = typeof itemOrType === 'string' ? itemOrType : itemOrType.id || resolved.type;
  const random = rng(`${state.seed}:${npc.id}:${id}:quote-v4`);
  return Math.round(resolved.price * (.78 + random() * .28));
}

export function getTradePrice(state, itemOrType, side = 'buy', npcId) {
  const resolved = resolveItem(itemOrType);
  if (!resolved || !['buy', 'sell'].includes(side) || resolved.untradeable) return 0;
  return resolvedTradePrice(state, itemOrType, resolved, side, resolveTrader(state, npcId ?? 'standard'));
}

function stockPrice(state, npc, item) {
  return resolvedTradePrice(state, item, resolveItem(item), 'buy', npc);
}

function refreshStockPrices(state, npc, items) {
  for (const item of items) item.price = stockPrice(state, npc, item);
  return items;
}

function commodityOffers(state, level, random) {
  const local = getStationSpecialties(state);
  const lots = local.map(type => {
    const [low, high] = COMMODITIES[type].supply;
    // Seeded rounding varies the batch while retaining a crate of every local order item.
    const count = Math.floor(low + (high - low) * (level - 1) / 9 + random());
    return { type, count, area:CATALOG[type].shape.length };
  });
  const imports = COMMODITY_TYPES.filter(type => !local.includes(type));
  const type = imports[Math.floor(random() * imports.length)];
  const area = CATALOG[type].shape.length;
  // One import line gets up to a row's worth of space. Place large crates first
  // so the regular cargo packer can fit whole lots, even with L-shaped ores.
  lots.push({ type, count:Math.min(4, Math.floor(SHOP_CARGO.width / area)), area });
  return lots.sort((a, b) => b.area - a.area).flatMap(lot => Array(lot.count).fill(lot.type));
}

function fitShopCargo(stock, npc) {
  const size = cargoSizeFor(npc);
  if (validCargoLayout(stock, size)) return stock;
  const { placements, rejected } = packCargoPartial(stock, size);
  const byId = new Map(placements.map(p => [p.id, p])), reject = new Set(rejected.map(i => i.id));
  for (let i = stock.length - 1; i >= 0; i--) {
    if (reject.has(stock[i].id)) stock.splice(i, 1);
    else Object.assign(stock[i], byId.get(stock[i].id), { x: null, y: null });
  }
  return stock;
}

/** Save/import preparation is explicit; rendering never calls this mutating repair. */
export function normalizeNpcStocks(state) {
  for (const [key, items] of Object.entries(state.shops)) {
    const record = key.startsWith('npc:') ? getNpcRecord(state, key.slice(4)) : null;
    if (!record) { delete state.shops[key]; continue; }
    const rule = record.kind === 'standard' ? record.stockRule : 'adventurer';
    // Rebuild only pre-expansion counters so every newly advertised product is available.
    if (rule === 'commodity' && state.shopCatalogVersion < 7) { delete state.shops[key]; continue; }
    fitShopCargo(filterStock(items, rule), record);
  }
  state.shopCatalogVersion = SHOP_CATALOG_VERSION;
}

function randomNpcModule(random, npc) {
  const progression = (npc.level - 1) / 9;
  const rates = npc.kind === 'standard'
    ? [['white', .55 - .4 * progression], ['green', .32], ['blue', .13 + .4 * progression]]
    : [['white', .26 - .20 * progression], ['green', .39 - .12 * progression], ['blue', .25 + .08 * progression], ['purple', .09 + .215 * progression], ['orange', .01 + .025 * progression]];
  let roll = random(), rarity = rates.at(-1)[0];
  for (const [candidate, chance] of rates) { roll -= chance; if (roll < 0) { rarity = candidate; break; } }
  const pool = rarityPools[rarity];
  return pool[Math.floor(random() * pool.length)];
}

function stockTypes(state, record, random) {
  if (record.kind === 'standard' && record.stockRule === 'commodity') return commodityOffers(state, record.level, random);
  const tier = record.level >= 8 ? '_blue' : record.level >= 4 ? '_green' : '';
  const types = record.kind === 'standard'
    ? [...['beam', 'cannon', 'battery', 'reactor', 'armor', 'shield', 'thruster', 'missile', 'drone'].map(type => type + tier), 'ai_basic', 'ai_tactical', 'emp', ...starterAttachments] : [];
  const count = record.kind === 'standard' ? types.length + 2 : 8;
  while (types.length < count) types.push(randomNpcModule(random, record));
  if (record.kind === 'traveler') {
    const offer = rng(`${state.seed}:${record.id}:commodities-v5`);
    if (offer() < .4) types.push(COMMODITY_TYPES[Math.floor(offer() * COMMODITY_TYPES.length)]);
  }
  return types;
}

function createStock(state, npc) {
  const key = npcStockKey(npc), record = getNpcRecord(state, npc.id);
  const random = rng(`${state.seed}:${key}:${record.lastRefreshStep}`);
  return stockTypes(state, record, random).map((type, i) => {
    const item = makeItemInstance(type, { id: `stock-${npc.id}-${record.lastRefreshStep}-${i}` });
    item.price = stockPrice(state, npc, item);
    return item;
  });
}

function prepareStock(state, npc, stock) {
  return refreshStockPrices(state, npc, fitShopCargo(filterStock(stock, npc.stockRule), npc));
}

function readNpcStock(state, npc) {
  if (!npc) return [];
  const stored = state.shops?.[npcStockKey(npc)];
  // Clone only this inventory. Large maps and other NPC inventories are untouched.
  return prepareStock(state, npc, stored === undefined ? createStock(state, npc) : structuredClone(stored));
}

/** Pure stock projection. Missing stock can be previewed without saving or rerolling it. */
export function readShop(state, npcId = 'standard') {
  return readNpcStock(state, resolveTrader(state, npcId));
}

/** Compatibility command: explicitly ensure stock and return the live NPC inventory. */
export function getShop(state, npcId = 'standard') {
  const npc = resolveTrader(state, npcId);
  if (!npc) return [];
  if (!state.shops) state.shops = {};
  if (state.shopCatalogVersion !== SHOP_CATALOG_VERSION) normalizeNpcStocks(state);
  const key = npcStockKey(npc);
  if (!Object.hasOwn(state.shops, key)) state.shops[key] = createStock(state, npc);
  return prepareStock(state, npc, state.shops[key]);
}

export function initializeNpcCommerce(state) {
  ensureNpcState(state);
  for (const npc of getCommercialNpcs(state)) getShop(state, npc.id);
}

function quoteWithStock(state, { buyIds = [], sellIds = [] }, npc, shop) {
  const rejectEmpty = message => ({ ...fail(message), buyTotal: 0, sellTotal: 0, net: 0 });
  if (!npc) return rejectEmpty('这位交易对象当前不在此区域，或尚未处理遭遇，无法交易。');
  if (state.pendingLoot?.length) return rejectEmpty('请先将待收取物品装入货仓，或丢弃后再交易。');
  if (!Array.isArray(buyIds) || !Array.isArray(sellIds)) return rejectEmpty('交易清单格式无效。');
  const buySet = new Set(buyIds), sellSet = new Set(sellIds);
  if (buySet.size !== buyIds.length || sellSet.size !== sellIds.length) return rejectEmpty('交易中不能重复选择同一件物品。');
  const buys = shop.filter(i => buySet.has(i.id)), sells = state.items.filter(i => sellSet.has(i.id));
  if (buys.length !== buySet.size || sells.length !== sellSet.size) return rejectEmpty('交易物品已变化，请重新选择。');
  if (sells.some(item => resolveItem(item).untradeable)) return rejectEmpty('特殊物品不可出售，请从交易清单中移除。');
  const buyTotal = buys.reduce((sum, item) => sum + item.price, 0);
  const sellTotal = sells.reduce((sum, item) => sum + resolvedTradePrice(state, item, resolveItem(item), 'sell', npc), 0);
  const result = { ok: true, message: '', npcId: npc.id, buyTotal, sellTotal, net: buyTotal - sellTotal, discardedByShop: [] };
  const reject = message => ({ ...result, ok: false, message });
  if (sells.some(item => item.x !== null || item.y !== null)) return reject('已安装的装备不能交易，请先卸入货仓。');
  const cargoRemaining = getCargoItems(state).filter(i => !sellSet.has(i.id));
  const {slots,merged} = planMaterialStacks(buys,cargoRemaining);
  const cargoPlacements = packCargo(slots, getCargoSize(state), cargoRemaining);
  if (!cargoPlacements) return reject('我方货仓没有足够空间，无法完成交易。请整理货仓、出售或丢弃部分物品。');
  for(const [id,mergeInto] of merged)cargoPlacements.push({id,mergeInto});
  const remaining = shop.filter(i => !buySet.has(i.id)), eligible = sells.filter(i => allowedStock(i.type, npc.stockRule));
  let shopPlacements;
  if (npc.kind === 'standard') {
    const fit = packCargoPartial(eligible, SHOP_CARGO, remaining);
    shopPlacements = fit.placements;
    const kept = new Set(shopPlacements.map(p => p.id));
    result.discardedByShop = sells.filter(i => !kept.has(i.id)).map(i => i.id);
  } else {
    if (eligible.length !== sells.length) return reject('对方无法接收这类物品，可以卖给商店。');
    shopPlacements = packCargo(sells, NPC_CARGO, remaining);
    if (!shopPlacements) return reject('对方货仓没有足够空间，拒绝交易。可以减少出售数量，或将物品卖给商店。');
  }
  if (result.net > state.credits) return reject(`信用点不足，还差 ${result.net - state.credits}。`);
  if (-result.net > npc.credits) return reject(`对方资金不足，还差 ${-result.net - npc.credits} 信用点。请减少出售数量，或用货物交换。`);
  return { ...result, cargoPlacements, shopPlacements };
}

/** One resolved contact supplies the entire UI; neither previews nor failures mutate state. */
export function getTradeView(state, selection = {}) {
  const npc = resolveTrader(state, selection.npcId ?? selection.kind ?? 'standard');
  const shop = readNpcStock(state, npc);
  return { npc, shop, own: getCargoItems(state), quote: quoteWithStock(state, selection, npc, shop),
    cargoSize: getCargoSize(state), shopCargoSize: { ...cargoSizeFor(npc) } };
}

export function quoteTrade(state, selection = {}) {
  return getTradeView(state, selection).quote;
}

export function transact(state, selection = {}) {
  if (state.encounter) return fail('请先处理当前遭遇，再与此处人员交易。');
  if (!isLocationServiceAvailable(state)) return fail('此处仍受 AI 封锁，无法交易。需要先击败占领军，或前往安全港口。');
  const { buyIds = [], sellIds = [] } = selection;
  if (!Array.isArray(buyIds) || !Array.isArray(sellIds)) return fail('交易清单格式无效。');
  if (!buyIds.length && !sellIds.length) return fail('先将物品放入中间的交易区。');
  const view = getTradeView(state, selection), { quote, npc: trader } = view;
  if (!quote.ok) return quote;
  const newInstances = quote.cargoPlacements.filter(p=>!p.mergeInto).length;
  if (state.items.length - sellIds.length + newInstances > 5000) return fail('存档物品容量已满，请先出售部分物资。');
  if (!canAllocateItems(state, newInstances)) return fail('无法创建物品实例，请重新载入存档。');
  const buySet = new Set(buyIds), sellSet = new Set(sellIds);
  const ownedPlacement = new Map(quote.cargoPlacements.map(p => [p.id, p]));
  const stockPlacement = new Map(quote.shopPlacements.map(p => [p.id, p]));
  const sold = state.items.filter(i => sellSet.has(i.id));
  // All selection, space, balance and instance capacity checks precede writes.
  const shop = getShop(state, trader.id);
  const destinations = new Map(state.items.map(item=>[item.id,item]));
  const purchases = shop.filter(i => buySet.has(i.id)), bought = new Set(), added = [];
  for(const source of purchases){
    const position = ownedPlacement.get(source.id);
    if(position.mergeInto){
      const stack=destinations.get(position.mergeInto);
      stack.quantity=itemQuantity(stack)+itemQuantity(source);
      bought.add(stack);
      continue;
    }
    const item = createOwnedItem(state, source.type, null, null, position.rotation, source);
    item.cargoX = position.cargoX; item.cargoY = position.cargoY;
    destinations.set(source.id,item);
    added.push(item);
    bought.add(item);
  }
  for (const id of sellIds) clearWeaponBinding(state, id);
  state.items = state.items.filter(i => !sellSet.has(i.id)).concat(added);
  for (let i = shop.length - 1; i >= 0; i--) if (buySet.has(shop[i].id)) shop.splice(i, 1);
  for (const item of sold) {
    const position = stockPlacement.get(item.id);
    if (!position) continue;
    const offered = makeItemInstance(item.type, { id: item.id, source: item, ...position });
    offered.price = stockPrice(state, trader, offered);
    shop.push(offered);
  }
  state.credits -= quote.net;
  getNpcRecord(state, trader.id).credits += quote.net;
  const disposed = countUnits(sold.filter(i=>!stockPlacement.has(i.id)));
  const message = `交易完成：买入 ${countUnits(purchases)} 件，售出 ${countUnits(sold)} 件，${quote.net >= 0 ? '支付' : '获得'} ${Math.abs(quote.net)} 信用点。${disposed ? `商店已回收处理 ${disposed} 件无法陈列的物品。` : ''}`;
  state.log.unshift({ day: state.day, message }); state.log = state.log.slice(0, 30);
  return { ok: true, message, buyTotal: quote.buyTotal, sellTotal: quote.sellTotal, net: quote.net,
    bought:[...bought], discardedByShop: quote.discardedByShop, income: { credits: Math.max(0, -quote.net) } };
}
