import { DEFAULT_CAMPAIGN_CONFIG } from '../campaign.js';
import { DEFAULT_SHIP_IDENTITY } from '../ship-identity.js';

/** UI-only selections and preferences; never serialized into GameState. */
export function createUIState(state, quality = 'high') {
  return {
    screen: 'menu', newConfig: { ...DEFAULT_CAMPAIGN_CONFIG }, newShip: { ...DEFAULT_SHIP_IDENTITY },
    page: 'map', shipId:null, fleetOffer:null, facility: null, contractPort: null, catalogOrigin: null, selected: null, grab: null, lootSelected: null, income: null, campaignNotice: null,
    discardId: null, discardReturn: false, battleSelected: null, lastBattleReport: null, preparingEncounter: false, rotation: 0,
    node: state.map.currentId, mapView: 'local', mapMenu: 'arrival', sector: state.sector, npcId: null,
    arenaOpponentId: null, refitSelected: null, tradeInspection: null, buy: [], sell: [], modal: null, quality,
    autoPreferred: true, battleSpeed: 1, catalogTab: 'equipment', catalogCategory: 'all',
    catalogRarity: 'all', catalogQuery: '', enemyRank: 0,
  };
}

export function resetGameSelection(ui, state) {
  returnToShipPosition(ui, state);
  Object.assign(ui, {
    screen: 'game', arenaOpponentId: null, lootSelected: null, income: null, campaignNotice: null, discardId: null,
    discardReturn: false, battleSelected: null, lastBattleReport: null, rotation: 0, refitSelected: null,
  });
}

/** Return to the local chart while keeping session preferences, reports and pending receipts. */
export function returnToShipPosition(ui, state) {
  Object.assign(ui, {
    page:'map', shipId:null, fleetOffer:null, mapView:'local', mapMenu:'arrival', node:state.map.currentId, sector:state.sector,
    facility:null, contractPort:null, catalogOrigin:null, npcId:null, tradeInspection:null, buy:[], sell:[], selected:null, grab:null,
    preparingEncounter:false,
  });
}
