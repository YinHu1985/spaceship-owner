/** Data-only module catalog; original keys preserve legacy module values. */
import { MATERIAL_DEFINITIONS } from './refit-data.js';
import { COMMODITIES, COMMODITY_TYPES } from './commodity-data.js';
export { COMMODITY_TYPES };
const BASE_CATALOG = {
  beam: { name: '红激光炮', category: 'weapon', color: '#6de0ce', shape: [[0,0],[0,1],[0,2]], price: 290, description: '每门炮独立发射一次光束攻击，双芯外观只结算一次伤害。敌方护盾提供固定减伤。', stats: { beam: 18 }, synergy: '相邻电池：光束伤害 +20%' },
  cannon: { name: '物质炮', category: 'weapon', color: '#e5b86d', shape: [[0,0],[0,1],[0,2]], price: 230, description: '可靠的实弹火力，少量电能驱动炮机。被装甲削弱。', stats: { kinetic: 13 }, synergy: '相邻装甲：实弹伤害 +15%' },
  railgun: { name: '重型物质炮', category: 'weapon', color: '#e5b86d', shape: [[0,0],[0,1],[0,2],[0,3]], price: 510, description: '重型实弹武器，提供强力直线火力。', stats: { kinetic: 29 }, synergy: '相邻装甲：实弹伤害 +15%' },
  missile: { name: '高爆导弹发射器', category: 'weapon', color: '#dc98dc', shape: [[0,0],[1,0],[0,1],[1,1]], price: 360, description: '每枚追踪导弹造成 60 点制导伤害，独立结算敌方防空减伤。消耗电能，可绕过装甲。同舰的导弹发射器依次开火。', stats: { missile: 60 }, synergy: '相邻扫描仪：制导伤害 +20%；边相邻齐射火控器：多弹齐射' },
  drone: { name: '遥控无人机舱', category: 'drone', color: '#76cedc', shape: [[0,0],[1,0],[2,0],[1,1]], price: 410, description: '部署一架随舰飞行的光束僚机。', stats: { beam: 15 }, synergy: '相邻扫描仪使本架僚机的光束伤害提高 20%。相邻自主作战挂件使其离舰寻敌，增加单发耗能。' },
  battery: { name: '化学蓄电池', category: 'energy', color: '#d9c476', shape: [[0,0],[1,0],[0,1],[1,1]], price: 180, description: '为所有武器提供 100 点驱动电能容量。每场战斗充满。', stats: { energy: 100 }, synergy: '相邻光束炮：光束伤害 +20%' },
  capacitor: { name: '电解电容器', category: 'energy', color: '#d9c476', shape: [[0,0],[0,1]], price: 120, description: '紧凑储能模块，增加 55 点电能容量。', stats: { energy: 55 }, synergy: '相邻光束炮：光束伤害 +20%' },
  reactor: { name: '核裂变反应堆', category: 'energy', color: '#d9c476', shape: [[0,0],[0,1],[1,1]], price: 420, description: '每秒恢复 3.2 点电能。L 形结构适合填补舱内空隙。', stats: { regen: 3.2 }, synergy: '相邻电池：电能恢复 +25%' },
  armor: { name: '钢质装甲板', category: 'defense', color: '#83aace', shape: [[0,0],[1,0],[2,0]], price: 160, description: '装甲耐久 +45，加入最大舰体；实弹固定减伤 2，多件按耐久加权。', stats: { armor: 45,armorReduction:2 }, synergy: '相邻机炮 / 磁轨炮：实弹伤害 +15%' },
  shield: { name: '偏转护盾', category: 'defense', color: '#83aace', shape: [[0,0],[1,0],[0,1],[1,1]], price: 320, description: '护盾容量 +70；光束固定减伤 2，多件按容量加权。', stats: { shield: 70,shieldReduction:2 }, synergy: '相邻反应堆：护盾容量 +20%' },
  thruster: { name: '化学推进器', category: 'engine', color: '#d99b71', shape: [[0,0],[1,0],[0,1],[1,1]], price: 240, description: '动力 +1.8，提高移动速度与遭遇逃离概率。', stats: { speed: 1.8 }, synergy: '相邻反应堆：额外动力 +0.5' },
  pointdefense: { name: '弹幕近防炮', category: 'defense', color: '#83aace', shape: [[0,0],[1,0],[1,1]], price: 350, description: '拦截处理量 +22；制导攻击固定减伤 3，多件按处理量加权。', stats: { antiAir: 22,antiAirReduction:3 }, synergy: '相邻扫描仪：拦截处理量 +8' },
  booster: { name: '化学助推器', category: 'engine', color: '#d99b71', shape: [[0,0],[0,1],[0,2]], price: 390, description: '动力 +2.6，擅长高速闪避和脱离战场。', stats: { speed: 2.6 }, synergy: '相邻反应堆：额外动力 +0.5' },
  scanner: { name: '多谱段扫描仪', category: 'utility', color: '#a7a0df', shape: [[0,0],[1,0]], price: 210, description: '增强导弹、无人机与近防模块，并略微提高逃离概率。', stats: { scanner: 1 }, synergy: '相邻导弹和僚机伤害 +20%，近防处理量 +8' },
  repairbot: { name: '舰体维修机器人', category: 'utility', color: '#a7a0df', shape: [[0,0],[0,1]], price: 280, description: '战斗胜利后自动恢复 15 点舰体，可叠加。', stats: { repair: 15 }, synergy: '战后自动维护，无需相邻模块' },
  prism: { name: '聚焦棱镜', category: 'utility', color: '#a7a0df', shape: [[0,0]], price: 190, description: '紧凑的光学增强模块。紧邻普通光束炮时生效。', stats: {}, synergy: '相邻光束炮：光束伤害 +25%' },
  ai_basic: { name: '反应式导航计算机', category: 'ai', color: '#6de0ce', shape: [[0,0]], price: 180, description: '改善自动驾驶的弹道预测与闪避，火控校正使武器伤害提高 8%。无需模块也可自动战斗。', stats: { aiLevel: 2, aiDamageBonus: .08 }, synergy: '驾驶能力与火控加成各取最高值，不叠加' },
  ai_tactical: { name: '弹道预测计算机', category: 'ai', color: '#79bfdc', shape: [[0,0],[0,1]], price: 420, description: '改善自动驾驶的远程弹道预测、路径规划与安全拾取，火控校正使武器伤害提高 16%。', stats: { aiLevel: 3, aiDamageBonus: .16 }, synergy: '驾驶能力与火控加成各取最高值，不叠加' },
  ai_advanced: { name: '航迹规划计算机', category: 'ai', color: '#8ea6e8', shape: [[0,0],[0,1],[1,1]], price: 760, description: '增强自动驾驶的路径规划与安全拾取，精密火控校正使武器伤害提高 25%。', stats: { aiLevel: 3, aiDamageBonus: .25 }, synergy: '驾驶能力与火控加成各取最高值，不叠加' },
};

export const RARITIES = {
  white: {name:'普通',label:'白色',color:'#c6d1db',bg:'#242c35',order:0},
  green: {name:'精良',label:'绿色',color:'#69c991',bg:'#16352b',order:1},
  blue: {name:'稀有',label:'蓝色',color:'#66aaf4',bg:'#192e47',order:2},
  purple: {name:'史诗',label:'紫色',color:'#b18bea',bg:'#302440',order:3},
  orange: {name:'传说',label:'橙色',color:'#eead62',bg:'#422d1e',order:4},
  red: {name:'神话',label:'红色',color:'#ef777b',bg:'#43252c',order:5},
};
export const NUMERIC_FAMILIES = ['beam','cannon','railgun','missile','drone','battery','capacitor','reactor','armor','shield','thruster','pointdefense','booster'];
// Technology names describe the base tier. Model/variant names should distinguish
// same-tier tradeoffs, rather than act as numbered quality upgrades.
const NAMES = {
  beam:['红激光炮','蓝激光炮','紫外激光炮','X 射线炮','伽马射线炮','快子光矛'],
  cannon:['物质炮','线圈炮','磁轨炮','高斯炮','动能火炮','动能巨炮'],
  railgun:['重型物质炮','重型线圈炮','重型磁轨炮','重型高斯炮','重型动能火炮','质量加速巨炮'],
  missile:['高爆导弹发射器','裂变导弹发射器','聚变导弹发射器','反物质导弹发射器','零点能导弹发射器','奇点导弹发射器'],
  drone:['遥控无人机舱','自主导航无人机舱','协同控制无人机舱','蜂群控制无人机舱','自适应无人机舱','分布式智能机库'],
  battery:['化学蓄电池','固态蓄电池','超导储能舱','等离子储能舱','反物质储能舱','零点储能舱'],
  capacitor:['电解电容器','薄膜电容器','双电层电容器','石墨烯电容器','超介电电容器','量子电容器'],
  reactor:['核裂变反应堆','核聚变反应堆','氦三聚变反应堆','反物质反应堆','零点能反应堆','奇点反应堆'],
  armor:['钢质装甲板','钛合金装甲','陶瓷复合装甲','纳米复合装甲','中子致密装甲','简并物质装甲'],
  shield:['偏转护盾','磁场偏转护盾','等离子屏障','引力偏转护盾','相位护盾','时空曲率护盾'],
  thruster:['化学推进器','离子推进器','等离子推进器','聚变推进器','反物质推进器','无工质推进器'],
  pointdefense:['弹幕近防炮','电磁近防炮','激光近防阵列','粒子束近防阵列','引力偏转阵列','相位拦截阵列'],
  booster:['化学助推器','磁等离子助推器','脉冲聚变助推器','反物质助推器','引力场助推器','曲率助推器'],
};
const STAT_SCALE=[1,1.28,1.65,2.15,2.8,3.65];
const FIXED_REDUCTIONS={armorReduction:[2,3,5,8,12,18],shieldReduction:[2,3,5,8,12,18],antiAirReduction:[3,4,6,9,13,20]};
const PRICE_SCALE=[1,2,4,20,100,1000];
const SPECIAL_RARITIES={scanner:'green',repairbot:'blue',prism:'purple',ai_basic:'green',ai_tactical:'blue',ai_advanced:'purple'};
const roundStat=(key,value)=>Math.round(value*(['speed','regen'].includes(key)?100:1))/(['speed','regen'].includes(key)?100:1);
export function describeModuleStats(family,stats) {
  if(family==='beam')return `每次光束攻击伤害 ${stats.beam}，独立冷却与耗能；双芯外观只结算一次攻击。`;
  if(['cannon','railgun'].includes(family))return `实弹火力 +${stats.kinetic}。消耗少量驱动电能，敌方装甲可削弱伤害。`;
  if(family==='missile')return `每枚追踪导弹造成 ${stats.missile} 点制导伤害，独立结算敌方防空减伤。同舰的导弹发射器依次开火，边相邻齐射火控器可改为多弹齐射。`;
  if(family==='drone')return `部署一架僚机，向前发射光束，每发伤害 ${stats.beam}。每架独立冷却，消耗舰船电能，受敌方护盾减伤。关闭机舱可收回僚机。`;
  if(['battery','capacitor'].includes(family))return `能量容量 +${stats.energy}，为所有武器提供驱动能源，每场战斗充满。`;
  if(family==='reactor')return `每秒恢复 ${stats.regen} 点能量。需要电池或电容提供储能容量。`;
  if(family==='armor')return `装甲耐久 +${stats.armor}，加入最大舰体；实弹固定减伤 ${stats.armorReduction}，多件按耐久加权。`;
  if(family==='shield')return `护盾容量 +${stats.shield}；光束固定减伤 ${stats.shieldReduction}，多件按容量加权，停止受击后可恢复。`;
  if(family==='pointdefense')return `拦截处理量 +${stats.antiAir}；制导固定减伤 ${stats.antiAirReduction}，多件按处理量加权。`;
  return `动力 +${stats.speed}，提高移动速度与遭遇逃离概率。`;
}
export const CATALOG={};
for(const [family,base]of Object.entries(BASE_CATALOG)){
  const numeric=NUMERIC_FAMILIES.includes(family);
  const rarities=numeric?Object.keys(RARITIES):[SPECIAL_RARITIES[family]];
  for(const rarity of rarities){
    const order=RARITIES[rarity].order;
    const original=!numeric||rarity==='white';
    const type=original?family:`${family}_${rarity}`;
    const stats=original?{...base.stats}:Object.fromEntries(Object.entries(base.stats).map(([key,value])=>[key,FIXED_REDUCTIONS[key]?.[order]??roundStat(key,value*STAT_SCALE[order])]));
    // BASE_CATALOG.price is the white-tier equivalent price for every family,
    // including special modules that only exist at green, blue or purple rarity.
    CATALOG[type]={...base,family,rarity,color:RARITIES[rarity].color,name:numeric?NAMES[family][order]:base.name,stats,shape:base.shape.map(cell=>[...cell]),whiteBasePrice:base.price,priceMultiplier:PRICE_SCALE[order],price:Math.round(base.price*PRICE_SCALE[order]),description:original?base.description:describeModuleStats(family,stats)};
  }
}

// Optional attachments have their own limited tiers, separate from numeric refits.
function addModifierFamily(family,variants,describe,synergy){
  for(const [index,variant]of variants.entries()){
    const rarity=['green','blue','purple'][index],priceMultiplier=PRICE_SCALE[RARITIES[rarity].order];
    const {name,...modifier}=variant;
    CATALOG[`${family}_${rarity}`]={family,name,rarity,category:'utility',color:RARITIES[rarity].color,shape:[[0,0],[0,1]],whiteBasePrice:250,priceMultiplier,price:250*priceMultiplier,stats:{},defaultMode:'on',weaponModifier:Object.freeze({kind:family,...modifier}),description:describe(modifier),synergy:typeof synergy==='function'?synergy(modifier):synergy};
  }
}
const percent=value=>Math.round(value*100);
addModifierFamily('missile_salvo',[
  ['分导火控器',3,.45,1.2],['多目标火控器',4,.38,1.3],['并行制导阵列',5,.33,1.4],
].map(([name,projectileCount,damageMultiplier,energyMultiplier])=>({name,projectileCount,damageMultiplier,intervalMultiplier:1.15,energyMultiplier})),
  m=>`边相邻的普通导弹发射器每轮分批发射 ${m.projectileCount} 枚导弹，每枚造成原单发伤害的 ${percent(m.damageMultiplier)}%，各自独立结算减伤。发射冷却增加 15%，每轮耗能增加 ${percent(m.energyMultiplier-1)}%。不作用于无人机，同类仅最高稀有度生效，不叠加。可与侧向发射挂件组合，额外弹数相加，并加入原单发伤害预算后均分到每枚。冷却倍率相乘，耗能的额外倍率相加。`,
  '边相邻普通导弹：多弹齐射；不含无人机，同类仅最高稀有度生效');
addModifierFamily('beam_ripple',[
  ['波束扩展器',160,3],['衍射整形器',220,4],['相控波束阵列',280,5],
].map(([name,rippleMaxWidth,rippleMaxTargets])=>({name,rippleMaxWidth,rippleMaxTargets,rippleGrowthDistance:360,intervalMultiplier:1.3,energyMultiplier:1.2})),
  m=>`边相邻的普通光束炮改为向前扩展的波纹，传播 360 距离后宽度达到 ${m.rippleMaxWidth}，每道最多命中 ${m.rippleMaxTargets} 个目标，各目标按原单发伤害独立结算。发射冷却增加 30%，每轮耗能增加 20%。不作用于轴向粒子炮或电磁脉冲；同类仅最高稀有度生效，不叠加。`,
  '边相邻普通光束炮：扩展波纹；同类仅最高稀有度生效');
addModifierFamily('kinetic_spread',[
  ['散射炮架',3,.6,36,1.35],['扇形炮架',5,.42,54,1.5],['广角炮架',7,.34,72,1.65],
].map(([name,projectileCount,damageMultiplier,degrees,energyMultiplier])=>({name,projectileCount,damageMultiplier,spreadAngle:degrees*Math.PI/180,intervalMultiplier:1.35,energyMultiplier})),
  m=>`边相邻的普通或重型实弹炮每轮发射 ${m.projectileCount} 枚扇形散射弹，总散射角 ${Math.round(m.spreadAngle*180/Math.PI)}°，每枚造成原单发伤害的 ${percent(m.damageMultiplier)}%，各自独立结算减伤。发射冷却增加 35%，每轮耗能增加 ${percent(m.energyMultiplier-1)}%。同类仅最高稀有度生效，不叠加。`,
  '边相邻实弹炮 / 重型实弹炮：扇形散射；同类仅最高稀有度生效');
addModifierFamily('missile_side',[
  ['侧向发射导轨',0,1.05,1.05],['双侧发射导轨',1,1.15,1.7],['多联侧向导轨',2,1.25,2.4],
].map(([name,additionalProjectiles,intervalMultiplier,energyMultiplier])=>({name,additionalProjectiles,intervalMultiplier,energyMultiplier})),
  m=>`边相邻的普通导弹改为从舰体两侧向外发射，再转向追踪目标，每轮额外增加 ${m.additionalProjectiles} 枚导弹。发射冷却增加 ${percent(m.intervalMultiplier-1)}%，每轮耗能增加 ${percent(m.energyMultiplier-1)}%。不作用于无人机；同类仅最高稀有度生效，不叠加。可与齐射火控器组合，额外弹数相加，并加入原单发伤害预算后均分到每枚；冷却倍率相乘，耗能的额外倍率相加。`,
  '边相邻普通导弹：侧向出射后追踪；可与齐射组合，同类仅最高稀有度生效');

addModifierFamily('beam_charge',[
  ['脉冲蓄能器',2.5,2.35],['超导蓄能器',2.75,2.45],['磁约束蓄能器',3,2.55],
].map(([name,damageMultiplier,energyMultiplier])=>({name,damageMultiplier,energyMultiplier,intervalMultiplier:3,chargeTime:.4})),
  m=>`边相邻的普通光束炮在冷却期间蓄能，射击间隔变为 3 倍，单发伤害变为 ${m.damageMultiplier} 倍，单发耗能变为 ${m.energyMultiplier} 倍。每门炮独立蓄能，可叠加波纹。只对普通光束炮生效。同类仅最高稀有度生效，不叠加。`,
  m=>`边相邻光束炮单发伤害 ×${m.damageMultiplier}，间隔 ×3，可叠加波纹`);
addModifierFamily('missile_cluster',[
  ['破片集束弹头',3,.58,36,1.35],['定向集束弹头',5,.42,56,1.5],['多级集束弹头',7,.34,76,1.65],
].map(([name,clusterCount,damageMultiplier,degrees,energyMultiplier])=>({
  name,clusterCount,damageMultiplier,clusterAngle:degrees*Math.PI/180,splitRange:100,intervalMultiplier:1.35,energyMultiplier,
})),
  m=>`边相邻的导弹发射器每轮发出 1 枚可拦截母弹，接近目标后分裂为 ${m.clusterCount} 枚扇形实弹。母弹无直接伤害，每枚子弹造成原伤害的 ${percent(m.damageMultiplier)}%，独立结算装甲减伤。射击间隔增加 35%，每轮耗能增加 ${percent(m.energyMultiplier-1)}%。优先于齐射和侧射。同类仅最高稀有度生效，不叠加。`,
  m=>`边相邻导弹近距分裂为 ${m.clusterCount} 枚实弹，覆盖齐射和侧射`);
addModifierFamily('swing_mount',[
  ['机械摆动炮架',16,.94],['磁驱摆动炮架',24,.88],['矢量摆动炮架',32,.82],
].map(([name,degrees,intervalMultiplier])=>({name,swingAngle:degrees*Math.PI/180,intervalMultiplier})),
  m=>`边相邻的普通光束炮、实弹炮和重型实弹炮在左右各 ${Math.round(m.swingAngle*180/Math.PI)}° 内往复扫射，射击间隔缩短 ${percent(1-m.intervalMultiplier)}%，保持原单发伤害与耗能。可叠加散射。波纹优先于摆动。同类仅最高稀有度生效，不叠加。`,
  m=>`边相邻光束炮和实弹炮左右扫射 ±${Math.round(m.swingAngle*180/Math.PI)}°，可叠散射，波纹优先`);
addModifierFamily('linked_fire',[
  {name:'联动火控器',linkBoost:.12},{name:'同步火控总线',linkBoost:.18},{name:'相控火控网络',linkBoost:.24},
],
  m=>`至少两门启用的普通武器与本件边相邻时，一门开火会使同组其他自动武器的剩余冷却缩短 ${percent(m.linkBoost)}%。每门每轮冷却最多受益一次，开火仍须正常耗能。可连接光束炮、实弹炮、重型实弹炮和导弹发射器。同类仅最高稀有度生效，不叠加。`,
  m=>`边相邻至少两门普通武器，开火使同组其他自动武器剩余冷却 −${percent(m.linkBoost)}%`);
addModifierFamily('drone_autonomy',[
  {name:'自主作战控制器',energyMultiplier:1.8},
  {name:'战术寻敌计算机',energyMultiplier:1.6},
  {name:'蜂群协调计算机',energyMultiplier:1.4},
],
  m=>`边相邻无人机舱的僚机离舰自主寻敌，无目标时返航。每发耗能增加 ${percent(m.energyMultiplier-1)}%，伤害和射速不变。手动模式仍需指令开火。母舰集中出击优先，结束后恢复自主作战。同类仅最高稀有度生效，不叠加。`,
  m=>`边相邻无人机舱自主寻敌，单发耗能 +${percent(m.energyMultiplier-1)}%`);

// Long-charge tactical weapons use their own profiles instead of projectile defaults.
for(const [index,rarity]of Object.keys(RARITIES).entries()){
  const type=rarity==='white'?'emp':`emp_${rarity}`,interval=[60,52,44,36,28,20][index];
  CATALOG[type]={family:'emp',name:['电磁脉冲发生器','高功率电磁脉冲器','宽频电磁脉冲器','定向场脉冲器','相位脉冲发生器','零点场脉冲器'][index],rarity,category:'weapon',color:RARITIES[rarity].color,shape:[[0,0],[1,0],[0,1],[1,1]],price:300*PRICE_SCALE[index],whiteBasePrice:300,priceMultiplier:PRICE_SCALE[index],stats:{beam:180},defaultMode:'manual',weapon:{behavior:'emp',attackType:'beam',interval,energyCost:0},description:`释放清屏脉冲：清除敌弹、击毁非首领单位，对首领造成 180 点光束伤害。独立充能 ${interval} 秒，不消耗舰船电能。`,synergy:'独立充能，不需要相邻模块'};
}
CATALOG.siegebeam={family:'siegebeam',name:'高能粒子光矛',rarity:'red',category:'weapon',color:RARITIES.red.color,shape:[[0,0],[0,1],[0,2],[1,1]],price:0,whiteBasePrice:0,priceMultiplier:1000,stats:{beam:30},defaultMode:'manual',untradeable:true,protected:true,weapon:{behavior:'sustained',attackType:'beam',interval:45,energyCost:0,duration:3,tickInterval:.15,width:64},description:'持续照射 3 秒，每 0.15 秒独立结算 30 点光束伤害。独立充能 45 秒，不消耗舰船电能。专属武器，不可出售或丢弃。',synergy:'专属武器：独立实例，可卸载；不参与商店刷新'};

// Compatibility template only. New voyages use the spinal hull's ability.
CATALOG.siegebeam.legacy=true;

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
  CATALOG[type]={...material,family:type,category:'material',cargoOnly:true,material:true,color:RARITIES[material.rarity].color,shape:[[0,0]],stats:{},whiteBasePrice:material.price/priceMultiplier,priceMultiplier,description:`${material.description}同类原料可堆叠，每堆占货仓 1 格。`,synergy:'改造原料：在改造台消耗，不提供舰船属性'};
}

/** Return a concrete family variant, or null when that family has no such tier. */
export function familyVariant(family,rarity='white') {
  const candidate=rarity==='white'?family:`${family}_${rarity}`;
  if(CATALOG[candidate]?.family===family&&CATALOG[candidate].rarity===rarity)return candidate;
  return CATALOG[family]?.rarity===rarity?family:null;
}
