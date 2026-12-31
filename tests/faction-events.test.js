import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/domain.js';
import { renderEvent } from '../src/ui/views/events.js';

const open = () => G.createGame(3,{ruleset:'open',sectorCount:3,sectorSize:50});
const visit = (s,facility='shop',selection=null) => G.visitEvent(s,{trigger:'location-enter',nodeId:'n0',facility},selection);
const load = s => {
  const clone=JSON.parse(JSON.stringify(s));
  assert.equal(G.validateState(clone),true);
  return clone;
};

test('both campaigns share faction offers filtered by local government and reputation even on a reused preview',()=>{
  assert.equal(visit(G.createGame(3),'yard').event.id,'reconciliation');
  const s=open(),{event}=visit(s);
  assert.equal(event.id,'impounded_ship');
  G.setTerritoryControl(s,s.map.nodes[0],'guild');
  assert.equal(visit(s).event,null);
  G.setTerritoryControl(s,s.map.nodes[0],'federation');
  G.changeFactionStanding(s,'federation',-25);
  const before=structuredClone(s);
  assert.equal(visit(s,'shop',{key:event.key,choiceId:'bond'}).ok,false);
  assert.deepEqual(s,before);
  assert.equal(visit(s).event,null);
});

test('previews give both bounded changes, and rewards and costs settle only once across a save',()=>{
  let s=open();
  G.changeFactionStanding(s,'federation',99);
  G.changeFactionStanding(s,'guild',-98);
  const before=structuredClone(s);
  const {event}=visit(s);
  const search=event.choices.find(c=>c.id==='search');
  assert.deepEqual(search.standing,{federation:1,guild:-2});
  const html=renderEvent(event,s.ship);
  assert.match(html,/边境联邦 \+1/);
  assert.match(html,/星际商会 -2/);
  assert.deepEqual(s,before);
  const choice={key:event.key,choiceId:'search',standing:{federation:90}};
  const result=visit(s,'shop',choice);
  assert.equal(result.ok,true);
  assert.match(result.receiptMessage,/声望 -2/);
  s=load(s);
  assert.equal(G.getFactionStanding(s,'federation'),100);
  assert.equal(G.getFactionStanding(s,'guild'),-100);
  assert.equal(visit(s).event,null);
  const after=structuredClone(s);
  assert.equal(visit(s,'shop',choice).ok,false);
  assert.deepEqual(s,after);
});

test('a penniless captain hostile to both factions can restore relations for free at the shipyard',()=>{
  const s=open();
  s.credits=0;
  for(const id of ['federation','guild'])G.changeFactionStanding(s,id,-25);
  const {event}=visit(s,'yard');
  const before=structuredClone(s);
  assert.equal(visit(s,'yard',{key:event.key,choiceId:'aid'}).ok,false);
  assert.deepEqual(s,before);
  assert.ok(visit(s,'yard',{key:event.key,choiceId:'help'}).ok);
  assert.equal(s.credits,0);
  for(const id of ['federation','guild'])assert.equal(G.getFactionStanding(s,id),-24);
  G.restAtInn(s,1);
  assert.ok(visit(s,'yard').event);
  load(s);
});

test('taking the city survey creates one real board contract and no upfront reward, losing its entrance settles it once',()=>{
  let s=open();
  const {event}=visit(s);
  const option=event.choices.find(c=>c.id==='survey');
  const mission=G.getContractBoard(s).offers.find(o=>o.kind==='mission');
  assert.equal(option.contractId,mission.id);
  assert.ok(option.contractTerms.includes(String(mission.deadline)));
  const credits=s.credits;
  assert.equal(visit(s,'shop',{key:event.key,choiceId:'survey'}).contractId,mission.id);
  s=load(s);
  assert.equal(G.getFactionStanding(s,mission.factionId),0);
  assert.equal(G.acceptContract(s,mission.id).ok,false);
  const site=G.getInstances(s).find(r=>r.contractId===mission.id);
  assert.deepEqual(site.entry,G.currentLocation(s));
  assert.equal(G.closeInstance(s,site.id),true);
  assert.equal(G.closeInstance(s,site.id),false);
  assert.equal(G.getActiveContracts(s).length,0);
  assert.equal(s.credits,credits);
  assert.equal(s.contracts.history.length,1);
  assert.equal(s.contracts.history[0].status,'failed');
  assert.equal(G.getFactionStanding(s,mission.factionId),s.contracts.history[0].delta);
  load(s);
});

test('the last hop previews a hostile interception caused by an expiring shipment without settling it early',async()=>{
  const {renderStarMap}=await import('../src/ui/views/star-chart.js');
  const s=G.createGame(1,{ruleset:'open',sectorCount:3,sectorSize:50});
  const offer=G.getContractBoard(s).offers.find(o=>o.kind==='freight');
  assert.ok(G.acceptContract(s,offer.id).ok);
  G.changeFactionStanding(s,offer.factionId,-20);
  while(s.day<offer.deadline)assert.ok(G.restAtInn(s,Math.min(12,offer.deadline-s.day)).ok);
  G.setDocked(s,false);
  const neighbor=s.map.nodes.find(node=>s.map.edges.some(e=>e.includes(node.id)&&e.includes('n0')) &&
    node.id!=='n0' && G.getArrivalInfo(s,node).troops.some(t=>t.present&&t.factionId===offer.factionId));
  const before=structuredClone(s);
  assert.equal(G.getArrivalInfo(s,neighbor).threat,null);
  const forecast=G.getArrivalInfo(s,neighbor,{day:offer.deadline+1});
  assert.ok(forecast.turningHostile);
  assert.equal(forecast.threat.factionId,offer.factionId);
  assert.match(renderStarMap(s,neighbor.id),/途中委托超时，阵营将转为敌对/);
  assert.deepEqual(s,before);
  const {encounter}=G.moveTo(s,neighbor.id);
  assert.equal(encounter.troopId,forecast.threat.troopId);
  assert.equal(encounter.difficulty,forecast.threat.difficulty);
  assert.equal(G.getFactionStanding(s,offer.factionId),-25);
  assert.equal(s.contracts.history[0].status,'failed');
  load(s);
});
