/** A place describes which entrances and contacts are visible at the ship's actual position. */
import { getCommercialNpcs } from '../npcs.js';
import { isLocationServiceAvailable } from '../campaign-pressure.js';

export const PORT_FACILITIES = Object.freeze({
  shop:   { name:'补给商店', icon:'cargo', service:'舰装 · 特产' },
  market: { name:'自由集市', icon:'trade', service:'冒险者交易' },
  yard:   { name:'船坞', icon:'ship', service:'维修 · 改装' },
});

export function locationAtShip(state) {
  const node = state.map.nodes.find(n => n.id === state.map.currentId);
  if (!isLocationServiceAvailable(state)) return null;
  return node.type === 'station' ? 'port' : node.type === 'gate' ? 'gate' : null;
}

export function canVisit(state, facility) {
  const place = locationAtShip(state);
  if (place === 'port') return !facility || Object.hasOwn(PORT_FACILITIES, facility);
  return place === 'gate' && facility === 'gate';
}

export function contactsAt(state, facility) {
  if (!isLocationServiceAvailable(state)) return [];
  const node = state.map.nodes.find(n => n.id === state.map.currentId);
  if (node.type === 'station') {
    if (!['shop','market'].includes(facility)) return [];
    return getCommercialNpcs(state).filter(person => (person.kind === 'standard') === (facility === 'shop'));
  }
  if (facility && !(facility === 'gate' && node.type === 'gate')) return [];
  return getCommercialNpcs(state);
}

export function localContact(state, ui, id) {
  if (!['map','commercial','trade'].includes(ui.page)) return null;
  if (ui.page === 'map' && ui.mapView === 'sectors') return null;
  return contactsAt(state, ui.page === 'map' ? null : ui.facility).find(person => person.id === id) || null;
}

export function tradeReturn(facility) {
  if (facility === 'gate') return '返回跃迁站';
  return Object.hasOwn(PORT_FACILITIES, facility) ? '返回' + PORT_FACILITIES[facility].name : '返回星图';
}
