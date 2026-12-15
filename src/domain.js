/** Public campaign API for any host. No browser, renderer, storage or audio imports. */
export { CATALOG, RARITIES, NUMERIC_FAMILIES, COMMODITY_TYPES } from './catalog.js';
export { SHIP_CONFIGURATIONS } from './ship-config.js';
export { SECTOR_COUNT, SECTORS, getSectorInfo, getGateAccess, getCampaignConfig, getSectorCount, getLocationInfo, normalizeCampaignConfig } from './campaign.js';
export { resolveItem, defaultItemMode } from './equipment.js';
export { getCargoItems, getCargoSize } from './cargo.js';
export { isCellAvailable, canPlace } from './ship-layout.js';
export { computeStats } from './ship-stats.js';
export { WEAPON_SHORTCUTS } from './weapon-bindings.js';
export { getShape, placeItem, canPlaceCargo, placeCargoItem, toCargo, autoArrangeCargo, discardItem, collectLoot, discardPendingLoot, setItemMode, bindWeapon } from './inventory.js';
export { getShop, readShop, getShopCargoSize, getStationSpecialties, getStationDemandGoods, getCommodityPrice, getCommodityMarkets, getTradePrice, getTradeView, quoteTrade, transact } from './commerce.js';
export { STATION_TYPES, LOOT_PROFILES, COMMODITY_CATEGORIES, getStationProfile, getLootProfile } from './location-profiles.js';
export { getCampaignPressureInfo, getOccupationInfo, isLocationServiceAvailable } from './campaign-pressure.js';
export { repair, getConfigurationInfo, switchConfiguration, UPGRADES, upgradeCost, getUpgradeInfo, upgrade } from './shipyard.js';
export { generateMap, createGame, moveTo, escapeEncounter, completeBattle, newSector } from './voyage.js';
export { getInvestigationInfo, investigate } from './investigation.js';
export { visitEvent } from './visit-events.js';
export { validateState } from './save-state.js';
export { getContractBoard, getActiveContract, acceptContract, surveySite, deliverContract, cancelContract } from './contracts.js';
