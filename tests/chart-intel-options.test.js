import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/voyage.js';
import { getSectorInfo } from '../src/campaign.js';
import { activateInvasion } from '../src/campaign-operations.js';
import { configureTroops } from '../src/troops.js';
import { createInstance } from '../src/instances.js';
import { findRoute } from '../src/routes.js';
import { getStationProfile } from '../src/location-profiles.js';
import { getVisibleSectorForecast, renderSectorMap } from '../src/sector-map.js';
import { renderNodeMenu, renderNodeIntel, renderSectorMenu } from '../src/ui/views/map-menu.js';
import { renderChartRoute, renderTravelStatus } from '../src/ui/views/navigation-status.js';
import { renderMapPage } from '../src/ui/views/map.js';
import { renderCommercialPage } from '../src/ui/views/port.js';
import { renderStarMap } from '../src/ui/views/star-chart.js';
import { renderMarketReport } from '../src/ui/views/market-report.js';

for (const ruleset of ['invasion','open']) {
  test(ruleset+' location cards, itineraries and markets distinguish chart data from live reports',()=>{
    for (const fullExploration of [false,true]) for (const fogOfWar of [false,true]) {
      const state=createGame(42,{ruleset,fullExploration,fogOfWar});
      const port=state.map.nodes.find(n=>n.type==='station' && findRoute(state.map,n.id).length>2);
      const ui={page:'map',mapView:'local',mapMenu:'expanded',node:port.id};
      const industry=getStationProfile(port).name;
      port.closedServices=['trade'];
      assert.ok(configureTroops(port,[{id:'pirate',name:'极夜猎舰',factionId:'pirates',respawn:4}],state));
      assert.ok(createInstance(state,{name:'极地虫洞',entry:{mapId:state.map.mapId,nodeId:port.id}}).ok);
      const before=structuredClone(state);
      for (const view of [renderNodeMenu(state,ui,port),renderNodeIntel({state,ui})]) {
        assert.equal(view.includes('特产供应'),fullExploration);
        assert.equal(view.includes('极地虫洞'),fullExploration);
        assert.equal(view.includes('极夜猎舰'),!fogOfWar);
        assert.equal(view.includes('暂停服务'),fullExploration&&!fogOfWar);
        assert.equal(view.includes('视野外 · 敌情未知'),fogOfWar);
      }
      const hop=renderChartRoute(state,findRoute(state.map,port.id)).split('<li ').at(-1);
      assert.equal(hop.includes(industry),fullExploration);
      assert.equal(hop.includes('级拦截'),!fogOfWar);
      const travel=renderTravelStatus({state,travel:{destinationId:port.id,total:3,completed:0}});
      assert.equal(travel.includes('星港 · 未探明'),!fullExploration);
      const market=renderMarketReport(state,{});
      assert.equal(market.includes(port.name),fullExploration);
      assert.equal(market.includes('暂停贸易'),fullExploration&&!fogOfWar);
      assert.equal(market.includes('到访后可查看'),!fullExploration);
      assert.deepEqual(state,before);
    }
  });

  test(ruleset+' remote invasion reports depend on fog while the first gate remains public',()=>{
    for (const fogOfWar of [true,false]) {
      const state=createGame(42,{ruleset,fogOfWar,fullExploration:fogOfWar,pressure:{preset:'standard'}});
      if (ruleset==='open') assert.ok(activateInvasion(state).ok);
      state.day=100001;
      const gate=state.map.nodes.find(n=>n.targetSector===2);
      gate.closedServices=['gate'];
      const before=structuredClone(state);
      const menu=renderSectorMenu(state,{mapMenu:'expanded'},getSectorInfo(2,state));
      assert.ok(menu.includes(gate.name+' → 第 2 星区'));
      assert.ok(menu.includes(ruleset==='open'?'定位航线星门':'定位内圈星门'));
      assert.doesNotMatch(menu,/星门已关闭|定位返程星门/);
      const chart=renderSectorMap(state);
      const region=chart.split('data-sector-select="2"')[1].split('</button>')[0];
      assert.equal(region.includes('sector-occupation'),!fogOfWar);
      assert.equal(getVisibleSectorForecast(state,2).status,fogOfWar?'safe':'occupied');
      assert.equal(menu.includes('全区沦陷'),!fogOfWar);
      assert.equal(menu.includes('敌情未知'),fogOfWar);
      assert.doesNotMatch(chart,/sector-map-legend|sector-route-key/);
      assert.deepEqual(state,before);
    }
  });
}

test('gates retain a public destination and use the same difficulty rule as the overview',()=>{
  for(const ruleset of ['invasion','open']) {
    const state=createGame(24,{ruleset,fullExploration:false,fogOfWar:true});
    const gate=state.map.nodes.find(n=>n.targetSector===2);
    const label=gate.name+'</strong><small>星门 · 通往第 2 星区</small>';
    assert.ok(renderStarMap(state).includes(label));
    state.map.currentId=gate.id;
    gate.visited=true;
    assert.ok(renderStarMap(state).includes(label));
    const ui={page:'map',mapView:'sectors',mapMenu:'expanded',sector:2,node:gate.id};
    const overview=renderMapPage({state,ui,mapPreferences:{local:{},sectors:{}}});
    const graded=ruleset==='invasion';
    assert.equal(overview.includes('class="sector-map-difficulty"'),graded);
    assert.equal(overview.includes('data-map-option="difficulty"'),graded);
    const summary=graded?'难度 2':'30 个地点';
    assert.ok(overview.includes(' · '+summary));
    const terminal=renderCommercialPage({state,ui:{page:'commercial',facility:'gate'}});
    assert.ok(terminal.includes('星区 02 · '+summary));
    assert.equal(renderNodeIntel({state,ui}).includes('目标敌舰强度'),graded);
  }
});

test('open charts show the actual interception level without a uniform regional level',()=>{
  const state=createGame(28,{ruleset:'open',fullExploration:true,fogOfWar:false});
  const target=state.map.nodes.find(n=>n.type==='combat');
  assert.ok(configureTroops(target,[{id:'strong',factionId:'pirates',difficultyRule:{enemy:{base:7}}}],state));
  const chart=renderStarMap(state,target.id,{difficulty:true});
  const button=node=>chart.split('data-node="'+node.id+'"')[1].split('</button>')[0];
  assert.match(button(target),/class="starmap-level"[^>]*>7</);
  assert.doesNotMatch(button(state.map.nodes[0]),/starmap-level|难度 1|难度 null/);
  const ui={page:'map',mapView:'local',mapMenu:'expanded',node:target.id};
  assert.doesNotMatch(renderNodeMenu(state,ui,target),/难度 1/);
  assert.doesNotMatch(renderNodeIntel({state,ui}),/区域难度/);
});
