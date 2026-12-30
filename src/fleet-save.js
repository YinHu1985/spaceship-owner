import { HULL_TYPES } from './hull-types.js';
import { shipBaySize, FLEET_CARGO } from './ship-config.js';
import { SHIP_COLORS } from './ship-identity.js';
import { computeStats } from './ship-stats.js';
import { canPlace } from './ship-layout.js';
import { normalizeItemInstance } from './equipment.js';
import { CATALOG } from './catalog.js';
import { isWeaponDefinition } from './weapon-profiles.js';
import { WEAPON_SHORTCUTS } from './weapon-bindings.js';
import { UPGRADES } from './shipyard.js';
import { MAX_ESCORTS, newFleet } from './fleet-rules.js';
import { validFleetOrders } from './fleet-formation.js';

// Saves predating AI training have no ability key. Explicit invalid values
// must still fail validation, whether the vessel is active or parked.
export function normalizeUpgrades(upgrades) {
  if(!upgrades||typeof upgrades!=='object'||Array.isArray(upgrades))return false;
  if(!Object.hasOwn(upgrades,'ability'))upgrades.ability=0;
  return Object.entries(UPGRADES).every(([k,def])=>
    Number.isInteger(upgrades[k])&&upgrades[k]>=0&&upgrades[k]<=def.max);
}

// Old single-ship saves had rectangular bays with four closed corners.
// Only relocate modules that would hit the new outline. Never discard one.
export function importSingleShip(s,dimensions) {
  const oldType=s.ship.configuration??'balanced';
  if(!['freight','balanced','combat'].includes(oldType))return false;
  const oldHeight=({freight:5,balanced:7,combat:9})[oldType]+s.ship.upgrades.grid;
  // The shared hold contains every old cargo coordinate. Retain the layout.
  if(s.cargo&&s.cargo.height!==FLEET_CARGO.height){
    if(s.cargo.version!==1||s.cargo.width!==8||s.cargo.height!==({balanced:6,combat:4})[oldType])return false;
    s.cargo.height=FLEET_CARGO.height;
  }
  delete s.ship.configuration;
  if(s.ship.gridHeight!==oldHeight&&s.ship.gridHeight!==dimensions.main.height)return false;
  const old={ship:{gridWidth:8,gridHeight:oldHeight},items:s.items};
  const installed=s.items.filter(i=>i.x!==null&&i.type!=='siegebeam');
  if(s.equipmentVersion!==undefined&&s.ship.gridHeight===oldHeight&&!installed.every(i=>canPlace(old,i,i.x,i.y,i.rotation,i.id)))return false;
  s.fleet=newFleet(s.ship.hullType);
  s.ship.id='ship-1';
  s.ship.gridHeight=dimensions.main.height;
  if(!s.pendingLoot)s.pendingLoot=[];
  // The tiered models changed shape as well. Their complete fleet is packed
  // once, after the old model IDs are converted by migrateEquipment.
  if(s.equipmentVersion===undefined)return true;
  const overflow=[];
  for(const item of installed) {
    if(canPlace(s,item,item.x,item.y,item.rotation,item.id))continue;
    let found=false;
    for(let y=0;!found&&y<s.ship.gridHeight;y++)for(let x=0;x<8;x++){
      if(canPlace(s,item,x,y,item.rotation,item.id)){
        Object.assign(item,{x,y});found=true;break;
      }
    }
    if(!found)overflow.push(item);
  }
  if(overflow.length){
    s.items=s.items.filter(i=>!overflow.includes(i));
    for(const item of overflow)s.pendingLoot.push(Object.assign(item,{x:null,y:null,cargoX:null,cargoY:null}));
  }
  return true;
}

// One global physical-item namespace includes every parked vessel.
export function validateFleet(s,ids,safeId) {
  const fleet=s.fleet;
  if(!fleet||!Array.isArray(fleet.ships)||!Array.isArray(fleet.wingIds)||
    !Number.isSafeInteger(fleet.nextId)||fleet.nextId<2||!fleet.parts||Array.isArray(fleet.parts))return false;
  if(fleet.wingIds.length>MAX_ESCORTS||new Set(fleet.wingIds).size!==fleet.wingIds.length)return false;
  if(Object.keys(fleet.parts).length!==Object.keys(HULL_TYPES).length||
    !Object.keys(HULL_TYPES).every(k=>Number.isSafeInteger(fleet.parts[k])&&fleet.parts[k]>=0&&fleet.parts[k]<=1e12))return false;
  const seen=new Set();
  for(const entry of [s,...fleet.ships]){
    const {ship,items,hull,weaponBindings}=entry;
    if(ship.enemyBay||!safeId(ship.id)||!/^ship-[1-9]\d*$/.test(ship.id)||Number(ship.id.slice(5))>=fleet.nextId||seen.has(ship.id))return false;
    seen.add(ship.id);
    if(entry===s)continue;
    if(typeof ship.name!=='string'||!ship.name.trim()||ship.name.length>80||
      typeof ship.color!=='string'||!Object.hasOwn(SHIP_COLORS,ship.color)||
      typeof ship.hullType!=='string'||!Object.hasOwn(HULL_TYPES,ship.hullType)||
      !normalizeUpgrades(ship.upgrades))return false;
    const main=shipBaySize(ship);
    if(!main||!Number.isInteger(ship.upgrades.grid)||ship.gridWidth!==8||ship.gridHeight!==main.height||
      !Array.isArray(items)||items.length>main.usable||!Number.isFinite(hull)||hull<1)return false;
    for(const i of items){
      if(!safeId(i.id)||ids.has(i.id)||!Object.hasOwn(CATALOG,i.type)||CATALOG[i.type].legacy||
        !normalizeItemInstance(i)||!Number.isInteger(i.rotation)||i.rotation<0||i.rotation>3||
        i.cargoX!=null||i.cargoY!=null||!canPlace(entry,i,i.x,i.y,i.rotation,i.id))return false;
      ids.add(i.id);
    }
    if(hull>computeStats(entry).maxHull||!weaponBindings||typeof weaponBindings!=='object'||Array.isArray(weaponBindings)||
      Object.keys(weaponBindings).some(k=>!WEAPON_SHORTCUTS.includes(k)))return false;
    const assigned=new Set();
    for(const key of WEAPON_SHORTCUTS){
      const id=weaponBindings[key];
      if(id==null)continue;
      if(!safeId(id)||assigned.has(id))return false;
      assigned.add(id);
      // A previously bound gun in shared cargo may have been sold or installed elsewhere.
      if(!items.some(i=>i.id===id&&isWeaponDefinition(CATALOG[i.type]))&&
        ![...s.items,...s.pendingLoot].some(i=>i.x===null&&i.id===id&&isWeaponDefinition(CATALOG[i.type])))weaponBindings[key]=null;
    }
  }
  return validFleetOrders(fleet.orders,seen,fleet.manualEscortPolicy)&&fleet.wingIds.every(id=>id!==s.ship.id&&seen.has(id));
}
