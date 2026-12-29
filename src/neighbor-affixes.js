import { SYSTEM_POWER_COSTS } from './system-models.js';

// Keep the roll on its source. A layout computes the benefit separately for
// each enabled, edge-adjacent target, without changing either saved item.
const system=(label,limit,families,stat)=>({label,limit,stat,accepts:d=>families.includes(d.family)});
const ordinaryWeapon=d=>d.weapon&&d.family!=='emp'&&d.rarity!=='red';
const weapon=(label,limit,stat,accepts=ordinaryWeapon,operation='scale')=>
  ({label,limit,stat,accepts,operation});
const directBeam=d=>d.weapon?.compatible?.includes('prism');
const rules={
  neighborStorage:system('邻接电池与电容储能',.12,['battery','capacitor'],'energy'),
  neighborRegen:system('邻接反应堆回能',.10,['reactor'],'regen'),
  neighborShield:system('邻接护盾容量',.10,['shield'],'shield'),
  neighborArmor:system('邻接装甲耐久',.10,['armor'],'armor'),
  neighborAA:system('邻接近防射速',.15,['pointdefense'],'antiAir'),
  neighborDrive:system('邻接推进器与助推器动力',.12,['thruster','booster'],'speed'),
  neighborRepair:system('邻接维修设备修复量',.20,['repairbot'],'repair'),
  neighborSystemSaving:{label:'邻接设备节能',limit:.12,costs:SYSTEM_POWER_COSTS,
    accepts:d=>SYSTEM_POWER_COSTS.some(key=>d.stats[key]>0)},
  neighborTurn:weapon('邻接导弹转速',.20,'turnRate',d=>d.family==='missile'),
  neighborFlight:weapon('邻接僚机移速',.20,'droneSpeed',d=>d.family==='drone'),
  neighborBlast:weapon('邻接武器爆炸半径',.15,'splashRadius',d=>d.weapon?.splashRadius>0),
  neighborPulse:weapon('邻接脉冲充能速度',.10,'interval',d=>d.family==='emp','rate'),
  neighborBeamRange:weapon('邻接直射光束射程',.15,'range',directBeam),
  neighborBeamSaving:weapon('邻接直射光束节能',.08,'energyCost',directBeam,'saving'),
  neighborRange:weapon('邻接武器射程',.12,'range'),
  neighborVelocity:weapon('邻接武器弹速',.12,'projectileSpeed'),
  neighborRate:weapon('邻接武器射速',.06,'interval',ordinaryWeapon,'rate'),
  neighborSaving:weapon('邻接武器节能',.06,'energyCost',ordinaryWeapon,'saving'),
};

export const NEIGHBOR_AFFIXES=Object.fromEntries(Object.entries(rules).map(([key,rule])=>
  [key,{...rule,field:key,mode:'add',unit:'pct'}]));

// Compare only identical rolls. A weaker source can still win another effect.
// For ties, use bay position so sorting inventory cannot move the indicator.
export function applyNeighborAffixes(target,near,synergies){
  const selected=new Map();
  for(const source of near){
    for(const key of Object.keys(source.def.affixes)){
      const rule=NEIGHBOR_AFFIXES[key];
      if(!rule?.accepts(target.def))continue;
      const current=selected.get(key),value=source.def.stats[key];
      if(current){
        const a=source.item,b=current.source.item;
        if(value<current.value||value===current.value&&(a.y>b.y||a.y===b.y&&a.x>=b.x))continue;
      }
      selected.set(key,{source,rule,value});
    }
  }
  for(const {source,rule,value} of selected.values()){
    const {operation,label}=rule;
    const fields=operation?target.profile:target.stats;
    const stat=rule.stat??rule.costs.find(key=>fields[key]>0);
    const before=fields[stat];
    if(rule.costs){
      // A single winning source discounts both upkeep and recharge on shields.
      for(const key of rule.costs)if(fields[key]>0)fields[key]*=1-value;
    }else if(!operation)fields[stat]+=target.def.stats[stat]*value;
    else if(operation==='rate')fields[stat]/=1+value;
    else if(operation==='saving')fields[stat]*=1-value;
    else fields[stat]*=1+value;
    const sourceId=source.item.id,targetId=target.item.id;
    synergies.push({kind:'stat',sourceId,targetId,ids:[targetId,sourceId],stat,amount:fields[stat]-before,
      name:label,description:'+'+Number((value*100).toFixed(4))+'%'});
  }
}
