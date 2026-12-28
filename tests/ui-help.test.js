import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG } from '../src/catalog.js';
import { HULL_TYPES } from '../src/hull-types.js';
import { renderHelpContent } from '../src/ui-help.js';

test('hull help lists each ship ability and links back from the relevant screens', () => {
  const html = renderHelpContent('hulls');
  for (const hull of Object.values(HULL_TYPES)) {
    const timing = hull.cooldown ? `冷却 ${hull.cooldown} 秒` : '自由切换';
    assert.ok(html.includes(`${hull.name} · ${hull.abilityName} · ${timing}`));
    assert.ok(html.includes(hull.description));
  }
  for (const key of ['help','campaign','hangar','upgrade','battle','arena']) {
    assert.match(renderHelpContent(key), /data-topic="hulls"/);
  }
  assert.match(renderHelpContent('battle'), /空格键.*舰型能力按钮.*截击舰.*低速/);
  assert.match(renderHelpContent('battle'), /自动驾驶会根据敌情使用当前舰型的能力/);
  assert.match(renderHelpContent('arena'), /双方.*舰型能力.*突击舰可以越过中线/);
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
  assert.match(trade,/悬停.*键盘聚焦.*点选.*所选舰船/);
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

test('catalog count excludes retired equipment and cargo', () => {
  const gear = Object.values(CATALOG).filter(item => !item.legacy && !item.cargoOnly);
  assert.ok(renderHelpContent('catalog').includes(`当前共有 ${gear.length} 种装备`));
});

test('hangar and battle help explain new modifier interactions and the limits of DPS estimates', () => {
  for (const key of ['hangar','battle']) {
    const html = renderHelpContent(key);
    assert.match(html, /蓄能器.*普通光束炮.*可搭配波纹/);
    assert.match(html, /同舰导弹分批发射.*0\.1 秒.*同一发射器每批最多发射 2 枚/);
    assert.match(html, /集束弹头优先于齐射和侧射.*装甲减伤/);
    assert.match(html, /摆动炮架.*波纹优先于摆动/);
    assert.match(html, /联动火控器.*两门.*自动武器.*冷却缩短/);
    assert.match(html, /自主作战控制器.*自主寻敌.*80% \/ 60% \/ 40%/);
    assert.doesNotMatch(html, /undefined|NaN/);
  }
  const estimates = renderHelpContent('defense');
  assert.match(renderHelpContent('battle'),/手动模式下仍需你开火.*集中出击.*恢复原先的飞行方式/);
  assert.match(renderHelpContent('battle'),/每轮只扣一次电.*联动.*整轮/);
  assert.match(estimates, /集束弹头的破片计入实弹/);
  assert.match(estimates, /联动火控器.*不计入预期 DPS/);
});
