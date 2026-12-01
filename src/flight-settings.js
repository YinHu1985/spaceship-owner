export const FLIGHT_STORAGE_KEY = 'frontier-flight-settings';
export const DEFAULT_FLIGHT_SETTINGS = Object.freeze({ testAutopilot: false });

function browserStorage() {
  try { return globalThis.localStorage; } catch { return null; }
}

/** Local testing preference; deliberately separate from voyage saves and equipment. */
export function createFlightSettings({ storage = browserStorage() } = {}) {
  let settings = { ...DEFAULT_FLIGHT_SETTINGS };
  try {
    const saved = JSON.parse(storage?.getItem(FLIGHT_STORAGE_KEY) || 'null');
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) settings.testAutopilot = saved.testAutopilot === true;
  } catch { /* A missing or corrupt preference always uses normal piloting. */ }
  return {
    getSettings: () => ({ ...settings }),
    setTestAutopilot(enabled) {
      settings = { testAutopilot: enabled === true };
      try { storage?.setItem(FLIGHT_STORAGE_KEY, JSON.stringify(settings)); } catch { /* Keep the choice for this session. */ }
      return { ...settings };
    },
  };
}
