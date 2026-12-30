import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/voyage.js';
import { getOccupationInfo } from '../src/campaign-pressure.js';
import { renderStarMap } from '../src/star-map.js';
import { renderSectorMap } from '../src/sector-map.js';
import { occupationPath } from '../src/ui/views/occupation-front.js';
import { renderCampaignStatus, renderOccupationIntel, renderRouteRisk } from '../src/ui/views/campaign-intel.js';
import { findRoute } from '../src/routes.js';

const pressure = {preset:'custom',graceSteps:4,intervalSteps:2};

test('the front follows actual control, including temporary access and campaign liberation', () => {
  const state=createGame(42,{pressure});
  state.npcs.steps=3;
  const warning=renderStarMap(state);
  assert.match(warning,/data-occupation="warning"/);
  assert.match(warning,/class="starmap-occupation warning imminent"[^>]*><svg class="chart-signal signal-imminent"/);
  assert.match(warning,/class="starmap-occupation warning"[^>]*><svg class="chart-signal signal-warning"/);
  assert.doesNotMatch(warning,/occupation-front/);
  state.npcs.steps=4;
  const html=renderStarMap(state);
  assert.match(html,/class="starmap-occupation occupied"[^>]*>5<\/span>/);
  assert.match(html,/class="occupation-front"/);
  assert.ok(html.indexOf('occupation-front') < html.indexOf('starmap-routes'));
  assert.match(html,/data-occupation="occupied"/);
  const path=chart=>chart.match(/class="occupation-front"[^>]*>\s*<path d="([^"]+)"/)[1];
  const occupied=state.map.nodes.find(n=>getOccupationInfo(state,n).occupied);
  state.map.currentId=occupied.id;
  state.campaign.occupationClearance={sector:state.sector,nodeId:occupied.id,step:4};
  assert.equal(path(renderStarMap(state)),path(html));
  state.npcs.steps=6;
  assert.notEqual(path(renderStarMap(state)),path(html));
  state.npcs.steps=8;
  assert.match(renderStarMap(state),/class="occupation-front"/);
  state.campaign.finalBossDefeated=true;
  assert.doesNotMatch(renderStarMap(state),/occupation-front/);
});

test('the mask contains only occupied stars on scattered and distance-based charts', () => {
  // Ray crossing on the sampled contour endpoints, away from its smoothed edges.
  for (const config of [{sectorSize:15},{sectorSize:80},{mode:'single',sectorSize:120}]) {
    const state=createGame(42,{...config,pressure}), {nodes}=state.map;
    for (const wave of config.mode ? [1,12,19,30] : [1,2]) {
      state.npcs.steps=pressure.graceSteps+(wave-1)*pressure.intervalSteps;
      const occupied=new Set(nodes.filter(n=>getOccupationInfo(state,n).occupied).map(n=>n.id));
      const path=occupationPath(nodes,occupied);
      assert.doesNotMatch(path,/NaN|Infinity/);
      const loops=path.split('Z').filter(Boolean).map(loop=>
        [...loop.matchAll(/Q[-.\d]+ [-.\d]+ ([-.\d]+) ([-.\d]+)/g)].map(([,x,y])=>[+x,+y]));
      for (const node of nodes) {
        const x=node.x*10,y=node.y*7.2;
        let inside=false;
        for (const loop of loops) {
          let [ax,ay]=loop.at(-1);
          for (const [bx,by] of loop) {
            if ((ay>y)!==(by>y) && x < ax+(bx-ax)*(y-ay)/(by-ay)) inside=!inside;
            ax=bx;ay=by;
          }
        }
        assert.equal(inside,occupied.has(node.id),`${nodes.length} systems, wave ${wave}, ${node.id}`);
      }
    }
  }
});

test('overview shades partial and full sectors without generating maps or covering the protected objective', () => {
  const state=createGame(42,{pressure});
  state.npcs.steps=12;
  assert.match(renderSectorMap(state),/第 2 星区，外缘星带，未探索 · 下周有地点失守/);
  assert.match(renderSectorMap(state),/class="starmap-occupation imminent"[^>]*><svg class="chart-signal signal-imminent"/);
  state.npcs.steps=13;
  const before=structuredClone(state),html=renderSectorMap(state);
  assert.equal((html.match(/class="sector-occupation occupied"/g)||[]).length,1);
  assert.equal((html.match(/class="sector-occupation partial"/g)||[]).length,1);
  assert.deepEqual(state,before);
  state.npcs.steps=100;
  const late=renderSectorMap(state);
  assert.match(late,/第 10 星区，银河核心，未探索 · 部分沦陷/);
  state.campaign.finalBossDefeated=true;
  assert.doesNotMatch(renderSectorMap(state),/sector-occupation/);
});

test('the header names the current invasion stage, rest and next sector',()=>{
  const state=createGame(42,{start:'mobilize'});
  state.npcs.steps=8;
  assert.match(renderCampaignStatus(state),/第 1 区入侵 · 1\/3 批[^]*下周推进 · 守军 5 级/);
  state.npcs.steps=10;
  assert.match(renderCampaignStatus(state),/AI 休整 · 剩余 3 周[^]*4 周后进攻第 2 区/);
  state.npcs.steps=13;
  assert.match(renderCampaignStatus(state),/<strong>下周进攻第 2 区<\/strong>/);
  state.npcs.steps=14;
  assert.match(renderCampaignStatus(state),/第 2 区入侵 · 1\/3 批/);
  const single=createGame(42,{mode:'single',start:'mobilize'});
  single.npcs.steps=single.campaign.config.pressure.graceSteps;
  assert.match(renderCampaignStatus(single),/第 1 段入侵/);
});

test('the chart and itinerary show safe passage only where it survives the trip',()=>{
  const state=createGame(42,{start:'mobilize'});
  state.npcs.steps=10;
  state.campaign.invasion={delays:{3:2},passageUntil:12};
  const close=state.map.nodes[4],far=state.map.nodes[10];
  const button=id=>renderStarMap(state).split(`data-node="${id}"`)[1].split('</button>')[0];
  assert.match(renderCampaignStatus(state),/入侵暂停 · 安全通行 2 周/);
  assert.match(button(close.id),/data-hostile="false"[^]*occupied passage/);
  assert.doesNotMatch(button(far.id),/occupied passage/);
  assert.match(renderOccupationIntel(state,close,{hops:2}),/可安全通行/);
  assert.equal(renderRouteRisk(state,findRoute(state.map,close.id)),'');
  assert.match(renderRouteRisk(state,findRoute(state.map,far.id)),/1 处封锁/);
  state.npcs.steps++;
  assert.doesNotMatch(button(close.id),/occupied passage/);
  assert.match(renderOccupationIntel(state,close,{hops:2}),/5 级守军/);
});
