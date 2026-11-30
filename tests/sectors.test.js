import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,generateMap,newSector,moveTo,completeBattle,validateState,getShop,saveGame,loadGame} from '../src/game.js';
import {SECTOR_COUNT,SECTORS,getSectorInfo,getGateAccess} from '../src/campaign.js';

function jump(state,target) {
  const gate=state.map.nodes.find(n=>n.type==='gate'&&n.targetSector===target);
  assert.ok(gate,`sector ${state.sector} must connect to ${target}`);
  state.map.currentId=gate.id;
  const result=newSector(state);assert.equal(result.ok,true,result.message);
  return result;
}

function legacyState(sector=1) {
  const state=createGame(81);
  state.sector=sector;state.map=generateMap(81,1);
  delete state.campaign;delete state.sectorMaps;delete state.map.sectorVersion;
  for(const node of state.map.nodes)delete node.targetSector;
  return state;
}

test('ten ordered sectors have increasing difficulty and exactly the adjacent bidirectional gates',()=>{
  assert.equal(SECTOR_COUNT,10);assert.equal(SECTORS.length,10);
  assert.equal(getSectorInfo(1).enemyScale,1);assert.equal(getSectorInfo(10).enemyScale,3.88);
  assert.equal(new Set(SECTORS.map(s=>s.name)).size,10);
  for(const sector of SECTORS){
    const map=generateMap(7,sector.id),gates=map.nodes.filter(n=>n.type==='gate');
    const targets=[sector.id-1,sector.id+1].filter(id=>id>=1&&id<=10);
    assert.deepEqual(gates.map(n=>n.targetSector).sort((a,b)=>a-b),targets);
    const reachable=new Set([map.currentId]);let previous=0;
    while(previous!==reachable.size){previous=reachable.size;for(const [a,b]of map.edges){if(reachable.has(a))reachable.add(b);if(reachable.has(b))reachable.add(a);}}
    assert.equal(reachable.size,map.nodes.length);
    if(sector.id>1){assert.ok(sector.enemyScale>SECTORS[sector.id-2].enemyScale);assert.ok(sector.rewardScale>SECTORS[sector.id-2].rewardScale);}
  }
  for(const invalid of [undefined,NaN,-1,0,2.5,11,'2'])assert.equal(getSectorInfo(invalid).id,1);
});

test('a full trip to the core and back preserves maps, coordinates, specialties, and item instances',()=>{
  const state=createGame(5),seed=state.seed,items=structuredClone(state.items),charts={};
  for(let sector=1;sector<=10;sector++){
    assert.equal(state.sector,sector);
    const marker=state.map.nodes.find(n=>n.id==='n1');marker.visited=true;marker.cleared=true;marker.lastActivityDay=state.day;
    state.map.nodes[0].x=36+sector;
    charts[sector]=structuredClone(state.map);
    if(sector<10)jump(state,sector+1);
  }
  assert.equal(state.map.nodes.filter(n=>n.type==='gate').length,1);
  for(let sector=9;sector>=1;sector--){
    jump(state,sector);
    const currentGate=state.map.nodes.find(n=>n.id===state.map.currentId);
    assert.equal(currentGate.targetSector,sector+1);assert.equal(currentGate.visited,true);
    assert.deepEqual(state.map.nodes.find(n=>n.id==='n1'),charts[sector].nodes.find(n=>n.id==='n1'));
    assert.equal(state.map.nodes[0].x,charts[sector].nodes[0].x);
    assert.deepEqual(state.map.nodes[0].specialties,charts[sector].nodes[0].specialties);
    assert.equal(state.map,state.sectorMaps[sector]);assert.equal(validateState(state),true);
  }
  assert.equal(Object.keys(state.sectorMaps).length,10);assert.equal(state.seed,seed);assert.deepEqual(state.items,items);
});

test('sector travel requires the current gate, and future story requirements never block the return gate',()=>{
  const state=createGame(9),before=JSON.stringify(state);
  assert.equal(newSector(state).ok,false);assert.equal(JSON.stringify(state),before);
  jump(state,2);state.campaign.gateRequirements['2']='sector-2-complete';
  assert.equal(state.map.nodes.filter(node=>node.visited).length,1,'only the arrival gate is explored in a new sector');
  const outward=state.map.nodes.find(n=>n.targetSector===1),inward=state.map.nodes.find(n=>n.targetSector===3);
  assert.equal(getGateAccess(state,inward).open,false);assert.equal(getGateAccess(state,outward).open,true);
  state.map.currentId=inward.id;assert.equal(newSector(state).ok,false);assert.equal(state.sector,2);
  state.campaign.storyFlags['sector-2-complete']=true;assert.equal(newSector(state).ok,true);assert.equal(state.sector,3);
  assert.equal(validateState(state),true);
  jump(state,2);state.campaign.storyFlags['sector-2-complete']=false;jump(state,1);
  assert.equal(state.sector,1);
});

test('save reload retains explored sectors and rebinds the current map before further travel',()=>{
  const values=new Map();globalThis.localStorage={setItem:(key,value)=>values.set(key,value),getItem:key=>values.get(key)};
  try{
    const state=createGame(13);getShop(state);jump(state,2);jump(state,3);
    state.map.nodes[2].visited=true;state.map.nodes[2].cleared=true;
    assert.equal(saveGame(state),true);const loaded=loadGame();assert.ok(loaded);
    assert.deepEqual(loaded,state);assert.equal(loaded.map,loaded.sectorMaps[3]);
    jump(loaded,2);jump(loaded,3);assert.equal(loaded.map.nodes[2].cleared,true);
  }finally{delete globalThis.localStorage;}
});

test('legacy maps migrate without resetting current exploration or owned instances',()=>{
  for(const previousSector of [1,4,10,27]){
    const state=legacyState(previousSector),items=structuredClone(state.items),seed=state.seed;
    state.day=9;state.map.currentId='n2';state.map.nodes[2].visited=true;state.map.nodes[2].cleared=true;state.map.nodes[2].lastActivityDay=7;
    assert.equal(validateState(state),true);
    assert.equal(state.sector,Math.min(previousSector,10));assert.equal(state.map.currentId,'n2');
    assert.equal(state.map.nodes[2].lastActivityDay,7);assert.equal(state.seed,seed);assert.deepEqual(state.items,items);
    assert.deepEqual(Object.keys(state.sectorMaps),[String(state.sector)]);
    assert.equal(state.map.nodes.filter(n=>n.type==='gate').length,state.sector===1||state.sector===10?1:2);
    const once=JSON.stringify(state);assert.equal(validateState(state),true);assert.equal(JSON.stringify(state),once);
  }
});

test('malformed archived maps, nonadjacent gates, and corrupt campaign locks are rejected',()=>{
  const mutations=[
    s=>s.sectorMaps[1].nodes[0]=null,
    s=>s.sectorMaps[1].edges=[],
    s=>s.sectorMaps[1].nodes[0].lastActivityDay=s.day+1,
    s=>s.sectorMaps[1].nodes.find(n=>n.type==='gate').targetSector=8,
    s=>s.sectorMaps[11]=structuredClone(s.map),
    s=>s.campaign.gateRequirements['10']='end',
    s=>s.campaign.storyFlags.done='yes',
    s=>s.sectorMaps=[],
    s=>s.map.nodes.find(n=>n.targetSector===1).targetSector=3,
    s=>s.sector=11,
  ];
  for(const mutate of mutations){const state=createGame(3);jump(state,2);mutate(state);assert.equal(validateState(state),false);}
});

test('an in-progress legacy encounter inherits its migrated sector strength',()=>{
  const state=legacyState(6);state.map.currentId='n2';
  state.encounter={nodeId:'n2',danger:3,bossCount:2,seed:123,escapeAttempted:true};
  assert.equal(validateState(state),true);
  assert.equal(state.encounter.sector,6);assert.equal(state.encounter.enemyScale,getSectorInfo(6).enemyScale);
  assert.equal(state.encounter.escapeAttempted,true);assert.equal(state.encounter.seed,123);
});

test('encounters carry sector scaling and higher-risk sectors pay higher rewards without adding bosses',()=>{
  const rewards=[];
  for(const sector of [1,10]){
    const state=createGame(23);
    for(let next=2;next<=sector;next++)jump(state,next);
    state.map.currentId='n0';assert.equal(moveTo(state,'n2').ok,true);
    assert.equal(state.encounter.sector,sector);assert.equal(state.encounter.enemyScale,getSectorInfo(sector).enemyScale);
    assert.equal(state.encounter.danger,1);assert.equal(state.encounter.bossCount,1);assert.equal(validateState(state),true);
    const result=completeBattle(state,{victory:true,hull:100,kills:20,bosses:1});rewards.push(result);
  }
  assert.equal(rewards[1].credits,Math.round(rewards[0].credits*getSectorInfo(10).rewardScale));
  assert.ok(rewards[1].scrap>rewards[0].scrap);
});
