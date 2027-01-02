/** Model data only. Quality, bonuses and prices are evaluated per item. */
import { MATERIAL_DEFINITIONS } from './refit-data.js';
import { COMMODITIES, COMMODITY_TYPES } from './commodity-data.js';
import { WEAPON_MODELS } from './weapon-models.js';
import { FITTINGS, SUPPORT, SYSTEM_MODELS } from './system-models.js';
import { HULL_TYPES } from './hull-types.js';
export { COMMODITY_TYPES };

// Keep the accent solid for text and outlines. Only the backing has 50% alpha.
export const RARITIES = {
  white: {name:'普通',label:'白色',color:'#c6d1db',bg:'#242c3580',order:0},
  green: {name:'精良',label:'绿色',color:'#69c991',bg:'#16352b80',order:1},
  blue: {name:'稀有',label:'蓝色',color:'#66aaf4',bg:'#192e4780',order:2},
  purple: {name:'史诗',label:'紫色',color:'#b18bea',bg:'#30244080',order:3},
  orange: {name:'传说',label:'橙色',color:'#eead62',bg:'#422d1e80',order:4},
  red: {name:'神话',label:'红色',color:'#ef777b',bg:'#43252c80',order:5},
};
export const NUMERIC_FAMILIES = ['beam','cannon','railgun','missile','drone','battery','capacitor','reactor','armor','shield','thruster','pointdefense','booster'];

const outlines = {
  '1单':'#','2直':'#/#','2横':'##','3直':'#/#/#','3横':'###','3角':'#./##','3拐':'##/.#',
  '4方':'##/##','4直':'#/#/#/#','4T':'###/.#.','4Z':'##./.##','4L':'#../###',
  '5十':'.#./###/.#.','5T':'###/.#./.#.','5U':'#.#/###','6矩':'##/##/##',
};
const footprint = outline => outlines[outline].split('/').flatMap((row,y)=>
  Array.from(row).flatMap((cell,x)=>cell==='#'?[[x,y]]:[]));

export const CATALOG={};
function add(model, data) {
  const rarity=model==='beam_red'?'red':'white';
  CATALOG[model]={...data,model,rarity,color:RARITIES[rarity].color,shape:footprint(data.outline)};
}
const categoryFor = {
  armor:'defense', shield:'defense', pointdefense:'defense', reactor:'energy',
  capacitor:'energy',battery:'energy',thruster:'engine',booster:'engine',
};
const synergyFor = {
  armor:'实弹减伤与装甲的光束减伤常驻，按耐久加权。',
  shield:'有盾时减伤按容量加权。缺电时暂停恢复，保留已有护盾。',
  pointdefense:'每门炮独立开火，邻接扫描仪提高射速。缺电时保留制导减伤。',
  capacitor:'支援相邻光束炮与反应堆。',battery:'支援相邻光束炮与反应堆。',
  reactor:'可供相邻护盾和推进器使用。',repairbot:'战斗胜利后生效。',
};
for (const [type,name,outline,price,stats,pool,description] of [...SYSTEM_MODELS,...SUPPORT]) {
  const ai=type.startsWith('ai_'), family=ai?type:type.split('_')[0];
  const synergy=ai?'驾驶和火控各取最高，附加属性单独计入。缺电时仍生效。':
    ({scanner:'支援相邻导弹、无人机和近防。缺电时仍生效。',prism:'相邻直射光束炮。'})[family]||
    synergyFor[family]||(stats.driveEnergyPerSecond?
      (stats.driveTap?'邻接反应堆提高动力。':'')+'缺电时仍可以舰体基础速度移动。':'启用即生效。');
  add(type,{name,family,category:ai?'ai':categoryFor[family]||'utility',outline,price,stats,description,synergy,affixPool:pool.split(' ')});
}
for (const [kind,name,outline,price,params,pool,description] of FITTINGS) {
  const synergy=params.servoAngle||params.swingAngle?
    '仅支援共边的兼容武器。摆动和伺服炮架合计生效一件，优先上方，同排取左侧。':'仅支援共边的兼容武器，同类不叠加。';
  add(kind,{name,family:kind,category:'utility',outline,price,stats:{},weaponModifier:{kind,...params},
    description,synergy,affixPool:pool.split(' ')});
}
for (const data of WEAPON_MODELS) {
  const names=data.weapon.compatible.map(id=>CATALOG[id].name);
  add(data.model,{...data,synergy:names.length?'兼容 '+names.join('、'):'独立武器，无兼容挂件。'});
}

// Cargo uses its own economy and never acquires affixes.
CATALOG.siegebeam={family:'siegebeam',name:'高能粒子光矛',rarity:'red',category:'weapon',color:RARITIES.red.color,shape:[[0,0],[0,1],[0,2],[1,1]],price:0,whiteBasePrice:0,priceMultiplier:1000,stats:{beam:30},defaultMode:'manual',untradeable:true,protected:true,weapon:{behavior:'sustained',attackType:'beam',interval:45,energyCost:0,duration:3,tickInterval:.15,width:64},description:'持续照射 3 秒，每 0.15 秒独立结算 30 点光束伤害。独立充能 45 秒，不消耗舰船电能。专属武器，不可出售或丢弃。',synergy:'专属武器：独立实例，可卸载；不参与商店刷新'};

// Compatibility template only. New voyages use the spinal hull's ability.
CATALOG.siegebeam.legacy=true;

const PRICE_SCALE=[1,2,4,20,100,1000];
for (const type of COMMODITY_TYPES) {
  const { name, rarity, category, price, shape, description } = COMMODITIES[type];
  const priceMultiplier = PRICE_SCALE[RARITIES[rarity].order];
  CATALOG[type] = { family:type, name, rarity, category:'commodity', commodityCategory:category,
    cargoOnly:true, color:RARITIES[rarity].color, shape:shape.map(cell => [...cell]), price,
    whiteBasePrice:price / priceMultiplier, priceMultiplier, stats:{}, description,
    synergy:'贸易商品：仅存货仓，不提供舰船属性' };
}

for(const [type,material]of Object.entries(MATERIAL_DEFINITIONS)){
  const priceMultiplier=PRICE_SCALE[RARITIES[material.rarity].order];
  CATALOG[type]={...material,family:type,category:'material',cargoOnly:true,material:true,storageGroup:'改造原料',color:RARITIES[material.rarity].color,shape:[[0,0]],stats:{},whiteBasePrice:material.price/priceMultiplier,priceMultiplier,description:`${material.description}可放入专用收纳，留在普通货仓时每堆占 1 格。`,synergy:'改造原料：在改造台消耗，不提供舰船属性'};
}


// Hull salvage has its own drop table. Parts also fit in ordinary cargo.
for(const [key,hull] of Object.entries(HULL_TYPES)){
  const type='hull_part_'+key;
  CATALOG[type]={family:type,hullPart:key,category:'hullPart',storageGroup:'舰船零件',name:hull.name+'零件',
    cargoOnly:true,rarity:'blue',color:RARITIES.blue.color,price:1000,shape:[[0,0]],stats:{},
    description:'用于购买'+hull.name+'和升级该型舰船。可放入专用收纳，留在普通货仓时每堆占 1 格。不可出售。',
    synergy:'用于购买'+hull.name+'，以及升级该型舰船的结构和导航计算机。'};
}

// Import metadata for tiered saves only. No old template is enumerated by
// shops, rewards or the guide, and no old color grants a second stat multiplier.
const legacy = new Map([['siegebeam',CATALOG.siegebeam]]);
export const legacyModel = type => legacy.get(type);
const retired = {
  beam:['beam_twin','beam_uv','beam_x','beam_gamma','beam_red'],
  cannon:['coil','magnetic','shotgun','flak','magnetic'],
  railgun:['dual_heavy','proximity','howitzer','shock','railgun'],
  missile:['missile_hunter','swarm','cluster','torpedo','loiter'],
  drone:['drone_pair','drone_sniper','drone_bomber','drone_fighter','drone_missile'],
  emp:['emp_local','emp_slow','emp_line','emp_lock','emp_blast'],
  battery:['battery_solid','battery','battery_dense'],capacitor:['capacitor','capacitor_field'],
  reactor:['reactor_fusion','reactor_helium','reactor_field','reactor_fusion'],
  armor:['armor_titan','armor_ceramic','armor_mirror','armor_dense'],
  shield:['shield_magnetic','shield_plasma','shield_gravity','shield_phase'],
  pointdefense:['pointdefense_short','pointdefense_burst','pointdefense_far'],
  thruster:['thruster_ion','thruster_cruise'],booster:['booster','booster_ram'],
  kinetic_spread:['shotgun','shotgun','flak'],missile_salvo:['swarm'],missile_cluster:['cluster'],
  beam_ripple:['wave_lance','wave_arc','wave_fan'],
};
for(const [kind] of FITTINGS)retired[kind]=[kind];
for(const [family,models] of Object.entries(retired)) {
  const colors=NUMERIC_FAMILIES.includes(family)||family==='emp'?['green','blue','purple','orange','red']:['green','blue','purple'];
  colors.forEach((rarity,index)=>{
    const key=family+'_'+rarity;
    if(Object.hasOwn(CATALOG,key))return;
    const replacement=models[index]??models.at(-1);
    legacy.set(key,{family,rarity,legacy:true,replacement});
  });
}
export function currentModel(type) {
  return Object.hasOwn(CATALOG,type)?type:legacyModel(type)?.replacement??null;
}
