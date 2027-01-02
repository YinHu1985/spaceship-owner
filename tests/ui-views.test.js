import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, computeStats } from '../src/domain.js';
import { getCommercialNpcs } from '../src/npcs.js';
import { renderShell } from '../src/ui/views/shell.js';
import { renderHangar, renderItemDetail, renderInitialPreview } from '../src/ui/views/hangar.js';
import { powerBudget, renderStatsPanel } from '../src/ui/views/ship-overview.js';
import { renderVoyageLog } from '../src/ui/views/voyage-log.js';
import { renderMapPage, renderSectorPage } from '../src/ui/views/map.js';
import { renderNodeIntel, renderNodeMenu } from '../src/ui/views/map-menu.js';
import { findRoute } from '../src/navigation.js';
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

test('the top bar shows current personal reputation points across scenes',()=>{
  const {state,ui}=fixture();
  for(const [page,points] of [['map',0],['hangar',37],['commercial',100]]) {
    state.campaign.reputation=points;
    const shell=renderShell({state,ui:{...ui,page},content:''});
    const header=shell.split('</header>')[0];
    assert.ok(header.includes(`<span>个人声望</span><strong>${points}</strong>`));
  }
});

test('compact counters keep the full balance accessible alongside reputation',()=>{
  const {state,ui}=fixture();
  state.credits=234567890;
  state.campaign.reputation=100;
  const header=renderShell({state,ui,content:''}).split('</header>')[0];
  assert.match(header,/data-hint="信用点 234,567,890"/);
  assert.match(header,/<strong>234,567,890<\/strong><strong class="compact-amount" aria-label="信用点 234,567,890">2\.3亿<\/strong>/);
  assert.match(header,/<span>个人声望<\/span><strong>100<\/strong>/);
});

test('hangar keeps full and automatic DPS, resource totals and supply warnings beside a selection',()=>{
  const input=fixture(),beam=input.state.items.find(i=>i.type==='beam');
  const overview=()=>renderHangar({...input,stats:computeStats(input.state)}).split('class="item-inspector"')[0];
  const start=overview();
  assert.match(start,/总预期 DPS.*<strong>104\.65<\/strong>/);
  assert.match(start,/仅自动 DPS<\/span><b>104\.65/);
  for(const [label,value] of [['光束','62.4'],['实弹','42.25'],['导弹','0'],['总储能','100'],['总护盾','84'],['总预期耗能','5.75'],['总供能','5']]){
    assert.ok(start.includes(label+'</dt><dd>'+value));
  }
  assert.match(start,/武器 <b>5\.25.*满速推进 <b>0\.36.*维盾 <b>0\.14/);
  assert.match(start,/按需另计.*回盾 <b>0\.12<\/b>\/点/);
  assert.match(start,/满载续航.*满电约 133 秒/);
  assert.doesNotMatch(start,/ship-power-warning|自动模式总耗能|近防开火 <b>/);
  input.ui.selected=beam.id;
  assert.equal(overview(),start);
  const preview=renderInitialPreview({...input,item:beam});
  assert.match(preview,/总预期 DPS<\/span><i>104\.65<\/i><b class="decrease">42\.25/);
  assert.match(preview,/总耗能 \/ 秒<\/span><i>5\.75<\/i><b class="increase">3</);
  beam.mode='manual';
  assert.match(overview(),/仅自动 DPS<\/span><b>42\.25/);
  assert.match(overview(),/总预期耗能<\/dt><dd>5\.75/);
  assert.match(overview(),/自动模式总耗能 <b>3 \/ 秒/);
  assert.match(overview(),/自动火力收支 <b>\+2 \/ 秒 · 持续供电/);
  const shield=input.state.items.find(i=>i.type==='shield');
  shield.affixes={shieldSaving:.05};
  assert.match(overview(),/总预期耗能<\/dt><dd>5\.7479/);
  assert.match(overview(),/自动模式总耗能 <b>2\.9979 \/ 秒/);
  assert.match(overview(),/自动火力收支 <b>\+2\.0021 \/ 秒 · 持续供电/);
  delete shield.affixes;
  beam.mode='off';
  assert.doesNotMatch(overview(),/ship-power-warning|自动模式总耗能/);
  assert.match(overview(),/供能结余<\/dt><dd>\+2/);
  input.state.items.find(i=>i.type==='battery').mode='off';
  assert.match(overview(),/储能容量不足.*无法开火/);
  assert.doesNotMatch(overview(),/满电约|持续供电/);
});

test('conditional defense costs stay out of the constant budget, but their storage limits still matter',()=>{
  const {state}=fixture();
  state.items.push({type:'pointdefense',id:'pd',x:6,y:2,rotation:0});
  const stats=computeStats(state);
  assert.equal(powerBudget(stats).balance,-.75);
  assert.equal(powerBudget(stats,true).balance,-.75);
  const panel=renderStatsPanel({state,stats});
  assert.match(panel,/按需另计.*回盾 <b>0\.12<\/b>\/点.*近防开火 <b>0\.22<\/b>\/发/);
  assert.match(panel,/拦截威力<\/dt><dd>52 \/ 秒/);
  assert.match(panel,/近防明细 · 1 门.*弹幕近防炮.*威力 13 × 4 发\/秒.*半径 175 · 0\.22 电\/发/);
  assert.doesNotMatch(panel,/ship-power-warning/);
  state.items.find(i=>i.type==='battery').mode='off';
  for(const item of state.items)if(['beam','cannon'].includes(item.type))item.mode='off';
  const unpowered=renderStatsPanel({state,stats:computeStats(state)});
  assert.match(unpowered,/储能容量不足.*基础速度移动.*护盾无法恢复.*无法主动拦截/);
  assert.doesNotMatch(unpowered,/部分武器无法开火|持续供电/);
  for(const item of state.items)if(['pointdefense','thruster','shield'].includes(item.type))item.mode='off';
  assert.doesNotMatch(renderStatsPanel({state,stats:computeStats(state)}),/按需另计|满速推进|维盾|ship-power-warning/);
});

test('ship readout separates uninterrupted field recharge from arena delay and recovery speed',()=>{
  const {state,stats}=fixture();
  const panel=renderStatsPanel({state,stats:{...stats,shield:80,shieldRegen:2,shieldDelayCut:1.2}});
  assert.match(panel,/野外持续回盾<\/dt><dd>7\.2 \/ 秒/);
  assert.match(panel,/竞技场回盾<\/dt><dd>受击 2\.4 秒后 · 2 \/ 秒/);
});

test('a cheap gun can still fire when storage cannot cover a more expensive gun',()=>{
  const {state}=fixture();
  state.items=[{type:'pointdefense_burst',id:'burst',x:1,y:1},{type:'pointdefense_far',id:'far',x:5,y:0}];
  const stats=computeStats(state);
  assert.equal(stats.maxInterceptCost,.48);
  assert.ok(stats.interceptEnergyCost<.2);
  assert.match(powerBudget({...stats,energy:.2}).warning,/部分近防炮无法开火/);
  const panel=renderStatsPanel({state,stats});
  assert.match(panel,/近防开火平均.*\/发/);
  assert.match(panel,/近防明细 · 2 门.*激光近防阵列.*0\.14 电\/发.*远端拦截阵列.*0\.48 电\/发/);
});

test('hull and bays share the same ship readout with no second attribute panel',()=>{
  const input=fixture();
  const bays=renderHangar(input);
  const hull=renderUpgradePage({...input,ui:{...input.ui,page:'upgrade'}});
  for(const html of [bays,hull]){
    assert.match(html,/<h1>舰船<\/h1>[^]*舰船管理[^]*整备舰船/);
    for(const item of ['class="panel ship-panel"','class="ship-overview"','总预期 DPS','基础逃离概率','单轮合计火力','总护盾','data-action="inspect-hull"']){
      assert.equal(html.split(item).length-1,1,item);
    }
    assert.doesNotMatch(html,/stats-panel|upgrade-hero|data-page="refit"/);
  }
  const summary=html=>html.split('class="ship-inspector">')[1].split(/<div class="item-inspector">|<\/aside>/)[0];
  assert.equal(summary(bays),summary(hull));
  assert.match(bays,/data-page="hangar" aria-pressed="true"[^]*id="ship-grid"/);
  assert.match(hull,/data-page="upgrade" aria-pressed="true"[^]*data-action="repair"/);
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

test('departure is a port action separate from station markers, and only port interiors offer a return to the hub',()=>{
  const input=fixture();
  input.ui.page='commercial';
  const hub=renderCommercialPage(input);
  assert.match(hub,/class="port-ops"[^]*data-action="inn"[^]*休息[^]*data-action="contracts"[^]*委托[^]*data-action="depart-port"[^]*出港[^]*class="port-diagram"/);
  assert.equal(hub.match(/class="facility-marker /g).length,4);
  assert.doesNotMatch(hub,/marker-depart|marker-board|旅店|打听消息/);
  assert.equal(hub.match(/data-action="depart-port"/g).length,1);
  assert.doesNotMatch(hub,/page-heading|返回星港|window-close/);
  for(const facility of ['shop','market','yard','arena']){
    input.ui.facility=facility;
    const scene=renderCommercialPage(input);
    assert.match(scene,/class="btn port-return" data-action="nav" data-page="commercial"[^]*返回星港/);
    assert.doesNotMatch(scene,/page-heading|depart-port|port-ops|data-action="inn"/);
  }
});

test('stale refit and NPC selection render safely without silently rewriting UI state',()=>{
  const input=fixture();input.ui.refitSelected='missing-item';input.ui.npcId='missing-npc';freeze(input);
  assert.ok(renderRefitPage(input).includes('改造'));
  assert.ok(renderTradePage(input).includes('aria-label="星港全图"'));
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

test('catalog filters and search only expose active equipment grades',()=>{
  const {ui}=fixture();
  ui.catalogCategory='weapon';
  ui.catalogQuery='红激光炮';
  const filters=[...renderCatalogPage({ui}).matchAll(/data-rarity="(\w+)"/g)].map(match=>match[1]);
  assert.deepEqual(filters,['all','white','green','blue','purple','orange','red']);
  assert.deepEqual(catalogEntries({...ui,catalogRarity:'yellow'}),[]);
  assert.deepEqual(catalogEntries({...ui,catalogQuery:'黄色'}),[]);
});

test('effect search includes the firing and energy values shown on the equipment row', () => {
  const {ui} = fixture();
  ui.catalogCategory = 'weapon';
  ui.catalogRarity = 'white';
  ui.catalogQuery = '0.55 电能 / 轮';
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
  const funded = renderUpgradePage(input);
  assert.doesNotMatch(funded,/合金/);
  assert.match(funded,/运行日志 <b>0 \/ 20<\/b>/);
  assert.match(button(funded,'data-key="ability"'),/disabled[^]*日志不足/);
  input.state.scrap=20;
  input.state.credits=0;
  assert.doesNotMatch(button(renderUpgradePage(input),'data-key="ability"'),/disabled/);
  input.state.credits=420;
  assert.doesNotMatch(button(funded,repair), /disabled/);
  assert.doesNotMatch(button(funded,hull), /disabled/);
  input.state.fleet.parts.spinal=0;
  const missingParts=renderUpgradePage(input);
  assert.match(button(missingParts,hull),/disabled/);
  assert.doesNotMatch(button(missingParts,'data-key="grid"'),/disabled/);
  assert.doesNotMatch(button(missingParts,'data-key="cargo"'),/disabled/);
  assert.match(missingParts,/主炮舰回收零件<\/small> 0 \/ 1/);
});

test('flight and read-only charts share scene actions and one separate camera control group',()=>{
  const input=fixture(),{state,ui}=input;
  ui.page='map';
  for(const docked of [true,false])for(const kind of ['local','sectors']){
    state.docked=docked;
    ui.mapView=kind;
    const html=renderMapPage(input);
    const [header,body]=html.split('<div class="map-layout ');
    assert.match(header,/class="scene-tools"[^]*data-action="context-help"/);
    assert.doesNotMatch(header,/data-action="voyage-log"/);
    assert.ok(header.includes(`data-topic="${kind==='local'?'map':'sectors'}"`));
    assert.equal(header.includes('data-action="service-return"'),docked);
    assert.doesNotMatch(header,/data-map-controls|data-action="map-(center|view)"/);
    assert.doesNotMatch(body,/data-action="voyage-log"/);
    assert.equal((body.match(/data-map-controls=/g)||[]).length,1);
    const tools=body.split('class="chart-tools"')[1];
    assert.match(tools,/data-action="map-center"[^]*data-action="map-view"[^]*data-map-action="zoom-in"[^]*地图显示设置/);
    assert.ok(tools.includes(`data-view="${kind}" aria-pressed="true"`));
    assert.ok(tools.includes(`data-map-controls="${kind}"`));
  }
});

test('single-sector preview exposes one-hop plans and suppresses even stale travel controls',()=>{
  const state=createGame(42,{mode:'single'});
  const {currentId,edges}=state.map;
  const node=edges.find(edge=>edge.includes(currentId)).find(id=>id!==currentId);
  const ui={page:'map',node,mapView:'local',mapMenu:'expanded',serviceOrigin:{page:'commercial'}};
  const {mapPreferences}=fixture();
  const travelState={active:true,hopping:true,fromId:currentId,toId:node,routeIds:[currentId,node]};
  const html=renderMapPage(freeze({state,ui,mapPreferences,travelState}));
  assert.match(html,/只读/);
  assert.match(html,/单星区远征/);
  assert.match(html,/data-action="service-return"/);
  assert.match(html,/data-chart-menu[^]*class="chart-route"[^]*航线详情[^]*1 跳 · 1 周[^]*route-itinerary[^]*当前位置[^]*第 1 跳/);
  assert.doesNotMatch(html,/data-action="(?:route-detail|travel|cancel-travel|sector|map-view)"|is-traveling/);
});

test('a read-only chart over the flight map embeds every stop, while the flight map keeps its route dialog',()=>{
  const {state}=fixture();
  state.docked=false;
  const destination=state.map.nodes.find(n=>findRoute(state.map,n.id)?.length>3);
  const route=findRoute(state.map,destination.id);
  const flight={page:'map',node:destination.id,mapMenu:'expanded',mapView:'local'};
  const chart={...flight,serviceOrigin:{page:'map'}};
  const menu=renderNodeMenu(state,chart,destination);
  const stops=menu.match(/<li class="route-step[^]*?<\/li>/g);
  assert.equal(stops.length,route.length);
  route.forEach((id,index)=>{
    assert.ok(stops[index].includes(state.map.nodes.find(n=>n.id===id).name));
    assert.ok(stops[index].includes(index?`第 ${index} 跳`:'当前位置'));
  });
  assert.match(menu,/data-action="map-info"/);
  assert.doesNotMatch(menu+renderNodeIntel({state,ui:chart}),/data-action="(?:route-detail|travel|sector)"/);
  const local=state.map.nodes.find(n=>n.id===state.map.currentId);
  assert.doesNotMatch(renderNodeMenu(state,chart,local),/route-itinerary|进入星港/);
  const liveMenu=renderNodeMenu(state,flight,destination);
  assert.match(liveMenu,/data-action="route-detail"[^]*data-action="travel"/);
  assert.doesNotMatch(liveMenu,/route-itinerary/);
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
  assert.ok(!map.includes('data-action="voyage-log"'));
  assert.ok(!map.includes('抵达旧港'));
  const html=renderVoyageLog(input.state);
  assert.ok(!/燃料|帆航/.test(html));
  assert.ok(html.includes('抵达旧港。港口开放，可以交易和整备。'));
  assert.ok(html.includes('获得 9 运行日志。'));
  assert.ok(html.includes('舰体修复至 55%。'));
});
