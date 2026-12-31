/** Chart permissions are derived from the current flagship and saved
 * observations. A preview never visits a location or rolls new intel. */
import { chartDistances } from './routes.js';
import { getChartRules } from './chart-rules.js';

export const RUMOR_WEEKS = 8;
// A complete atlas grants static information, never a visit, a trade
// connection or a live scan. Instances retain their own public chart.
export const isFogEnabled = (state,map=state.map) => !map?.instanceId && getChartRules(state).fogOfWar;
export const isFullyExplored = (state,map=state.map) => !!map?.instanceId || getChartRules(state).fullExploration;

/** Public navigation beacons do not constitute a visit or an active scan. */
export const publicLandmark = node =>
  node?.type==='station' ? '星港' : node?.type==='gate' ? '星门' : '';

export function getScanRange(state) {
  const scanner = state.items?.some(item => item.type==='scanner' && item.mode!=='off' &&
    Number.isInteger(item.x) && Number.isInteger(item.y));
  return 1 + Number(!!scanner) + Math.floor((state.ship?.upgrades?.scanner || 0)/2);
}

export function getRumors(state) {
  return (state.campaign?.rumors || []).filter(r=>r.expiresDay>state.day).map(r=>({...r}));
}

export function getIntelSource(state,node,map=state.map,distances) {
  if (!node || !map) return 'unknown';
  if (!isFogEnabled(state,map)) return 'public';
  const current = map.mapId===state.map.mapId;
  // Visiting records the static chart. Only a current scan can reveal fleets,
  // territorial control, live services or the outcome of a future arrival.
  if (current && (node.id===map.currentId ||
      (distances || chartDistances(map,map.currentId)).get(node.id)<=getScanRange(state))) return 'scan';
  if (node.visited) return 'visited';
  if (isFullyExplored(state,map)) return 'charted';
  if (state.campaign.rumors?.some(r=>r.mapId===map.mapId && r.nodeId===node.id && r.expiresDay>state.day)) return 'rumor';
  return 'unknown';
}

export const isLiveSource = source => source==='public' || source==='scan';

export function isLiveLocation(state,node,map=state.map,distances) {
  return isLiveSource(getIntelSource(state,node,map,distances));
}

/** A visit unlocks local details beyond the public navigation beacons. */
export function isKnownLocation(state,node,map=state.map) {
  return !!(node && map && (isFullyExplored(state,map) || node.visited ||
    (map.mapId===state.map.mapId && node.id===map.currentId)));
}

const pendingInvestigation = node => node?.investigationMode==='once' && !node.instanceId && !node.lastInvestigationDay;

/** Signals do not reveal the location's other properties. A visited site in
 * an older save is already known, even if the ship left it without scanning. */
export function hasInvestigationSignal(state,node,map=state.map) {
  return !!(pendingInvestigation(node) && (node.investigationDiscovered===true ||
    isKnownLocation(state,node,map) || !isFogEnabled(state,map)));
}

/** Call only after a command has passed its checks. A reserve ship's loadout
 * projection shares the real chart but cannot scan on behalf of the flagship. */
export function rememberInvestigationSignals(state) {
  const {map}=state;
  if (!map || !isFogEnabled(state,map) || isFullyExplored(state,map) ||
      state.fleet?.ships?.some(record=>record.ship===state.ship)) return;
  const distances=chartDistances(map,map.currentId);
  const range=getScanRange(state);
  for (const node of map.nodes) {
    if (!node.investigationDiscovered && pendingInvestigation(node) && distances.get(node.id)<=range)
      node.investigationDiscovered=true;
  }
}

export function validateIntel(state) {
  const rumors = state.campaign.rumors;
  if (rumors===undefined) return true;
  if (state.campaign.config.ruleset!=='open' || !Array.isArray(rumors) || rumors.length>RUMOR_WEEKS) return false;
  const locations = new Set();
  let previous = 0;
  for (const rumor of rumors) {
    if (!rumor || !Number.isSafeInteger(rumor.day) || rumor.day<=previous || rumor.day>state.day ||
        !Number.isSafeInteger(rumor.expiresDay) || rumor.expiresDay!==rumor.day+RUMOR_WEEKS ||
        typeof rumor.message!=='string' || !rumor.message || rumor.message.length>240) return false;
    const map = Object.values(state.sectorMaps).find(m=>m.mapId===rumor.mapId);
    const key = rumor.mapId+'/'+rumor.nodeId;
    if (!map?.nodes.some(n=>n.id===rumor.nodeId) || locations.has(key)) return false;
    locations.add(key);
    previous = rumor.day;
  }
  return true;
}
