import { chartDistances, findRoute } from './routes.js';
import { rememberInvestigationSignals } from './intel.js';

/** Permanent chart connections. Consumers can plan a route before either chart
 * is generated. The compact and expanded generators use the same endpoints. */
export const sectorTopology = config => config.ruleset === 'open' ? 'ring' : 'chain';

export function sectorGateTargets(config, sector) {
  const count = config.sectorCount;
  if (!Number.isInteger(sector) || sector < 1 || sector > count) return {};
  // Two sectors share just one pair of gates, even on a circular route.
  const wrap = count > 2 && sectorTopology(config) === 'ring';
  return {
    previous: sector > 1 ? sector - 1 : wrap ? count : null,
    next: sector < count ? sector + 1 : wrap ? 1 : null,
  };
}

export function getSectorLinks(config, sector) {
  const { previous, next } = sectorGateTargets(config, sector);
  return [previous, next].filter(Number.isInteger);
}

/** Reuse the local route planner for both the overview and gate selection. */
export function sectorNetwork(config) {
  const nodes = Array.from({length:config.sectorCount}, (_,i) => ({id:i+1}));
  const edges = nodes.flatMap(({id}) => getSectorLinks(config,id).filter(to => id < to).map(to => [id,to]));
  return {nodes,edges};
}

export function sectorDistances(config, from) {
  return chartDistances(sectorNetwork(config), from);
}

/** Follow the shortest sequence of bidirectional gates, independent of sector numbering. */
export function nextSectorHop(config, from, to) {
  return findRoute(sectorNetwork(config), to, from)?.[1] ?? null;
}

export function gateToward(state, destination) {
  const hop = nextSectorHop(state.campaign.config, state.sector, destination);
  return hop === null ? null : state.map.nodes.find(node => node.type === 'gate' && node.targetSector === hop) ?? null;
}

export const sectorMapId = sector => `sector:${sector}`;
export function sectorFromMapId(mapId) {
  if (typeof mapId !== 'string' || !/^sector:[1-9]\d*$/.test(mapId)) return null;
  const sector = Number(mapId.slice(7));
  return Number.isSafeInteger(sector) ? sector : null;
}

export const sectorLocation = (sector, nodeId) => ({ mapId:sectorMapId(sector), nodeId });
export const currentLocation = state => ({ mapId:state.map.mapId, nodeId:state.map.currentId });
export const isInstanceId = id => typeof id === 'string' && /^instance:[1-9]\d{0,12}$/.test(id);

/** Upgrade a saved {sector,nodeId} in place. Never allow two conflicting IDs. */
export function restoreLocation(location) {
  if (!location || typeof location.nodeId !== 'string') return false;
  if (location.sector !== undefined) {
    if (location.mapId !== undefined || !Number.isSafeInteger(location.sector) || location.sector < 1) return false;
    location.mapId = sectorMapId(location.sector);
    delete location.sector;
  }
  return sectorFromMapId(location.mapId) !== null || isInstanceId(location.mapId);
}

/** Lookup never generates or visits a chart. A node ID only has meaning on its own map. */
export function resolveLocation(state, location) {
  const instance = isInstanceId(location?.mapId) ? state.instances?.records?.[location.mapId] : null;
  const sector = sectorFromMapId(instance ? instance.entry.mapId : location?.mapId);
  if (sector === null) return null;
  const map = instance?.map ?? (sector === state.sector && !state.map.instanceId ? state.map : state.sectorMaps?.[sector]);
  if (!map || map.mapId !== location.mapId) return null;
  const node = map.nodes.find(n => n.id === location.nodeId);
  return node ? { sector, map, node } : null;
}

/** Keep the legacy active map reference bound to the visited chart. Navigation
 * commands own costs, encounters, visits and service permissions. */
export function setCurrentLocation(state, location) {
  const target = resolveLocation(state, location);
  if (!target) return false;
  rememberInvestigationSignals(state);
  state.sector = target.sector;
  state.map = target.map;
  if (!target.map.instanceId) state.sectorMaps[target.sector] = target.map;
  state.map.currentId = target.node.id;
  rememberInvestigationSignals(state);
  return true;
}
