import { pierceLimit } from './combat-damage.js';

/** A weapon's intrinsic trajectory survives every compatible mount.
 * Per-kind priority is geometric (top to bottom, then left to right), not color.
 * Disable a mount in the bay to switch to another connected unit. */
const round=value=>Math.round(value*1e5)/1e5;
// Both kinds turn the same barrel. Only the selected mount supplies rolls.
const socket=kind=>kind==='servo_mount'?'swing_mount':kind;

export function applyWeaponModifiers(base,neighbors) {
  const selected=new Map();
  for (const neighbor of neighbors) {
    const {def,item}=neighbor, kind=def.weaponModifier?.kind;
    if (!base.compatible?.includes(kind)||def.mode==='off')continue;
    const slot=socket(kind),other=selected.get(slot)?.item;
    if (!other||item.y<other.y||item.y===other.y&&item.x<other.x)selected.set(slot,neighbor);
  }
  const weapon={...base},sources=[];
  // Stable application order even if the inventory is sorted or a save imported.
  for(const kind of base.compatible??[]){
    const neighbor=selected.get(socket(kind));
    if(neighbor?.def.weaponModifier.kind!==kind)continue;
    sources.push(neighbor);
    const m=neighbor.def.weaponModifier;
    weapon.damage*=m.damageMultiplier??1;
    weapon.interval*=(m.intervalMultiplier??1)/(1+(m.rateBonus||0));
    weapon.energyCost*=m.energyMultiplier??1;
    if(m.rangeBonus)weapon.range*=1+m.rangeBonus;
    if(m.pierceOverflow)weapon.pierceOverflow=round((weapon.pierceOverflow||0)+m.pierceOverflow);
    if(m.pierceBonus)weapon.pierce=round(Math.min(pierceLimit(weapon),(weapon.pierce||0)+m.pierceBonus));
    if(m.velocityBonus&&kind!=='linked_fire')weapon.projectileSpeed*=1+m.velocityBonus;
    if(m.kind==='beam_charge')weapon.chargeTime=m.chargeTime;
    if(m.kind==='swing_mount'||m.kind==='servo_mount'){
      if(m.servoAngle)weapon.servoAngle=m.servoAngle;
      else weapon.swingAngle=m.swingAngle;
      weapon.energyCost*=1-(m.saving||0);
    }
    if(m.kind==='missile_side'){
      weapon.launchMode='side';
      weapon.sideDistance=m.sideDistance;
      weapon.turnRate*=1+(m.turnBonus||0);
    }
    if(m.kind==='linked_fire'){
      weapon.linkId=neighbor.item.id;
      weapon.linkBoost=m.linkBoost;
      weapon.linkSaving=m.linkSaving||0;
      weapon.linkCost=m.saving||0;
      // The ship must have two connected guns and an automatic receiver.
      if(m.linkDamage)weapon.linkDamage=m.linkDamage;
      if(m.velocityBonus)weapon.linkVelocity=m.velocityBonus;
    }
    if(m.kind==='drone_autonomy'){
      weapon.autonomous=true;
      weapon.droneSpeed*=1+(m.flightBonus||0);
      weapon.droneSeekRadius=m.droneSeekRadius;
    }
  }
  if(sources.length)Object.assign(weapon,{damage:round(weapon.damage),interval:round(weapon.interval),
    energyCost:round(weapon.energyCost),modifierFamilies:sources.map(s=>s.def.weaponModifier.kind)});
  return {weapon,sources};
}
