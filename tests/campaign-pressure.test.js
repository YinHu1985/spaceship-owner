import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign,normalizeCampaignConfig,getCampaignConfig} from '../src/campaign.js';
import {chartDistances} from '../src/routes.js';
import {generateWorld} from '../src/world.js';
import {getCampaignPressureConfig,getCampaignPressureInfo,getOccupationInfo,isLocationServiceAvailable,OCCUPATION_DIFFICULTY} from '../src/campaign-pressure.js';

function fixture(config={},seed=42) {
  const campaign=createCampaign(config),map=generateWorld(seed,1,campaign);
  return {seed,sector:1,campaign,map,sectorMaps:{1:map},npcs:{steps:0},day:1,encounter:null};
}
const custom={preset:'custom',graceSteps:6,intervalSteps:2,restSteps:3};

test('pressure settings have strict boundaries, detached defaults, and map-scaled presets',()=>{
  const standard=normalizeCampaignConfig();
  assert.deepEqual(standard.pressure,{preset:'standard',graceSteps:16,intervalSteps:1,restSteps:6});
  for(const pressure of [null,[],{preset:'unknown'},{preset:null},{unexpected:1},{graceSteps:0},{graceSteps:10001},{graceSteps:2.5},{intervalSteps:0},{intervalSteps:1001},{intervalSteps:'4'},{restSteps:-1},{restSteps:1001},{restSteps:1.5}])assert.equal(normalizeCampaignConfig({pressure}),null);
  assert.deepEqual(normalizeCampaignConfig({pressure:custom}).pressure,custom);
  const large=normalizeCampaignConfig({sectorCount:30,sectorSize:80});
  assert.ok(large.pressure.restSteps>standard.pressure.restSteps);
  assert.ok(large.pressure.graceSteps>standard.pressure.graceSteps);
  assert.equal(large.pressure.graceSteps,69,'three sectors share the lowest difficulty band');
  assert.equal(normalizeCampaignConfig({sectorCount:30,sectorSize:80,pressure:{preset:'urgent'}}).pressure.graceSteps,36);
  assert.deepEqual(normalizeCampaignConfig({sectorCount:30,sectorSize:80,pressure:custom}).pressure,custom);
  const state=fixture();getCampaignPressureConfig(state).graceSteps=999;getCampaignConfig(state).pressure.intervalSteps=999;
  assert.deepEqual(state.campaign.config.pressure,standard.pressure);
  const relaxed=normalizeCampaignConfig({pressure:{preset:'relaxed'}}).pressure,urgent=normalizeCampaignConfig({pressure:{preset:'urgent'}}).pressure;
  assert.ok(relaxed.graceSteps>standard.pressure.graceSteps&&standard.pressure.graceSteps>urgent.graceSteps);
  assert.ok(relaxed.restSteps>standard.pressure.restSteps&&standard.pressure.restSteps>urgent.restSteps);
  const singleCadence=['relaxed','standard','urgent'].map(preset=>normalizeCampaignConfig({mode:'single',pressure:{preset}}).pressure.restSteps);
  assert.deepEqual(singleCadence,[15,6,3],'single maps retain distinct rest periods');
});

test('large standard campaigns allow the shortest route through the first difficulty band before occupation',()=>{
  function shortestPath(map,from,to) {
    const queue=[from],previous=new Map([[from,null]]);
    for(let i=0;i<queue.length;i++) {
      const id=queue[i];if(id===to)break;
      for(const [a,b]of map.edges) {
        const next=a===id?b:b===id?a:null;
        if(next&&!previous.has(next)){previous.set(next,id);queue.push(next);}
      }
    }
    const path=[];for(let id=to;id!==null;id=previous.get(id))path.unshift(id);
    return path;
  }
  for(const seed of [1,5,42,101,293]) {
    const state=fixture({mode:'sectors',sectorCount:30,sectorSize:80},seed);
    let steps=0;
    for(let sector=1;sector<=3;sector++) {
      const map=generateWorld(seed,sector,state),entry=sector===1?'n0':map.nodes.find(n=>n.type==='gate'&&n.targetSector===sector-1).id;
      const exit=map.nodes.find(n=>n.type==='gate'&&n.targetSector===sector+1).id;
      for(const [index,id]of shortestPath(map,entry,exit).entries()) {
        if(sector!==1||index!==0)steps++;
        const node=map.nodes.find(n=>n.id===id);
        assert.equal(node.difficulty,1);
        assert.equal(getOccupationInfo(state,node,sector,{steps}).occupied,false,`seed ${seed}, sector ${sector}, step ${steps}`);
      }
    }
    assert.ok(steps<getCampaignPressureInfo(state).graceSteps);
  }
});

test('occupation schedules advance from weak regions to strong regions with staggered local waves',()=>{
  const state=fixture({pressure:custom}),schedules=[];
  for(let sector=1;sector<=10;sector++) {
    const map=generateWorld(state.seed,sector,state);
    const deadlines=map.nodes.filter(n=>!n.finalBoss).map(node=>getOccupationInfo(state,node,sector).fallAtStep);
    assert.equal(new Set(deadlines).size,3,'one sector is not lost in a single step');
    schedules.push(deadlines);
  }
  for(let i=1;i<schedules.length;i++)assert.ok(Math.max(...schedules[i-1])<Math.min(...schedules[i]));
  assert.equal(Math.min(...schedules[0]),custom.graceSteps);
  const info=getCampaignPressureInfo(state);assert.equal(info.maxWaves,30);assert.equal(info.nextWaveIn,6);assert.equal(info.wave,0);
});

test('even sectors of the same difficulty are taken in sequence from entry to exit',()=>{
  for(const [sectorCount,sectorSize] of [[5,15],[20,15],[30,80]]) {
    const state=fixture({sectorCount,sectorSize,pressure:custom});
    assert.equal(getCampaignPressureInfo(state).maxWaves,sectorCount*3);
    for(let sector=1;sector<=sectorCount;sector++){
      const map=state.sectorMaps[sector]=generateWorld(state.seed,sector,state);
      const entry=sector===1?'n0':map.nodes.find(n=>n.targetSector===sector-1).id;
      const exit=map.nodes.find(n=>n.targetSector===sector+1);
      const distance=chartDistances({...map,edges:map.edges.filter(e=>!e.includes(exit?.id))},entry),first=6+(sector-1)*9;
      // The forward gate is held for the last batch even on a shortcut.
      const depth=n=>distance.get(n.id)??Infinity;
      const sites=map.nodes.filter(n=>!n.finalBoss).sort((a,b)=>depth(a)-depth(b));
      const due=sites.map(n=>getOccupationInfo(state,n,sector).fallAtStep);
      assert.equal(due[0],first);assert.deepEqual([...new Set(due)],[first,first+2,first+4]);
      for(let i=1;i<due.length;i++)assert.ok(due[i]>=due[i-1]);
      if(exit)for(const step of [first,first+2]){
        const fallen=sites.filter((_,i)=>due[i]<=step);
        assert.equal(chartDistances({...map,nodes:fallen},entry).size,fallen.length,'the front cannot skip across a safe gate');
      }
      if(sector<sectorCount)assert.equal(due[sites.findIndex(n=>n.targetSector===sector+1)],first+4);
    }
  }
});

test('single-map advances one travel ring at a time and rests after every third ring',()=>{
  const state=fixture({mode:'single',sectorSize:80,pressure:custom});
  const distances=chartDistances(state.map,'n0');
  const waves=new Set();
  for(const n of state.map.nodes.filter(n=>!n.finalBoss)){
    const d=distances.get(n.id);
    const due=getOccupationInfo(state,n).fallAtStep;
    assert.equal(due,6+2*d+3*Math.floor(d/3));waves.add(due);
  }
  assert.equal(waves.size,getCampaignPressureInfo(state).maxWaves);
});

test('urgent pushes on steps 8–10, rests for three moves, then attacks the next entrance at 14',()=>{
  const state=fixture({start:'mobilize'});
  const before=getCampaignPressureInfo(state);
  assert.equal(before.lastFallStep,64);
  for(const [steps,wave,rest,next] of [[7,0,0,1],[8,1,0,1],[9,2,0,1],[10,3,3,4],[11,3,2,3],[12,3,1,2],[13,3,0,1],[14,4,0,1]]){
    const p=getCampaignPressureInfo(state,{steps});
    assert.deepEqual([p.wave,p.restRemaining,p.nextWaveIn],[wave,rest,next]);
  }
  const levels=Array.from({length:65},(_,steps)=>getCampaignPressureInfo(state,{steps}).difficulty);
  assert.deepEqual([...new Set(levels)],[5,6,7,8,9,10]);
  assert.deepEqual(levels,[...levels].sort((a,b)=>a-b));
  assert.equal(getOccupationInfo(state,state.map.nodes[0],1,{steps:7}).imminent,true);
});

test('occupation previews are stable, pure, and independent of visits, days, inventories and map generation time',()=>{
  const state=fixture({pressure:custom}),node=state.map.nodes.find(n=>n.id==='n0');
  const initial=getOccupationInfo(state,node),saved=JSON.stringify(state);
  assert.equal(getOccupationInfo(state,node,1,{steps:initial.fallAtStep-1}).status,'warning');
  assert.equal(getOccupationInfo(state,node,1,{steps:initial.fallAtStep}).status,'occupied');
  assert.equal(JSON.stringify(state),saved);
  state.day=999;node.visited=true;node.cleared=true;state.credits=900000;state.items=[{type:'beam'}];
  assert.deepEqual(getOccupationInfo(state,node),initial);
  state.npcs.steps=100;
  const early=generateWorld(state.seed,8,state),late=generateWorld(state.seed,8,state);
  assert.deepEqual(early.nodes.map(n=>getOccupationInfo(state,n,8)),late.nodes.map(n=>getOccupationInfo(state,n,8)));
  assert.ok(late.nodes.every(n=>getOccupationInfo(state,n,8).occupied));
  assert.equal(getOccupationInfo(state,node).difficulty,OCCUPATION_DIFFICULTY);
  assert.equal(node.difficulty,1,'occupying a weak system does not rewrite its economic level');
});

test('service access requires a victory clearance for exactly the occupied current visit',()=>{
  const state=fixture({pressure:custom}),node=state.map.nodes.find(n=>n.id===state.map.currentId);
  assert.equal(isLocationServiceAvailable(state),true);
  state.npcs.steps=getOccupationInfo(state,node).fallAtStep;
  assert.equal(isLocationServiceAvailable(state),false);
  state.campaign.occupationClearance={sector:1,nodeId:node.id,step:state.npcs.steps};
  assert.equal(isLocationServiceAvailable(state),true);
  state.encounter={occupation:true};assert.equal(isLocationServiceAvailable(state),false);state.encounter=null;
  state.campaign.emergencyShelter=true;assert.equal(isLocationServiceAvailable(state),false);delete state.campaign.emergencyShelter;
  const neighbor=state.map.nodes.find(n=>n.id!==node.id);state.map.currentId=neighbor.id;
  assert.equal(getOccupationInfo(state,node).clearedVisit,false,'a remote port never inherits the current visit permit');
  state.map.currentId=node.id;state.npcs.steps++;assert.equal(isLocationServiceAvailable(state),false,'returning in a later step requires a new victory');
});

test('turning pressure off and defeating the final AI unlock occupied services without mutating stocks',()=>{
  const off=fixture({pressure:{preset:'off'}});off.npcs.steps=999999;
  assert.equal(getCampaignPressureInfo(off).enabled,false);assert.equal(getCampaignPressureInfo(off).nextWaveIn,null);
  assert.ok(off.map.nodes.every(n=>!getOccupationInfo(off,n).occupied));assert.equal(isLocationServiceAvailable(off),true);
  const state=fixture({pressure:custom});state.npcs.steps=100;state.shops={example:[{id:'old-stock',type:'beam'}]};
  assert.equal(isLocationServiceAvailable(state),false);
  const stocks=JSON.stringify(state.shops);state.campaign.finalBossDefeated=true;
  assert.equal(getCampaignPressureInfo(state).completed,true);assert.equal(getCampaignPressureInfo(state).enabled,false);
  assert.equal(getOccupationInfo(state,state.map.nodes[0]).status,'liberated');assert.equal(isLocationServiceAvailable(state),true);
  assert.equal(JSON.stringify(state.shops),stocks);
});

test('the final objective remains its dedicated final battle instead of an ordinary occupation fight',()=>{
  const state=fixture({mode:'single',sectorCount:1,sectorSize:50,pressure:custom});state.npcs.steps=10000;
  const final=state.map.nodes.find(n=>n.finalBoss),info=getOccupationInfo(state,final);
  assert.equal(info.occupied,false);assert.equal(info.warning,false);assert.equal(info.fallAtStep,null);
});
