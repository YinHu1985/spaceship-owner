/** Application state ownership and income bookkeeping, independent of DOM and storage globals. */
export function createSession({ state: initialState, hasSave: initialHasSave = false, repository }) {
  let state = initialState, hasSave = initialHasSave;
  const snapshot = () => ({
    credits: state.credits, scrap: state.scrap,
    // Docking a module or changing flagship moves already-owned items between
    // two inventories. Neither is an income event.
    ids: new Set([...state.items, ...(state.pendingLoot || []),
      ...(state.fleet?.ships || []).flatMap(entry=>entry.items)].map(item => item.id)),
  });
  let baseline = snapshot();
  function persist() {
    hasSave = true;
    baseline = snapshot();
    try { return repository.save(state) !== false; } catch { return false; }
  }
  function accept(result) {
    if (!result.ok) return { receipt: null, saved: null };
    const gains = Object.fromEntries(['credits', 'scrap'].map(key => [key, Math.max(0, result.income?.[key] ?? state[key] - baseline[key])]));
    const items = [...state.items, ...(state.pendingLoot || [])].filter(item => !baseline.ids.has(item.id));
    const receipt = Object.values(gains).some(Boolean) || items.length || result.receipt
      ? { title: result.eventTitle || (result.contractPaid ? '委托结算' : result.dismantled ? '拆解结果' : '收入结算'), message: result.receiptMessage || result.message, gains, items: items.map(item => ({ ...item })) }
      : null;
    return { receipt, saved: persist() };
  }
  return {
    getState: () => state, hasSave: () => hasSave,
    replace(next) { state = next; baseline = snapshot(); },
    persist, accept,
  };
}
