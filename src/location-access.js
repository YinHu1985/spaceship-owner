/** A place describes which entrances and contacts are visible at the ship's actual position. */
import { getCommercialNpcs } from './npcs.js';
import { isLocationServiceAvailable } from './campaign-pressure.js';
import { good, bad, hasPendingLoot } from './state-events.js';

export const PORT_FACILITIES = Object.freeze({
  shop:   { name:'商店街', icon:'cargo', service:'装备 · 贸易货物' },
  market: { name:'自由集市', icon:'trade', service:'冒险者交易' },
  yard:   { name:'船坞', icon:'ship', service:'维修 · 改装' },
  arena:  { name:'竞技场', icon:'target', service:'模拟对战 · 奖金' },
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

// Orbiting a station exposes its entrance, but does not put the fleet in port.
export function isDocked(state) {
  return state.docked === true && canVisit(state);
}

/** Docking and undocking do not consume a travel step or refresh the port. */
export function setDocked(state, docked) {
  if(typeof docked!=='boolean'||!canVisit(state))return bad('当前无法进出星港。');
  if(hasPendingLoot(state))return bad('请先整理待收取物品。');
  state.docked=docked;
  return good(docked?'已入港。':'已出港。');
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
