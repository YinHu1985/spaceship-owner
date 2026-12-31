import { DEFAULT_CAMPAIGN_CONFIG } from '../campaign.js';
import { DEFAULT_SHIP_IDENTITY } from '../ship-identity.js';
import { isDocked } from '../location-access.js';
import { currentLocation, sectorMapId } from '../world-links.js';

export const emptyOffer = () => ({ buy:[], sell:[], sellQuantities:{} });

/** UI-only selections and preferences; never serialized into GameState. */
export function createUIState(state, quality = 'high', testMode = false, tutorials = true) {
  return {
    screen: 'menu', newConfig: { ...DEFAULT_CAMPAIGN_CONFIG }, newShip: { ...DEFAULT_SHIP_IDENTITY },
    page: isDocked(state)?'commercial':'map', shipId:null, fleetOffer:null, facility: null, contractPort: null,
    testMode: testMode === true,
    tutorials: tutorials !== false,
    storageSelection: null, storageOpen: {},
    serviceOrigin: null, departureTarget: null, selected: null, clickSwapId: null, grab: null, lootSelected: null, income: null, campaignNotice: null,
    battleSelected: null, lastBattleReport: null, preparingEncounter: false, rotation: 0,
    node: state.map.currentId, mapView: 'local', mapMenu: 'arrival', sector: state.sector, npcId: null,
    arenaOpponentId: null, refitSelected: null, refitBatch: null, tradeInspection: null, ...emptyOffer(), modal: null, quality,
    autoPreferred: true, battleSpeed: 1, catalogTab: 'equipment', catalogCategory: 'all',
    catalogRarity: 'all', catalogQuery: '', enemyRank: 0,
  };
}

export function resetGameSelection(ui, state) {
  returnToShipPosition(ui, state);
  Object.assign(ui, {
    screen: 'game', arenaOpponentId: null, lootSelected: null, income: null, campaignNotice: null, trackedContract:null,
    battleSelected: null, lastBattleReport: null, rotation: 0, refitSelected: null, refitBatch: null,
  });
}

/** Resume at the port hub or on the local chart, never in a previous visit's subpage. */
export function returnToShipPosition(ui, state) {
  Object.assign(ui, {
    page:isDocked(state)?'commercial':'map', shipId:null, fleetOffer:null, mapView:'local', mapMenu:'arrival', node:state.map.currentId, sector:state.sector,
    facility:null, contractPort:null, npcId:null, tradeInspection:null, ...emptyOffer(), selected:null, clickSwapId:null, grab:null, hangarInspect:null,
    serviceOrigin:null, departureTarget:null, preparingEncounter:false, storageSelection:null,
  });
}

/** Restore a plan, never restart the engines after combat or an escape. */
export function returnFromEncounter(ui,state,encounter) {
  returnToShipPosition(ui,state);
  const target=encounter?.routeDestination;
  const here=currentLocation(state);
  if(!target||isDocked(state)||state.encounter||(encounter.mapId??sectorMapId(encounter.sector))!==here.mapId||target===here.nodeId)return;
  if(state.map.nodes.some(node=>node.id===target))Object.assign(ui,{node:target,mapMenu:'expanded'});
}
