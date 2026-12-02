import test from 'node:test';
import assert from 'node:assert/strict';
import {createCampaign,normalizeCampaignConfig,getCampaignConfig} from '../src/campaign.js';
import {generateWorld} from '../src/world.js';
import {getCampaignPressureConfig,getCampaignPressureInfo,getOccupationInfo,isLocationServiceAvailable,OCCUPATION_DIFFICULTY} from '../src/campaign-pressure.js';

function fixture(config={},seed=42) {
  const campaign=createCampaign(config),map=generateWorld(seed,1,campaign);
  return {seed,sector:1,campaign,map,sectorMaps:{1:map},npcs:{steps:0},day:1,encounter:null};
}
const custom={preset:'custom',graceSteps:6,intervalSteps:2};

test('pressure settings have strict boundaries, detached defaults, and map-scaled presets',()=>{
  const standard=normalizeCampaignConfig();
  assert.deepEqual(standard.pressure,{preset:'standard',graceSteps:16,intervalSteps:3});
  for(const pressure of [null,[],{preset:'unknown'},{preset:null},{unexpected:1},{graceSteps:0},{graceSteps:10001},{graceSteps:2.5},{intervalSteps:0},{intervalSteps:1001},{intervalSteps:'4'}])assert.equal(normalizeCampaignConfig({pressure}),null);
  assert.deepEqual(normalizeCampaignConfig({pressure:custom}).pressure,custom);
  const large=normalizeCampaignConfig({sectorCount:30,sectorSize:80});
  assert.ok(large.pressure.intervalSteps>standard.pressure.intervalSteps);
  assert.ok(large.pressure.graceSteps>standard.pressure.graceSteps);
  assert.equal(large.pressure.graceSteps,69,'three sectors share the lowest difficulty band');
  assert.equal(normalizeCampaignConfig({sectorCount:30,sectorSize:80,pressure:{preset:'urgent'}}).pressure.graceSteps,36);
  assert.deepEqual(normalizeCampaignConfig({sectorCount:30,sectorSize:80,pressure:custom}).pressure,custom);
  const state=fixture();getCampaignPressureConfig(state).graceSteps=999;getCampaignConfig(state).pressure.intervalSteps=999;
  assert.deepEqual(state.campaign.config.pressure,standard.pressure);
  const relaxed=normalizeCampaignConfig({pressure:{preset:'relaxed'}}).pressure,urgent=normalizeCampaignConfig({pressure:{preset:'urgent'}}).pressure;
  assert.ok(relaxed.graceSteps>standard.pressure.graceSteps&&standard.pressure.graceSteps>urgent.graceSteps);
  assert.ok(relaxed.intervalSteps>standard.pressure.intervalSteps&&standard.pressure.intervalSteps>urgent.intervalSteps);
  const singleCadence=['relaxed','standard','urgent'].map(preset=>normalizeCampaignConfig({mode:'single',pressure:{preset}}).pressure.intervalSteps);
  assert.deepEqual(singleCadence,[3,2,1],'small maps retain distinct preset advance frequencies');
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

test('single-map and non-ten-sector campaigns order occupation by the same base difficulty bands',()=>{
  for(const config of [{mode:'single',sectorCount:1,sectorSize:80},{mode:'sectors',sectorCount:5,sectorSize:15},{mode:'sectors',sectorCount:20,sectorSize:15}]) {
    const state=fixture({...config,pressure:custom}),bands=new Map();
    for(let sector=1;sector<=config.sectorCount;sector++)for(const node of generateWorld(state.seed,sector,state).nodes) {
      if(node.finalBoss)continue;
      const info=getOccupationInfo(state,node,sector);
      if(!bands.has(info.baseDifficulty))bands.set(info.baseDifficulty,[]);
      bands.get(info.baseDifficulty).push(info.fallAtStep);
    }
    const sorted=[...bands.entries()].sort((a,b)=>a[0]-b[0]);
    for(let i=1;i<sorted.length;i++)assert.ok(Math.max(...sorted[i-1][1])<Math.min(...sorted[i][1]));
    assert.equal(getCampaignPressureInfo(state).maxWaves,bands.size*3);
  }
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
