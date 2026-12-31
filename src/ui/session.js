/** Application state ownership and income bookkeeping, independent of DOM and storage globals. */
export function createSession({ state: initialState, hasSave: initialHasSave = false, repository, library }) {
  let state = initialState, hasSave = initialHasSave;
  // The active checkpoint belongs to the session, never to exported game data.
  // Manual and legacy saves are snapshots. Only an autosave is updated in place.
  let slot=null, unsaved=false, forked=false;
  function activate(next,created=false) {
    slot=next;
    library?.activate?.(slot?.kind==='auto'?slot.id:null,created);
  }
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
    try {
      if(library) {
        const id=slot?.kind==='auto'?slot.id:null;
        const saved=library.write(state,{kind:'auto',id,expectedSavedAt:id?slot.savedAt:undefined});
        if(saved){
          if(id && saved.id!==id)forked=true;
          activate(saved,saved.id!==id);
        }
        unsaved=!saved;
      }else unsaved=repository.save(state)===false;
    } catch { unsaved=true; }
    return !unsaved;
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
    replace(next,source=null) {
      state=next;activate(source);hasSave=true;unsaved=false;forked=false;baseline=snapshot();
    },
    activeSlot:()=>slot,
    unsaved:()=>unsaved,
    forked:()=>forked,
    detach(id) {
      if(slot?.id===id){activate(null);forked=false;}
    },
    persist, accept,
  };
}
