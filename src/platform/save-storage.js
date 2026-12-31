/** Storage boundary: repositories accept a host-provided synchronous key/value port. */
import { validateState } from '../save-state.js';

export const SAVE_KEY = 'starhold-save-v1';
const SLOT_PREFIX = 'starhold-slot:';
const SLOT_ID = /^(auto|manual)-[a-z0-9-]{1,64}$/;

function slotKey(id) {
  if (id === 'legacy') return SAVE_KEY;
  return typeof id === 'string' && SLOT_ID.test(id) ? SLOT_PREFIX + id : null;
}

// A slot is one atomic Storage value. Corrupt entries stay addressable by
// their keys, even when their contents cannot provide a title or a date.
function decodeSlot(id, raw) {
  let value;
  try { value = JSON.parse(raw); } catch { /* Unreadable slots can still be deleted. */ }
  const legacy = id === 'legacy';
  const kind = legacy ? 'legacy' : SLOT_ID.exec(id)[1];
  const name = kind === 'manual' && typeof value?.name === 'string' ? value.name : '';
  const savedAt = !legacy && Number.isSafeInteger(value?.savedAt) &&
    value.savedAt > 0 && value.savedAt <= 8640000000000000 ? value.savedAt : 0;
  const state = legacy ? value : value?.state;
  const valid = (legacy || (value?.version === 1 && savedAt > 0)) && validateState(state);
  const config = state?.campaign?.config;
  // The original invasion mode omits the default ruleset. A damaged record
  // may still identify its mode without being safe to load.
  const mode = config?.ruleset ?? (valid || ['single','sectors'].includes(config?.mode) ? 'invasion' : null);
  const ruleset = ['open','invasion'].includes(mode) ? mode : null;
  const forked = kind === 'auto' && value?.forked === true;
  return { id, kind, name, savedAt, ruleset, forked, status:valid ? 'loaded' : 'invalid', state:valid ? state : null };
}

/** Multi-save browser host. The original single-slot save is read in place,
 * never migrated on startup and only removed by an explicit delete. */
export function createSaveLibrary(storage, { now = Date.now, canUpdateAuto = () => true } = {}) {
  let unavailable = !storage, lastTime = null;
  function readRaw(key) {
    try {
      const raw = storage.getItem(key);
      unavailable = false;
      return raw;
    } catch { unavailable = true; return null; }
  }
  function read(id) {
    const key = slotKey(id);
    if (!key) return null;
    const raw = readRaw(key);
    return raw == null ? null : decodeSlot(id, raw);
  }
  function list() {
    const entries = [];
    try {
      const count = storage.length;
      for (let i = 0; i < count; i++) {
        const key = storage.key(i);
        const id = key === SAVE_KEY ? 'legacy' : key?.startsWith(SLOT_PREFIX) ? key.slice(SLOT_PREFIX.length) : null;
        if (!id || slotKey(id) !== key) continue;
        const entry = read(id);
        if (unavailable) return [];
        if (entry) entries.push(entry);
      }
      unavailable = false;
    } catch { unavailable = true; return []; }
    entries.sort((a,b) => b.savedAt - a.savedAt || b.id.localeCompare(a.id));
    lastTime = Math.max(lastTime ?? 0, entries.find(entry => entry.status === 'loaded')?.savedAt ?? 0);
    return entries;
  }
  function write(state, { id, kind = 'auto', name = '', expectedSavedAt } = {}) {
    if (!['auto','manual'].includes(kind) || typeof name !== 'string') return null;
    const key = slotKey(id);
    if (id != null && (!key || !id.startsWith(kind+'-'))) return null;
    if (lastTime === null || unavailable) list();
    if (unavailable) return null;
    try {
      // A denied read must fail the save. Only a successful read can establish
      // that another tab replaced or deleted the checkpoint we loaded.
      const original = key ? readRaw(key) : null;
      if (unavailable) return null;
      const previous = original == null ? null : decodeSlot(id, original);
      const updatingAuto = kind === 'auto' && id != null;
      const stale = updatingAuto && expectedSavedAt !== undefined &&
        (previous?.status !== 'loaded' || previous.savedAt !== expectedSavedAt);
      if (id != null && !stale && previous?.status !== 'loaded') return null;

      function commit(source, separate) {
        // Keep the new branch ahead of the version that prompted the split,
        // even when the two pages save during the same clock tick.
        const savedAt = Math.max(now(), lastTime + 1, (source?.savedAt ?? expectedSavedAt ?? 0) + 1);
        const target = separate || id == null
          ? `${kind}-${savedAt.toString(36)}-${Math.random().toString(36).slice(2,12)}` : id;
        const meta = {version:1, savedAt, name:kind === 'manual' ? name.trim() : ''};
        if (separate || source?.forked) meta.forked = true;
        // Validate a detached copy. Normalization must not reset live combat.
        const raw = JSON.stringify({...meta, state});
        const entry = decodeSlot(target, raw);
        if (entry.status !== 'loaded') return null;
        const targetKey = slotKey(target);
        const current = readRaw(targetKey);
        if (unavailable) return null;
        if (separate || id == null) {
          if (current != null) return null;
        } else if (current !== original) {
          // Recheck after serialization and validation. A split only attempts
          // to insert a fresh key and can never re-enter this branch.
          if (!updatingAuto) return null;
          return commit(current == null ? null : decodeSlot(id, current), true);
        }
        storage.setItem(targetKey, raw);
        lastTime = savedAt;
        return entry;
      }
      return commit(previous, stale || (updatingAuto && !canUpdateAuto(id)));
    } catch { return null; }
  }
  function remove(id) {
    const key = slotKey(id);
    if (!key) return false;
    try {
      if (storage.getItem(key) == null) return false;
      storage.removeItem(key);
      return true;
    } catch { return false; }
  }
  return { list, read, latest:() => list().find(entry => entry.status === 'loaded') ?? null,
    write, remove, unavailable:() => unavailable };
}

/**
 * The port implements getItem(key) and setItem(key, string). Browser, native and
 * in-memory hosts can share the same serialized state and validation rules.
 */
export function createSaveRepository(storage, { key = SAVE_KEY } = {}) {
  // Distinguish a rejected local save from a fresh install without writing either.
  function loadWithStatus() {
    let raw;
    try { raw = storage?.getItem(key); }
    catch { return { state:null, status:'unavailable' }; }
    if (raw == null) return { state:null, status:'empty' };
    try {
      const state = JSON.parse(raw);
      if (validateState(state)) return { state, status:'loaded' };
    } catch { /* Treat malformed JSON like an unsupported save format. */ }
    return { state:null, status:'invalid' };
  }
  return {
    save(state) {
      try {
        if (!storage) return false;
        storage.setItem(key, JSON.stringify(state));
        return true;
      } catch {
        return false;
      }
    },
    loadWithStatus,
    load() { return loadWithStatus().state; },
  };
}

function browserStorage() {
  try { return globalThis.localStorage; } catch { return null; }
}

/** Browser compatibility entry points; pure game modules never read host globals. */
export function saveGame(state) { return createSaveRepository(browserStorage()).save(state); }
export function loadGame() { return createSaveRepository(browserStorage()).load(); }
