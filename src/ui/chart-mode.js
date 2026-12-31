import { getCampaignRules } from '../campaign.js';
import { expectedSectorNodeCount } from '../world.js';
import { isDocked } from '../location-access.js';

/** The flight map is a base screen. A chart with a return destination is
 * always a viewer, even when the destination is the flight map itself. */
export function isReadonlyChart(state,ui) {
  return isDocked(state) || (ui?.page==='map' && !!ui.serviceOrigin);
}

// Local encounters have their own levels. The economy's baseline of 1
// is not a prediction of what the player will face at this location.
export const hasAreaDifficulty = state => !!state.map?.instanceId || getCampaignRules(state).difficulty!=='local';
export const hasSectorDifficulty = state => getCampaignRules(state).difficulty==='sector';
export const sectorSummary = (state,sector) => hasSectorDifficulty(state)
  ? `难度 ${sector.difficulty}` : `${expectedSectorNodeCount(sector.id,state)} 个地点`;

export function gateLocatorLabel(state,gate) {
  if (!gate || getCampaignRules(state).topology==='ring')return '定位航线星门';
  return gate.targetSector>state.sector?'定位内圈星门':'定位返程星门';
}
