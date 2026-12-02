/** Refit recipes and limits are shared by instance resolution and the workshop. */
export const MAX_ENHANCEMENT_LEVEL=5;
export const WEAPON_ENHANCEMENT_STEPS=Object.freeze({
  damagePerLevel:.08,powerEnergyPerLevel:.05,cooldownPerLevel:.05,efficiencyPerLevel:.04,
});
export const MATERIAL_DEFINITIONS={
  refit_conductor:{name:'微晶导体',rarity:'white',price:40,description:'能源模块和节能电路使用的微晶导电材料。'},
  refit_optics:{name:'光学基片',rarity:'green',price:60,description:'用于光束聚焦、护盾场校准与近防传感器的光学基片。'},
  refit_actuator:{name:'精密传动件',rarity:'white',price:60,description:'用于炮机、弹药输送、制导机构与推进器的精密部件。'},
  refit_weave:{name:'复合纤维',rarity:'white',price:40,description:'用于装甲补强、储能隔层与炮架加固的复合纤维。'},
  refit_core:{name:'稳态晶核',rarity:'blue',price:150,description:'从高阶设备回收的稳态晶核，用于蓝色及以上装备的改造。'},
};
export const MATERIAL_TYPES=Object.freeze(Object.keys(MATERIAL_DEFINITIONS));
const weaponTracks=[
  {id:'power',label:'威力强化',description:`每级伤害 +${WEAPON_ENHANCEMENT_STEPS.damagePerLevel*100}%，单次耗能 +${WEAPON_ENHANCEMENT_STEPS.powerEnergyPerLevel*100}%。`},
  {id:'cooldown',label:'循环加速',description:`每级冷却缩短基础值的 ${WEAPON_ENHANCEMENT_STEPS.cooldownPerLevel*100}%，持续耗能随射速提高。`},
  {id:'efficiency',label:'节能改造',description:`每级单次耗能降低基础值的 ${WEAPON_ENHANCEMENT_STEPS.efficiencyPerLevel*100}%，最多降低 ${WEAPON_ENHANCEMENT_STEPS.efficiencyPerLevel*MAX_ENHANCEMENT_LEVEL*100}%。`},
];
const capacity=(stat,label='容量扩充')=>({id:'capacity',label,stat,step:.1,description:'每级容量提高基础值的 10%。'});
const protection=stat=>({id:'protection',label:'防护强化',stat,step:.06,description:'每级固定减伤提高基础值的 6%，混装仍按防护规模加权。'});
export const REFIT_FAMILY_TRACKS={
  beam:weaponTracks,cannon:weaponTracks,railgun:weaponTracks,missile:weaponTracks,drone:weaponTracks,
  battery:[capacity('energy')],capacitor:[capacity('energy')],
  reactor:[{id:'output',label:'输出调校',stat:'regen',step:.08,description:'每级能量恢复提高基础值的 8%。'}],
  armor:[capacity('armor','结构补强'),protection('armorReduction')],
  shield:[capacity('shield'),protection('shieldReduction')],
  pointdefense:[{id:'capacity',label:'处理量扩充',stat:'antiAir',step:.08,description:'每级拦截处理量提高基础值的 8%。'},protection('antiAirReduction')],
  thruster:[{id:'thrust',label:'推力调校',stat:'speed',step:.06,description:'每级推进性能提高基础值的 6%。'}],
  booster:[{id:'thrust',label:'推力调校',stat:'speed',step:.06,description:'每级推进性能提高基础值的 6%。'}],
};
export const REFIT_FAMILY_MATERIALS={
  beam:['refit_optics','refit_conductor'],cannon:['refit_actuator','refit_weave'],railgun:['refit_actuator','refit_weave'],
  missile:['refit_actuator','refit_conductor'],drone:['refit_actuator','refit_conductor'],
  battery:['refit_conductor','refit_weave'],capacitor:['refit_conductor','refit_weave'],reactor:['refit_conductor','refit_actuator'],
  armor:['refit_weave','refit_actuator'],shield:['refit_conductor','refit_optics'],pointdefense:['refit_actuator','refit_optics'],
  thruster:['refit_actuator','refit_conductor'],booster:['refit_actuator','refit_conductor'],
};
export function enhancementTracks(family){return REFIT_FAMILY_TRACKS[family]||[];}
