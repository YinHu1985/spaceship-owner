/** A pending contact permits loadout work; a running battle never does. */
export function isEncounterPreparation(state) {
  return state.encounter?.phase === 'preparation';
}

// Unknown phases fail closed. Creation and save loading explicitly initialize
// preparation; the host switches to combat before constructing its runtime.
export function isLoadoutLocked(state) {
  return !!state.encounter && !isEncounterPreparation(state);
}
