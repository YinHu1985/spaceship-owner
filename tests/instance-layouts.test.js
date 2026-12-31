import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, moveTo, completeBattle } from '../src/voyage.js';
import { getArrivalInfo } from '../src/contacts.js';
import { setDocked } from '../src/location-access.js';
import { discardPendingLoot } from '../src/inventory.js';
import { validateState } from '../src/save-state.js';
import { advanceWorldTime } from '../src/campaign-operations.js';
import { createInstance, enterInstance, leaveInstance, getCurrentInstance } from '../src/instances.js';
import { chartDistances, findRoute } from '../src/routes.js';

const copy=value=>JSON.parse(JSON.stringify(value));
function reload(s) {
  const saved=copy(s);
  assert.equal(validateState(saved),true);
  return saved;
}
function make(state,options) {
  const result=createInstance(state,options);
  assert.ok(result.ok,result.message);
  return result.instance;
}

test('each rift family has distinct connected routes, encounters, landmarks and salvage',()=>{
  const themes=new Set();
  for(const kind of ['ruins','wormhole','mission']){
    const state=createGame(328);
    const layouts=new Map();
    for(let i=0;i<18;i++){
      const {map}=make(state,{kind});
      assert.equal(chartDistances(map,map.originId).size,map.nodes.length,map.theme);
      assert.equal(map.nodes[0].troops.length,0);
      assert.ok(map.nodes.some(n=>n.type==='anomaly'&&n.investigationSite));
      assert.ok(map.nodes.some(n=>n.type==='salvage'&&n.investigationSite));
      assert.equal(new Set(map.nodes.map(n=>n.name)).size,map.nodes.length);
      assert.ok(map.nodes.every(n=>!['station','gate'].includes(n.type)&&!n.finalBoss));
      if(kind==='mission'){
        const site=map.nodes[5];
        assert.equal(site.name,'遗址勘测区');
        assert.equal(site.investigationSite,false);
        // Survey captains can take a longer route around standing guards.
        const safe={...map,nodes:map.nodes.filter(n=>!n.troops.length)};
        assert.ok(findRoute(safe,'n5'));
      }
      themes.add(map.theme);
      layouts.set(map.layoutId,map);
    }
    const unique=fn=>new Set([...layouts.values()].map(map=>JSON.stringify(fn(map)))).size;
    assert.ok(layouts.size>=3);
    assert.ok(unique(m=>m.edges)>=3);
    assert.ok(unique(m=>m.nodes.length)>=3);
    assert.ok(unique(m=>m.nodes.flatMap(n=>n.troops.map(t=>t.template)))>=3);
    assert.ok(unique(m=>m.nodes.map(n=>n.lootProfile))>=3);
    assert.deepEqual(reload(state).instances,copy(state.instances));
  }
  assert.ok(themes.size>=9);
});

test('a wormhole preserves a generation on return, rotates themes on reset, and respects multiple elapsed periods',()=>{
  const s=createGame(130);
  const r=make(s,{kind:'wormhole',refresh:3,duration:26});
  setDocked(s,false);
  assert.ok(enterInstance(s,r.id).ok);
  assert.ok(moveTo(s,'n2').ok);
  const before=copy(s.map);
  assert.ok(leaveInstance(s).ok);
  assert.ok(enterInstance(s,r.id).ok);
  assert.deepEqual(s.map.nodes,before.nodes);
  advanceWorldTime(s,2);
  assert.equal(s.map.theme,before.theme);
  assert.ok(leaveInstance(s).ok);
  assert.notEqual(r.map.theme,before.theme);
  assert.notDeepEqual(r.map.edges,before.edges);
  assert.equal(r.map.nodes[2].visited,false);
  assert.equal(r.generation,1);
  const restored=reload(s);
  advanceWorldTime(s,6);
  advanceWorldTime(restored,3);
  advanceWorldTime(restored,3);
  assert.equal(r.generation,3);
  assert.equal(r.map.theme,before.theme);
  assert.deepEqual(restored.instances.records[r.id],r);
});

test('survey and hunt garrisons match the signed difficulty in both modes, surviving battle and reload',()=>{
  for(const ruleset of ['open','invasion'])for(const hunt of [false,true])for(const difficulty of [1,6,10]){
    let s=createGame(27,{ruleset});
    const {id}=make(s,{kind:'mission',difficulty,hunt});
    setDocked(s,false);
    assert.ok(enterInstance(s,id).ok);
    assert.equal(getCurrentInstance(s).hunt,hunt);
    for (const node of s.map.nodes){
      assert.equal(node.difficulty,difficulty);
      if(!node.troops.length)continue;
      const {threat}=getArrivalInfo(s,node);
      assert.equal(threat.difficulty,difficulty);
      assert.equal(threat.rewardDifficulty,difficulty);
    }
    assert.equal(s.map.nodes[5].troops.length,Number(hunt));
    if(!hunt)continue;
    for(const nodeId of findRoute(s.map,'n5').slice(1)){
      assert.ok(moveTo(s,nodeId).ok);
      if(!s.encounter)continue;
      s=reload(s);
      assert.equal(s.encounter.difficulty,difficulty);
      if(nodeId==='n5'){
        assert.equal(s.encounter.troopId,'hunt');
        assert.match(s.map.nodes[5].troops[0].name,/「.+」/);
        assert.notEqual(s.map.nodes[5].troops[0].name,s.map.nodes[5].name);
      }
      assert.ok(completeBattle(s,{victory:true,hull:90}).ok);
      if(s.pendingLoot.length)discardPendingLoot(s);
    }
    assert.ok(leaveInstance(s).ok);
    s=reload(s);
    assert.ok(enterInstance(s,id).ok);
    assert.equal(s.map.nodes[5].troops[0].defeats,1);
    assert.equal(getArrivalInfo(s,s.map.nodes[5]).threat,null);
  }
});

test('invalid levels and forged targets, guards or raid charts are rejected',()=>{
  const s=createGame(1);
  for(const difficulty of [0,11,1.5,'2',null]){
    assert.equal(createInstance(s,{kind:'mission',difficulty}).ok,false);
  }
  assert.equal(createInstance(s,{kind:'mission',hunt:'yes'}).ok,false);
  assert.equal(createInstance(s,{kind:'wormhole',hunt:true}).ok,false);
  assert.equal(createInstance(s,{kind:'ruins',difficulty:3}).ok,false);
  const {id}=make(s,{kind:'mission',difficulty:5,hunt:true});
  for(const corrupt of [
    r=>{r.difficulty=9;},r=>{r.hunt=false;},r=>{r.map.theme='Unknown';},r=>{r.map.layoutId='__proto__';},
    r=>{r.map.nodes[5].troops=[];},r=>{r.map.nodes[5].troops[0].difficultyRule.enemy.base=2;},
    r=>{r.map.nodes[5].troops[0].id='other';},r=>{r.map.edges[1]=r.map.edges[0];},
  ]){
    const bad=copy(s);
    corrupt(bad.instances.records[id]);
    assert.equal(validateState(bad),false,corrupt.toString());
  }
});

test('existing seven-node charts stay intact until their next scheduled refresh',()=>{
  const s=createGame(42);
  const r=make(s,{kind:'wormhole',refresh:3});
  // Reproduce a pre-theme map with one already investigated site.
  const {map}=r;
  r.version=1;
  delete map.theme;
  delete map.layoutId;
  const types=['salvage','combat','salvage','anomaly','combat','salvage','anomaly'];
  map.nodes=types.map((type,i)=>({...map.nodes[i],type,lastInvestigationDay:i===2?1:0}));
  map.edges=[[0,1],[0,2],[1,3],[2,3],[1,4],[2,6],[4,5],[5,6],[3,4]].map(([a,b])=>['n'+a,'n'+b]);
  const restored=reload(s);
  const old=restored.instances.records[r.id];
  assert.deepEqual(old,copy(r));
  advanceWorldTime(restored,3);
  assert.equal(old.version,2);
  assert.ok(old.map.theme);
  assert.ok(reload(restored));
});
