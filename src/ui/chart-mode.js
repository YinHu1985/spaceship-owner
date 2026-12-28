import { isDocked } from '../location-access.js';

/** The flight map is a base screen. A chart with a return destination is
 * always a viewer, even when the destination is the flight map itself. */
export function isReadonlyChart(state,ui) {
  return isDocked(state) || (ui?.page==='map' && !!ui.serviceOrigin);
}
