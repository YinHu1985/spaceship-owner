// Generate the player reference using the same models and attribute rules as the game.
import {writeFile} from 'node:fs/promises';
import {CATALOG,RARITIES,COMMODITY_TYPES} from '../src/catalog.js';
import {MATERIAL_TYPES,CORE_TYPES,REFIT_COSTS,REFIT_FAMILY_MATERIALS,overlimitCosts} from '../src/refit-data.js';
import {STATION_TYPES,LOOT_PROFILES,COMMODITY_CATEGORIES,getCommodityPrice} from '../src/location-profiles.js';
import {COMMODITIES} from '../src/commodity-data.js';
import {HULL_TYPES} from '../src/hull-types.js';
import {ABILITY_COSTS} from '../src/hull-abilities.js';
import {starterLayout,starterCargo} from '../src/starter-layout.js';
import {computeStats} from '../src/ship-stats.js';
import {createGame} from '../src/voyage.js';
import {starterWeapons,equipmentEffect,affixPoolText,ITEM_CATEGORY_LABELS} from '../src/item-presentation.js';
import {resolveItem} from '../src/equipment.js';
import {affixCountRange,scoreRange,AFFIX_STEP,OVERLIMIT_VALUE} from '../src/affixes.js';

const gear=Object.values(CATALOG).filter(d=>!d.cargoOnly&&!d.hullPart&&!d.legacy);
const refittable=gear.filter(d=>d.affixPool?.length);
const weaponCount=gear.filter(d=>d.weapon).length;
const group=d=>d.weaponModifier?'mount':d.weapon?'weapon':d.category;
const systems={...ITEM_CATEGORY_LABELS,weapon:'武器、机舱与脉冲',mount:'武器挂件'};
function outline(shape){
  const width=Math.max(...shape.map(([x])=>x))+1;
  const height=Math.max(...shape.map(([,y])=>y))+1;
  return Array.from({length:height},(_,j)=>Array.from({length:width},(_,i)=>
    shape.some(([x,y])=>x===i&&y===j)?'■':'·').join('')).join('<br>');
}
function modelTable(key) {
  const items=gear.filter(d=>group(d)===key);
  const text=[
    '## '+systems[key]+'（'+items.length+'）',
    '',
    '| 名称 | 占格 | 型号基价 | 基础数值 | 特性与配装 | 原生词条上限 |',
    '| --- | --- | ---: | --- | --- | --- |',
  ];
  for(const d of items){
    const item=resolveItem(d.model);
    const pool=affixPoolText(item,{limits:true})||'固定红色';
    const name=d.name+'<br>`'+d.model+'`';
    text.push('| '+[name,d.outline+'<br>'+outline(d.shape),item.price,equipmentEffect(item),d.description+'<br>'+d.synergy,pool].join(' | ')+' |');
  }
  return text.join('\n')+'\n\n';
}

function refitDocumentation(){
  const {reroll,promotion,overlimit}=REFIT_COSTS;
  const byMaterials=new Map();
  for(const d of refittable){
    const materials=REFIT_FAMILY_MATERIALS[d.family].map(type=>CATALOG[type].name).join(' | ');
    if(!byMaterials.has(materials))byMaterials.set(materials,[]);
    byMaterials.get(materials).push(d.name);
  }
  const lines=[
    '## 装备改造与拆解',
    '',
    '改造保留已有词条的种类和数量，只有提升品质会改变颜色。具体例子和拆解规则见[买卖和改造](docs/EQUIPMENT-ECONOMY.md#买卖和改造)。',
    '',
    '- 词条重铸按当前品质收费，'+Object.entries(reroll.credits).map(([grade,credits])=>RARITIES[grade].label+' '+credits).join('、')+' 信用点。选中一条，从 '+AFFIX_STEP+' 到可用上限按 '+AFFIX_STEP+' 一档等概率抽取，可能下降。单条最高 1.00，总分不能超过当前品质上限。',
    '- 提升品质每件最多一次，只放宽重铸上限。现有词条无法用到新增额度时不能升品。各档消耗如下。',
    ...Object.entries(promotion).map(([grade,cost])=>{
      const core=CORE_TYPES.find(type=>cost[type]);
      return '  - 升至'+RARITIES[grade].label+'需 '+cost.primary+' 主材'+(core?'和 '+cost[core]+' 枚'+CATALOG[core].name:'，无需晶核')+'。';
    }),
    '- 超限改装消耗 '+overlimit.credits+' 信用点、'+overlimit.primary+' 主材和 '+overlimit.secondary+' 辅材。将一条 1.00 的满值词条提高至 '+OVERLIMIT_VALUE.toFixed(2)+'，可突破总分限制。之后整件装备永久禁止再次改造。还需按装备当前品质消耗晶核。',
    ...Object.keys(promotion).map(grade=>{
      const cost=overlimitCosts(grade),core=CORE_TYPES.find(type=>cost[type]);
      return '  - '+RARITIES[grade].label+'装备需 '+cost[core]+' 枚'+CATALOG[core].name+'。';
    }),
    '',
    '| 主材 | 辅材 | 适用型号 |',
    '| --- | --- | --- |',
    ...Array.from(byMaterials,([materials,names])=>'| '+materials+' | '+names.join('、')+' |'),
    '',
    '### 单格原料','','| 原料 | 稀有度 | 基础价 | 用途 |','| --- | --- | ---: | --- |',
  ];
  for(const type of MATERIAL_TYPES){
    const item=CATALOG[type];
    lines.push('| '+[item.name,RARITIES[item.rarity].label,item.price,item.description].join(' | ')+' |');
  }
  lines.push('', '拆解按当前品质回收材料。只有紫装和橙装有概率回收对应晶核。蓝升紫后按紫装拆解，紫升橙后按橙装拆解。详见[晶核回收表](docs/EQUIPMENT-ECONOMY.md#晶核回收)。',
    '', '装备商和冒险者偶尔出售普通改造材料。两种晶核仅来自装备拆解，均不参与随机补货。玩家可出售晶核，并在下次补货前买回仍在对方库存中的晶核。');
  return lines.join('\n')+'\n';
}

function starterPower({key,name}){
  const stats=computeStats(createGame(42,undefined,{hullType:key}));
  const deficit=stats.totalEnergyPerSecond-stats.regen;
  const duration=deficit>0?Math.round(stats.energy/deficit)+' 秒':'可持续';
  return '| '+[name,stats.energy,stats.regen,stats.weaponEnergyPerSecond,stats.driveEnergyPerSecond,
    stats.shieldEnergyPerSecond,stats.totalEnergyPerSecond,duration].join(' | ')+' |';
}

function hullDocumentation(){
  return `
## 舰型与固有能力

新航程可选舰型。各舰独立保存舰装、快捷键、耐久和升级，主仓按舰型分布，初始可用 28 格。新航程与购舰都按舰型配装，备用物品只在新航程发放。舰队共用一个初始为 8 × 8 的货仓，换旗舰、增减僚舰和主仓扩容均不改变货仓容量。

在「舰船 → 舱室」或「舰船 → 舰体」中可直接查看和整备旗舰、僚舰或待命舰。有多艘可整备的船时，点击舰名展开「选择舰船」，或用两侧箭头切换。选船不会更换旗舰或改变编队。调拨装备时，先卸入共享货仓，再选择另一艘船安装。从主仓或货仓拖动模块，或先点选货仓模块再点击主仓，可直接替换一件已装模块。移开旧件后，新件可以利用周围空格。主仓内拖动优先交换位置，旧件在起点旋转后仍放不下才退回货仓。需要退仓但货仓放不下时，两件都留在原位。点选替换后会自动选中旧件。交易和装备改造界面都可直接选择舰船卸装。

入港后点「扩容」，主仓按格选购，每艘船首格 60 信用点，之后每格增加 10，最多 52 格。共享货仓按排购买，每排 8 格，首排 400 信用点，之后每排增加 200，最多 16 排。

悬浮按钮「编队」可直达任一舰的舱室和舰体。停靠可用的空间站后可在这里指定旗舰、编入最多两艘 AI 僚舰、购舰或维修。星港船坞可分别进入「舰体升级」和「编队与购舰」。

购买新舰需要 3 个同型回收零件和 3,800 信用点。入港后可用信用点和同型零件升级结构和导航，两项各升至 1～5 级时依次消耗 1、1、2、2、3 个零件。击毁对应敌机后有机会在胜利时回收零件，装备商和冒险者也有机会出售。两种途径都直接计入舰队库存，不占共享货仓。

每个舰型自带一种能力，不占主仓格子和武器快捷槽。舱室与战斗中的装备开关不会重置舰型能力的冷却。入港后在「舰船 → 舰体」用运行日志[训练本舰 AI](README.md#舰载-ai-训练)，每级依次消耗 ${ABILITY_COSTS.join('、')} 份。每艘船独立保存等级。

| 舰型 | 初始武装 | 初装占格 | 新航程备用物品 |
| --- | --- | ---: | --- |
${Object.values(HULL_TYPES).map(({name,key})=>{
  const cells=starterLayout(key).reduce((sum,[type])=>sum+CATALOG[type].shape.length,0);
  return `| ${name} | ${starterWeapons(key)} | ${cells} | ${starterCargo(key).map(type=>CATALOG[type].name).join(' · ')} |`;
}).join('\n')}

| 舰型 | 能力 | 初始冷却 | Lv.0 作用 |
| --- | --- | ---: | --- |
${Object.values(HULL_TYPES).map(h=>`| ${h.name} | ${h.abilityName} | ${h.cooldown?h.cooldown+' 秒':'自由切换'} | ${h.description} |`).join('\n')}

主炮舰的轴向粒子炮取代原先开局赠送的特殊光矛。光束随舰船横向移动，每 0.15 秒对照射带内的目标独立结算一次伤害，每段基础光束伤害从 30 点提升至满级 60 点。普通光束炮仍可安装在所有舰型上。

### 出厂供电与续航

出厂配装计入邻接加成。供能与耗能按每秒计算。满电续航按总储能除以每秒耗电缺口估算，假设全程满速移动、武器冷却完成即开火，不计回盾、近防拦截、战场补给和舰型能力。

| 舰型 | 储能 | 供能 | 武器齐射 | 满速推进 | 护盾维持 | 总耗能 | 满电续航 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${Object.values(HULL_TYPES).map(starterPower).join('\n')}
`;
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
  return result+'\n装备先选型号，结算时独立生成词条。各难度的奖励概率见[货源与掉落](docs/EQUIPMENT-ECONOMY.md#随机品质)。\n';
}

const qualityBands=Object.keys(RARITIES).filter(key=>scoreRange(key)?.[1]).map(key=>{
  const range=scoreRange(key).map(n=>(n/100).toFixed(2)).join('～');
  return RARITIES[key].label+' '+range+'（'+affixCountRange(key).join('～')+' 条）';
}).join('，');
const overview=`# 舰装、舰型与货物数值表

共 **${gear.length} 种装备**，含 ${weaponCount} 种武器、机舱和脉冲装置。${refittable.length} 种普通装备在带有词条时可以改造。另有 ${COMMODITY_TYPES.length} 种贸易货物和 ${MATERIAL_TYPES.length} 种材料。运行 \`npm run docs\` 从当前型号及词条规则重新生成本表。

[设计与取舍](docs/EQUIPMENT-DESIGN.md) · [交易、回收与旧档](docs/EQUIPMENT-ECONOMY.md) · [首领与竞技场](docs/ENEMIES.md)

- 每个实心方格占一格，空点可以放其他模块，允许旋转。表中数值不含随机词条、改造和外部协同。
- 每种普通装备至少有五种候选词条，单件最多获得四条不同词条。各项加成与对应上限之比相加得到总分。新装备按 ${AFFIX_STEP} 一档生成词条。白色无词条，${qualityBands}。红色专属快子光矛。
- 普通装备标价为基价乘以 5 的初始总分次方并取整，[改造](#装备改造与拆解)不影响标价。颜色不另加倍率。百分比词条中，射速和容量按比例放大，减伤穿透、贯穿保留、溅射和已有增伤等比例加成按百分点相加。
- 光束贯穿按击中舰数依次衰减。波动沿射程扩宽，命中数量不限。实弹爆炸对主目标只命中一次，溅射从 60% 线性衰减。多发武器按整轮扣电。
- [设备耗能](docs/EQUIPMENT-DESIGN.md#设备耗能)包括移动、护盾维持、按点回盾和近防每发开火的耗电。扫描仪、计算机和装甲等被动设备不耗电。各舰型的[出厂供电与续航](#出厂供电与续航)按移动中持续齐射估算。
- 每枚导弹单独计算耐久。每门近防炮按自己的射速在拦截半径内开火，逐发扣除弹体耐久，耐久归零时击毁导弹。全舰每秒拦截威力为各炮单发威力乘以各自射速后求和。
- 有盾时，装甲与护盾的光束减伤、实弹减伤分别相加。盾破后只剩装甲贡献。未被击毁的导弹命中后再扣制导减伤。护盾、装甲、近防的固定减伤分别按实际容量、耐久和射速加权。
- 武器与挂件常规穿甲合计最多忽略 55% 的固定减伤。[穿甲超限](docs/EQUIPMENT-DESIGN.md#挂件与邻接辅助件)时，武器额外增加 6 个百分点，挂件额外增加 2 个百分点。
- [邻接词条](docs/EQUIPMENT-DESIGN.md#邻接词条)要求双方启用且共边。每个目标按词条分别取最高值，一件装备能同时支援多个目标。
- 挂件须与启用的兼容武器共边。同类挂件按左上角位置优先，每门炮各取一件。聚焦棱镜和多谱段扫描仪也列入兼容清单。

`;
const tables=['energy','defense','engine','ai','utility','mount','weapon'].map(modelTable).join('');
await writeFile(new URL('../EQUIPMENT.md',import.meta.url),
  overview+tables+refitDocumentation()+hullDocumentation()+locationDocumentation());
