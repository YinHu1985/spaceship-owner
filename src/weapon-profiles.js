/** Ordinary weapon power draw scales with technology, alongside its damage. */
export const WEAPON_ENERGY_SCALE=Object.freeze({white:1,green:1.28,blue:1.65,purple:2.15,orange:2.8,red:3.65});
const PROFILES=Object.freeze({
  beam:Object.freeze({attackType:'beam',interval:.25,energyCost:1.05}),
  cannon:Object.freeze({attackType:'kinetic',interval:.32,energyCost:.8}),
  railgun:Object.freeze({attackType:'kinetic',interval:.32,energyCost:2}),
  missile:Object.freeze({attackType:'missile',interval:1.15,energyCost:4}),
  drone:Object.freeze({attackType:'missile',interval:1.15,energyCost:2.8}),
});

/** Independent-charge specials retain their own timing and zero battery cost. */
export function getBaseWeaponProfile(def){
  if(!def||def.category!=='weapon')return null;
  if(def.weapon)return {...def.weapon};
  const profile=PROFILES[def.family];if(!profile)return null;
  return {...profile,energyCost:Math.round(profile.energyCost*(WEAPON_ENERGY_SCALE[def.rarity]??1)*10000)/10000};
}
