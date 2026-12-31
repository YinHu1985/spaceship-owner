/** The calendar (state.day, starting at week 1) is the only advancing clock.
 * Existing schedules use elapsed weeks. A legacy rescue advanced the calendar
 * but not those schedules, so preserve that historical gap as a fixed offset.
 */
export function worldSteps(state) {
  return state.day - 1 - (state.campaign?.legacyRescueWeeks ?? 0);
}

export function restoreWorldClock(state) {
  const {npcs, campaign, day} = state;
  if (!npcs || !Number.isSafeInteger(day) || day < 1) return false;
  if (npcs.version === 1) {
    if (!Number.isSafeInteger(npcs.steps) || npcs.steps < 0 || npcs.steps >= day ||
        campaign.legacyRescueWeeks !== undefined) return false;
    const gap = day - 1 - npcs.steps;
    if (gap) campaign.legacyRescueWeeks = gap;
    delete npcs.steps;
    npcs.version = 2;
  }
  const offset = campaign.legacyRescueWeeks;
  return !Object.hasOwn(npcs,'steps') &&
    (offset === undefined || (Number.isSafeInteger(offset) && offset >= 0 && offset < day));
}
