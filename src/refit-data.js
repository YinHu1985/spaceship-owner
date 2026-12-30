/** Rerolls use current rarity, promotions use the target rarity. */
export const REFIT_COSTS={
  reroll:{credits:{green:50,blue:150,purple:450,orange:1000}},
  promotion:{
    blue:{primary:2},
    purple:{primary:4,refit_core:1},
    orange:{primary:6,refit_singularity:1},
  },
  overlimit:{credits:1500,primary:8,secondary:4,cores:4},
};
export function overlimitCosts(rarity) {
  const {cores,...common}=REFIT_COSTS.overlimit;
  const core=rarity==='purple'||rarity==='orange'?'refit_singularity':'refit_core';
  return {...common,[core]:cores};
}
export const CORE_RECOVERY_CHANCE=.35;
const recoveryPercent=CORE_RECOVERY_CHANCE*100;
export const MATERIAL_DEFINITIONS={
  refit_conductor:{name:'微晶导体',rarity:'white',price:40,description:'能源、护盾、扫描仪、脉冲装置等装备的主材。光束武器、导弹、机舱和推进器等超限时也用作辅材。'},
  refit_optics:{name:'光学基片',rarity:'green',price:60,description:'光束与波动武器、聚焦棱镜、脉冲蓄能器和火控解算计算机的主材。护盾、扫描仪、近防等超限时也用作辅材。'},
  refit_actuator:{name:'精密传动件',rarity:'white',price:60,description:'实弹炮、导弹、机舱、近防和推进器等装备的主材。反应堆、脉冲装置、装甲和维修设备等超限时也用作辅材。'},
  refit_weave:{name:'复合纤维',rarity:'white',price:40,description:'装甲和维修设备的主材。蓄电池、电容器、实弹炮、摆动炮架、伺服炮架和侧向发射导轨等超限时也用作辅材。'},
  refit_core:{name:'稳态晶核',rarity:'purple',price:150,description:`拆解紫装时有 ${recoveryPercent}% 概率回收 1 枚。用于蓝升紫和蓝装超限。`},
  refit_singularity:{name:'奇点晶核',rarity:'orange',price:300,description:`拆解橙装时有 ${recoveryPercent}% 概率回收 1 枚。用于紫升橙和紫装、橙装超限。`},
};
export const MATERIAL_TYPES=Object.freeze(Object.keys(MATERIAL_DEFINITIONS));
export const CORE_TYPES=Object.freeze(['refit_core','refit_singularity']);
export const isRefitCore=type=>CORE_TYPES.includes(type);
export const REFIT_FAMILY_MATERIALS={
  beam:['refit_optics','refit_conductor'],cannon:['refit_actuator','refit_weave'],railgun:['refit_actuator','refit_weave'],
  missile:['refit_actuator','refit_conductor'],drone:['refit_actuator','refit_conductor'],
  battery:['refit_conductor','refit_weave'],capacitor:['refit_conductor','refit_weave'],reactor:['refit_conductor','refit_actuator'],
  armor:['refit_weave','refit_actuator'],shield:['refit_conductor','refit_optics'],pointdefense:['refit_actuator','refit_optics'],
  thruster:['refit_actuator','refit_conductor'],booster:['refit_actuator','refit_conductor'],
  scanner:['refit_conductor','refit_optics'],prism:['refit_optics','refit_conductor'],
  repairbot:['refit_weave','refit_actuator'],emp:['refit_conductor','refit_actuator'],
  ai_basic:['refit_conductor','refit_actuator'],ai_tactical:['refit_conductor','refit_optics'],
  ai_advanced:['refit_optics','refit_conductor'],beam_charge:['refit_optics','refit_conductor'],
  swing_mount:['refit_actuator','refit_weave'],servo_mount:['refit_actuator','refit_weave'],
  missile_side:['refit_actuator','refit_weave'],
  linked_fire:['refit_conductor','refit_optics'],drone_autonomy:['refit_conductor','refit_actuator'],
};

// Read-only compatibility for upgrades already earned in older saves.
export const MAX_ENHANCEMENT_LEVEL=5;
export const WEAPON_ENHANCEMENT_STEPS=Object.freeze({
  damagePerLevel:.08,powerEnergyPerLevel:.05,cooldownPerLevel:.05,efficiencyPerLevel:.04,
});
const weaponTracks=[{id:'power'},{id:'cooldown'},{id:'efficiency'}];
const capacity=stat=>({id:'capacity',stat,step:.1});
const protection=stat=>({id:'protection',stat,step:.06});
const REFIT_FAMILY_TRACKS={
  beam:weaponTracks,cannon:weaponTracks,railgun:weaponTracks,missile:weaponTracks,drone:weaponTracks,
  battery:[capacity('energy')],capacitor:[capacity('energy')],
  reactor:[{id:'output',stat:'regen',step:.08}],
  armor:[capacity('armor'),protection('armorReduction')],
  shield:[capacity('shield'),protection('shieldReduction')],
  pointdefense:[{id:'capacity',stat:'antiAir',step:.08},protection('antiAirReduction')],
  thruster:[{id:'thrust',stat:'speed',step:.06}],
  booster:[{id:'thrust',stat:'speed',step:.06}],
};
export function enhancementTracks(family){return REFIT_FAMILY_TRACKS[family]||[];}
