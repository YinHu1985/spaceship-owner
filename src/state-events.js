/** Plain state transitions shared by domain commands; no browser or persistence access. */
export const good = (message, extra = {}) => ({ ok: true, message, ...extra });
export const bad = message => ({ ok: false, message });

// The non-spendable total may reach the save limit without blocking other rewards.
export function operationLogGain(state,amount) {
  return Math.max(0, Math.min(amount, 1e12-state.scrap));
}

export function log(state, message) {
  state.log.unshift({ day: state.day, message });
  state.log = state.log.slice(0, 30);
}

/** New income waits for the player's placement decision instead of silently filling cargo. */
export function queueLoot(state, item) {
  if (!state.pendingLoot) state.pendingLoot = [];
  Object.assign(item, { x: null, y: null, cargoX: null, cargoY: null });
  state.pendingLoot.push(item);
  return item;
}

export function hasPendingLoot(state) {
  return !!state.pendingLoot?.length;
}
