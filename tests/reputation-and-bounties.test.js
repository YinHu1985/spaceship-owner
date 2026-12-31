import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/domain.js';
import { findRoute } from '../src/routes.js';
import { advanceWorldTime } from '../src/campaign-operations.js';
import { NPC_REFRESH_STEPS } from '../src/npcs.js';

const open={ruleset:'open'};
const ok=result=>assert.ok(result.ok,result.message);
const copy=s=>JSON.parse(JSON.stringify(s));
function load(s) {
  const restored=copy(s);
  assert.ok(G.validateState(restored));
  return restored;
}
const offers=s=>G.getContractBoard(s).offers;
const offer=(s,kind)=>offers(s).find(job=>job.kind===kind);
const gate=s=>s.map.nodes.find(n=>n.wardenId);
const site=s=>s.map.nodes.find(n=>n.id===gate(s).wardenId);
function approach(s,id) {
  const path=findRoute(s.map,id);
  for(const next of path.slice(1)) {
    ok(G.moveTo(s,next));
    if(next===id)return;
    while(s.encounter)ok(G.completeBattle(s,{victory:true,hull:110}));
    if(s.pendingLoot.length)ok(G.discardPendingLoot(s));
  }
}
function atGate() {
  const s=G.createGame(73,open);
  ok(G.setDocked(s,false));
  approach(s,gate(s).id);
  return load(s);
}

test('both modes issue low, matching and stretch work independently of faction, elapsed time and fleet',()=>{
  for(const config of [open,{}]) {
    const s=G.createGame(128,config);
    assert.deepEqual(G.getReputation(s),{points:10,level:2});
    assert.deepEqual(offers(s).map(j=>j.difficulty).sort(),[1,2,2,2,3]);
    const before=copy(offers(s));
    ok(G.changeFactionStanding(s,'federation',70));
    assert.deepEqual(copy(offers(s)),before);
    const early=offer(s,'hunt');
    s.campaign.reputation=70;
    assert.deepEqual(offers(s).map(j=>j.difficulty).sort(),[7,8,8,8,9]);
    assert.ok(offer(s,'hunt').credits>early.credits);
    assert.deepEqual(copy(offers(load(s))),copy(offers(s)));
    for(const points of [0,100]) {
      s.campaign.reputation=points;
      assert.ok(offers(s).every(o=>o.difficulty>=1&&o.difficulty<=10));
    }
    const old=copy(s);
    delete old.campaign.reputation;
    assert.equal(G.getReputation(load(old)).points,10);
    for(const bad of [-1,101,4.2,null,'25']) {
      const malformed=copy(s);
      malformed.campaign.reputation=bad;
      assert.equal(G.validateState(malformed),false);
    }
  }
});

test('a failed contract lowers future grades without changing signed prices, routes, or combat',()=>{
  for(const config of [open,{pressure:{preset:'off'}}]) {
    let s=G.createGame(34,config);
    s.campaign.reputation=40;
    const hunt=offer(s,'hunt'),freight=offer(s,'freight'),purchase=offer(s,'purchase');
    ok(G.acceptContract(s,hunt.id));
    ok(G.acceptContract(s,freight.id));
    ok(G.cancelContract(s,freight.id));
    assert.deepEqual(G.getReputation(s),{points:35,level:4});
    assert.equal(offer(s,'purchase').difficulty,purchase.difficulty-1);
    assert.equal(G.cancelContract(s,freight.id).ok,false);
    s=load(s);
    const active=G.getActiveContract(s,hunt.id);
    assert.equal(active.credits,hunt.credits);
    assert.equal(active.difficulty,hunt.difficulty);
    const corrupted=copy(s);
    corrupted.contracts.active[0].difficulty++;
    assert.equal(G.validateState(corrupted),false);
    ok(G.setDocked(s,false));
    ok(G.enterInstance(s,active.instanceId));
    for(const node of s.map.nodes) {
      const threat=G.getArrivalInfo(s,node).threat;
      if(threat)assert.equal(threat.difficulty,hunt.difficulty);
    }
    approach(s,'n5');
    assert.equal(s.encounter.difficulty,hunt.difficulty);
    s=load(s);
    assert.equal(s.encounter.troopId,'hunt');
    ok(G.completeBattle(s,{victory:true,hull:100}));
    assert.equal(G.getReputation(s).points,35);
    ok(G.discardPendingLoot(s));
    ok(G.leaveInstance(s));
    ok(G.deliverContract(s,hunt.id));
    assert.equal(G.getReputation(s).points,35+hunt.reputationBonus);
    assert.equal(load(s).contracts.history[0].reputationDelta,hunt.reputationBonus);
    assert.equal(G.deliverContract(s,hunt.id).ok,false);
  }
});

test('a hunt can be retried after escape, but defeat and timeouts each charge reputation only once',()=>{
  const s=G.createGame(51,open);
  const hunt=offer(s,'hunt');
  ok(G.acceptContract(s,hunt.id));
  const job=G.getActiveContract(s,hunt.id);
  ok(G.setDocked(s,false));
  ok(G.enterInstance(s,job.instanceId));
  approach(s,'n5');
  ok(G.completeBattle(s,{escaped:true,hull:100}));
  assert.ok(G.getActiveContract(s,hunt.id).hunting);
  assert.equal(G.getReputation(s).points,10);
  ok(G.leaveInstance(s));
  ok(G.enterInstance(s,job.instanceId));
  approach(s,'n5');
  ok(G.completeBattle(s,{victory:false,hull:0}));
  assert.equal(G.getReputation(s).points,5);
  assert.equal(s.instances.records[job.instanceId],undefined);
  assert.equal(s.contracts.history[0].reason,'清剿目标战败');
  advanceWorldTime(s,40);
  assert.equal(load(s).contracts.history.length,1);
  const freight=offer(s,'freight');
  ok(G.acceptContract(s,freight.id));
  advanceWorldTime(s,freight.deadline-s.day+1);
  assert.equal(G.getReputation(s).points,0);
  assert.equal(load(s).contracts.history[0].reputationDelta,-5);
  assert.deepEqual(G.checkContractFailures(s),[]);
});

test('the same boss, encounter and combat loot exist with a signed, abandoned or never accepted bounty',()=>{
  const base=atGate();
  const posting=offer(base,'bounty');
  assert.ok(posting.fixed);
  assert.equal(posting.deadline,null);
  const results=[];
  for(const status of ['unsigned','cancelled','signed']) {
    let s=load(base);
    const standing=G.getFactionStanding(s,posting.factionId);
    const rep=G.getReputation(s).points;
    assert.deepEqual(G.getMarkedEnemies(s,site(s)),[]);
    if(status!=='unsigned') {
      ok(G.acceptContract(s,posting.id));
      s=load(s);
      assert.equal(G.getMarkedEnemies(s,site(s))[0].id,'warden');
      assert.equal(site(s).visited,false);
      assert.equal(G.acceptContract(s,posting.id).ok,false);
      if(status==='cancelled') {
        ok(G.cancelContract(s,posting.id));
        assert.deepEqual(G.getMarkedEnemies(s,site(s)),[]);
        assert.deepEqual(site(s),site(base));
      }
    }
    const previousOffer=offer(s,'bounty');
    advanceWorldTime(s,NPC_REFRESH_STEPS*2);
    s=load(s);
    approach(s,site(s).id);
    assert.equal(s.encounter.troopId,'warden');
    const encounter=copy(s.encounter);
    s=load(s);
    const battle=G.completeBattle(s,{victory:true,hull:105,kills:12});
    ok(battle);
    assert.ok(battle.credits>0 && s.pendingLoot.length>0);
    results.push({encounter,credits:battle.credits,scrap:battle.scrap,loot:copy(s.pendingLoot)});
    assert.deepEqual(G.getMarkedEnemies(s,site(s)),[]);
    assert.equal(G.getReputation(s).points,rep);
    assert.equal(G.getFactionStanding(s,posting.factionId),standing);
    ok(G.discardPendingLoot(s));
    s=load(s);
    approach(s,gate(s).id);
    assert.equal(offer(s,'bounty'),undefined);
    if(status==='signed') {
      const before=s.credits;
      ok(G.deliverContract(s,posting.id));
      assert.equal(s.credits-before,posting.credits);
      assert.equal(G.getReputation(s).points,rep+posting.reputationBonus);
      assert.equal(G.getFactionStanding(s,posting.factionId),standing+posting.successBonus);
    } else {
      assert.equal(G.acceptContract(s,previousOffer.id).ok,false);
      assert.equal(s.contracts?.history.some(r=>r.status==='completed')??false,false);
    }
    advanceWorldTime(s,60);
    s=load(s);
    assert.equal(G.deliverContract(s,posting.id).ok,false);
    assert.equal(G.getGateBounty(s,gate(s)),null);
    assert.equal(G.getArrivalInfo(s,site(s)).threat,null);
  }
  assert.deepEqual(results[0],results[1]);
  assert.deepEqual(results[0],results[2]);
});

test('gate notices never rotate or scale, cancellation before the kill allows a fresh signature',()=>{
  let s=atGate();
  const first=offer(s,'bounty');
  s.campaign.reputation=100;
  advanceWorldTime(s,60);
  assert.deepEqual(offer(s,'bounty'),first);
  ok(G.acceptContract(s,first.id));
  ok(G.cancelContract(s,first.id));
  const next=offer(s,'bounty');
  assert.notEqual(next.id,first.id);
  assert.equal(next.credits,first.credits);
  ok(G.acceptContract(s,next.id));
  s=load(s);
  assert.equal(G.cancelContract(s,first.id).ok,false);
  approach(s,site(s).id);
  ok(G.completeBattle(s,{victory:true,hull:90}));
  ok(G.discardPendingLoot(s));
  ok(G.cancelContract(s,next.id));
  approach(s,gate(s).id);
  assert.equal(offer(load(s),'bounty'),undefined);
  assert.equal(G.getReputation(s).points,100);
});

test('two warrants for the same local node ID in separate sectors never share kills, pay or markers',()=>{
  let s=G.createGame(12,{...open,sectorSize:50});
  ok(G.setDocked(s,false));
  approach(s,s.map.nodes.find(n=>n.targetSector===4).id);
  const first=offer(s,'bounty');
  ok(G.acceptContract(s,first.id));
  ok(G.newSector(s));
  approach(s,gate(s).id);
  const second=offer(s,'bounty');
  assert.equal(first.site.id,second.site.id);
  assert.notEqual(first.sector,second.sector);
  ok(G.acceptContract(s,second.id));
  s=load(s);
  approach(s,second.site.id);
  ok(G.completeBattle(s,{victory:true,hull:100}));
  ok(G.discardPendingLoot(s));
  approach(s,second.originId);
  assert.equal(G.deliverContract(s,first.id).ok,false);
  ok(G.deliverContract(s,second.id));
  s=load(s);
  const unclaimed=G.getActiveContract(s,first.id);
  assert.equal(unclaimed.hunting,true);
  assert.equal(unclaimed.target.name,first.site.name);
  assert.equal(unclaimed.site.troops[0].alwaysVisible,true);
  ok(G.cancelContract(s,first.id));
  assert.equal(unclaimed.site.troops[0].alwaysVisible,undefined);
  assert.equal(load(s).contracts.active.length,0);
});
