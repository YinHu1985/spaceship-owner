import { getShipLoadout } from '../ship-management.js';

export const inShipyard=ui=>ui.page==='commercial'&&ui.facility==='yard';

// Browsing a bay must never steer the ship, change the formation or affect
// which loadout the map, shop, encounter briefing or arena use.
export function serviceShips(state) {
  const {ships=[],wingIds=[]}=state.fleet||{};
  const byId=new Map(ships.map(({ship})=>[ship.id,ship]));
  const deployed=wingIds.map(id=>byId.get(id)).filter(Boolean);
  const reserves=state.encounter?[]:ships.flatMap(({ship})=>wingIds.includes(ship.id)?[]:[ship]);
  return [state.ship,...deployed,...reserves];
}

export function serviceShipId(state,ui) {
  if(!ui.shipId||(!inShipyard(ui)&&!['hangar','upgrade','fleet'].includes(ui.page)))return state.ship.id;
  if(state.encounter&&!state.fleet?.wingIds.includes(ui.shipId))return state.ship.id;
  return ui.shipId;
}

export function selectedLoadout(state,ui) {
  if(ui.page!=='hangar'&&ui.page!=='upgrade')return state;
  return getShipLoadout(state,serviceShipId(state,ui))||state;
}
