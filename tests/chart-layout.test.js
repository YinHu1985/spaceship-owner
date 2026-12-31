import test from 'node:test';
import assert from 'node:assert/strict';
import { CHART_SHAPES, canChooseChartShape, getChartShape, normalizeCampaignConfig } from '../src/campaign.js';
import { generateWorld } from '../src/world.js';
import { generateChartLayout } from '../src/chart-layout.js';
import { chartDistances, findRoute } from '../src/routes.js';
import { previewChart } from '../src/campaign-pressure.js';
import { createGame, newSector } from '../src/voyage.js';
import { validateState } from '../src/save-state.js';

const shapes=Object.keys(CHART_SHAPES);
const radius=n=>Math.hypot(n.x-50,n.y-50);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

test('only chart size controls shape selection, independently of gate topology',()=>{
  for(const ruleset of ['invasion','open'])for(const sectorSize of [15,30,50,80]) {
    const config={ruleset,sectorSize,sectorCount:4};
    assert.equal(canChooseChartShape(config),sectorSize>=50);
    assert.equal(getChartShape(1,config),'disk');
    if(sectorSize<50) {
      assert.equal(normalizeCampaignConfig({...config,chartShape:'spiral3'}),null);
      assert.equal(generateWorld(17,2,config).chartShape,'disk');
    } else for(const chartShape of shapes) {
      const campaign=normalizeCampaignConfig({...config,chartShape});
      assert.equal(getChartShape(3,campaign),chartShape);
      assert.deepEqual(normalizeCampaignConfig(campaign),campaign);
    }
  }
  for(const chartShape of [null,{},['disk'],'','cloud','constructor','__proto__'])
    assert.equal(normalizeCampaignConfig({mode:'single',chartShape}),null);
});

test('the open main chart can change shape without changing secondary charts or their previews',()=>{
  const standard=createGame(32,{ruleset:'open'});
  for(const chartShape of shapes) {
    const s=createGame(32,{ruleset:'open',chartShape});
    assert.equal(s.map.chartShape,chartShape);
    for(const sector of [2,3,4]) {
      assert.equal(getChartShape(sector,s),'disk');
      assert.deepEqual(previewChart(s,sector),previewChart(standard,sector));
    }
    s.map.currentId=s.map.nodes.find(n=>n.targetSector===4).id;
    assert.ok(newSector(s).ok);
    assert.equal(s.map.chartShape,'disk');
    const saved=JSON.parse(JSON.stringify(s));
    assert.ok(validateState(saved));
    assert.ok(newSector(saved).ok);
    assert.equal(saved.map.chartShape,chartShape);
    assert.deepEqual(saved.map.nodes.map(({x,y})=>[x,y]),s.sectorMaps[1].nodes.map(({x,y})=>[x,y]));
  }
  const custom={ruleset:'open',sectorSize:80,smallSectorSize:50,chartShape:'spiral3'};
  assert.equal(generateWorld(32,3,custom).chartShape,'spiral3');
});

test('all layouts have distinct silhouettes and leave the empty ring center free of shortcuts',()=>{
  const charts=shapes.map(chartShape=>generateWorld(13,1,{ruleset:'open',chartShape}));
  for (const map of charts) {
    const radii=map.nodes.map(radius);
    if(map.chartShape==='square') {
      assert.ok(radii.some(r=>r>50));
      continue;
    }
    assert.ok(Math.max(...radii)<=42.01);
    if(map.chartShape==='ring') {
      assert.ok(Math.min(...radii)>=23.99);
      assert.ok(map.nodes.some(n=>n.regionId==='inner'&&n.type==='combat'));
      for(const edge of map.edges) {
        const [a,b]=edge.map(id=>map.nodes.find(n=>n.id===id));
        for(let i=1;i<10;i++)assert.ok(radius({x:a.x+(b.x-a.x)*i/10,y:a.y+(b.y-a.y)*i/10})>20);
      }
    } else {
      assert.equal(Math.min(...radii),0);
      // Winding arms have distinct outer tips, with wide gaps between
      // them. A disk has stars distributed around the entire outer belt.
      const angles=map.nodes.filter(n=>radius(n)>35).map(n=>Math.atan2(n.y-50,n.x-50)).sort((a,b)=>a-b);
      const gaps=angles.map((a,i)=>(angles[i+1]??angles[0]+2*Math.PI)-a);
      const expected={disk:0,spiral2:2,spiral3:3,spiral4:4};
      assert.equal(gaps.filter(g=>g>1).length,expected[map.chartShape]);
    }
  }
});

test('each spiral gap gets one crossing away from the core, with all arms still reachable via the hub',()=>{
  for(const arms of [2,3,4])for(const size of [50,80,120])for(const seed of [1,9,57]) {
    const {layout,edges}=generateChartLayout(seed,1,'single',size,'spiral'+arms);
    const nodes=layout.map((n,i)=>({...n,id:'n'+i}));
    const ordinary=[],crossings=[];
    for(const edge of edges) {
      const [outer,inner]=edge.map(id=>nodes.find(n=>n.id===id)).sort((a,b)=>radius(b)-radius(a));
      if(outer.arm==null||inner.arm==null||outer.arm===inner.arm||radius(outer)<=12) {
        ordinary.push(edge);
        continue;
      }
      assert.ok(radius(inner)>=12&&radius(outer)>=28);
      const step=(inner.arm-outer.arm+arms)%arms;
      assert.ok(step===1||step===arms-1);
      crossings.push({outer,inner});
    }
    assert.equal(crossings.length,arms);
    assert.equal(new Set(crossings.map(c=>c.outer.arm)).size,arms);
    assert.equal(new Set(crossings.map(c=>c.inner.arm)).size,arms);
    assert.equal(chartDistances({nodes,edges:ordinary},'n0').size,size);
  }
});

test('open gate detours stay on the arm when a bridgehead would cut off a gate',()=>{
  for(const [seed,sectorSize,chartShape] of [[16,80,'spiral3'],[27,50,'spiral4'],[21,80,'spiral4']]) {
    const map=generateWorld(seed,1,{ruleset:'open',sectorSize,chartShape});
    const {layout,edges}=generateChartLayout(seed,1,'sectors',sectorSize,chartShape);
    const arm=new Map(map.nodes.map((node,i)=>[node.id,layout[i].arm]));
    for(const [a,b] of map.edges.slice(edges.length)) {
      if(arm.has(a)&&arm.has(b)&&a!=='n0'&&b!=='n0')assert.equal(arm.get(a),arm.get(b));
    }
    for(const gate of map.nodes.filter(n=>n.type==='gate')) {
      for(const id of findRoute(map,gate.id,'n0').slice(1,-1)) {
        assert.ok(findRoute({...map,edges:map.edges.filter(edge=>!edge.includes(id))},gate.id,'n0'));
      }
    }
  }
});

for(const chartShape of shapes)test(chartShape+' charts keep trade, navigation and the invasion objective playable',()=>{
  for(const seed of [2,71,509])for(const sectorSize of [50,80,120]) {
    const presets=[{mode:'single'}];
    if(sectorSize<120)presets.push({ruleset:'open'},{sectorCount:4});
    for(const preset of presets) {
      const config={...preset,sectorSize,chartShape};
      const sector=preset.sectorCount?2:1;
      const map=generateWorld(seed,sector,config);
      const ports=map.nodes.filter(n=>n.type==='station'&&n.id!==map.originId);
      const gates=map.nodes.filter(n=>n.type==='gate');
      const hops=chartDistances(map,map.originId);
      assert.equal(map.chartShape,chartShape);
      assert.deepEqual(map,generateWorld(seed,sector,config));
      assert.equal(hops.size,sectorSize);
      for(const [i,n] of map.nodes.entries()) {
        assert.ok(n.x>=8&&n.x<=92&&n.y>=8&&n.y<=92);
        assert.ok(map.edges.filter(edge=>edge.includes(n.id)).length>=2);
        for(const other of map.nodes.slice(i+1))assert.ok(distance(n,other)>3);
      }
      if(preset.mode==='single') {
        const home=map.nodes[0];
        assert.equal(gates.length,0);
        assert.equal(home.x,8);
        assert.ok(ports.some(n=>hops.get(n.id)<=4&&n.difficulty<=4));
        const byDistance=map.nodes.slice().sort((a,b)=>distance(home,a)-distance(home,b));
        assert.ok(byDistance.at(-1).finalBoss);
        assert.deepEqual([...new Set(byDistance.map(n=>n.difficulty))],[1,2,3,4,5,6,7,8,9,10]);
      } else {
        assert.equal(gates.length,2);
        if(!preset.ruleset)continue;
        assert.ok(ports.some(n=>n.marketLevel===2&&hops.get(n.id)===1));
        const route=findRoute(map,gates[0].id,gates[1].id);
        for(const id of route.slice(1,-1))assert.ok(findRoute({...map,nodes:map.nodes.filter(n=>n.id!==id)},gates[0].id,gates[1].id));
      }
    }
  }
});
