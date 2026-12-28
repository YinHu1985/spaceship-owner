import { canPlace } from './ship-layout.js';
import { computeStats } from './ship-stats.js';
import { resolveItem } from './equipment.js';
import { itemStorageLabel } from './item-presentation.js';
import { isLoadoutLocked } from './encounter-state.js';

/** Evaluate a prospective layout without changing items, resources or the save. */
export function previewLoadout(state, id, { x, y, rotation = 0, remove = false, replacement = null } = {}) {
  const item = state.items.find(entry => entry.id === id);
  if (!item) return { ok: false, reason: '这件装备已不在货仓中。' };
  if (resolveItem(item).cargoOnly) return { ok: false, reason: `${itemStorageLabel(item)}仅存放于货仓，不参与舰船装配。` };
  if (isLoadoutLocked(state)) return { ok: false, reason: '战斗期间无法调整装配。' };
  if(replacement&&!replacement.ok)return {ok:false,reason:replacement.message};
  const replacedId=replacement?.old?.id;
  if (!remove && !canPlace(state, item, x, y, rotation, replacedId??id)) return { ok: false, reason: '当前位置放不下，请选择其他格子或旋转装备。' };
  const before = computeStats(state);
  const items = state.items.map(entry => {
    if(entry.id===replacedId)return {...entry,...replacement.position};
    return entry.id === id ? { ...entry, x: remove ? null : x, y: remove ? null : y, rotation: remove ? entry.rotation : rotation } : entry;
  });
  return { ok: true, before, after: computeStats({ ...state, items }), x, y, remove };
}

export function suggestedPlacement(state, id, rotation = 0) {
  const item = state.items.find(entry => entry.id === id);
  if (!item) return null;
  for (let y = 0; y < state.ship.gridHeight; y++) {
    for (let x = 0; x < state.ship.gridWidth; x++) {
      if (canPlace(state, item, x, y, rotation, id)) return { x, y, rotation };
    }
  }
  return null;
}
