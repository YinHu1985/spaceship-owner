import { contactsAt, isDocked, PORT_FACILITIES } from '../location-access.js';
export { locationAtShip, canVisit, contactsAt, PORT_FACILITIES } from '../location-access.js';

export function localContact(state, ui, id) {
  if (!['map','commercial','trade'].includes(ui.page)) return null;
  if (ui.page === 'map' && (isDocked(state) || ui.mapView === 'sectors')) return null;
  return contactsAt(state, ui.page === 'map' ? null : ui.facility).find(person => person.id === id) || null;
}

export function tradeReturn(facility) {
  if (facility === 'gate') return '返回跃迁站';
  return Object.hasOwn(PORT_FACILITIES, facility) ? '返回' + PORT_FACILITIES[facility].name : '返回星图';
}
