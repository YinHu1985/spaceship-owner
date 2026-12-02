import test from 'node:test';
import assert from 'node:assert/strict';
import { generateWorld, ensureWorldMetadata, SPECIALTY_GOODS, WORLD_VERSION } from '../src/world.js';
import { renderStarMap, renderMapLegend } from '../src/star-map.js';
import { getCelestialBody } from '../src/celestial-art.js';

function connected(map,start='n0') {
  const seen=new Set([start]);let change=true;
  while(change){const n=seen.size;for(const[a,b]of map.edges){if(seen.has(a))seen.add(b);if(seen.has(b))seen.add(a);}change=n!==seen.size;}
  return seen;
}

test('world generation is deterministic and changes sector geography and economy',()=>{
  assert.deepEqual(generateWorld(812,3),generateWorld(812,3));
  assert.notDeepEqual(generateWorld(812,3),generateWorld(812,4));
  const routes=new Set(),types=new Set(),portDirections=new Set();
  for(let seed=0;seed<80;seed++) {
    const map=generateWorld(seed),home=map.nodes[0];
    assert.equal(map.currentId,'n0');assert.equal(map.worldVersion,WORLD_VERSION);
    assert.equal(map.nodes.length,15);assert.ok(Math.hypot(home.x-50,home.y-50)<5);
    routes.add(JSON.stringify(map.edges));types.add(map.nodes.map(n=>n.type).join(','));
    portDirections.add(Math.floor((Math.atan2(map.nodes[4].y-50,map.nodes[4].x-50)+Math.PI)/(Math.PI/2)));
    for(const node of map.nodes) {
      assert.ok(node.x>=8&&node.x<=92&&node.y>=8&&node.y<=92);
      assert.equal(node.visited,node.id==='n0');assert.equal(node.cleared,false);
      if(['station','salvage','gate'].includes(node.type))assert.equal(node.danger,0);
      else assert.ok(node.danger>=1&&node.danger<=3);
    }
  }
  assert.ok(routes.size>50);assert.ok(types.size>50);assert.equal(portDirections.size,4);
});

test('sectors have bidirectional return loops, connected ports and stable starter routes',()=>{
  for(let seed=0;seed<100;seed++) {
    const map=generateWorld(seed),edgeKeys=new Set();
    assert.equal(connected(map).size,15);
    for(const [a,b]of map.edges) {
      assert.notEqual(a,b);const key=[a,b].sort().join(':');assert.ok(!edgeKeys.has(key));edgeKeys.add(key);
      assert.ok(map.nodes.some(n=>n.id===a));assert.ok(map.nodes.some(n=>n.id===b));
    }
    assert.ok(map.edges.length>map.nodes.length,'multiple loops exist');
    for(const [a,b]of [['n0','n1'],['n0','n2'],['n0','n3'],['n1','n4']])assert.ok(map.edges.some(([x,y])=>x===a&&y===b));
    for(const n of map.nodes)assert.ok(map.edges.filter(e=>e.includes(n.id)).length>=2,`${n.id} must have a return route`);
    for(const id of ['n0','n4','n10'])assert.equal(map.nodes.find(n=>n.id===id).type,'station');
    assert.equal(map.nodes[1].type,'salvage');assert.equal(map.nodes[2].type,'combat');assert.equal(map.nodes[3].type,'anomaly');assert.equal(map.nodes[14].type,'gate');
  }
});

test('compact ports offer distinct industries and adjacent sectors complete the production chain',()=>{
  for(let seed=0;seed<60;seed++) {
    const ports=generateWorld(seed).nodes.filter(n=>n.type==='station');
    assert.equal(new Set(ports.map(n=>n.specialties.join(','))).size,3);
    const nextPorts=generateWorld(seed,2).nodes.filter(n=>n.type==='station');
    assert.deepEqual([...new Set([...ports,...nextPorts].flatMap(n=>n.specialties))].sort(),[...SPECIALTY_GOODS].sort());
    for(const port of ports)assert.ok(port.specialties.length>=1&&port.specialties.length<=2);
  }
});

test('legacy charts migrate to scattered geography without losing routes or progress',()=>{
  const original=generateWorld(71);const old=JSON.parse(JSON.stringify(original));
  delete old.worldVersion;delete old.regions;delete old.name;
  for(const n of old.nodes){delete n.region;delete n.regionId;delete n.specialties;}
  old.currentId='n10';old.nodes[1].visited=true;old.nodes[1].cleared=true;old.nodes[1].lastActivityDay=27;
  old.nodes.forEach((n,i)=>{n.x=8+i*6;n.y=50;});
  old.edges=[['n0','n14'],...old.edges.slice(0,8)];const previousEdges=structuredClone(old.edges);
  const before=JSON.stringify({currentId:old.currentId,progress:old.nodes.map(({id,name,type,visited,cleared,lastActivityDay})=>({id,name,type,visited,cleared,lastActivityDay}))});
  const result=ensureWorldMetadata(old,71,1);assert.equal(result,old);
  const after=JSON.stringify({currentId:old.currentId,progress:old.nodes.map(({id,name,type,visited,cleared,lastActivityDay})=>({id,name,type,visited,cleared,lastActivityDay}))});
  assert.equal(after,before);assert.equal(old.nodes[1].lastActivityDay,27);assert.equal(old.worldVersion,WORLD_VERSION);
  assert.deepEqual(old.nodes.map(({x,y})=>({x,y})),original.nodes.map(({x,y})=>({x,y})));
  for(const edge of previousEdges)assert.ok(old.edges.some(e=>e[0]===edge[0]&&e[1]===edge[1]));
  assert.equal(connected(old).size,15);
  const once=JSON.stringify(old);ensureWorldMetadata(old,71,1);assert.equal(JSON.stringify(old),once);
});

test('current world charts keep custom coordinates and existing travel records untouched',()=>{
  const map=generateWorld(9);map.nodes[0].x=38;map.nodes[0].y=42;map.currentId='n4';map.nodes[4].lastActivityDay=18;
  const before=JSON.stringify(map);ensureWorldMetadata(map,9,1);assert.equal(JSON.stringify(map),before);
});

test('map markup exposes all destinations, selected route and escaped user-facing labels',()=>{
  const state={map:generateWorld(52),seed:52,sector:1};
  state.map.nodes[1].name='<script>bad</script>';
  const html=renderStarMap(state,'n1');
  assert.equal((html.match(/data-node=/g)||[]).length,15);
  assert.equal((html.match(/data-mobile-label=/g)||[]).length,15);
  assert.ok(html.includes('aria-label="自由航行星图，所有航道均可双向往返"'));
  assert.ok(html.includes('&lt;script&gt;bad&lt;/script&gt;'));assert.ok(!html.includes('<script>'));
  assert.equal((html.match(/starmap-route reachable chosen/g)||[]).length,1);
  assert.ok(renderMapLegend().includes('双向航道'));
  assert.doesNotThrow(()=>renderStarMap(state,'nonexistent'));
});

test('local charts keep the same celestial destinations and routes across independent display layers',()=>{
  const state={map:generateWorld(52),seed:52,sector:1},before=JSON.stringify(state);
  for(const options of [{names:'none',markers:false,difficulty:false,routes:false,regions:false},{names:'all',markers:false,difficulty:true,routes:true,regions:false}]){
    const html=renderStarMap(state,'n4',options);
    for(const [key,value]of Object.entries(options))assert.ok(html.includes(`data-map-${key}="${value}"`));
    assert.equal((html.match(/data-node=/g)||[]).length,state.map.nodes.length);
    assert.equal((html.match(/<line class="starmap-route /g)||[]).length,state.map.edges.length);
    for(const node of state.map.nodes){
      const button=html.match(new RegExp(`<button\\b[^>]*data-node="${node.id}"[^>]*>`))?.[0];
      assert.ok(button,`missing destination ${node.id}`);
      assert.ok(button.includes(`data-celestial-type="${getCelestialBody(state,node).type}"`));
    }
    assert.match(html,/data-map-viewport="local"/);assert.match(html,/data-map-surface/);assert.match(html,/data-map-width="\d+" data-map-height="\d+"/);
  }
  assert.equal(JSON.stringify(state),before);
});
