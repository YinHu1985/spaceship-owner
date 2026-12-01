import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_CAMPAIGN_CONFIG,MAP_SIZE_OPTIONS,normalizeCampaignConfig,getCampaignConfig,getSectorCount,getSectorInfo,getLocationInfo,createCampaign,getGateAccess} from '../src/campaign.js';
import {generateWorld,ensureWorldMetadata,expectedSectorNodeCount,SPECIALTY_GOODS} from '../src/world.js';

function reachable(map) {
  const seen=new Set([map.originId]),queue=[map.originId];
  while(queue.length){const id=queue.shift();for(const[a,b]of map.edges){const next=a===id?b:b===id?a:null;if(next&&!seen.has(next)){seen.add(next);queue.push(next);}}}
  return seen;
}

test('campaign configuration has strict bounds, mode-specific sizes and isolated defaults',()=>{
  assert.deepEqual(normalizeCampaignConfig(),DEFAULT_CAMPAIGN_CONFIG);
  assert.deepEqual(normalizeCampaignConfig({mode:'single'}),{mode:'single',sectorCount:1,sectorSize:80});
  for(const value of [null,[],{mode:'unknown'},{mode:'single',sectorCount:2},{sectorCount:1},{sectorCount:31},{sectorCount:'5'},{sectorSize:17},{mode:'sectors',sectorSize:120},{mode:'single',sectorSize:15},{unexpected:true}])assert.equal(normalizeCampaignConfig(value),null);
  const campaign=createCampaign({sectorCount:20,sectorSize:50}),state={campaign};
  assert.equal(getSectorCount(state),20);assert.equal(getCampaignConfig(campaign).sectorSize,50);
  getCampaignConfig(state).sectorCount=2;assert.equal(campaign.config.sectorCount,20);
  assert.equal(campaign.finalBossDefeated,false);
  assert.throws(()=>createCampaign({sectorCount:99}));
});

test('five and twenty sector campaigns cover the same ten difficulty levels at the requested cadence',()=>{
  assert.deepEqual(Array.from({length:5},(_,i)=>getSectorInfo(i+1,{sectorCount:5,mode:'sectors',sectorSize:15}).difficulty),[2,4,6,8,10]);
  const twenty=Array.from({length:20},(_,i)=>getSectorInfo(i+1,{sectorCount:20,mode:'sectors',sectorSize:30}));
  assert.deepEqual(twenty.map(s=>s.difficulty),Array.from({length:10},(_,i)=>[i+1,i+1]).flat());
  assert.equal(twenty[0].enemyScale,1);assert.equal(twenty.at(-1).enemyScale,3.88);assert.equal(twenty.at(-1).rewardScale,6.4);
  assert.equal(new Set(twenty.map(s=>s.name)).size,20);
  assert.equal(getSectorInfo(21,{sectorCount:20,mode:'sectors',sectorSize:30}).id,1);
});

test('expanded sector charts have exact chosen sizes, connected local loops, safe trading ports and adjacent gates',()=>{
  for(const sectorSize of MAP_SIZE_OPTIONS.sectors)for(const sectorCount of [2,5,20,30])for(const sector of [1,Math.ceil(sectorCount/2),sectorCount]) {
    const config={mode:'sectors',sectorCount,sectorSize},map=generateWorld(293,sector,config);
    assert.equal(map.nodes.length,expectedSectorNodeCount(sector,config));assert.equal(reachable(map).size,map.nodes.length);
    assert.equal(new Set(map.nodes.map(n=>n.id)).size,map.nodes.length);
    assert.ok(map.edges.length>map.nodes.length);
    assert.deepEqual(map.nodes.filter(n=>n.type==='gate').map(n=>n.targetSector).sort((a,b)=>a-b),[sector-1,sector+1].filter(s=>s>=1&&s<=sectorCount));
    assert.ok(map.nodes.filter(n=>n.type==='station').length>=3);
    assert.deepEqual([...new Set(map.nodes.filter(n=>n.type==='station').flatMap(n=>n.specialties))].sort(),[...SPECIALTY_GOODS].sort());
    for(const node of map.nodes){assert.ok(node.x>=8&&node.x<=92&&node.y>=8&&node.y<=92);assert.ok(map.edges.filter(edge=>edge.includes(node.id)).length>=2);if(node.type==='station')assert.equal(node.danger,0);}
    assert.equal(map.nodes.filter(n=>n.finalBoss).length,sector===sectorCount?1:0);
    assert.deepEqual(map,generateWorld(293,sector,config));
  }
});

test('single sector difficulty is monotone with chart distance and the final objective is at the far edge',()=>{
  for(const sectorSize of MAP_SIZE_OPTIONS.single)for(const seed of [7,81,941]) {
    const config={mode:'single',sectorCount:1,sectorSize},map=generateWorld(seed,1,config),home=map.nodes.find(n=>n.id===map.originId);
    const state={sector:1,campaign:createCampaign(config),map};
    assert.equal(map.nodes.length,sectorSize);assert.equal(reachable(map).size,sectorSize);assert.equal(map.nodes.filter(n=>n.type==='gate').length,0);
    assert.equal(home.type,'station');assert.equal(home.difficulty,1);assert.equal(home.x,8);
    const byDistance=[...map.nodes].sort((a,b)=>Math.hypot(a.x-home.x,a.y-home.y)-Math.hypot(b.x-home.x,b.y-home.y));
    for(let i=1;i<byDistance.length;i++)assert.ok(byDistance[i].difficulty>=byDistance[i-1].difficulty);
    assert.deepEqual([...new Set(map.nodes.map(n=>n.difficulty))].sort((a,b)=>a-b),[1,2,3,4,5,6,7,8,9,10]);
    assert.equal(byDistance.at(-1).finalBoss,true);assert.equal(byDistance.at(-1).difficulty,10);assert.equal(byDistance.at(-1).type,'combat');
    assert.equal(getLocationInfo(state,home).enemyScale,1);assert.equal(getLocationInfo(state,byDistance.at(-1)).enemyScale,3.88);
    map.nodes[2].difficulty=999;ensureWorldMetadata(map,seed,1,config);assert.ok(map.nodes[2].difficulty<=10,'imported difficulty is derived from geometry');
    const once=structuredClone(map);ensureWorldMetadata(map,seed,1,config);assert.deepEqual(map,once);
  }
});

test('final objective migration preserves exploration and gate locks remain bidirectional at configurable endpoints',()=>{
  const config={mode:'sectors',sectorCount:5,sectorSize:15},map=generateWorld(45,5,config);
  const boss=map.nodes.find(n=>n.finalBoss);boss.visited=true;boss.cleared=true;boss.lastActivityDay=20;
  delete map.finalBossVersion;delete boss.finalBoss;
  ensureWorldMetadata(map,45,5,config);assert.equal(boss.finalBoss,true);assert.equal(boss.visited,true);assert.equal(boss.cleared,true);assert.equal(boss.lastActivityDay,20);
  const campaign=createCampaign(config);campaign.gateRequirements[4]='ready';
  const state={sector:4,campaign};
  assert.equal(getGateAccess(state,{type:'gate',targetSector:3}).open,true);
  assert.equal(getGateAccess(state,{type:'gate',targetSector:5}).open,false);
  campaign.storyFlags.ready=true;assert.equal(getGateAccess(state,{type:'gate',targetSector:5}).open,true);
  assert.equal(getGateAccess({...state,sector:5},{type:'gate',targetSector:6}).open,false);
});
