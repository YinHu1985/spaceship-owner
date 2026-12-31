import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/domain.js';
import { hasInvestigationSignal, rememberInvestigationSignals } from '../src/intel.js';
import { createOwnedItem } from '../src/item-instances.js';
import { suggestedPlacement, previewLoadout } from '../src/loadout-preview.js';
import { chartDistances, findRoute } from '../src/routes.js';

// These fixtures rely on the one- and two-hop neighbors of the square layout.
const open = (seed=13) => G.createGame(seed,{ruleset:'open',sectorSize:50,sectorCount:3,chartShape:'square'});
const ok = result => assert.ok(result.ok,result.message);
const json = s => JSON.parse(JSON.stringify(s));
const reload = s => {
  const next=json(s);
  assert.ok(G.validateState(next));
  return next;
};
const siteAt = (s,hops) => {
  const distances=chartDistances(s.map,s.map.currentId);
  const site=s.map.nodes.find(n=>n.investigationMode==='once' && distances.get(n.id)===hops);
  assert.ok(site);
  return site;
};
const nodeAt = (s,id) => s.map.nodes.find(n=>n.id===id);
function fly(s,id) {
  for(const next of findRoute(s.map,id).slice(1)) {
    ok(G.moveTo(s,next));
    while(s.encounter)ok(G.completeBattle(s,{victory:true,hull:s.hull}));
    if(s.pendingLoot.length)ok(G.discardPendingLoot(s));
  }
}

test('one-time signals survive leaving sensor range and reload, then disappear on investigation',()=>{
  let s=open();
  const first=siteAt(s,1), second=siteAt(s,2), home=s.map.currentId;
  assert.equal(first.investigationDiscovered,true);
  assert.equal(G.isKnownLocation(s,first),false);
  assert.equal(second.investigationDiscovered,undefined);
  ok(G.moveTo(s,first.id));
  assert.equal(hasInvestigationSignal(s,second),true);
  assert.equal(second.visited,false);
  ok(G.moveTo(s,home));
  s=reload(s);
  const remote=nodeAt(s,second.id);
  assert.equal(G.getIntelSource(s,remote),'unknown');
  assert.equal(hasInvestigationSignal(s,remote),true);
  assert.equal(G.isKnownLocation(s,remote),false);
  ok(G.moveTo(s,first.id));
  ok(G.investigate(s));
  assert.equal(hasInvestigationSignal(s,nodeAt(s,first.id)),false);
  s=reload(s);
  assert.equal(hasInvestigationSignal(s,nodeAt(s,first.id)),false);
  assert.equal(hasInvestigationSignal(s,nodeAt(s,second.id)),true);
  assert.ok(s.map.nodes.every(n=>n.investigationMode==='once' || !('investigationDiscovered' in n)));
});

test('reading and rejected movement are inert, older saves retain visits and capture the departing scan',()=>{
  const s=open(), first=siteAt(s,1), other=siteAt(s,2);
  delete first.investigationDiscovered;
  other.visited=true;
  const before=structuredClone(s);
  assert.equal(hasInvestigationSignal(s,first),false);
  assert.equal(hasInvestigationSignal(s,other),true);
  G.getInvestigationInfo(s,first);
  G.getArrivalInfo(s,first);
  G.getGateArrivalInfo(s,s.map.nodes.find(n=>n.type==='gate'));
  assert.equal(G.moveTo(s,other.id).ok,false);
  assert.deepEqual(s,before);
  const old=reload(s);
  assert.equal(nodeAt(old,first.id).investigationDiscovered,true);
  assert.equal(hasInvestigationSignal(old,nodeAt(old,other.id)),true);
  const next=s.map.nodes.find(n=>n.type==='station' && G.isLiveLocation(s,n) && n.id!==s.map.currentId);
  ok(G.moveTo(s,next.id));
  assert.equal(G.isLiveLocation(s,first),false);
  assert.equal(first.investigationDiscovered,true);
});

test('a scanner preview reveals nothing, enabling the installed module records the newly scanned sites',()=>{
  const s=open(7), site=siteAt(s,2), item=createOwnedItem(s,'scanner');
  s.pendingLoot.push(item);
  ok(G.collectAllLoot(s));
  const placement=suggestedPlacement(s,item.id);
  assert.ok(placement);
  const before=structuredClone(s);
  ok(previewLoadout(s,item.id,placement));
  assert.deepEqual(s,before);
  ok(G.setItemMode(s,item.id,'off'));
  ok(G.runShipCommand(s,s.ship.id,G.dropEquipment,item.id,placement.x,placement.y,placement.rotation));
  assert.equal(hasInvestigationSignal(s,site),false);
  ok(G.setItemMode(s,item.id,'on'));
  assert.equal(site.investigationDiscovered,true);
  ok(G.setItemMode(s,item.id,'off'));
  ok(G.toCargo(s,item.id));
  assert.equal(G.isLiveLocation(s,site),false);
  assert.equal(hasInvestigationSignal(s,site),true);
  const restored=reload(s);
  assert.equal(hasInvestigationSignal(restored,nodeAt(restored,site.id)),true);
});

test('only the current flagship scans after upgrades and a flagship change',()=>{
  const s=open(7), site=siteAt(s,2), original=s.ship.id;
  s.credits=50000;
  s.fleet.parts.carrier=10;
  const purchase=G.buyShip(s,'carrier');
  ok(purchase);
  for(let i=0;i<2;i++)ok(G.runShipCommand(s,purchase.shipId,G.upgrade,'scanner'));
  assert.equal(G.getScanRange(G.getShipLoadout(s,purchase.shipId)),2);
  assert.equal(hasInvestigationSignal(s,site),false);
  const normal=structuredClone(s);
  ok(G.upgrade(normal,'scanner'));
  assert.equal(hasInvestigationSignal(normal,nodeAt(normal,site.id)),false);
  ok(G.upgrade(normal,'scanner'));
  assert.equal(hasInvestigationSignal(normal,nodeAt(normal,site.id)),true);
  ok(G.pilotShip(s,purchase.shipId));
  assert.equal(hasInvestigationSignal(s,site),true);
  ok(G.pilotShip(s,original));
  assert.equal(G.isLiveLocation(s,site),false);
  assert.equal(hasInvestigationSignal(s,site),true);
  reload(s);
});

test('a gate crossing records unvisited signals on the arrival chart and leaves them there',()=>{
  const s=open(1);
  fly(s,s.map.nodes.find(n=>n.targetSector===2).id);
  ok(G.newSector(s));
  const remote=siteAt(s,1);
  assert.equal(remote.visited,false);
  assert.equal(remote.investigationDiscovered,true);
  ok(G.newSector(s));
  const loaded=reload(s), map=loaded.sectorMaps[2];
  assert.ok(hasInvestigationSignal(loaded,map.nodes.find(n=>n.id===remote.id),map));
  assert.equal(loaded.sector,1);
});

test('temporary exploration writes no flags, rescue restores the permanent chart scan',()=>{
  const s=open(), first=siteAt(s,1);
  const {instance}=G.createInstance(s,{kind:'ruins'});
  ok(G.setDocked(s,false));
  ok(G.enterInstance(s,instance.id));
  ok(G.moveTo(s,'n1'));
  assert.ok(s.map.nodes.every(n=>!('investigationDiscovered' in n) && !hasInvestigationSignal(s,n)));
  delete first.investigationDiscovered;
  const loaded=reload(s);
  ok(G.completeBattle(loaded,{victory:false}));
  assert.equal(loaded.map.currentId,'n0');
  assert.equal(nodeAt(loaded,first.id).investigationDiscovered,true);
  reload(loaded);
});

test('only fogged, partially known permanent maps need to store one-time discoveries',()=>{
  const s=open();
  for(const value of ['true',1,false,null]){
    const copy=json(s);
    siteAt(copy,1).investigationDiscovered=value;
    assert.equal(G.validateState(copy),false);
  }
  const copy=json(s);
  copy.map.nodes.find(n=>n.investigationMode==='repeat').investigationDiscovered=true;
  assert.equal(G.validateState(copy),false);
  const {instance}=G.createInstance(s);
  instance.map.nodes[1].investigationDiscovered=true;
  assert.equal(G.validateState(json(s)),false);
  const invasion=G.createGame(13,{sectorSize:50});
  const before=structuredClone(invasion);
  rememberInvestigationSignals(invasion);
  assert.deepEqual(invasion,before);
  invasion.map.nodes.find(n=>n.investigationMode==='once').investigationDiscovered=true;
  assert.equal(G.validateState(json(invasion)),false);
  const fogged=G.createGame(13,{sectorSize:50,fullExploration:false,fogOfWar:true});
  const target=fogged.map.nodes.find(n=>n.investigationMode==='once');
  const near=fogged.map.edges.find(edge=>edge.includes(target.id)).find(id=>id!==target.id);
  fogged.map.currentId=near;
  rememberInvestigationSignals(fogged);
  assert.equal(target.investigationDiscovered,true);
  fogged.map.currentId='n0';
  assert.equal(nodeAt(reload(fogged),target.id).investigationDiscovered,true);
});
