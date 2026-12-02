/** Storage boundary: repositories accept a host-provided synchronous key/value port. */
import { validateState } from '../save-state.js';

export const SAVE_KEY = 'starhold-save-v1';

/**
 * The port implements getItem(key) and setItem(key, string). Browser, native and
 * in-memory hosts can share the same serialized state and validation rules.
 */
export function createSaveRepository(storage, { key = SAVE_KEY } = {}) {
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
    load() {
      try {
        const state = JSON.parse(storage?.getItem(key) || 'null');
        return validateState(state) ? state : null;
      } catch {
        return null;
      }
    },
  };
}

function browserStorage() {
  try { return globalThis.localStorage; } catch { return null; }
}

/** Browser compatibility entry points; pure game modules never read host globals. */
export function saveGame(state) { return createSaveRepository(browserStorage()).save(state); }
export function loadGame() { return createSaveRepository(browserStorage()).load(); }
