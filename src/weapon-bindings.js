/** Physical weapon slots shared by game commands and UI input. */
export const WEAPON_SHORTCUTS = Object.freeze(['q', 'e', 'r', 't']);

export function clearWeaponBinding(state, id) {
  if (!state.weaponBindings) return;
  for (const key of WEAPON_SHORTCUTS) {
    if (state.weaponBindings[key] === id) state.weaponBindings[key] = null;
  }
}
