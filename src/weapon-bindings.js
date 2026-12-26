/** Physical weapon slots shared by game commands and UI input. */
export const WEAPON_SHORTCUTS = Object.freeze(['q', 'e', 'r', 't']);

/** Cargo can still have a dormant shortcut on a parked ship. Sales, refits
 * that consume an item, and discards must release it on that ship too. */
export function clearWeaponBinding(state, id, keepShipId) {
  for (const record of [state,...(state.fleet?.ships??[])]) {
    if (!record.weaponBindings || (keepShipId!=null && record.ship.id===keepShipId)) continue;
    for (const key of WEAPON_SHORTCUTS) {
      if (record.weaponBindings[key] === id) record.weaponBindings[key] = null;
    }
  }
}
