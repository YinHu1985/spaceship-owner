import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, computeStats } from '../src/domain.js';
import { getCommercialNpcs } from '../src/npcs.js';
import { renderShell } from '../src/ui/views/shell.js';
import { renderHangar, renderItemDetail, renderInitialPreview } from '../src/ui/views/hangar.js';
import { renderVoyageLog } from '../src/ui/views/voyage-log.js';
import { renderMapPage, renderSectorPage } from '../src/ui/views/map.js';
import { renderCommercialPage, renderTradePage, renderRefitPage, renderUpgradePage } from '../src/ui/views/commerce.js';
import { renderBattlePage, renderFlightOptions } from '../src/ui/views/battle.js';
import { renderCatalogPage, renderCatalogRows, catalogEntries } from '../src/ui/views/catalog.js';
import { DEFAULT_MAP_PREFERENCES } from '../src/ui/map-display.js';

function fixture() {
  const state=createGame(42),stats=computeStats(state);
  const ui={page:'hangar',selected:null,rotation:0,node:state.map.currentId,mapView:'local',sector:1,
    npcId:getCommercialNpcs(state)[0].id,refitSelected:null,buy:[],sell:[],autoPreferred:true,battleSpeed:1,
    catalogTab:'equipment',catalogCategory:'all',catalogRarity:'all',catalogQuery:'',enemyRank:0};
  return {state,ui,stats,mapPreferences:{local:{...DEFAULT_MAP_PREFERENCES},sectors:{...DEFAULT_MAP_PREFERENCES}},travelState:{active:false}};
}
function freeze(value) {
  if(!value||typeof value!=='object'||Object.isFrozen(value))return value;
  Object.freeze(value);for(const child of Object.values(value))freeze(child);return value;
}
function withoutBrowser(run) {
  const names=['window','document','localStorage','requestAnimationFrame'];
  const saved=new Map(names.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
  for(const name of names)Object.defineProperty(globalThis,name,{configurable:true,get(){throw new Error(`View accessed browser service: ${name}`);}});
  try{return run();}finally{for(const [name,descriptor] of saved){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}}
}

test('all game pages render from frozen data without any browser services',()=>withoutBrowser(()=>{
  const input=freeze(fixture());
  for(const [render,marker] of [
    [renderHangar,'id="ship-grid"'],[renderMapPage,'id="galaxy"'],[renderSectorPage,'sector-overview-layout'],
    [renderCommercialPage,'aria-label="星港全图"'],[renderTradePage,'id="shop-trade-grid"'],
    [renderRefitPage,'refit-layout'],[renderUpgradePage,'data-action="repair"'],
    [renderBattlePage,'id="combat-canvas"'],[renderCatalogPage,'id="catalog-rows"'],
  ])assert.ok(render(input).includes(marker),`${render.name}: preserves page interaction markup`);
  const shell=renderShell({...input,content:'<p data-test="content">VIEW</p>'});
  assert.ok(shell.includes('<p data-test="content">VIEW</p>'));
  assert.ok(shell.includes('data-action="nav"'));
}));

test('hangar keeps full and automatic DPS, resource totals and supply warnings beside a selection',()=>{
  const input=fixture(),beam=input.state.items.find(i=>i.type==='beam');
  const overview=()=>renderHangar({...input,stats:computeStats(input.state)}).split('class="panel equipment-panel"')[0];
  const start=overview();
  assert.match(start,/总预期 DPS.*<strong>137\.19<\/strong>/);
  assert.match(start,/仅自动 DPS<\/span><b>137\.19/);
  for(const [label,value] of [['光束','93.31'],['实弹','43.88'],['导弹','0'],['总储能','100'],['总护盾','84'],['总预期耗能','6.7'],['总供能','4']]){
    assert.ok(start.includes(label+'</dt><dd>'+value));
  }
  assert.match(start,/满电约 37 秒.*供能不足.*DPS/);
  input.ui.selected=beam.id;
  assert.equal(overview(),start);
  const preview=renderInitialPreview({...input,item:beam});
  assert.match(preview,/总预期 DPS<\/span><i>137\.19<\/i><b class="decrease">43\.88/);
  assert.match(preview,/总耗能 \/ 秒<\/span><i>6\.7<\/i><b class="increase">2\.5/);
  beam.mode='manual';
  assert.match(overview(),/仅自动 DPS<\/span><b>43\.88/);
  assert.match(overview(),/总预期耗能<\/dt><dd>6\.7/);
  beam.mode='off';
  assert.doesNotMatch(overview(),/供能不足/);
  assert.match(overview(),/供能结余<\/dt><dd>\+1\.5/);
  input.state.items.find(i=>i.type==='battery').mode='off';
  assert.match(overview(),/储能容量不足.*无法开火/);
  assert.doesNotMatch(overview(),/满电约|持续供电/);
});

test('selected equipment views keep placement and live customized values read-only',()=>{
  const input=fixture(),item=input.state.items.find(item=>item.type==='beam');
  item.enhancements={power:2};input.ui.selected=item.id;
  input.state.ship.name='<img src=x onerror=alert(1)>';
  freeze(input);
  const html=renderHangar(input),detail=renderItemDetail({...input,item}),preview=renderInitialPreview({...input,item});
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(!html.includes('<img src=x onerror=alert(1)>'));
  assert.ok(detail.includes('红激光炮 · 改造 2'));
  assert.ok(detail.includes(`data-module-id="${item.id}"`));
  assert.ok(preview.includes('卸载效果预览'));
  assert.equal(item.enhancements.power,2);
});

test('stale refit and NPC selection render safely without silently rewriting UI state',()=>{
  const input=fixture();input.ui.refitSelected='missing-item';input.ui.npcId='missing-npc';freeze(input);
  assert.ok(renderRefitPage(input).includes('改造'));
  assert.ok(renderTradePage(input).includes('LOCAL / DOCKING'));
  assert.equal(input.ui.refitSelected,'missing-item');assert.equal(input.ui.npcId,'missing-npc');
});

test('catalog filters and flight preferences are explicit view inputs',()=>{
  const input=fixture();input.ui.catalogQuery='光学基片';input.ui.catalogCategory='material';input.ui.catalogRarity='green';freeze(input);
  assert.deepEqual(catalogEntries(input.ui).map(([id])=>id),['refit_optics']);
  assert.ok(renderCatalogRows(input).includes('光学基片'));
  assert.ok(!renderCatalogRows(input).includes('红激光炮'));
  assert.ok(!renderFlightOptions(input).includes('test-pilot-badge'));
  assert.ok(renderFlightOptions({...input,testAutopilot:true}).includes('test-pilot-badge'));
});

test('effect search includes the firing and energy values shown on the equipment row', () => {
  const {ui} = fixture();
  ui.catalogCategory = 'weapon';
  ui.catalogRarity = 'white';
  ui.catalogQuery = '1.05 电能 / 发';
  assert.deepEqual(catalogEntries(ui).map(([id]) => id), ['beam']);
});

test('shipyard buttons show which work is unaffordable and become available when costs are met', () => {
  const input = fixture();
  input.state.hull -= 10;
  input.state.credits = 12;
  input.state.scrap = 0;
  const button = (html, selector) => html.match(new RegExp('<button[^>]*' + selector + '[^>]*>[\\s\\S]*?</button>'))?.[0];
  const repair = 'data-action="repair"', hull = 'data-key="hull"';
  const broke = renderUpgradePage(input);
  assert.match(button(broke,repair), /disabled/);
  assert.match(button(broke,repair), /信用点不足/);
  assert.match(button(broke,hull), /资源不足/);
  input.state.credits = 420;
  input.state.scrap = 20;
  const funded = renderUpgradePage(input);
  assert.doesNotMatch(button(funded,repair), /disabled/);
  assert.doesNotMatch(button(funded,hull), /disabled/);
  input.state.fleet.parts.spinal=0;
  const missingParts=renderUpgradePage(input);
  assert.match(button(missingParts,hull),/disabled/);
  assert.doesNotMatch(button(missingParts,'data-key="grid"'),/disabled/);
  assert.doesNotMatch(button(missingParts,'data-key="cargo"'),/disabled/);
  assert.match(missingParts,/主炮舰回收零件<\/small> 0 \/ 1/);
});

test('single-sector preview exposes one-hop plans and suppresses even stale travel controls',()=>{
  const state=createGame(42,{mode:'single'});
  const {currentId,edges}=state.map;
  const node=edges.find(edge=>edge.includes(currentId)).find(id=>id!==currentId);
  const ui={page:'map',node,mapView:'local',mapMenu:'expanded',serviceOrigin:{page:'commercial'}};
  const {mapPreferences}=fixture();
  const travelState={active:true,hopping:true,fromId:currentId,toId:node,routeIds:[currentId,node]};
  const html=renderMapPage(freeze({state,ui,mapPreferences,travelState}));
  assert.match(html,/只读[^]*单星区远征[^]*返回星港/);
  assert.match(html,/data-action="route-detail"[^]*航线 · 1 跳/);
  assert.doesNotMatch(html,/data-action="(?:travel|cancel-travel|sector|map-view)"|is-traveling/);
});

test('map radio uses local contacts only, hides empty and moving rosters, and ignores remote previews',()=>{
  const input=fixture(),{state,ui}=input;
  ui.page='map';
  const port=state.map.currentId;
  const [owner]=getCommercialNpcs(state);
  for(const n of state.map.nodes.filter(n=>!['station','gate'].includes(n.type))){
    state.map.currentId=n.id;
    ui.node=port;
    const people=getCommercialNpcs(state),html=renderMapPage(input);
    assert.equal(html.includes('chart-contacts'),people.length>0);
    assert.ok(!html.includes('进入星港'));
    assert.ok(!html.includes(`data-npc="${owner.id}"`));
    for(const npc of people) assert.ok(html.includes(`data-npc="${npc.id}"`));
    const traveling=renderMapPage({...input,travelState:{active:true,routeIds:[n.id,port],toId:port}});
    assert.ok(!traveling.includes('chart-contacts'));
  }
});

test('historical log messages omit dormant travel notices without modifying the saved log',()=>{
  const input=fixture();
  input.state.log=[
    {message:'抵达旧港。应急帆航耗费了额外一天。港口已补满燃料，可以交易和整备。'},
    {message:'解析远古信号，获得 9 合金与 3 格燃料。'},
    {message:'舰体修复至 55%，燃料已补满。'},
  ];
  const map=renderMapPage(freeze(input));
  assert.ok(map.includes('data-action="voyage-log"'));
  assert.ok(!map.includes('抵达旧港'));
  const html=renderVoyageLog(input.state);
  assert.ok(!/燃料|帆航/.test(html));
  assert.ok(html.includes('抵达旧港。港口开放，可以交易和整备。'));
  assert.ok(html.includes('获得 9 合金。'));
  assert.ok(html.includes('舰体修复至 55%。'));
});
