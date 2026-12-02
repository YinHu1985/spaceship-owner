import { DEFAULT_CAMPAIGN_CONFIG } from '../campaign.js';
import { DEFAULT_SHIP_IDENTITY } from '../ship-identity.js';

/** UI-only selections and preferences; never serialized into GameState. */
export function createUIState(state, quality = 'high') {
  return {
    screen: 'menu', newConfig: { ...DEFAULT_CAMPAIGN_CONFIG }, newShip: { ...DEFAULT_SHIP_IDENTITY },
    page: 'hangar', selected: null, grab: null, lootSelected: null, income: null, campaignNotice: null,
    discardId: null, discardReturn: false, battleSelected: null, lastBattleReport: null, preparingEncounter: false, rotation: 0,
    node: state.map.currentId, mapView: 'local', sector: state.sector, npcId: null,
    refitSelected: null, buy: [], sell: [], modal: null, quality,
    autoPreferred: true, battleSpeed: 1, catalogTab: 'equipment', catalogCategory: 'all',
    catalogRarity: 'all', catalogQuery: '', enemyRank: 0,
  };
}

export function resetGameSelection(ui, state) {
  Object.assign(ui, {
    screen: 'game', page: 'hangar', selected: null, grab: null, lootSelected: null,
    income: null, campaignNotice: null, discardId: null, discardReturn: false, battleSelected: null, lastBattleReport: null, preparingEncounter: false, rotation: 0,
    node: state.map.currentId, sector: state.sector, mapView: 'local',
    npcId: null, refitSelected: null, buy: [], sell: [],
  });
}
