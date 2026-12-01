import test from 'node:test';
import assert from 'node:assert/strict';
import { renderSectorMap, renderSectorRegion } from '../src/sector-map.js';

test('sector overview distinguishes the current sector, selection, and explored maps without offering remote travel', () => {
  const state = {seed:27,sector:3,sectorMaps:{1:{},2:{},3:{}}};
  const html = renderSectorMap(state,8);
  assert.equal((html.match(/data-sector-select=/g)||[]).length,10);
  assert.equal((html.match(/aria-current="location"/g)||[]).length,1);
  const buttons = [...html.matchAll(/<button\b[^>]*data-sector-select="(\d+)"[^>]*>/g)];
  assert.equal(buttons.length,10);
  assert.match(buttons[2][0], /aria-current="location"/);
  assert.match(buttons[2][0], /class="sector-map-node current visited"/);
  assert.match(buttons[7][0], /aria-pressed="true"/);
  assert.match(buttons[7][0], /未探索/);
  assert.match(buttons[0][0], /已探索/);
  assert.doesNotMatch(html, /data-action="(?:travel|sector|jump)"/);
  assert.match(html, /data-action="context-help" data-topic="sectors"/);
});

test('sector layout follows the lower stellar arm counterclockwise into the photographed core', () => {
  const state={seed:88,sector:1,sectorMaps:{}};
  const html=renderSectorMap(state);
  assert.equal(html,renderSectorMap(state));
  const points=[...html.matchAll(/style="left:([\d.]+)%;top:([\d.]+)%;--sector-color:/g)].map(([,x,y])=>({x:Number(x),y:Number(y)}));
  assert.equal(points.length,10);
  assert.deepEqual(points[0],{x:43,y:88});
  assert.deepEqual(points.at(-1),{x:52.2,y:50.4});
  const angles=points.slice(0,-1).map(p=>Math.atan2((p.y-50.4)*.7,p.x-52.2));
  const turn=angles.slice(1).reduce((sum,a,i)=>sum+Math.atan2(Math.sin(a-angles[i]),Math.cos(a-angles[i])),0);
  assert.ok(turn < -Math.PI,'the image winds inward through bottom, right, top and left, not the opposite direction');
  assert.ok(points[4].x>78&&points[4].y>50,'middle outer sectors follow the right-hand dust lane');
  assert.ok(points[7].y<36&&points[8].x<48,'inner sectors pass over and around the left of the nucleus');
  assert.match(html,/第 10 星区，银河核心，未探索，敌方强度 3.88 倍/);
  assert.equal(renderSectorMap(state,99),html);
});

test('sector information layers are independent and clean mode retains selectable region geography',()=>{
  const state={seed:21,sector:2,sectorMaps:{1:{}}};
  const clean=renderSectorMap(state,4,{names:'none',markers:false,difficulty:false,routes:false,regions:false});
  for(const attribute of ['markers','difficulty','routes','regions'])assert.match(clean,new RegExp(`data-map-${attribute}="false"`));
  assert.match(clean,/data-map-names="none"/);
  assert.equal((clean.match(/data-sector-select=/g)||[]).length,10);
  assert.equal((clean.match(/class="sector-region-art"/g)||[]).length,10);
  assert.equal((clean.match(/class="sector-region-surface"/g)||[]).length,10);
  const custom=renderSectorMap(state,4,{names:'all',markers:false,difficulty:true,routes:false,regions:true});
  assert.match(custom,/data-map-names="all"/);assert.match(custom,/data-map-markers="false"/);
  assert.match(custom,/data-map-difficulty="true"/);assert.match(custom,/data-map-routes="false"/);assert.match(custom,/data-map-regions="true"/);
  const defaults=renderSectorMap(state);
  assert.match(defaults,/data-map-names="focus"/);assert.match(defaults,/data-map-difficulty="false"/);assert.match(defaults,/data-map-regions="false"/);
});

test('sector dossier and overview share seeded polygons and star patterns without changing campaign state',()=>{
  const state={seed:49,sector:3,sectorMaps:{1:{},2:{}}},before=structuredClone(state);
  const overview=renderSectorRegion(state,7,{instance:'map-7'}),detail=renderSectorRegion(state,7,{detail:true,instance:'dossier'});
  const geometry=html=>html.match(/<polygon class="sector-region-shadow".*<\/svg>/)[0];
  assert.equal(geometry(overview),geometry(detail));
  assert.notEqual(geometry(overview),geometry(renderSectorRegion(state,8)));
  assert.notEqual(geometry(overview),geometry(renderSectorRegion({...state,seed:50},7)));
  assert.deepEqual(state,before);
  assert.match(renderSectorRegion(state,7,{instance:'"<script>'}),/data-region-instance="&quot;&lt;script&gt;"/);
});

test('all campaign sizes expose measured scaling surfaces and keep the legend outside the scaled viewport',()=>{
  for(const sectorCount of [2,5,10,20,30]){
    const state={seed:2,sector:1,config:{mode:'sectors',sectorCount,sectorSize:15}},html=renderSectorMap(state);
    const width=sectorCount>20?1440:sectorCount>12?1200:1000;
    assert.match(html,/class="sector-map-viewport" data-map-viewport="sectors"><div class="map-surface" data-map-surface>/);
    assert.match(html,new RegExp(`data-map-width="${width}" data-map-height="${width*.7}"`));
    assert.match(html,/<\/div><\/div><\/div><div class="sector-map-legend">/);
    assert.equal((html.match(/data-sector-select=/g)||[]).length,sectorCount);
    const nodes=[...html.matchAll(/style="left:([\d.]+)%;top:([\d.]+)%;--sector-color:/g)].map(([,x,y])=>[Number(x)*10,Number(y)*7]);
    const routes=[...html.matchAll(/class="sector-map-link[^>]*><path d="([^"]+)"/g)].map(([,d])=>[...d.matchAll(/[ML]([\d.]+),([\d.]+)/g)].map(([,x,y])=>[Number(x),Number(y)]));
    assert.equal(routes.length,sectorCount-1);
    for(let i=0;i<routes.length;i++){
      for(const [actual,expected]of [[routes[i][0],nodes[i]],[routes[i].at(-1),nodes[i+1]]])assert.ok(Math.hypot(actual[0]-expected[0],actual[1]-expected[1])<.02,'gate route endpoints stay on their sector centers');
    }
    if(sectorCount===2)assert.ok(routes[0].some(([x,y])=>x>790&&y<450),'a long gate link follows the actual arm instead of cutting straight through empty space');
    if(sectorCount===30){
      const distances=nodes.slice(1).map((p,i)=>Math.hypot(p[0]-nodes[i][0],p[1]-nodes[i][1]));
      assert.ok(Math.max(...distances)/Math.min(...distances)<1.1,'dense campaigns keep nearly equal screen-space spacing along the arm');
    }
    assert.doesNotMatch(html,/NaN|undefined/);
  }
});
