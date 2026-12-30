import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG } from '../src/catalog.js';
import { HULL_TYPES } from '../src/hull-types.js';
import { computeStats } from '../src/ship-stats.js';
import { createGame } from '../src/voyage.js';
import { renderHelpContent } from '../src/ui-help.js';

test('power help distinguishes passive bonuses, active costs and battle reserves',()=>{
  for (const topic of ['defense','modes']) {
    const html=renderHelpContent(topic);
    assert.match(html,/按实际移动距离耗电.*舰体基础速度/);
    assert.match(html,/回盾按实际恢复点数另扣电.*保留已有护盾/);
    assert.match(html,/近防炮每开火一发都扣电.*未能击落.*制导减伤仍然生效/);
    assert.match(html,/扫描仪、计算机和装甲无需供电/);
  }
  assert.match(renderHelpContent('defense'),/全部启用武器齐射、满速推进和护盾维持.*回盾和主动拦截按需另计/);
  const battle=renderHelpContent('battle');
  assert.match(battle,/暂停.*本场旗舰.*「均衡」不预留.*「火力」.*一轮射击.*「防御」.*维持一秒护盾和每门已启用的近防炮各开一发.*「机动」.*满速移动/);
  const stats=computeStats(createGame(42,undefined,{hullType:'spinal'}));
  const refit=renderHelpContent('refit');
  assert.ok(refit.includes(`武器齐射每秒耗电 ${stats.weaponEnergyPerSecond}，满速推进 ${stats.driveEnergyPerSecond}，护盾维持 ${stats.shieldEnergyPerSecond}，合计 ${stats.totalEnergyPerSecond}`));
  const seconds=Math.round(stats.energy/(stats.totalEnergyPerSecond-stats.regen));
  assert.ok(refit.includes(`${stats.energy} 点储能约可支撑 ${seconds} 秒`));
});

test('point defense help covers partial hits, individual guns and identifying torpedoes',()=>{
  const defense=renderHelpContent('defense'), battle=renderHelpContent('battle');
  for(const html of [defense,battle]){
    assert.match(html,/独立耐久.*拦截威力.*归零才击落.*耐久条.*完整威力/);
    assert.match(html,/每门近防炮.*独立冷却.*拦截半径.*集火.*即将命中或分裂/);
    assert.doesNotMatch(html,/共用一次拦截|成功拦截一枚导弹扣|undefined|NaN/);
  }
  const power=CATALOG.pointdefense_short.stats.interceptPower;
  assert.equal(Math.ceil(CATALOG.missile.weapon.missileHp/power),1);
  assert.equal(Math.ceil(CATALOG.torpedo.weapon.missileHp/power),3);
  assert.ok(defense.includes(`末端近防炮每发拦截威力 ${power}，一发就能击落耐久 ${CATALOG.missile.weapon.missileHp} 的高爆导弹。耐久 ${CATALOG.torpedo.weapon.missileHp} 的重型鱼雷需要命中三发`));
  assert.match(defense,/最大拦截半径.*射程最远.*制导减伤和平均单发耗能按各自射速加权/);
  assert.match(battle,/小飞镖.*三角翼.*双舱.*双道警示纹和三股尾焰/);
  assert.ok(battle.includes(`重型反舰鱼雷单发伤害 ${CATALOG.torpedo.stats.missile}`));
  assert.match(battle,/每门近防炮单独记录开火、击落、削减耐久和耗电/);
  assert.match(renderHelpContent('refit'),/弹体耐久.*近防射速.*拦截威力.*拦截半径/);
});

test('hull help lists each ship ability and links back from the relevant screens', () => {
  const html = renderHelpContent('hulls');
  for (const hull of Object.values(HULL_TYPES)) {
    const timing = hull.cooldown ? `冷却 ${hull.cooldown} 秒` : '自由切换';
    assert.ok(html.includes(`${hull.name} · ${hull.abilityName} · ${timing}`));
    assert.ok(html.includes(hull.description));
  }
  assert.match(html,/每段伤害 30 → 60，冷却 45 秒 → 30 秒/);
  assert.match(html,/投影伤害 50% → 70%.*储备上限从 2 次增至 3 次/);
  for (const key of ['help','campaign','hangar','upgrade','battle','arena']) {
    assert.match(renderHelpContent(key), /data-topic="hulls"/);
  }
  assert.match(renderHelpContent('battle'), /空格键.*舰型能力按钮.*截击舰.*子弹时间.*擦弹/);
  assert.match(renderHelpContent('battle'), /自动驾驶会根据敌情使用当前舰型的能力/);
  assert.match(renderHelpContent('arena'), /双方.*舰型能力.*双方都能越过中线.*突击舰冲撞后自动返回起点/);
});

test('fleet help explains shared cargo, ship-specific parts and AI escorts',()=>{
  const hulls=renderHelpContent('hulls');
  assert.match(hulls,/舰队共用一个初始为 8×8 的货仓/);
  assert.match(hulls,/回收零件.*不占货仓/);
  assert.match(hulls,/僚舰始终由 AI 驾驶/);
  assert.match(hulls,/被击毁后保留 1 点船体/);
  assert.match(renderHelpContent('upgrade'),/本型回收零件/);
  assert.match(renderHelpContent('upgrade'),/28 个可用格.*一次选多格.*取消.*52 格.*3 格共需 210 信用点/);
  assert.match(renderHelpContent('upgrade'),/8×8.*每排增加 8 格.*16 排/);
  assert.match(renderHelpContent('hangar'),/直接替换.*旧件.*空位/);
  assert.doesNotMatch(hulls+renderHelpContent('campaign')+renderHelpContent('upgrade'),/切换舰型|构型|主仓四角禁用/);
});

test('help explains floating tools, shortcut returns and the read-only itinerary',()=>{
  const map=renderHelpContent('map');
  assert.match(map,/「星图」「舰船」「编队」「装备改造」.*悬浮按钮.*×.*Esc.*原界面/);
  assert.match(map,/竞技场.*「编队」.*「舱室配装」.*回到竞技场/);
  assert.match(map,/顶栏.*「图鉴」/);
  assert.match(map,/在港还是航行中.*只读星图.*星区总览.*目的地.*航线详情.*同一个窗口/);
  assert.match(map,/星港全图.*「出港」.*航行地图.*「进入星港」/);
  assert.match(map,/航行地图上选择目的地.*多跳.*「航线」/);
  assert.doesNotMatch(map,/顶栏「星图」|左上角「星港」|隐藏返回按钮/);
});

test('help explains marking a destination and resuming the route after battle',()=>{
  const map=renderHelpContent('map');
  assert.match(map,/敌舰.*调查目标/);
  assert.match(map,/获胜或成功逃离.*恢复剩余航线/);
  assert.match(renderHelpContent('trade'),/标记出港目标.*报价.*「出港」.*手动启程/);
  assert.match(renderHelpContent('battle'),/× 或按 Esc 关闭舱室.*回到战斗准备/);
});

test('trade help covers the shared scroll area and selecting a ship for comparison',()=>{
  const trade=renderHelpContent('trade');
  assert.match(trade,/「我的货仓」.*滚动.*同页的主仓/);
  assert.match(trade,/点选主仓装备.*卸入货仓/);
  assert.match(renderHelpContent('refit'),/切换舰船.*卸入货仓.*自动选中/);
  assert.match(trade,/舰名.*旗舰、僚舰或待命舰.*保留交换区/);
  assert.match(trade,/所选舰船.*同类装备.*提示旁.*一件.*优先匹配同型号/);
  assert.match(trade,/悬停.*键盘聚焦.*长按.*主仓点选.*同类装备.*恢复自动匹配/);
  assert.doesNotMatch(trade,/切换到「已装备」/);
});

test('help distinguishes selecting a ship for outfitting from changing the formation',()=>{
  const map=renderHelpContent('map');
  assert.match(map,/船坞.*「舰体升级」.*「编队与购舰」/);
  for(const key of ['hulls','hangar','upgrade']){
    const html=renderHelpContent(key);
    assert.match(html,/「选择舰船」/);
    assert.match(html,/不会更换旗舰或改变编队/);
  }
  assert.match(renderHelpContent('hulls'),/「编队」.*「设为旗舰」/);
  assert.match(renderHelpContent('hangar'),/共享货仓.*另一艘船安装/);
  assert.match(renderHelpContent('battle'),/战前不能整备待命舰/);
  assert.match(renderHelpContent('upgrade'),/维修与升级.*空间站/);
  assert.match(renderHelpContent('refit'),/装备改造.*共享货仓/);
  for(const key of ['campaign','map','hulls','hangar','upgrade','battle','refit']){
    assert.doesNotMatch(renderHelpContent(key),/舰队管理|舱室操作针对当前旗舰|先将要升级的船设为旗舰/);
  }
});

test('help distinguishes accumulated logs, occasional vendor offers and core recovery',()=>{
  for(const topic of ['campaign','cargo','battle','hulls','upgrade','refit','trade']){
    assert.doesNotMatch(renderHelpContent(topic),/合金|undefined/);
  }
  assert.match(renderHelpContent('cargo'),/运行日志从 0 开始累计.*训练所选舰船的 AI/);
  assert.match(renderHelpContent('upgrade'),/同型号舰船各自训练.*20、40、80、140、220.*运行日志/);
  assert.match(renderHelpContent('trade'),/装备商和冒险者每批有 20%.*1～3 份.*10%.*舰型零件.*不占货仓/);
  assert.match(renderHelpContent('trade'),/不会随机生成稳态晶核或奇点晶核.*装备商、货物商或冒险者.*下次补货前买回.*资金和货仓空间/);
  const refit=renderHelpContent('refit');
  assert.match(refit,/白装、绿装、蓝装和红色特装只回收普通材料.*蓝装升紫后按紫装拆解.*紫装升橙后按橙装拆解/);
  assert.match(refit,/稳态晶核（紫色，基价 150 信用点）.*紫装.*35%.*1 枚/);
  assert.match(refit,/奇点晶核（橙色，基价 300 信用点）.*橙装.*35%.*1 枚/);
  assert.match(refit,/四种普通材料和两种稀有晶核/);
  assert.match(refit,/打捞.*战斗.*运输机.*调查事件.*不会直接产出晶核/);
  assert.doesNotMatch(refit,/余热结晶炉|回声舱|蓝装最多 1 枚|原生品质/);
});

test('catalog count excludes retired equipment and cargo', () => {
  const gear = Object.values(CATALOG).filter(item => !item.legacy && !item.cargoOnly && !item.hullPart);
  assert.ok(renderHelpContent('catalog').includes(`当前共有 ${gear.length} 种装备`));
});

test('equipment descriptions leave variable stats to the live readout and retain fixed flight geometry',()=>{
  for(const type of ['beam','beam_charge','swarm','prism','emp_line']){
    assert.doesNotMatch(CATALOG[type].description,/\d/,type);
  }
  assert.match(CATALOG.dual_heavy.description,/420.*交叉/);
  assert.match(CATALOG.drone_pair.description,/110/);
  assert.match(CATALOG.cluster.description,/100.*48°.*220/);
  assert.doesNotMatch(CATALOG.cluster.description,/110°|760/);
});

test('help describes actual equipment effects and adjacency without exposing roll scores',()=>{
  const hangar=renderHelpContent('hangar');
  assert.match(hangar,/计入词条和改造后的属性.*词条加成单独列出.*耗能降低标绿，耗能增加标红/);
  assert.match(hangar,/主格仓内的装备.*「自身」.*「含邻接」.*相邻设备和挂件/);
  assert.match(hangar,/全舰火控增伤在邻接之后单独计算/);
  for(const topic of ['catalog','trade','refit','hangar']){
    assert.doesNotMatch(renderHelpContent(topic),/词条强度|总分|分数|强度上限|可用额度|0\.05 一档|1\.00 的满变|1\.20，|满变概率/);
  }
});

test('catalog and trade help agree on equipment grades and native affix limits', () => {
  const catalog=renderHelpContent('catalog'), trade=renderHelpContent('trade');
  assert.match(catalog,/绿色 · 1～2 条原生词条/);
  assert.match(catalog,/蓝色 · 2～3 条原生词条/);
  assert.match(catalog,/紫色 · 2～4 条原生词条/);
  assert.match(catalog,/橙色 · 3～4 条原生词条/);
  assert.match(catalog,/候选词条和常规最大加成.*重铸后品质不变/);
  assert.match(catalog,/至少 5 种候选词条.*单件最多获得 4 条.*互不重复/);
  assert.match(renderHelpContent('hangar'),/共边.*斜角相接无效.*相同的邻接词条.*最高.*不同邻接词条可以同时生效/);
  assert.match(trade,/冒险者还可能携带紫色和橙色装备/);
  assert.doesNotMatch(catalog+trade,/黄|每 0\.5 强度/);
});

test('refit help explains the conditional warning, single promotion, final lock and appraisal', () => {
  const refit=renderHelpContent('refit');
  assert.match(refit,/词条重铸.*绿色 50、蓝色 150、紫色 450、橙色 1000 信用点.*下降，品质不变.*没有保底/);
  assert.match(refit,/只有所选词条受当前品质限制、无法重铸到满变时，界面才会提示/);
  assert.match(refit,/提升品质.*每件最多提升一档.*数值不变.*不能升品/);
  assert.match(refit,/升至蓝色需 2 主材，无需晶核.*升至紫色需 4 主材和 1 枚稳态晶核.*升至橙色需 6 主材和 1 枚奇点晶核/);
  assert.match(refit,/超限改装.*满变词条的加成再提高 20%.*1500 信用点、8 主材和 4 辅材.*不能再重铸、升品或超限/);
  assert.match(refit,/按装备当前品质消耗晶核.*蓝色需 4 枚稳态晶核，紫色需 4 枚奇点晶核，橙色需 4 枚奇点晶核/);
  assert.doesNotMatch(refit,/每个方向|循环加速|不参与强化/);
  assert.match(renderHelpContent('trade'),/型号和初始词条，改造后不变/);
  assert.match(renderHelpContent('defense'),/常规穿甲.*55%.*穿甲词条超限.*6 个百分点.*2 个百分点/);
});

test('hangar and battle help explain new modifier interactions and the limits of DPS estimates', () => {
  for (const key of ['hangar','battle']) {
    const html = renderHelpContent(key);
    assert.match(html, /蓄能器.*预热.*单发伤害.*射击间隔变长.*每轮耗能增加/);
    assert.match(html, /同舰导弹分批发射.*0\.1 秒.*同一发射器每批最多发射 2 枚/);
    assert.match(html, /集束导弹.*母弹.*六枚实弹.*装甲削弱/);
    assert.match(html, /摆动炮架.*往复扫射/);
    assert.match(html, /伺服炮架.*30°.*瞄准/);
    assert.match(html, /联动火控器.*两门.*自动炮.*冷却缩短/);
    assert.match(html, /自主作战控制器.*离舰索敌.*60%/);
    assert.doesNotMatch(html, /undefined|NaN/);
  }
  const estimates = renderHelpContent('defense');
  assert.match(renderHelpContent('battle'),/手动模式下仍需你开火.*集中出击.*恢复原先的飞行方式/);
  assert.match(renderHelpContent('battle'),/每轮只扣一次电.*联动.*整轮/);
  assert.match(estimates, /集束导弹破片计入实弹/);
  assert.match(estimates, /联动火控器.*不计入预期 DPS/);
});
