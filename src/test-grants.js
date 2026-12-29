/** Explicit test-mode commands. Grants become ordinary voyage inventory and funds. */
import { CATALOG, RARITIES } from './catalog.js';
import { rollAffixes, scoreRange } from './affixes.js';
import { findCargoPlacement, getCargoItems, getCargoSize } from './cargo.js';
import { canAllocateItems, createOwnedItem } from './item-instances.js';
import { canStackMaterial, itemQuantity } from './material-stacks.js';
import { bad, good } from './state-events.js';

export const TEST_CREDITS = 100_000;
export const DEFAULT_TEST_RARITY = 'orange';

export function grantTestCredits(state) {
  const credits = Math.min(TEST_CREDITS, 1e12 - state.credits);
  if (!(credits > 0)) return bad('信用点已达存档上限。');
  state.credits += credits;
  return good(`已增加 ${credits.toLocaleString('zh-CN')} 信用点。`, { income: { credits } });
}

export function isTestGrant(type) {
  return typeof type === 'string' && Object.hasOwn(CATALOG, type)
    && !CATALOG[type].legacy;
}

export function grantCatalogItem(state, type, { rarity = DEFAULT_TEST_RARITY, quantity = 1, random = Math.random } = {}) {
  if (!isTestGrant(type)) return bad('图鉴中没有这件物品。');
  const def = CATALOG[type], rolls = !!def.affixPool?.length;
  if (rolls && (typeof rarity !== 'string' || !scoreRange(rarity))) return bad('请选择白色至橙色的装备品质。');
  if (quantity !== 1 && !((def.material || def.hullPart) && quantity === 10)) return bad('无效的领取数量。');

  if (def.hullPart) {
    const held = state.fleet?.parts?.[def.hullPart];
    if (!Number.isSafeInteger(held) || held < 0 || held + quantity > 1e12) return bad('舰型零件库存异常或已达上限。');
    state.fleet.parts[def.hullPart] += quantity;
    return good(`${def.name} × ${quantity} 已计入舰队库存，共 ${held + quantity} 件。`);
  }

  const cargo = getCargoItems(state);
  if (def.material) {
    const stack = cargo.find(other => canStackMaterial(other, { type, quantity }));
    if (stack) {
      stack.quantity = itemQuantity(stack) + quantity;
      return good(`已领取${def.name} × ${quantity}，已堆叠至 ${stack.quantity} 件。`, { item: stack });
    }
  }

  // Reserve a free footprint before rolling stats or consuming an instance ID.
  if (!canAllocateItems(state) || state.items.length >= 5000) return bad('存档物品容量已满。');
  const position = findCargoPlacement(cargo, getCargoSize(state), { type });
  if (!position) return bad('货仓空间不足，请整理货仓后再领取。');
  const source = rolls ? { affixes: rollAffixes(type, random, { rarity }) } : def.material ? { quantity } : {};
  const item = createOwnedItem(state, type, null, null, position.rotation, source);
  item.cargoX = position.cargoX;
  item.cargoY = position.cargoY;
  state.items.push(item);
  const label = rolls ? RARITIES[rarity].label + def.name : def.name;
  return good(`${label}${quantity > 1 ? ' × ' + quantity : ''}已放入货仓。`, { item });
}
