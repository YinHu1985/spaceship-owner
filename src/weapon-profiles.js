/** Physical profiles are owned by models. Color never changes power draw. */
export function isWeaponDefinition(def) {
  return def?.category === 'weapon' || def?.category === 'drone';
}
export function getBaseWeaponProfile(def){
  if(!def?.weapon)return null;
  const weapon={...def.weapon};
  if(weapon.compatible)weapon.compatible=[...weapon.compatible];
  return weapon;
}
