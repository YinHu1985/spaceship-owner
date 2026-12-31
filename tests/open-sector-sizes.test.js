import test from 'node:test';
import assert from 'node:assert/strict';
import { CHART_SHAPES, OPEN_CHART_SIZES, getSectorSize, normalizeCampaignConfig } from '../src/campaign.js';
import { activateInvasion, advanceWorldTime } from '../src/campaign-operations.js';
import { getSectorOccupationForecast, previewChart } from '../src/campaign-pressure.js';
import { campaignSummary } from '../src/main-menu.js';
import { chartDistances, findRoute } from '../src/routes.js';
import { renderStarMap } from '../src/ui/views/star-chart.js';
import { validateState } from '../src/save-state.js';
import { getVisibleSectorForecast, renderSectorMap, renderSectorRegion } from '../src/sector-map.js';
import { createGame, newSector } from '../src/voyage.js';
import { expectedSectorNodeCount, generateWorld, SPECIALTY_GOODS } from '../src/world.js';
import { getSectorLinks } from '../src/world-links.js';

function travel(state,to) {
  const from=state.sector;
  state.map.currentId=state.map.nodes.find(n=>n.targetSector===to).id;
  assert.ok(newSector(state).ok);
  assert.equal(state.sector,to);
  assert.ok(state.map.nodes.some(n=>n.id===state.map.currentId && n.targetSector===from));
}

function reload(state) {
  const saved=JSON.parse(JSON.stringify(state));
  assert.ok(validateState(saved));
  assert.equal(saved.map,saved.sectorMaps[saved.sector]);
  return saved;
}

test('the 200-system limit applies only to open-world main charts',()=>{
  assert.deepEqual(OPEN_CHART_SIZES,[50,80,120,150,200]);
  for(const sectorSize of [121,201,300,'200'])assert.equal(normalizeCampaignConfig({ruleset:'open',sectorSize}),null);
  for(const sectorSize of [120,150,200]) {
    assert.equal(normalizeCampaignConfig({sectorSize}),null);
    if(sectorSize>120)assert.equal(normalizeCampaignConfig({mode:'single',sectorSize}),null);
    const scripted=normalizeCampaignConfig({ruleset:'open',sectorSize,pressure:{preset:'standard'}});
    assert.ok(Number.isInteger(scripted.pressure.restSteps));
    assert.deepEqual(normalizeCampaignConfig(scripted),scripted);
  }
});

test('all six layouts support navigation and star selection on the largest open chart',()=>{
  for(const chartShape of Object.keys(CHART_SHAPES)) {
    const state=createGame(42,{ruleset:'open',sectorSize:200,chartShape});
    const {map}=state;
    assert.equal(map.chartShape,chartShape);
    assert.equal(map.nodes.length,200);
    assert.equal(chartDistances(map,'n0').size,200);
    assert.deepEqual(map.nodes.filter(n=>n.type==='gate').map(n=>n.targetSector).sort(),[2,4]);
    const html=renderStarMap(state,'n199');
    assert.equal(html.match(/data-node="/g).length,200);
    assert.match(html,/data-node="n199"[^>]*aria-pressed="true"/);
    assert.doesNotMatch(html,/NaN|Infinity/);
    travel(state,2);
    assert.equal(state.map.chartShape,'disk');
    assert.equal(state.map.nodes.length,30);
    travel(state,1);
    assert.deepEqual(reload(state).map.edges,map.edges);
  }
});

test('all main chart sizes survive a reverse circuit, previews and saves without exposing station or gate names',()=>{
  for(const size of OPEN_CHART_SIZES) {
    let state=createGame(120,{ruleset:'open',sectorSize:size});
    assert.equal(state.map.nodes[0].name,'星环中继站');
    const names=new Set();
    const before=structuredClone(state);
    const html=renderSectorMap(state);
    assert.equal(html.match(/primary-sector/g).length,1);
    assert.equal(html.match(/小星区，30 个地点/g).length,3);
    assert.match(html,new RegExp('主星区，'+size+' 个地点'));
    assert.equal(html.match(/class="sector-map-link\b/g).length,4);
    const previews=[1,2,3,4].map(id=>previewChart(state,id).nodes.map(n=>n.name));
    assert.deepEqual(state,before);
    for(const sector of [1,4,3,2]) {
      if(sector!==1)travel(state,sector);
      state=reload(state);
      const width=sector===1?size:30;
      assert.equal(getSectorSize(sector,state),width);
      assert.equal(expectedSectorNodeCount(sector,state),width);
      assert.equal(state.map.nodes.length,width);
      assert.deepEqual(state.map.nodes.map(n=>n.name),previews[sector-1]);
      for(const node of state.map.nodes){
        if(sector!==1||node.id!=='n0')assert.match(node.name,/^[\p{Script=Han}]{2,3}座[A-Z]{1,2}$/u);
        assert.ok(!names.has(node.name));
        names.add(node.name);
      }
    }
    travel(state,1);
    assert.equal(names.size,size+90);
    assert.equal(reload(state).map.nodes.length,size);
    const corrupt=structuredClone(state);
    delete corrupt.campaign.config.smallSectorSize;
    assert.equal(validateState(corrupt),false);
  }
});

test('old uniform rings preserve existing names, the count and the size of every unvisited sector',()=>{
  for(const sectorSize of [50,80]){
    let state=createGame(8,{ruleset:'open',sectorCount:3,sectorSize});
    assert.equal(state.campaign.config.smallSectorSize,undefined);
    const gate=state.map.nodes.find(n=>n.targetSector===3);
    gate.name='通往第 3 星区的星门';
    state=reload(state);
    assert.equal(state.map.nodes.find(n=>n.id===gate.id).name,gate.name);
    assert.match(campaignSummary(state),new RegExp('3 个星区 · 每区 '+sectorSize+' 个地点'));
    assert.doesNotMatch(renderSectorMap(state),/primary-sector|小星区/);
    for(const sector of [3,2,1]){
      travel(state,sector);
      assert.equal(reload(state).map.nodes.length,sectorSize);
    }
  }
  assert.equal(generateWorld(1,1,{sectorSize:30}).nodes.find(n=>n.type==='gate').targetSector,2);
});

test('a custom secondary size is stored explicitly and impossible configurations are rejected',()=>{
  const custom=normalizeCampaignConfig({ruleset:'open',sectorCount:5,sectorSize:80,smallSectorSize:50});
  assert.deepEqual(normalizeCampaignConfig(custom),custom);
  assert.equal(generateWorld(9,5,custom).nodes.length,50);
  for(const invalid of [
    {smallSectorSize:30},{ruleset:'open',mode:'single',smallSectorSize:30},
    ...[0,15,31,'30',null,80].map(smallSectorSize=>({ruleset:'open',smallSectorSize})),
  ])assert.equal(normalizeCampaignConfig(invalid),null);
});

test('every small chart has both gate links, a nearby supplier, top-tier stock and a bypass for each transit bottleneck',()=>{
  const config=normalizeCampaignConfig({ruleset:'open'});
  for(let seed=1;seed<=10;seed++)for(const sector of [2,3,4]) {
    const map=generateWorld(seed,sector,config);
    const stations=map.nodes.filter(n=>n.type==='station');
    assert.deepEqual(stations.map(n=>n.marketLevel).sort((a,b)=>a-b),[1,2,4,10]);
    assert.deepEqual(new Set(stations.flatMap(n=>n.specialties)),new Set(SPECIALTY_GOODS));
    const nearby=stations.find(n=>n.marketLevel===2);
    assert.equal(findRoute(map,nearby.id).length,2);
    const gates=map.nodes.filter(n=>n.type==='gate');
    assert.deepEqual(gates.map(n=>n.targetSector).sort(),getSectorLinks(config,sector).sort());
    const anchors=['n0',...gates.map(n=>n.id)];
    for(const [i,start] of anchors.entries())for(const end of anchors.slice(i+1)) {
      const path=findRoute(map,end,start);
      for(const blocked of path.slice(1,-1)){
        const bypass={nodes:map.nodes.filter(n=>n.id!==blocked),edges:map.edges};
        assert.ok(findRoute(bypass,end,start));
      }
    }
  }
});

test('the overview and region art show only scanned invasion warnings, even on previously visited charts',()=>{
  const state=createGame(21,{ruleset:'open',pressure:{preset:'custom',graceSteps:3}});
  assert.ok(activateInvasion(state).ok);
  advanceWorldTime(state,2);
  assert.equal(getVisibleSectorForecast(state,1).remainingSteps,1);
  assert.match(renderSectorMap(state),/下周有地点失守/);
  travel(state,4);
  assert.equal(getSectorOccupationForecast(state,1).status,'partial');
  assert.equal(getSectorOccupationForecast(state,1).remainingSteps,1);
  assert.deepEqual(getVisibleSectorForecast(state,1),{status:'safe',remainingSteps:null});
  assert.doesNotMatch(renderSectorMap(state),/沦陷|下周.*失守|sector-occupation/);
  assert.doesNotMatch(renderSectorRegion(state,1),/sector-occupation/);
  assert.equal(state.sectorMaps[2],undefined);
  assert.equal(state.sectorMaps[3],undefined);
});
