import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/voyage.js';
import { getOccupationInfo } from '../src/campaign-pressure.js';
import { renderStarMap } from '../src/star-map.js';
import { renderSectorMap } from '../src/sector-map.js';
import { occupationPath, renderOccupationFront, renderScanRange, renderTerritories } from '../src/ui/views/occupation-front.js';
import { renderCampaignStatus, renderOccupationIntel, renderRouteRisk } from '../src/ui/views/campaign-intel.js';
import { findRoute } from '../src/routes.js';

const pressure = {preset:'custom',graceSteps:4,intervalSteps:2};
const windingShapes={ring:0,spiral2:2,spiral3:3,spiral4:4};
const frontPath=chart=>chart.match(/class="occupation-front"[^>]*>\s*<path d="([^"]+)"/)[1];

test('the front follows actual control, including temporary access and campaign liberation', () => {
  const state=createGame(42,{pressure});
  state.day=4;
  const warning=renderStarMap(state);
  assert.match(warning,/data-occupation="warning"/);
  assert.match(warning,/class="starmap-occupation warning imminent"[^>]*><svg class="chart-signal signal-imminent"/);
  assert.match(warning,/class="starmap-occupation warning"[^>]*><svg class="chart-signal signal-warning"/);
  assert.doesNotMatch(warning,/occupation-front/);
  state.day=5;
  const html=renderStarMap(state);
  assert.match(html,/class="starmap-occupation occupied"[^>]*>5<\/span>/);
  assert.match(html,/class="occupation-front"/);
  assert.ok(html.indexOf('occupation-front') < html.indexOf('starmap-routes'));
  assert.match(html,/data-occupation="occupied"/);
  const occupied=state.map.nodes.find(n=>getOccupationInfo(state,n).occupied);
  state.map.currentId=occupied.id;
  state.campaign.occupationClearance={mapId:state.map.mapId,nodeId:occupied.id,step:4};
  assert.equal(frontPath(renderStarMap(state)),frontPath(html));
  state.day=7;
  assert.notEqual(frontPath(renderStarMap(state)),frontPath(html));
  state.day=9;
  assert.match(renderStarMap(state),/class="occupation-front"/);
  state.campaign.finalBossDefeated=true;
  assert.doesNotMatch(renderStarMap(state),/occupation-front/);
});

// Ray crossing on the sampled contour endpoints, away from its smoothed edges.
function containsPoint(path) {
  const loops=path.split('Z').filter(Boolean).map(loop=>
    [...loop.matchAll(/Q[-.\d]+ [-.\d]+ ([-.\d]+) ([-.\d]+)/g)].map(([,x,y])=>[+x,+y]));
  return node=>{
    const x=node.x*10,y=node.y*7.2;
    let inside=false;
    for (const loop of loops) {
      let [ax,ay]=loop.at(-1);
      for (const [bx,by] of loop) {
        if ((ay>y)!==(by>y) && x < ax+(bx-ax)*(y-ay)/(by-ay)) inside=!inside;
        ax=bx;ay=by;
      }
    }
    return inside;
  };
}

test('the mask contains only occupied stars on scattered and distance-based charts', () => {
  const single={mode:'single',sectorSize:120};
  const shaped=Object.keys(windingShapes).map(chartShape=>({...single,chartShape}));
  for (const config of [{sectorSize:15},{sectorSize:80},single,...shaped]) {
    const state=createGame(42,{...config,pressure}), {nodes}=state.map;
    if(config.chartShape)assert.equal(state.map.chartShape,config.chartShape);
    for (const wave of config.mode ? [1,12,19,30] : [1,2]) {
      state.day=1+pressure.graceSteps+(wave-1)*pressure.intervalSteps;
      const occupied=new Set(nodes.filter(n=>getOccupationInfo(state,n).occupied).map(n=>n.id));
      const path=occupationPath(nodes,occupied,state.map.chartShape);
      if (wave===30) assert.equal(frontPath(renderStarMap(state)),path);
      assert.doesNotMatch(path,/NaN|Infinity/);
      const contains=containsPoint(path);
      for (const node of nodes) {
        assert.equal(contains(node),occupied.has(node.id),`${nodes.length} systems, wave ${wave}, ${node.id}`);
      }
    }
  }
});

test('full scan, control and invasion overlays leave the ring core and gaps between arms empty',()=>{
  const polar=(r,a)=>({x:50+r*Math.cos(a),y:50+r*Math.sin(a)});
  for(const [shape,arms] of Object.entries(windingShapes)) {
    const arm=(r,i)=>polar(r,r*.065+i*2*Math.PI/arms);
    const nodes=Array.from({length:80},(_,i)=>{
      return {id:'n'+i,...(arms?arm(i/80*42,i%arms):polar(32,i/80*2*Math.PI))};
    });
    const gaps=arms?Array.from({length:arms},(_,i)=>arm(25,i+.5)):[{x:50,y:50}];
    const ids=new Set(nodes.map(n=>n.id));
    const locations=new Map(nodes.map(n=>[n.id,{occupation:{occupied:false},territory:{controllerId:'federation'}}]));
    const ordinary=occupationPath(nodes,ids);
    assert.equal(occupationPath(nodes,ids,'disk'),ordinary);
    assert.equal(occupationPath(nodes,ids,'square'),ordinary);
    assert.ok(gaps.every(containsPoint(ordinary)));
    for(const html of [renderOccupationFront(nodes,ids,shape),renderScanRange(nodes,ids,shape),renderTerritories(nodes,locations,shape)]) {
      const contains=containsPoint(html.match(/ d="([^"]+)"/)[1]);
      assert.ok(nodes.every(contains),shape);
      assert.ok(!gaps.some(contains),shape);
    }
  }
});

test('partial and complete fronts close around the outer stars even on a diagonal chart', () => {
  const nodes=[{id:'a',x:20,y:20},{id:'b',x:50,y:50},{id:'c',x:80,y:80}];
  for (const ids of [['a'],['a','c'],['a','b','c']]) {
    const path=occupationPath(nodes,new Set(ids));
    assert.match(path,/^M.*Q.*Z$/);
    // Include the quadratic controls so the entire curve stays in bounds.
    const points=[...path.matchAll(/[MQ ]([-.\d]+) ([-.\d]+)/g)].map(([,x,y])=>[+x,+y]);
    const xs=points.map(([x])=>x);
    assert.ok(Math.min(...xs)>=140 && Math.min(...xs)<=160);
    if (ids.includes('c')) assert.ok(Math.max(...xs)>=840 && Math.max(...xs)<=860);
    for (const [x,y] of points) {
      const distance=Math.abs(y-.72*x)/Math.hypot(1,.72);
      assert.ok(distance<85,`front extends too far from the chart at ${x},${y}`);
    }
    assert.equal(path.split('Z').length-1,ids.length===2?2:1);
  }
});

test('overview shades partial and full sectors without generating maps or covering the protected objective', () => {
  const state=createGame(42,{pressure});
  state.day=13;
  assert.match(renderSectorMap(state),/第 2 星区，外缘星带，未抵达 · 下周有地点失守/);
  assert.match(renderSectorMap(state),/class="starmap-occupation imminent"[^>]*><svg class="chart-signal signal-imminent"/);
  state.day=14;
  const before=structuredClone(state),html=renderSectorMap(state);
  assert.equal((html.match(/class="sector-occupation occupied"/g)||[]).length,1);
  assert.equal((html.match(/class="sector-occupation partial"/g)||[]).length,1);
  assert.deepEqual(state,before);
  state.day=101;
  const late=renderSectorMap(state);
  assert.match(late,/第 10 星区，银河核心，未抵达 · 部分沦陷/);
  state.campaign.finalBossDefeated=true;
  assert.doesNotMatch(renderSectorMap(state),/sector-occupation/);
});

test('the header names the current invasion stage, rest and next sector',()=>{
  const state=createGame(42,{start:'mobilize'});
  state.day=9;
  assert.match(renderCampaignStatus(state),/第 1 区入侵 · 1\/3 批[^]*下周推进 · 守军 5 级/);
  state.day=11;
  assert.match(renderCampaignStatus(state),/AI 休整 · 剩余 3 周[^]*4 周后进攻第 2 区/);
  state.day=14;
  assert.match(renderCampaignStatus(state),/<strong>下周进攻第 2 区<\/strong>/);
  state.day=15;
  assert.match(renderCampaignStatus(state),/第 2 区入侵 · 1\/3 批/);
  const single=createGame(42,{mode:'single',start:'mobilize'});
  single.day=1+single.campaign.config.pressure.graceSteps;
  assert.match(renderCampaignStatus(single),/第 1 段入侵/);
});

test('the chart and itinerary show safe passage only where it survives the trip',()=>{
  const state=createGame(42,{start:'mobilize'});
  state.day=11;
  state.campaign.invasion={delays:{3:2},passageUntil:12};
  const close=state.map.nodes[4],far=state.map.nodes[10];
  const button=id=>renderStarMap(state).split(`data-node="${id}"`)[1].split('</button>')[0];
  assert.match(renderCampaignStatus(state),/入侵暂停 · 安全通行 2 周/);
  assert.match(button(close.id),/data-hostile="false"[^]*occupied passage/);
  assert.doesNotMatch(button(far.id),/occupied passage/);
  assert.match(renderOccupationIntel(state,close,{hops:2}),/可安全通行/);
  assert.equal(renderRouteRisk(state,findRoute(state.map,close.id)),'');
  assert.match(renderRouteRisk(state,findRoute(state.map,far.id)),/1 处封锁/);
  state.day++;
  assert.doesNotMatch(button(close.id),/occupied passage/);
  assert.match(renderOccupationIntel(state,close,{hops:2}),/5 级守军/);
});
