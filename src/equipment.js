import {CATALOG,NUMERIC_FAMILIES,RARITIES} from './catalog.js';
import {MAX_ENHANCEMENT_LEVEL,WEAPON_ENHANCEMENT_STEPS,enhancementTracks} from './refit-data.js';
import {getBaseWeaponProfile,isWeaponDefinition} from './weapon-profiles.js';
import {isSpecialType,MAX_MATERIAL_QUANTITY} from './material-stacks.js';
import {SYSTEM_POWER_COSTS} from './system-models.js';

import {affixScore,validAffixes,qualityFor,qualityCap,refitQuality,applyAffixes} from './affixes.js';
export {rollAffixes,affixScore,qualityFor} from './affixes.js';

const LIMITS={beam:10000,kinetic:10000,missile:10000,energy:10000,regen:1000,shield:10000,armor:10000,antiAir:1000,speed:20,scanner:5,repair:500,armorReduction:100,shieldReduction:100,antiAirReduction:100};
const NO_UPGRADE_SCALE=new Set(['armorReduction','shieldReduction','antiAirReduction','interceptRange','interceptPower','aiLevel','aiDamageBonus',...SYSTEM_POWER_COSTS]);
// Permanent antiAir bonuses in old saves used throughput points. Preserve
// their fraction of the original gun's output when converting to shots/s.
const LEGACY_AA={pointdefense:22,pointdefense_short:12,pointdefense_far:18,pointdefense_burst:33};
export const qualityPriceMultiplier=score=>Math.pow(5,score);
const round=value=>Math.round(value*10000)/10000;

/** Missing modes in older saves preserve the previously always-on behavior. */
export function defaultItemMode(type) {
  const def=CATALOG[type];
  return def?.cargoOnly?'off':def?.defaultMode||(isWeaponDefinition(def)?'auto':'on');
}

export function isItemModeAllowed(type,mode) {
  if(!Object.hasOwn(CATALOG,type))return false;
  const def=CATALOG[type];
  return def.cargoOnly?mode==='off':isWeaponDefinition(def)?['off','auto','manual'].includes(mode):['off','on'].includes(mode);
}

/** Validate customization fields without sharing mutable objects with templates. */
export function normalizeItemInstance(item) {
  if(!item||!Object.hasOwn(CATALOG,item.type))return false;
  const def=CATALOG[item.type],level=item.upgradeLevel===undefined?0:item.upgradeLevel,bonuses=item.statBonuses===undefined?{}:item.statBonuses,mode=item.mode===undefined?defaultItemMode(item.type):item.mode,enhancements=item.enhancements===undefined?{}:item.enhancements;
  if((item.affixes!==undefined||item.refit!==undefined)&&!validAffixes(def,item.affixes,item.refit))return false;
  if(item.refit)item.refit={...item.refit};
  if(item.affixes!==undefined)item.affixes={...item.affixes};
  if(!isItemModeAllowed(item.type,mode))return false;
  if(item.quantity!==undefined&&(!isSpecialType(item.type)||!Number.isSafeInteger(item.quantity)||item.quantity<1||item.quantity>MAX_MATERIAL_QUANTITY))return false;
  if(['untradeable','protected'].some(key=>item[key]!==undefined&&typeof item[key]!=='boolean'))return false;
  if(!Number.isInteger(level)||level<0||level>10||!bonuses||typeof bonuses!=='object'||Array.isArray(bonuses))return false;
  if(Object.entries(bonuses).some(([key,value])=>!Object.hasOwn(LIMITS,key)||!Object.hasOwn(def.stats,key)||!Number.isFinite(value)||value<0||value>LIMITS[key]))return false;
  if(!enhancements||typeof enhancements!=='object'||Array.isArray(enhancements))return false;
  const tracks=enhancementTracks(def.family);
  if(Object.entries(enhancements).some(([key,value])=>!tracks.some(t=>t.id===key)||!Number.isInteger(value)||value<0||value>MAX_ENHANCEMENT_LEVEL))return false;
  if(def.cargoOnly&&(level!==0||Object.keys(bonuses).length))return false;
  if(item.untradeable!==undefined||def.untradeable)item.untradeable=!!(item.untradeable||def.untradeable);
  if(item.protected!==undefined||def.protected)item.protected=!!(item.protected||def.protected);
  item.upgradeLevel=level;item.statBonuses={...bonuses};item.enhancements={...enhancements};item.mode=mode;return true;
}

/** Resolve a concrete instance; templates and sibling instances are never mutated. */
export function resolveItem(itemOrType) {
  const item=typeof itemOrType==='string'?{type:itemOrType}:{...itemOrType};
  if(!normalizeItemInstance(item))return null;
  const def=CATALOG[item.type],scale=1+item.upgradeLevel*.1;
  const stats=Object.fromEntries(Object.entries(def.stats).map(([key,value])=>{
    let bonus=item.statBonuses[key]||0;
    if(key==='antiAir'&&LEGACY_AA[item.type])bonus*=value/LEGACY_AA[item.type];
    return [key,round(value*(NO_UPGRADE_SCALE.has(key)?1:scale)+bonus)];
  }));
  const weapon=getBaseWeaponProfile(def),enhancements=item.enhancements;
  const weaponModifier=def.weaponModifier?{...def.weaponModifier}:null;
  const affixes=item.affixes??{},score=affixScore(affixes);
  const rarity=def.legacy||!def.affixPool?.length?def.rarity:
    item.refit?refitQuality(item.refit):qualityFor(score);
  applyAffixes(def,stats,weapon,weaponModifier,affixes);
  // Preserve benefits earned in older saves. The new workshop only edits rolls.
  for(const track of enhancementTracks(def.family))if(track.stat)stats[track.stat]=round(stats[track.stat]*(1+track.step*(enhancements[track.id]||0)));
  if(weapon&&NUMERIC_FAMILIES.includes(def.family)){
    stats[weapon.attackType]=round(stats[weapon.attackType]*(1+WEAPON_ENHANCEMENT_STEPS.damagePerLevel*(enhancements.power||0)));
    weapon.interval=round(weapon.interval*(1-WEAPON_ENHANCEMENT_STEPS.cooldownPerLevel*(enhancements.cooldown||0)));
    weapon.energyCost=round(weapon.energyCost*(1+WEAPON_ENHANCEMENT_STEPS.powerEnergyPerLevel*(enhancements.power||0))*(1-WEAPON_ENHANCEMENT_STEPS.efficiencyPerLevel*(enhancements.efficiency||0)));
  }
  // Rerolling cheap stock must not create a guaranteed resale profit.
  const priceMultiplier=qualityPriceMultiplier(item.refit?.baseScore??score);
  return {...def,...(weapon?{weapon}:{}),...(weaponModifier?{weaponModifier}:{}),
    ...(def.storageGroup?{quantity:item.quantity??1}:{}),untradeable:!!item.untradeable,protected:!!item.protected,
    id:item.id,type:item.type,upgradeLevel:item.upgradeLevel,statBonuses:{...item.statBonuses},
    ...(item.refit?{refit:item.refit}:{}),affixCap:def.affixPool?.length?qualityCap(rarity):0,
    enhancements:{...enhancements},enhancementLevel:Object.values(enhancements).reduce((sum,level)=>sum+level,0),
    ...(def.affixPool?{affixPool:[...def.affixPool]}:{}),mode:item.mode,stats,affixes:{...affixes},affixScore:score,rarity,color:RARITIES[rarity].color,
    shape:def.shape.map(cell=>[...cell]),price:Math.round(def.price*priceMultiplier*(1+item.upgradeLevel*.2))};
}
