import {writeFile} from 'node:fs/promises';
import {CATALOG,RARITIES,NUMERIC_FAMILIES,COMMODITY_TYPES} from '../src/catalog.js';
import {getBaseWeaponProfile,WEAPON_ENERGY_SCALE} from '../src/weapon-profiles.js';
import {COMBAT_STEP} from '../src/combat-world.js';
import {MISSILE_GAP_TICKS} from '../src/missile-salvo.js';
import {MATERIAL_TYPES,MAX_ENHANCEMENT_LEVEL,REFIT_FAMILY_MATERIALS,enhancementTracks} from '../src/refit-data.js';
import {getRefitInfo} from '../src/refit.js';
import {NPC_REFRESH_STEPS,npcBaseCredits} from '../src/npcs.js';
import {STATION_TYPES,LOOT_PROFILES,COMMODITY_CATEGORIES,getCommodityPrice} from '../src/location-profiles.js';
import {COMMODITIES} from '../src/commodity-data.js';
import {lootRarityRates} from '../src/loot-rules.js';
import {resolveItem} from '../src/equipment.js';
import {applyWeaponModifiers} from '../src/weapon-modifiers.js';
import {HULL_TYPES} from '../src/hull-types.js';
import {starterLayout,starterCargo} from '../src/starter-layout.js';
import {starterWeapons} from '../src/item-presentation.js';
import {createGame} from '../src/voyage.js';
import {readShop} from '../src/commerce.js';
const category={weapon:'武装',drone:'无人机',energy:'能源',defense:'防御',engine:'动力',utility:'辅助',ai:'驾驶智能',commodity:'贸易货物',material:'改造原料'};
const labels={beam:'单次光束伤害',kinetic:'单次实弹伤害',missile:'单次制导伤害',energy:'储能容量',regen:'每秒回能',shield:'护盾容量',armor:'装甲耐久',antiAir:'防空处理量',shieldReduction:'光束固定减伤',armorReduction:'实弹固定减伤',antiAirReduction:'制导固定减伤',speed:'动力',scanner:'扫描',repair:'战后维修',aiLevel:'驾驶智能等级',aiDamageBonus:'火控伤害加成'};
const familyLabels=['光束炮','动能炮','重型动能炮','导弹发射器','无人机舱','电池','电容','反应堆','装甲','护盾','推进器','防空','助推器'];
const entries=Object.entries(CATALOG),gear=entries.filter(([,d])=>!d.cargoOnly&&!d.legacy);
const shape=d=>{const w=Math.max(...d.shape.map(([x])=>x))+1,h=Math.max(...d.shape.map(([,y])=>y))+1;return Array.from({length:h},(_,y)=>Array.from({length:w},(_,x)=>d.shape.some(([cx,cy])=>cx===x&&cy===y)?'■':'·').join('')).join('/');};
const effect=d=>d.weaponModifier?modifierEffect(d):Object.entries(d.stats).map(([key,value])=>`${d.weapon?.behavior==='sustained'&&key==='beam'?'每段光束伤害':labels[key]||key} ${key==='aiDamageBonus'?Math.round(value*100)+'%':value}`).join('；')||(d.cargoOnly?'仅货仓存储':d.synergy||d.description||'—');
const cadence=d=>{const p=getBaseWeaponProfile(d);return p?`${p.interval} 秒${p.behavior?'充能':''}；${p.energyCost} 电能${p.duration?`；持续 ${p.duration} 秒 / 每 ${p.tickInterval} 秒结算`:''}`:'—';};
const refitInfo=(type,enhancements={})=>getRefitInfo({items:[{id:'doc',type,x:null,y:null,upgradeLevel:0,statBonuses:{},enhancements}]},'doc');
const refittable=gear.filter(([,d])=>enhancementTracks(d.family).length);
const percent=value=>`${Math.round(value*100)}%`;
const range=(min,max)=>min===max?`${min}`:`${min}–${max}`;
const special=gear.filter(([,d])=>!NUMERIC_FAMILIES.includes(d.family)&&d.family!=='emp'&&!d.weaponModifier);
const modifiers=gear.filter(([,d])=>d.weaponModifier);
const modifierFamilies=new Set(modifiers.map(([,d])=>d.family));
const modifierTargets={
  missile_salvo:'导弹发射器',beam_ripple:'普通光束炮',kinetic_spread:'动能炮与重型动能炮',missile_side:'导弹发射器',
  beam_charge:'普通光束炮',missile_cluster:'导弹发射器',swing_mount:'普通光束炮及两类动能炮',linked_fire:'普通光束炮、两类动能炮和导弹发射器',
  drone_autonomy:'无人机舱',
};
const modifierTiers=family=>modifiers.filter(([,d])=>d.family===family).sort((a,b)=>RARITIES[a[1].rarity].order-RARITIES[b[1].rarity].order);
const number=value=>Number(value.toFixed(4));
const shopGear=readShop(createGame(0)).filter(item=>!CATALOG[item.type].cargoOnly);
const droneCost=getBaseWeaponProfile(CATALOG.drone).energyCost;
function modifierEffect(definition){
  const m=definition.weaponModifier;
  const degrees=angle=>number(angle*180/Math.PI)+'°';
  let pattern;
  switch(m.kind){
    case 'beam_ripple': pattern=`波宽 ${m.rippleMaxWidth}，展开距离 ${m.rippleGrowthDistance}，最多 ${m.rippleMaxTargets} 个目标`;break;
    case 'kinetic_spread': pattern=`${m.projectileCount} 弹扇射，每枚 ${percent(m.damageMultiplier)} 伤害，总角度 ${degrees(m.spreadAngle)}`;break;
    case 'missile_side': pattern=`侧向发射后追踪，额外 ${m.additionalProjectiles} 弹`;break;
    case 'missile_salvo': pattern=`每轮分批发射 ${m.projectileCount} 枚，每枚 ${percent(m.damageMultiplier)} 伤害`;break;
    case 'beam_charge': pattern=`蓄能后单发伤害 ×${m.damageMultiplier}`;break;
    case 'missile_cluster': pattern=`分裂为 ${m.clusterCount} 枚实弹，每枚 ${percent(m.damageMultiplier)} 伤害，总角度 ${degrees(m.clusterAngle)}`;break;
    case 'swing_mount': pattern=`左右扫射 ±${degrees(m.swingAngle)}`;break;
    case 'linked_fire': return `开火使同组其他自动武器剩余冷却 −${percent(m.linkBoost)}，每轮限一次`;
    case 'drone_autonomy': return `自主寻敌，每发耗能 +${percent(m.energyMultiplier-1)}`;
    default: throw new Error('未记录的挂件 '+m.kind);
  }
  return `${pattern}，冷却 ×${m.intervalMultiplier??1}，整轮耗能 ×${m.energyMultiplier??1}`;
}
function hullDocumentation(){
  return `
## 舰型与固有能力

新航程可选舰型。各舰独立保存舰装、快捷键、耐久和升级，主仓按舰型分布，初始可用 28 格。新航程与购舰都按舰型配装，备用物品只在新航程发放。舰队共用一个初始为 8 × 8 的货仓，换旗舰、增减僚舰和主仓扩容均不改变货仓容量。

在「舰船 → 舱室」或「舰船 → 舰体」中可直接查看和整备旗舰、僚舰或待命舰。有多艘可整备的船时，点击舰名展开「选择舰船」，或用两侧箭头切换。选船不会更换旗舰或改变编队。调拨装备时，先卸入共享货仓，再选择另一艘船安装。从主仓或货仓拖动模块，或先点选货仓模块再点击主仓，可直接替换一件已装模块。移开旧件后，新件可以利用周围空格。主仓内拖动优先交换位置，旧件在起点旋转后仍放不下才退回货仓。需要退仓但货仓放不下时，两件都留在原位。点选替换后会自动选中旧件。交易和装备改造界面都可直接选择舰船卸装。

入港后点「扩容」，主仓按格选购，每艘船首格 60 信用点，之后每格增加 10，最多 52 格。共享货仓按排购买，每排 8 格，首排 400 信用点，之后每排增加 200，最多 16 排。

悬浮按钮「编队」可直达任一舰的舱室和舰体。停靠可用的空间站后可在这里指定旗舰、编入最多两艘 AI 僚舰、购舰或维修。星港船坞可分别进入「舰体升级」和「编队与购舰」。

购买新舰需要 3 个同型回收零件、3800 信用点和 30 合金。结构和导航升级需入港，升至 1 至 5 级分别消耗 1、1、2、2、3 个同型零件。击毁对应敌机有机会取得零件，战斗胜利时按型号入账，不占货仓。

每个舰型自带一种能力，不占主仓格子和武器快捷槽。舱室与战斗中的装备开关不会重置舰型能力的冷却。

| 舰型 | 初始武装 | 初装占格 | 新航程备用物品 |
| --- | --- | ---: | --- |
${Object.values(HULL_TYPES).map(({name,key})=>{
  const cells=starterLayout(key).reduce((sum,[type])=>sum+CATALOG[type].shape.length,0);
  return `| ${name} | ${starterWeapons(key)} | ${cells} | ${starterCargo(key).map(type=>CATALOG[type].name).join(' · ')} |`;
}).join('\n')}

| 舰型 | 能力 | 冷却 | 作用 |
| --- | --- | ---: | --- |
${Object.values(HULL_TYPES).map(h=>`| ${h.name} | ${h.abilityName} | ${h.cooldown?h.cooldown+' 秒':'自由切换'} | ${h.description} |`).join('\n')}

主炮舰的轴向粒子炮取代原先开局赠送的特殊光矛。光束随舰船横向移动，每 0.15 秒对照射带内的目标独立结算 30 点基础光束伤害。普通光束炮仍可安装在所有舰型上。
`;
}
function modifierDocumentation(){
  const highSalvo=modifierTiers('missile_salvo').at(-1),highSide=modifierTiers('missile_side').at(-1);
  const base={...getBaseWeaponProfile(CATALOG.missile),family:'missile',damage:CATALOG.missile.stats.missile};
  const combined=applyWeaponModifiers(base,[highSalvo,highSide].map(([type])=>({def:resolveItem(type)}))).weapon;
  return `\n## 邻接武器挂件\n\n${modifierFamilies.size} 类挂件各有绿、蓝、紫三档，共 ${modifiers.length} 件；均占 ${modifiers[0][1].shape.length} 格，默认启动，可在战斗中关闭或重开，不支持改造强化。基础价依次为 ${modifierTiers('missile_salvo').map(([,d])=>d.price).join(' / ')}。只作用于实际格子边缘相邻且启用的兼容武器，斜角、货仓和关闭的挂件均不生效。每门武器对同类挂件只取最高稀有度，不叠加；一个挂件可以同时支援多门相邻武器，每门仍分别冷却、耗能和发射。\n\n| 挂件 | 稀有度 | 适用武器 | 基础价 | 发射变化 |\n| --- | --- | --- | ---: | --- |\n${modifiers.map(([,d])=>`| ${d.name} | ${RARITIES[d.rarity].label} | ${modifierTargets[d.family]} | ${d.price} | ${modifierEffect(d)} |`).join('\n')}\n\n波纹保持原单次伤害，向前传播并逐渐扩宽；绿 / 蓝 / 紫每道最多命中 ${modifierTiers('beam_ripple').map(([,d])=>d.weaponModifier.rippleMaxTargets).join(' / ')} 个不同目标，同一目标每道只结算一次。它不是无限穿透或实心区域持续伤害。散射弹、齐射弹和侧射弹则每枚独立命中和扣除减伤；低阶武器拆成更多弹体可能更难击穿高固定减伤。挂件耗能是整轮发射的总额，不再额外乘弹数。\n\n### 齐射与侧射组合\n\n齐射和侧射可以同时作用于同一门普通导弹。设挂件生效前单发伤害为 D，齐射弹数 n、每枚伤害倍率 c，侧射追加 a 枚，则总弹数为 n＋a，总伤害预算为 D×(n×c＋a)，均分后每枚伤害为 D×(n×c＋a)÷(n＋a)。侧射追加的是原单发伤害预算，不再被齐射折减一次；同一次发射的所有导弹统一侧向出射后转向目标。\n\n冷却倍率仍相乘。能耗将两件挂件的额外倍率相加：整轮耗能 = 基础耗能 ×（齐射能耗倍率＋侧射能耗倍率−1）。装备实例的威力、冷却、节能强化及一般邻接加成继续先作用于基础参数。\n\n例如白色${CATALOG.missile.name}（${base.damage} 伤害 / ${base.interval} 秒 / ${base.energyCost} 电能）同时边相邻${highSalvo[1].name}和${highSide[1].name}，每轮 ${combined.projectileCount} 枚、每枚约 ${combined.damage} 伤害，间隔 ${combined.interval} 秒、整轮耗能 ${combined.energyCost}，零减伤且全部命中时约 ${number(combined.damage*combined.projectileCount/combined.interval)} 伤害/秒。当前组合最多 ${combined.projectileCount} 枚，不按两种挂件弹数相乘。\n`;
}
function ordinaryWeaponTable(){
  const rows=[['beam','光束炮','一枚逻辑弹向前飞行；可选波纹、蓄能、摆动或联动'],['cannon','动能炮','一枚直线实弹；可选散射、摆动或联动'],['railgun','重型动能炮','一枚高伤害、高耗能直线实弹；可选散射、摆动或联动'],['missile','导弹发射器',`单枚基础伤害 ${CATALOG.missile.stats.missile}；直飞距离随机，分配前方目标，末段保持航向，错过目标不掉头；可选齐射、侧射、集束或联动`],['drone','无人机舱','每舱一架僚机，从独立炮口向前发射直线光束。相邻扫描仪提升伤害，可选自主寻敌挂件']];
  return '| 系列 | 基础间隔 | 白色每发耗能 | 红色每发耗能 | 当前弹道 |\n| --- | ---: | ---: | ---: | --- |\n'+rows.map(([family,label,behavior])=>{
    const base=getBaseWeaponProfile(CATALOG[family]),red=getBaseWeaponProfile(CATALOG[`${family}_red`]);
    return `| ${label} | ${base.interval} 秒 | ${base.energyCost} | ${red.energyCost} | ${behavior} |`;
  }).join('\n');
}
function refitDocumentation(){
  let result=`\n\n## 装备改造与拆解\n\n「装备改造」显示共享货仓。选择一件货仓装备即可查看方向、当前等级、材料库存、逐项属性变化及拆解产物概率。在「已装备」列表内切换到对应舰船，点击「卸入货仓」会自动选中该件进行改造。遭遇期间或尚有待收取物品时不能操作。${NUMERIC_FAMILIES.length} 个常规数值系列、共 **${refittable.length} 件六档装备** 支持改造，每个方向独立为 **0–${MAX_ENHANCEMENT_LEVEL} 级**，一次升一级；不同方向可同时发展。扫描仪、AI、棱镜、维修机器人、武器挂件和 EMP 等特殊功能装备不支持强化。\n\n| 系列 | 可强化方向与每级效果 | 默认主材 | 默认辅材 |\n| --- | --- | --- | --- |\n`;
  for(const [index,family]of NUMERIC_FAMILIES.entries()){
    const [primary,secondary]=REFIT_FAMILY_MATERIALS[family];
    result+=`| ${familyLabels[index]} | ${enhancementTracks(family).map(track=>`${track.label}：${track.description.replace(/。$/,'')}`).join('；')} | ${CATALOG[primary].name} | ${CATALOG[secondary].name} |\n`;
  }
  result+=`\n五级威力强化为伤害 +40%、单发耗能 +25%；五级循环加速将间隔缩短至基础的 75%，持续射击耗能随之提高；五级节能改造使单发耗能乘 80%。威力与节能的耗能倍率相乘，全部升满也仍需为提高的射速供电。储能、装甲和护盾容量最多 +50%，反应堆回能与防空处理量最多 +40%，固定减伤与动力最多 +30%。防护规模和减伤分别强化，混装仍按各模块的实际防护规模加权。\n\n### 单格改造原料\n\n| 原料 | 稀有度 | 占格 | 基础价 | 用途 |\n| --- | --- | ---: | ---: | --- |\n`;
  for(const type of MATERIAL_TYPES){const d=CATALOG[type];result+=`| ${d.name} | ${RARITIES[d.rarity].label} | 1 | ${d.price} | ${d.description} |\n`;}
  result+=`\n同类原料可以堆叠，每堆占货仓 1 格。自动收取或整理货仓时会合并同类原料，也可拖到同类原料上合并。交易按整堆计价，强化只从货仓中扣除配方需要的数量。原料来自拆解和野外回收、战斗及运输机奖励，可出售，但不主动加入普通商店补货或城镇特产池。现有大块矿石和零件继续用于跑商，本次配方使用上述专用单格原料。\n\n### 强化材料成本\n\n目标等级 L 为 1–${MAX_ENHANCEMENT_LEVEL}，稀有度序号 R 为白 0 至红 5。主材数量 = L＋1＋floor(R/2)，辅材 = ceil(L/2)；蓝色及以上另需 ceil((R−1)/2) 枚稳态晶核。武器「循环加速」的主材改为精密传动件，「节能改造」的主材改为微晶导体；若与默认辅材相同，辅材换成该系列的另一种默认材料。\n\n下表每格为「主材 / 辅材 / 稳态晶核」，表示从上一级升到目标等级的一次成本；不是累计成本。\n\n| 稀有度 | 升至 1 级 | 升至 2 级 | 升至 3 级 | 升至 4 级 | 升至 5 级 |\n| --- | --- | --- | --- | --- | --- |\n`;
  for(const [rarity,definition]of Object.entries(RARITIES)){
    const type=gear.find(([,d])=>d.family==='beam'&&d.rarity===rarity)[0];
    const costs=Array.from({length:MAX_ENHANCEMENT_LEVEL},(_,power)=>{
      const recipe=refitInfo(type,{power}).tracks.find(track=>track.id==='power').costs;
      return `${recipe[0].count} / ${recipe[1].count} / ${recipe.find(cost=>cost.type==='refit_core')?.count||0}`;
    });
    result+=`| ${definition.label} | ${costs.join(' | ')} |\n`;
  }
  result+=`\n单次最多消耗 13 格原料。材料不足、达到上限或状态不允许时，装备和原料均不改变。改造不额外消耗信用点，不提高装备交易基价；买卖仍保留本件改造，不能靠给高价装备花少量原料强化后转售来抬价套利。\n\n### 拆解概率与回收\n\n拆解会永久消耗所选装备，按下表分别独立判定各类产物；成功后在数量区间内等概率取整。主材和辅材采用上面的系列默认材料，特殊功能装备默认回收微晶导体和精密传动件。专属、受保护或不可出售的物品不能拆解，贸易货物和原料也不能拆解；已投入的强化原料不额外返还。\n\n| 稀有度 | 主材：概率 / 数量 | 辅材：概率 / 数量 | 稳态晶核：概率 / 数量 |\n| --- | --- | --- | --- |\n`;
  for(const [rarity,definition]of Object.entries(RARITIES)){
    const type=gear.find(([,d])=>d.family==='beam'&&d.rarity===rarity)[0];
    const yields=refitInfo(type).dismantle.yields;
    const values=yields.map(row=>`${percent(row.chance)} / ${range(row.min,row.max)}`);
    result+=`| ${definition.label} | ${values[0]} | ${values[1]} | ${values[2]||'—'} |\n`;
  }
  result+=`\n回收结果由航程种子与装备实例确定，反复开关窗口或重载同一存档不会重掷。同一件装备可能没有产出，白、绿装备全部回收失败的概率为 7.5%。每件装备的回收种类上限等于装备占格数。若判定成功的种类超出上限，依次优先保留稳态晶核、主材、辅材。单件与批量拆解均直接将材料放入货仓，优先合并同类材料。点击「整理」可重排货仓，批量拆解时保留已选装备。`;
  return result;
}
function locationDocumentation(){
  const ports = Object.keys(STATION_TYPES).map(stationType=>({type:'station',stationType}));
  const name = port => STATION_TYPES[port.stationType].name;
  let result = `
## 贸易货物与空间站供需

下表按各产业的基准报价计算，从产地运到基准回收价最高的站型。每座星港每种货物的买卖报价各有固定的 ±3 个百分点以内偏差。补货只改变库存和资金，途经沦陷区不改变报价。供货列为 1 级和 10 级货物商的本地备货基准件数。

| 商品 | 类别 | 稀有度 | 格数 | 基价 | 供货 | 产地购入 | 最佳站型 | 回收 | 单件毛利 | 资金回报率 | 每格毛利 |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: |
`;
  for (const type of COMMODITY_TYPES) {
    const d = CATALOG[type], origin = ports.find(p=>STATION_TYPES[p.stationType].specialties.includes(type));
    const bid = p=>getCommodityPrice(p,type,'sell');
    const target = ports.reduce((a,b)=>bid(a)>bid(b)?a:b);
    const buy = getCommodityPrice(origin,type), margin = bid(target)-buy;
    result += `| ${d.name} | ${COMMODITY_CATEGORIES[d.commodityCategory].name} | ${RARITIES[d.rarity].label} | ${d.shape.length} | ${d.price} | ${COMMODITIES[type].supply.join(' / ')} | ${buy} | ${name(target)} | ${bid(target)} | ${margin} | ${+(margin*100/buy).toFixed(1)}% | ${+(margin/d.shape.length).toFixed(1)} |\n`;
  }
  result += `
### 产业报价

单元格为玩家购入 / 玩家卖出，占基价的百分比。产地货物商常备四种本地货，另有同款进口货。其他商品的报价同样适用于同城冒险者和回购物品。野外买入按基价，卖出按基价的 60%。单格改造原料独立定价。

| 商品 | ${ports.map(name).join(' | ')} |
| --- | ---: | ---: | ---: | ---: |
`;
  for (const type of COMMODITY_TYPES) {
    const quotes = ports.map(p=>COMMODITIES[type].quotes[p.stationType].join(' / '));
    result += `| ${CATALOG[type].name} | ${quotes.join(' | ')} |\n`;
  }
  result += `
| 空间站类型 | 特产 | 高价收购 |
| --- | --- | --- |
`;
  const list = types=>types.map(t=>CATALOG[t].name).join('、');
  for (const profile of Object.values(STATION_TYPES)) {
    result += `| ${profile.name} | ${list(profile.specialties)} | ${list(profile.demandGoods)} |\n`;
  }
  result += `
起点与最近的第二港口互有贸易联系。三港紧凑地图在相邻星区补齐四种产业，至少四港的地图包含全部站型。每种商品都有独立的购入和回收报价。急购委托取当地回收价和指定产地购入价的较高者，加价 10% 后取整，最高为本地购入价减 1。货物只存货仓，不能安装或强化。

## 野外据点与战利品

| 据点类型 | 主要产出倾向 |
| --- | --- |
`;
  for(const profile of Object.values(LOOT_PROFILES))result+=`| ${profile.name} | ${profile.summary} |\n`;
  result+=`\n产出倾向与扫荡／防御特化／均衡战互相独立，地图可以提前查看。回收、战斗结算和武装运输机统一使用种子固定的战利品规则：先选择物品类别和稀有度，同类别与稀有度有匹配物品时，70% 从据点偏好池抽取，30% 从通用池抽取；没有匹配项时使用通用池。因此偏好不是必掉承诺。所有奖励仍创建独立实例，并经过领取入仓窗口。\n\n| 奖励来源 | 装备 | 单格原料 | 贸易货物 |\n| --- | ---: | ---: | ---: |\n| 回收成功后的物品抽取 | 55% | 35% | 10% |\n| 战斗结算 | 75% | 18% | 7% |\n| 运输机物资 | 65% | 5% | 30% |\n\n普通打捞每次活动仍有 65% 概率产生一件物品，其余获得信用点与合金。装备品质按所在战斗／地点难度在下列端点间线性变化：\n\n| 来源 | 难度 | 白 | 绿 | 蓝 | 紫 | 橙 |\n| --- | ---: | ---: | ---: | ---: | ---: | ---: |\n`;
  for(const [source,danger,label]of [['salvage',1,'回收'],['battle',1,'普通威胁战斗'],['battle',3,'高威胁战斗'],['courier',1,'运输机']])for(const difficulty of [1,10]){
    const rates=lootRarityRates({source,danger,difficulty});result+=`| ${label} | ${difficulty} | ${Object.values(rates).map(rate=>`${+(rate*100).toFixed(2)}%`).join(' | ')} |\n`;
  }
  return result+`\n贸易货物的蓝／紫／橙概率随难度从 50%／50%／0% 线性变化至 10%／65%／25%。原料只抽白／绿／蓝，分别从 65%／30%／5% 变化至 30%／30%／40%。红色仍不进入随机奖励池。\n`;
}

let text=`# 装备、货物与战斗规则\n\n当前收录 **${gear.length} 种装备、${COMMODITY_TYPES.length} 种贸易货物、${MATERIAL_TYPES.length} 种改造原料**，其中 ${refittable.length} 种装备支持玩家改造。表格读取装备目录、武器供能参数与改造配方生成；修改数据后运行 npm run docs 更新。\n\n## 稀有度与价格\n\n| 稀有度 | 装备件数 | 贸易货物 | 装备价格倍率 | 获取 |\n| --- | ---: | ---: | ---: | --- |\n`;
for(const [key,r]of Object.entries(RARITIES))text+=`| ${r.label} · ${r.name} | ${gear.filter(([,d])=>d.rarity===key).length} | ${COMMODITY_TYPES.filter(t=>CATALOG[t].rarity===key).length} | ${[1,2,4,20,100,1000][r.order]}× | ${r.order<3?'供应商、冒险者、冒险奖励':r.order<5?'冒险者、战斗奖励（贸易货物可由供应商出售）':'首胜最终目标奖励快子光矛，其余红色装备预留'} |\n`;
text+=`\n六档装备价格相对白档等效基价依次为 **1 / 2 / 4 / 20 / 100 / 1000**；例如 300 / 600 / 1200 / 6000 / 30000 / 300000。单档功能装备也按其稀有度定价，商品单独定价。防护规模、火力等基础数值倍率仍为 1 / 1.28 / 1.65 / 2.15 / 2.8 / 3.65；固定减伤采用独立的技术等级数列。\n\n## 各系列命名\n\n基础等级按工作原理、材料或控制架构命名；同档型号以后可以表达射速、单发伤害等取向。各系列六档占格保持一致。\n\n| 系列 | 白 | 绿 | 蓝 | 紫 | 橙 | 红 |\n| --- | --- | --- | --- | --- | --- | --- |\n`;
for(const [i,family]of NUMERIC_FAMILIES.entries())text+=`| ${familyLabels[i]} | ${gear.filter(([,d])=>d.family===family).map(([,d])=>d.name).join(' | ')} |\n`;
text+=`\n## 功能装备\n\n| 装备 | 稀有度 | 占格 | 基础价 | 作用 |\n| --- | --- | ---: | ---: | --- |\n`;
for(const [,d]of special)text+=`| ${d.name} | ${RARITIES[d.rarity].label} | ${d.shape.length} | ${d.price} | ${d.description} |\n`;
text+=hullDocumentation();
text+=modifierDocumentation();
text+=`\n同舰导弹通常每隔 ${MISSILE_GAP_TICKS*COMBAT_STEP} 秒发射一批，每批由一门发射器打出 1 至 2 枚。密集射击时会优先双发，必要时再缩短间隔。常规射击按整轮扣电、冷却和触发联动，每枚导弹出膛时独立选敌。武库舰打出储备弹时照常耗电，保留常规冷却进度。其他武器和僚舰照常开火。\n`;
text+=`\n多门单发导弹和齐射导弹均从两翼向中路交替发射，先分道再收束。目标较近或发射点靠近战场边缘时，展开幅度自动缩小。\n`;
text+=`
### 蓄能、集束、摆动和联动

- 蓄能器把能量集中在单次命中上，可叠加波纹。以白色红激光炮搭配绿色脉冲蓄能器为例，单发由 18 提至 45，射击间隔从 0.25 秒延长到 0.75 秒。面对仍有护盾且固定减伤为 10 的目标，理想每秒伤害由 32 提升至约 46.67。
- 集束弹头优先于侧射和齐射。每轮只发射一枚可拦截母弹，接近目标后分裂，母弹本身不造成伤害。子弹各自受装甲减伤，火力预览按所有子弹命中计算实弹伤害。
- 摆动炮架使炮口在左右两侧往复扫射，可配合实弹散射。波纹优先于摆动。关闭波纹后，摆动重新生效。
- 联动火控器至少需连接两门启用的普通武器。一门成功开火会缩短同组其他自动武器的剩余冷却，每门每轮至多获得一次加速。手动武器可触发联动，仍需手动开火。射击照常扣除能量，静态火力预览未计入依赖射击时机的联动加速。

### 无人机自主寻敌

自主作战挂件只控制与它边相邻的机舱。未连接的僚机和母舰自带的截击机继续随舰。三档挂件使用相同的索敌方式，单发伤害和射击间隔保持不变，可与多谱段扫描仪搭配。

以未改造的白色无人机舱为例，每发耗能从 ${droneCost} 增至 ${modifierTiers('drone_autonomy').map(([,d])=>number(droneCost*d.weaponModifier.energyMultiplier)).join(' / ')}（绿 / 蓝 / 紫）。只在开火时扣除。手动模式下僚机会自行移动，仍由玩家决定开火时机。

僚机尽量分散选取目标，保持中距离并移动到射击位置，向前发射直线光束。没有合适目标或挂件关闭时返回主舰。随舰和自主寻敌时均不受击、不挡弹。

母舰的「集中出击」优先接管所有可用僚机，持续 6 秒。期间射速加快，每发仍按装配耗能。出击时僚机会挡弹，被击落后需 4 秒重建。出击结束后，各机按当前挂件状态恢复自主寻敌或随舰。
`;
text+=`\n## 清屏脉冲\n\nEMP 系列均占 2×2 格，清除屏内敌弹、击毁屏内非首领单位；对 Boss 进行一次 180 点光束伤害结算，遵守护盾减伤。击毁运输机仍会掉落物资；对首领压制发射 2 秒，并打断主炮蓄力或照射。升级主要缩短充能，不提高模板伤害。\n\n| 装备 | 稀有度 | 充能时间 | 基础价 |\n| --- | --- | ---: | ---: |\n`;
for(const [,d]of gear.filter(([,d])=>d.family==='emp'))text+=`| ${d.name} | ${RARITIES[d.rarity].label} | ${d.weapon.interval} 秒 | ${d.price} |\n`;
text+=`\n清屏脉冲自带充能，不消耗舰船电能。每场战斗初始就绪，默认手动。切换运行模式不会刷新充能。\n`;
text+=locationDocumentation();
text+=`\nNPC 全局持久存在，各自保存库存、资金、隐藏等级与友好关系占位。每座空港有常驻装备商和货物商，其他地点的商店区留空；全局另有 40 位流动冒险者，1–10 级各 4 位。在星港的商店街可见固定店主，自由集市有 4 位冒险者，野外星图上可见 0–2 位冒险者；后者更容易出现在难度接近自身等级的地点，但不会随着当前地点重新定级。通过带头像的对话进入交易；黑市就是冒险者交易。装备商有 ${shopGear.length} 件初始舰装（${shopGear.length-2} 件常备品，含导弹、无人机舱、EMP、AI 及 ${modifierFamilies.size} 类绿色武器挂件，另加 2 件随机品）。舰装最高蓝色，货物商独立供应蓝色、紫色或橙色商品。9 种常备数值装备在店主 4 级起升为绿色、8 级起升为蓝色，特殊功能常备品保持自身档次。蓝色挂件可随机出现，紫色挂件在冒险者库存和相应战利品池中随机出现。冒险者有 8 件随机舰装，另有 40% 概率携带 1 件商品；最终陈列以对方格仓可容纳为准。\n\n随机舰装货位的稀有度按 NPC 隐藏等级线性变化：供应商 1 级为白 55%、绿 32%、蓝 13%，10 级为白 15%、绿 32%、蓝 53%；冒险者 1 级为白 26%、绿 39%、蓝 25%、紫 9%、橙 1%，10 级为白 6%、绿 27%、蓝 33%、紫 30.5%、橙 3.5%。每个随机货位独立抽取；红色不在普通商店或随机奖励池产出。快子光矛为最终目标首次通关奖励。供应商舰装按基础价报价，冒险者约为基础价的 0.78–1.06 倍，装备回收价为解析后基础价的 60%。\n\n玩家每完成 ${NPC_REFRESH_STEPS} 次实际航行，NPC 按自己的刷新时钟重置库存和资金；跨星区算 1 步，额外耗时、开关界面或重新载入不增加步数。商店初始与刷新资金为 ${npcBaseCredits({kind:'standard',level:1})} × [1＋0.6 ×（等级−1）]，即一级 200 万、十级 1280 万，供正常航程的大额收购；冒险者仍为 12000 × [1＋0.6 ×（等级−1）]，不足时拒绝无法结算的交易。交易仅涉及货仓物品，已安装装备不能直接出售；玩家或冒险者货仓放不下时拒绝成交，商店则仍可收购，装不下或不符合陈列规则的物品直接移出库存。能留下的合法货品可回购，改造与定制字段保留。\n\n## 独立实例与改造保存\n\n每件物品保存独立 id、type（模板引用）、布局与朝向，以及 enhancements（各方向改造等级）、upgradeLevel、statBonuses、mode、untradeable（不可出售）、protected（不可丢弃）。resolveItem 从模板和本件数据计算属性，修改某件不会改变模板或同名装备。邻接加成、战斗武器、详情、改造预览和交易均读取具体实例；买卖、回购、存档往返保留并独立复制改造与定制字段。常规武器初始自动，清屏脉冲手动，其余舰装启动，货物和原料关闭。\n\n玩家改造按 enhancements 的各方向等级生效，界面「改造 +N」为这些方向的等级之和。原有 upgradeLevel 与 statBonuses 保留为独立的实例定制字段，改造台不会改动它们；它们不代表本次玩家改造等级。贸易货物和原料不支持强化。${refitDocumentation()}\n\n## 运行状态与战斗格仓\n\n已安装的非武器模块可启动、关闭；武器分关闭、自动发射、手动发射三挡。舱室与战前准备可预设状态，战斗中可直接在主格仓调整运行模式；实战禁止移动、旋转、装卸。关闭的模块不提供属性，也不参与邻接协同；手动武器仍提供火力与邻接属性，但不计入持续自动耗能。\n\n手动武器悬停或聚焦后显示发射按钮，选中后另有常驻按钮。每次点击只发一次，不排队、不连射；暂停、冷却中、能源不足或弹体上限时不可发射。模式切换保留每门炮的冷却和已发射弹体。降低容量会截断现有船体、护盾或电能，重新开启只恢复上限，不补满资源。关闭全部 AI 模块会退回基础自动驾驶、取消额外火控加成；自动战斗及当前倍速继续可用。\n\nQ / E / R / T 四个快捷槽可绑定已安装的具体武器，绑定时切为手动模式；战斗中按键或点击槽位发射。每门武器只占一个快捷槽，槽位显示充能、照射与就绪状态；按住不连发，暂停或说明窗口打开时不触发。卸入货仓后原快捷槽停用，装回原舰后恢复。跨舰安装、出售、丢弃或拆解会清除原舰的绑定。绑定和运行状态随独立实例保存，普通可交易装备的运行状态在交易与回购后保留。相同模拟步发生相同模式切换和手动发射，依然保持确定性；倍速改变操作所对应的模拟时刻，因此真人任意时刻点击不承诺与另一局完全一致。\n\n## 完整装备数值\n\n■ 为占用格，· 为空格，/ 分隔各行。所有表格数值为 +0 模板，不含邻接加成。武器伤害为该门炮的一次逻辑攻击，每次独立扣除固定减伤；射击间隔与耗能也按每门计算。\n\n| 系统 | 装备 | 稀有度 | 形状 / 格数 | 基础价 | 基础属性 | 射击间隔 / 每发耗能 | 邻接协同 |\n| --- | --- | --- | --- | ---: | --- | --- | --- |\n`;
for(const [,d]of gear)text+=`| ${category[d.category]} | ${d.name} | ${RARITIES[d.rarity].label} | \`${shape(d)}\` / ${d.shape.length} | ${d.price} | ${effect(d)} | ${cadence(d)} | ${d.synergy} |\n`;
text+=`\n## 战斗类型、情报与整备\n\n随机遭遇分为扫荡战、防御特化战和均衡战。扫荡战增加轻型机群数量、增援频率与双联／扇形弹幕，同时降低巡逻机与首领耐久；特化战减少护航机群，首领集中强化同一种护盾、装甲或防空，对应固定减伤显著提高，护盾型另有更多护盾容量；均衡战沿用原有混合编队与防护。区域难度仍作用于三类战斗，随机战斗至多两艘首领。最终归零者保持独立计划和原有阶段，不套用随机类型倍率。\n\n战前情报列出类型、首领出场顺序和防护方向，实战读取同一份确定性计划。遭遇生成后，换装、查看窗口与切换自动驾驶不会重新抽取；刷新或读档回到同一遭遇的准备阶段，不续存战斗波次。\n\n点击「调整舱室」后，可用「选择舰船」切换本次出战的旗舰和僚舰。战前无法整备待命舰。可以安装、卸载、移动和旋转装备，整理共享货仓、丢弃物品，并设置运行模式与快捷键。舱室显示简明敌情，点右上角的 × 回到战斗准备，开战时使用最新装备属性。准备期间可查看图鉴，但不能继续航行、交易、强化拆解、维修升级、购舰或调整编队。进入实战后才锁定位置、旋转与装卸，暂停不解除限制。\n\n逃离概率按当前装备计算，但本次遭遇的随机值固定；失败后不能再次尝试，换装或读档不会清除失败标记。\n`;
text+=`\n## 防御规模与加权固定减伤\n\n三类防御分别计算，互不混合权重：\n\n- 护盾规模是容量；固定减伤只削减光束，并且仅在护盾尚存时生效。\n- 装甲规模是耐久贡献，加入最大船体；固定减伤只削减实弹。安装提高的是船体上限，不凭空修复受损船体；移除时船体按新上限截断。\n- 防空规模是拦截处理量，决定主动拦截冷却；固定减伤削减未被拦截的制导攻击。\n\n\`总规模 = ΣC\`，\`固定减伤 = Σ(C × R) / ΣC\`。没有对应防护规模时减伤为零。邻接增加的护盾容量、防空处理量参与同一件装备的权重。混装低阶装备可能增大防护规模，同时降低整体固定减伤；同档叠加只增加规模，不增加固定减伤门槛。\n\n例如容量 100、减伤 8 的护盾，混入容量 100、减伤 2 的护盾后：容量变成 200，固定减伤变成 5。装配预览同时展示这些变化，并区分增加和减少。\n\n## 每次命中的结算与弹道\n\n\`本次有效伤害 = max(0, 单次伤害 − 对应固定减伤)\`。剩余伤害按 1:1 先扣护盾，再扣船体；护盾击穿的溢出伤害不会丢失。同帧各次命中分别结算，没有吞掉后续命中的全局无敌时间；敌机接触碰撞单独限频。20、10、10 三次实弹命中面对装甲固定减伤 5 时，总有效伤害为 15＋5＋5＝25，而不是 35。\n\n每门武器拥有独立计时器和耗能，不能把多门炮或一轮齐射的多枚弹体合并成大伤害来绕过固定减伤。自动武器能源不足时按待射时间确定性排队，避免高耗能武器一直被其他武器挤占。所有伤害计算采用固定模拟步长，与渲染帧率、画质和倍速无关。\n\n${ordinaryWeaponTable()}\n\n普通武器耗能随稀有度按白至红 **${Object.values(WEAPON_ENERGY_SCALE).join(" / ")}** 倍提高，完整装备表逐件列出；射速强化和耗能强化都作用于本件实际发射参数。白色反应堆基础回能为 ${CATALOG.reactor.stats.regen}/秒，邻接一块电池后为 ${CATALOG.reactor.stats.regen*1.25}/秒；白色光束炮与动能炮持续齐射共需 ${(getBaseWeaponProfile(CATALOG.beam).energyCost/getBaseWeaponProfile(CATALOG.beam).interval+getBaseWeaponProfile(CATALOG.cannon).energyCost/getBaseWeaponProfile(CATALOG.cannon).interval).toFixed(1)}/秒，单个反应堆无法无限供给这组火力。电池承担爆发储能，增加火力还需考虑持续供电、节能或手动开火。\n\n清屏脉冲与主炮舰的轴向粒子炮使用各自独立的充能；普通光束炮和僚机的光束均为飞行弹体，僚机本身不参与碰撞。每门武器分别发射，显示仍限制弹体和粒子总量。护盾停止受击 3.6 秒后按 2＋容量×2.5% 每秒恢复。防空接近拦截冷却为 max(0.18, 1.4−处理量/40) 秒。\n\n玩家和敌机使用相同的固定减伤结算。普通小敌机也显式保留护盾、装甲、防空参数，目前默认固定减伤为 0；特殊敌机和首领可配置防御，将来高难普通敌机也可复用，不在代码中强制豁免。\n\n区域难度也提高战场压力：5／9 级起每波额外 1／2 架、每波最多 7 架；1–10 级刷波间隔逐渐缩短至 78%，普通敌机与小 Boss 的射击间隔缩短至 82%。双联／导弹机由 2 发增至 3／4 发，扇射机由 3 发增至 5／7 发；6 级起小 Boss 扇面两侧各加 1 发。单发重炮保留单发，大型主炮蓄力与锁定预警时长不缩短。在场普通敌机上限从 22 增至 26 架，敌弹上限保持 160 发，友弹 240 发。\n\n## 自由星区与养成循环\n\n星图以多方向星团和带环路的双向航道生成。多星区模式初始港口位于中央附近，单星区模式从地图边缘出发，按距起点的距离分布 1–10 级难度。可反复往返贸易港、打捞和作战，每段航行消耗 1 日。巡逻与调查可以在同一地点出现，分别设为单次或每 3 个航行日恢复。带放大镜标记的地点可主动调查，途经时不会自动拾取物资。可通过跃迁门进入相邻星区。\n\n当前版本支持保存、继续与导入有效的航程存档。开发期的大改动可能使旧存档失效，不承诺迁移旧版地图、NPC 或物品数据；遇到不兼容版本时请新建航程。\n\n## 自动驾驶\n\n自动驾驶为舰船固有能力，不需要安装 AI 模块。默认驾驶有反应延迟、有限观察范围与短程预测，密集弹幕仍需依靠动力、防御和火力升级。系统设置中的「强力自动驾驶（测试）」默认关闭，开启后恢复原有快速、完整的弹道规划，并在战场标记「测试驾驶」；此选项独立保存在本机，不改变装备或航程存档。战斗中切换保留暂停、倍速、资源与武器冷却。基础一级进行目标对齐与近弹规避；反应式导航计算机提高到二级预测弹道与避碰，并提供 8% 武器伤害加成；弹道预测计算机提高到三级路径规划，提供 16% 加成；航迹规划计算机同为三级规划，提供 25% 加成。驾驶等级、火控加成各取启用模块的最高值，不叠加；火控以伤害提升体现命中质量，手动和自动驾驶均生效。关闭全部模块后仍可基础自动战斗。支持 1× / 2× / 4×，手动输入立即接管并恢复 1×。相同种子、装备实例、模拟步数与输入下保持确定性；不会因为画质、渲染帧率或窗口尺寸而改变玩法结果。\n`;
text+=`\n## 大型主炮舰与运输机\n\n六种指挥舰、攻城主炮舰和归零者可以分部件攻击。机库投放截击机，导弹舱发射分裂弹头，发生器维持护盾和光幕，推进器控制突进，输能器维持主炮。破坏部件会改变其作战能力。部件全毁后，核心受到的伤害增加 50%。\n\n有金色菱形标记的部件可回收。保留至击毁舰体时掉落对应装备，破坏后掉落改造原料。需拾取并在战斗胜利后整理入仓。\n\n星轨阵列舰展开后 25 秒自行耗尽，弹幕按旋臂、星门、双星的顺序展开。机心亮点用于弹幕碰撞判定，攻击最多缩短 6.25 秒。\n\n高威胁战斗有机会遇到攻城主炮舰：蓄力阶段追踪玩家，随后锁定航道，再持续照射；锁定后预警带不再跟随，留出闪避时间。冷却阶段暴露核心，受到的伤害提高 50%。自动驾驶会读取场上预警带规划躲避；EMP 可以中断主炮。\n\n部分战斗出现带有货箱轮廓的武装运输机，击毁后掉落可见的装备或商品补给舱。靠近会吸附拾取，战场提示名称并累计回收数量；只有已拾取的物资随胜利一起进入战利品窗口，未拾取、撤离或战败不会带回。掉落不替代原有战斗胜利奖励。\n`;
text+=`\n## 主菜单与航程配置\n\n启动后进入主菜单，可继续游戏、新建航程或导入存档。新航程开始前可选择多星区或单星区模式；查看配置不会覆盖原存档，开始时才确认替换。配置在当前航程中保持固定。\n\n多星区可选 2–30 个星区，每区规模为 15 / 30 / 50 / 80 个地点。紧凑地图保持旧版布局，中间星区因返程门为 16 个地点，其余规模包含全部星门。难度为 ceil（星区编号 × 10 / 星区总数）：5 区依次为 2、4、6、8、10；20 区每两个星区提高一级，最后均为 10 级。首尾各一道星门，中间两道，允许双向往返。\n\n单星区可选 50 / 80 / 120 个地点，不设星门。起点在边缘，按每个地点距起点的直线距离相对于全图最远距离分成 1–10 级；战斗强度和探索收益都读取当前地点难度。最近的贸易港和低难区域可用于起步，最远区域放置最终目标。\n\n## 最终目标与固定红色奖励\n\n最后星区或单星区最远区域有静默中枢，守卫舰「归零者」仍在执行旧航路封锁命令。战前通信说明目标，击毁后以结算窗口展示解除封锁的结尾；舰船、装备、贸易和普通探索继续保留。最终 Boss 有环形核心与侧翼阵列，半血进入过载，主炮冷却后增加侧翼弹幕；图鉴收录十五种空中机型及两种地面单位。\n\n首次击败归零者除普通战斗奖励外，额外获得按当地收益倍率计算的信用点与合金，以及红色「快子光矛」（beam_red）独立实例。快子光矛是普通光束系列的红色终阶，各舰型均可装备。奖励仍需在物品窗口放入货仓；已完成状态和完成日期保存到航程。最终目标不会自然重生或重复发放首次奖励，失败和撤离不会完成目标，可以再次挑战。\n`;
await writeFile('EQUIPMENT.md',text);
console.log(`装备文档已生成：${gear.length} 种装备（${refittable.length} 种可改造），${COMMODITY_TYPES.length} 种商品，${MATERIAL_TYPES.length} 种原料。`);
