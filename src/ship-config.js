/** Configuration trades storage rows for active bays without changing the total area. */
export const SHIP_CONFIGURATIONS=Object.freeze({
  balanced:Object.freeze({key:'balanced',name:'均衡',mainHeight:7,cargoHeight:6}),
  freight:Object.freeze({key:'freight',name:'货运',mainHeight:5,cargoHeight:8}),
  combat:Object.freeze({key:'combat',name:'战斗',mainHeight:9,cargoHeight:4}),
});

export function configurationDimensions(key='balanced',gridUpgrades=0) {
  if(!Object.hasOwn(SHIP_CONFIGURATIONS,key)||!Number.isInteger(gridUpgrades)||gridUpgrades<0||gridUpgrades>3)return null;
  const config=SHIP_CONFIGURATIONS[key],mainHeight=config.mainHeight+gridUpgrades;
  return {
    main:{width:8,height:mainHeight,usable:8*mainHeight-4},
    cargo:{width:8,height:config.cargoHeight,usable:8*config.cargoHeight},
  };
}
