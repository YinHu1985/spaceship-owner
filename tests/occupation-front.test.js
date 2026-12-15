import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/voyage.js';
import { getOccupationInfo } from '../src/campaign-pressure.js';
import { renderStarMap } from '../src/star-map.js';
import { renderSectorMap } from '../src/sector-map.js';
import { occupationPath } from '../src/ui/views/occupation-front.js';

const pressure = {preset:'custom',graceSteps:4,intervalSteps:2};

test('the front follows actual control, including temporary access and campaign liberation', () => {
  const state=createGame(42,{pressure});
  state.npcs.steps=3;
  const warning=renderStarMap(state);
  assert.match(warning,/data-occupation="warning"/);
  assert.doesNotMatch(warning,/occupation-front/);
  state.npcs.steps=4;
  const html=renderStarMap(state);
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
  state.npcs.steps=10;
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
