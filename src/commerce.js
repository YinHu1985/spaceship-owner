/** NPC inventories, local prices and atomic two-sided cargo exchanges. */
import { CATALOG, COMMODITY_TYPES } from './catalog.js';
import { COMMODITIES } from './commodity-data.js';
import { getCargoItems, getCargoSize, SHOP_CARGO, NPC_CARGO, packCargo, packCargoPartial, validCargoLayout } from './cargo.js';
import { ADVENTURER_STOCK, getCommercialNpcs, getNpc, getNpcRecord, ensureNpcState, npcStockKey } from './npcs.js';
import { resolveItem, normalizeItemInstance, rollAffixes } from './equipment.js';
import { chooseWeighted, equipmentPool, isLootType } from './loot-rules.js';
import { makeItemInstance, createOwnedItem, canAllocateItems } from './item-instances.js';
import { countUnits, isSpecialType, itemQuantity } from './material-stacks.js';
import { getStoredMaterials, storeSpecialItem } from './special-storage.js';
import { MATERIAL_TYPES, isRefitCore } from './refit-data.js';
import { HULL_TYPES } from './hull-types.js';
import { clearWeaponBinding } from './weapon-bindings.js';
import { rng } from './random.js';
import { getStationProfile, getCommodityPrice, stationDemandGoods } from './location-profiles.js';
import { isLocationServiceAvailable } from './campaign-pressure.js';
import { chartDistances } from './routes.js';

export { getCommodityPrice };
export const SHOP_CATALOG_VERSION = 8;
export const EXTRA_STOCK_RATES = Object.freeze({ material:.20, hullPart:.10 });
const shopMaterials = MATERIAL_TYPES.filter(type => !isRefitCore(type));
const hullPartTypes = Object.keys(CATALOG).filter(type => CATALOG[type].hullPart);
const fail = message => ({ ok: false, message });
const cargoSizeFor = npc => npc?.kind === 'standard' ? SHOP_CARGO : NPC_CARGO;
const staples = ['beam', 'cannon', 'battery', 'reactor', 'armor', 'shield', 'thruster', 'missile',
  'drone', 'ai_basic', 'ai_tactical', 'emp', 'scanner', 'prism', ...equipmentPool.filter(type => CATALOG[type].weaponModifier)];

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
  if (CATALOG[type]?.hullPart) return rule !== 'commodity';
  // Player sales can be bought back even though cores are never generated.
  if (isRefitCore(type)) return true;
  if (!isLootType(type)) return false;
  const item = CATALOG[type];
  if (rule === 'commodity') return item.category === 'commodity';
  // The generation cap doesn't apply to player sales retained for buyback.
  return rule !== 'standard' || !item.cargoOnly || item.material;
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
  return side === 'sell' ? Math.floor(resolved.price * .6) : resolved.price;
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

function resolvedUnitPrice(state, itemOrType, resolved, side, npc) {
  if (resolved.hullPart && side === 'sell') return 0;
  if (resolved.cargoOnly && !resolved.hullPart) return cargoPrice(state.map.nodes.find(n => n.id === state.map.currentId), resolved, side);
  if (side === 'sell') return Math.floor(resolved.price * .6);
  if (!npc || npc.kind === 'standard') return resolved.price;
  const id = typeof itemOrType === 'string' ? itemOrType : itemOrType.id || resolved.type;
  const random = rng(`${state.seed}:${npc.id}:${id}:quote-v4`);
  return Math.round(resolved.price * (.78 + random() * .28));
}

export function getTradeUnitPrice(state, itemOrType, side = 'buy', npcId) {
  const resolved = resolveItem(itemOrType);
  if (!resolved || !['buy', 'sell'].includes(side) || resolved.untradeable) return 0;
  return resolvedUnitPrice(state, itemOrType, resolved, side, resolveTrader(state, npcId ?? 'standard'));
}

/** Whole-lot price. Always round the unit price before multiplying. */
export function getTradePrice(state, itemOrType, side = 'buy', npcId) {
  const unit = getTradeUnitPrice(state, itemOrType, side, npcId);
  return unit ? unit * itemQuantity(itemOrType) : 0;
}

function stockPrice(state, npc, item) {
  return resolvedUnitPrice(state, item, resolveItem(item), 'buy', npc) * itemQuantity(item);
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
  const ordered = [...stock].sort((a, b) => CATALOG[b.type].shape.length - CATALOG[a.type].shape.length);
  const { placements, rejected } = packCargoPartial(ordered, size);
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
    if (rule === 'commodity' && state.shopCatalogVersion < 7 && !items.some(item=>isRefitCore(item.type))) {
      delete state.shops[key]; continue;
    }
    fitShopCargo(filterStock(items, rule), record);
  }
  state.shopCatalogVersion = SHOP_CATALOG_VERSION;
}

function stockAffixes(type, random, npc) {
  if (CATALOG[type].cargoOnly) return {};
  const t = (npc.level - 1) / 9;
  const rates = npc.kind === 'standard'
    ? [['white', .55 - .4 * t], ['green', .385 + .20 * t], ['blue', .065 + .20 * t]]
    : [['white', .26 - .21 * t], ['green', .47 - .155 * t], ['blue', .21 + .245 * t],
       ['purple', .05 + .10 * t], ['orange', .01 + .02 * t]];
  const preferred = ADVENTURER_STOCK[npc.profileId]?.preferred;
  return rollAffixes(type, random, { rarity:chooseWeighted(random, rates), preferred });
}

function specialty(type, profile) {
  const def = CATALOG[type];
  return profile.compact && def.shape.length <= 2 || profile.fittings && def.weaponModifier ||
    profile.families?.includes(def.family) || profile.types?.includes(type);
}

function stockTypes(state, record, random) {
  if (record.kind === 'standard' && record.stockRule === 'commodity') return commodityOffers(state, record.level, random);
  const types = record.kind === 'standard' ? [...staples] : [];
  const profile = ADVENTURER_STOCK[record.profileId];
  const count = record.kind === 'standard' ? types.length + 4 : 8;
  const pool = equipmentPool.filter(type => !types.includes(type));
  while (types.length < count && pool.length) {
    const preferred = profile && (types.length < 2 || random() < .4) ? pool.filter(type => specialty(type, profile)) : [];
    const candidates = preferred.length ? preferred : pool;
    const chosen = candidates[Math.floor(random() * candidates.length)];
    types.push(chosen);
    pool.splice(pool.indexOf(chosen), 1);
  }
  if (record.kind === 'traveler') {
    const offer = rng(`${state.seed}:${record.id}:commodities-v5`);
    if (offer() < .4) types.push(COMMODITY_TYPES[Math.floor(offer() * COMMODITY_TYPES.length)]);
  }
  return types;
}

function createStock(state, npc) {
  const key = npcStockKey(npc), record = getNpcRecord(state, npc.id);
  const seed = `${state.seed}:${key}:${record.lastRefreshStep}`;
  function offer(type, slot, quantity) {
    const id = `stock-${npc.id}-${record.lastRefreshStep}-${slot}`;
    const affixes = stockAffixes(type, rng(`${state.seed}:${id}:affixes`), record);
    const item = makeItemInstance(type, { id, source:{affixes,quantity} });
    item.price = stockPrice(state, npc, item);
    return item;
  }
  const stock = stockTypes(state, record, rng(seed)).map((type,i) => offer(type,i));
  if (npc.stockRule === 'commodity') return stock;
  // Extra lots have independent streams and IDs so equipment and its rolls
  // stay identical even when either supplement is missing or sold out.
  const material = rng(`${seed}:material-v1`), part = rng(`${seed}:part-v1`);
  if (material() < EXTRA_STOCK_RATES.material) {
    const type = shopMaterials[Math.floor(material()*shopMaterials.length)];
    stock.push(offer(type,'material',1+Math.floor(material()*3)));
  }
  if (part() < EXTRA_STOCK_RATES.hullPart) {
    stock.push(offer(hullPartTypes[Math.floor(part()*hullPartTypes.length)],'part'));
  }
  return stock;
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

function quoteWithStock(state, { buyIds = [], sellIds = [], sellQuantities = {} }, npc, shop) {
  const rejectEmpty = message => ({ ...fail(message), buyTotal: 0, sellTotal: 0, net: 0 });
  if (!npc) return rejectEmpty('这位交易对象当前不在此区域，或尚未处理遭遇，无法交易。');
  if (state.pendingLoot?.length) return rejectEmpty('请先整理暂存区的待收取物品再交易。');
  if (!Array.isArray(buyIds) || !Array.isArray(sellIds)) return rejectEmpty('交易清单格式无效。');
  const buySet = new Set(buyIds), sellSet = new Set(sellIds);
  if (buySet.size !== buyIds.length || sellSet.size !== sellIds.length) return rejectEmpty('交易中不能重复选择同一件物品。');
  if (!sellQuantities || typeof sellQuantities !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(sellQuantities)) ||
      Object.keys(sellQuantities).some(id => !sellSet.has(id))) return rejectEmpty('出售数量与交易清单不符。');
  const stored = getStoredMaterials(state);
  const buys = shop.filter(i => buySet.has(i.id)), sells = [...state.items, ...stored].filter(i => sellSet.has(i.id));
  if (buys.length !== buySet.size || sells.length !== sellSet.size) return rejectEmpty('交易物品已变化，请重新选择。');
  // Older callers omit quantities to sell entire stacks. A partial sale keeps
  // its original ID and cell, and only the sold portion gets a new shop ID.
  const removed = new Set(), remainders = new Map();
  let sellTotal = 0;
  for (const item of sells) {
    const resolved = resolveItem(item);
    if (!resolved) return rejectEmpty('交易物品已变化，请重新选择。');
    if (resolved.untradeable) return rejectEmpty('特殊物品不可出售，请从交易清单中移除。');
    if (resolved.hullPart) return rejectEmpty('舰型零件不能出售。');
    const available = itemQuantity(resolved);
    const units = Object.hasOwn(sellQuantities, item.id) ? sellQuantities[item.id] : available;
    if (!Number.isSafeInteger(units) || units < 1 || units > available) return rejectEmpty('出售数量无效或超过库存，请重新选择。');
    if (units === available) removed.add(item.id);
    else remainders.set(item.id, available - units);
    sellTotal += resolvedUnitPrice(state, item, resolved, 'sell', npc) * units;
  }
  const buyTotal = buys.reduce((sum, item) => sum + item.price, 0);
  if (!Number.isSafeInteger(buyTotal) || !Number.isSafeInteger(sellTotal)) return rejectEmpty('交易金额过大，请减少交易数量。');
  const result = { ok: true, message: '', npcId: npc.id, buyTotal, sellTotal, net: buyTotal - sellTotal, discardedByShop: [] };
  const reject = message => ({ ...result, ok: false, message });
  if (sells.some(item => item.x !== null || item.y !== null)) return reject('已安装的装备不能交易，请先卸入货仓。');
  const cargoRemaining = getCargoItems(state).filter(i => !removed.has(i.id));
  // Check all incoming lots together against the post-sale inventory. Never
  // mutate either the visible stock or the owner's stack while quoting.
  const preview = {
    storedMaterials: stored.filter(i => !removed.has(i.id)).map(item =>
      ({...item, quantity:remainders.get(item.id) ?? itemQuantity(item)})),
    fleet: {parts:{...state.fleet?.parts}},
  };
  const cargoBuys = [], hullParts = {}, newStacks = new Set();
  for (const item of buys) {
    if (!isSpecialType(item.type)) { cargoBuys.push(item); continue; }
    const key = CATALOG[item.type].hullPart;
    const copy = {...item}, receipt = storeSpecialItem(preview, copy);
    if (!receipt.ok) return reject(key ? '舰型零件库存异常或已达上限。' : receipt.message);
    if (key) hullParts[key] = (hullParts[key] || 0) + itemQuantity(item);
    else if (receipt.item === copy) newStacks.add(item.id);
  }
  const cargoPlacements = packCargo(cargoBuys, getCargoSize(state), cargoRemaining);
  if (!cargoPlacements) return reject('我方货仓没有足够空间，无法完成交易。请整理货仓或出售部分物品。');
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
  if (state.credits - result.net > 1e12 || npc.credits + result.net > 1e12) return reject('交易后信用点将超过上限，请减少交易数量。');
  if (state.items.filter(i => !removed.has(i.id)).length + cargoBuys.length > 5000) return reject('存档物品容量已满，请先出售部分物资。');
  const splits = shopPlacements.filter(p => remainders.has(p.id)).length;
  if (!canAllocateItems(state, cargoBuys.length + newStacks.size + splits)) return reject('无法创建物品实例，请重新载入存档。');
  return { ...result, cargoPlacements, shopPlacements, hullParts, plan:{removed, remainders, sells, newStacks} };
}

/** One resolved contact supplies the entire UI; neither previews nor failures mutate state. */
function prepareTrade(state, selection) {
  const npc = resolveTrader(state, selection.npcId ?? selection.kind ?? 'standard');
  const shop = readNpcStock(state, npc);
  const { plan, ...quote } = quoteWithStock(state, selection, npc, shop);
  return { npc, shop, quote, plan };
}

export function getTradeView(state, selection = {}) {
  const { npc, shop, quote } = prepareTrade(state, selection);
  return { npc, shop, own: getCargoItems(state), quote,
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
  const { quote, npc: trader, plan } = prepareTrade(state, selection);
  if (!quote.ok) return quote;
  const { removed, remainders, sells, newStacks } = plan;
  const buySet = new Set(buyIds);
  const ownedPlacement = new Map(quote.cargoPlacements.map(p => [p.id, p]));
  const stockPlacement = new Map(quote.shopPlacements.map(p => [p.id, p]));
  // All selection, space, balance and instance capacity checks precede writes.
  const shop = getShop(state, trader.id);
  const purchases = shop.filter(i => buySet.has(i.id)), bought = new Set();
  const sold = sells.map(item => {
    if (removed.has(item.id)) return item;
    const remaining = remainders.get(item.id), lot = {...item, quantity:itemQuantity(item)-remaining};
    item.quantity = remaining;
    return lot;
  });
  for (const id of removed) clearWeaponBinding(state, id);
  state.items = state.items.filter(item => !removed.has(item.id));
  if (state.storedMaterials) state.storedMaterials = state.storedMaterials.filter(item => !removed.has(item.id));
  for(const source of purchases){
    if (CATALOG[source.type].hullPart) continue;
    if (isSpecialType(source.type)) {
      const item = newStacks.has(source.id) ? createOwnedItem(state, source.type, null, null, 0, source) : source;
      bought.add(storeSpecialItem(state, item).item);
      continue;
    }
    const position = ownedPlacement.get(source.id);
    const item = createOwnedItem(state, source.type, null, null, position.rotation, source);
    item.cargoX = position.cargoX; item.cargoY = position.cargoY;
    state.items.push(item);
    bought.add(item);
  }
  for (let i = shop.length - 1; i >= 0; i--) if (buySet.has(shop[i].id)) shop.splice(i, 1);
  for (const item of sold) {
    const position = stockPlacement.get(item.id);
    if (!position) continue;
    const offered = remainders.has(item.id)
      ? createOwnedItem(state, item.type, null, null, position.rotation, item)
      : makeItemInstance(item.type, { source: item, ...position });
    offered.cargoX = position.cargoX;
    offered.cargoY = position.cargoY;
    offered.price = stockPrice(state, trader, offered);
    shop.push(offered);
  }
  state.credits -= quote.net;
  getNpcRecord(state, trader.id).credits += quote.net;
  const parts = Object.entries(quote.hullParts);
  for (const [type,count] of parts) state.fleet.parts[type] += count;
  const received = parts.map(([type,count]) => HULL_TYPES[type].name+'零件 ×'+count).join('、');
  const disposed = countUnits(sold.filter(i=>!stockPlacement.has(i.id)));
  const message = `交易完成：买入 ${countUnits(purchases)} 件，售出 ${countUnits(sold)} 件，${quote.net >= 0 ? '支付' : '获得'} ${Math.abs(quote.net)} 信用点。${received ? received+' 已计入舰队库存。' : ''}${disposed ? `商店已回收处理 ${disposed} 件无法陈列的物品。` : ''}`;
  state.log.unshift({ day: state.day, message }); state.log = state.log.slice(0, 30);
  return { ok: true, message, buyTotal: quote.buyTotal, sellTotal: quote.sellTotal, net: quote.net,
    bought:[...bought], hullParts:quote.hullParts, discardedByShop: quote.discardedByShop, income: { credits: Math.max(0, -quote.net) } };
}
