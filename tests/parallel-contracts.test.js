import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/domain.js';
import { advanceWorldTime } from '../src/campaign-operations.js';
import { findRoute } from '../src/routes.js';
import { isKnownLocation, isLiveLocation } from '../src/intel.js';
import { renderTaskJournal, renderContractBoard, renderDockDispatch } from '../src/ui/views/contracts.js';
import { renderInitialPreview } from '../src/ui/views/hangar.js';
import { renderShell } from '../src/ui/views/shell.js';
import { createContractActions } from '../src/ui/actions/contract-actions.js';
import { createMapActions } from '../src/ui/actions/map-actions.js';

const open = {ruleset:'open',sectorCount:3,sectorSize:50};
const standard = {pressure:{preset:'off'}};
const ok = result => assert.ok(result.ok,result.message);
const copy = state => JSON.parse(JSON.stringify(state));
const offer = (s,kind) => G.getContractBoard(s).offers.find(job=>job.kind===kind);
function reload(state) {
  const saved = copy(state);
  assert.ok(G.validateState(saved));
  return saved;
}
function fly(state,target) {
  for (const id of findRoute(state.map,target).slice(1)) {
    ok(G.moveTo(state,id));
    while(state.encounter) ok(G.completeBattle(state,{victory:true,hull:110}));
    if(state.pendingLoot.length) ok(G.discardPendingLoot(state));
  }
}

test('two jobs share an issuer, only the late shipment fails, its consequences persist across reload',()=>{
  let s = G.createGame(21,standard);
  const freight=offer(s,'freight'), escort=offer(s,'escort');
  ok(G.acceptContract(s,freight.id));
  assert.match(renderDockDispatch(s),/data-action="contracts"/);
  assert.ok(renderContractBoard(s).includes(escort.id));
  ok(G.acceptContract(s,escort.id));
  assert.equal(G.getActiveContracts(s).length,2);
  const credits=s.credits;
  advanceWorldTime(s,freight.deadline-s.day);
  assert.equal(G.getActiveContracts(s).length,2,'the deadline week includes delivery');
  const shipment=G.getActiveContract(s,freight.id).cargoId;
  advanceWorldTime(s);
  assert.equal(G.getActiveContract(s,freight.id),null);
  assert.equal(G.getFactionStanding(s,freight.factionId),-freight.failurePenalty);
  assert.equal(s.credits,credits);
  assert.ok(!s.items.some(item=>item.id===shipment));
  assert.deepEqual(G.checkContractFailures(s),[]);
  s=reload(s);
  assert.equal(s.contracts.history.length,1);
  assert.equal(s.contracts.history[0].reason,'超过交付期限');
  assert.equal(G.cancelContract(s,freight.id).ok,false);
  assert.equal(G.deliverContract(s,freight.id).ok,false);
  fly(s,escort.site.id);
  ok(G.surveySite(s,escort.id));
  fly(s,escort.destination.id);
  ok(G.deliverContract(s,escort.id));
  assert.equal(G.getFactionStanding(s,escort.factionId),escort.successBonus-freight.failurePenalty);
  assert.deepEqual(reload(s).contracts.history.map(job=>job.status),['completed','failed']);
});

test('several shipment IDs survive reload, cancellation or missing cargo affects only its own task',()=>{
  let s=G.createGame(101,standard);
  const a=offer(s,'freight');
  const own=G.getShop(s,'commodity').find(i=>i.type===a.type);
  s.credits=50000;
  const purchase=G.transact(s,{npcId:'commodity',buyIds:[own.id]});
  ok(purchase);
  ok(G.acceptContract(s,a.id));
  fly(s,a.destination.id);
  const b=offer(s,'freight');
  ok(G.acceptContract(s,b.id));
  s=reload(s);
  const [first,second]=G.getActiveContracts(s);
  assert.notEqual(first.cargoId,second.cargoId);
  for(const job of [first,second]) {
    const item=s.items.find(i=>i.id===job.cargoId);
    assert.ok(renderInitialPreview({state:s,item}).includes(job.destination.name));
  }
  const before=s.credits;
  ok(G.cancelContract(s,second.id));
  assert.ok(s.items.some(item=>item.id===first.cargoId));
  assert.ok(!s.items.some(item=>item.id===second.cargoId));
  s.items=s.items.filter(item=>item.id!==first.cargoId);
  assert.equal(G.deliverContract(s,first.id).ok,false);
  assert.equal(G.checkContractFailures(s)[0].reason,'封存货物丢失');
  assert.deepEqual(G.checkContractFailures(s),[]);
  assert.equal(s.credits,before);
  assert.ok(s.items.some(item=>item.id===purchase.bought[0].id));
  assert.equal(reload(s).contracts.history.length,2);
});

test('legacy orders remain timeless, and an accepted patrol premium is frozen when the site changes hands',()=>{
  let state=G.createGame(35,standard);
  const freight=offer(state,'freight');
  ok(G.acceptContract(state,freight.id));
  const {sector,originId,cycle,kind,parcelId} = state.contracts.active[0];
  state.contracts={cycle,taken:[freight.id],active:{sector,originId,cycle,kind,parcelId}};
  state=reload(state);
  advanceWorldTime(state,24);
  assert.equal(G.getActiveContract(state).deadline,null);
  assert.equal(G.getActiveContract(state).cargoId,parcelId);
  const escort=offer(state,'escort');
  ok(G.acceptContract(state,escort.id));
  const guarded=G.getPatrolInfo(state,escort.site).eligible;
  assert.ok(G.configureTroops(escort.site,guarded?[]:[{id:'patrol',factionId:'ai'}],state));
  assert.equal(G.getActiveContract(reload(state),escort.id).credits,escort.credits);
  const bad=copy(state);
  bad.contracts.active[1].credits=999999;
  assert.equal(G.validateState(bad),false);
});

test('mission mapping uses the instance ID, survives pending survey and returns to the original issuer',()=>{
  let s=G.createGame(42,open);
  const offers=G.getContractBoard(s).offers;
  assert.ok(offers.length>3);
  for(const job of offers)ok(G.acceptContract(s,job.id));
  assert.equal(G.getContractBoard(s).offers.length,0);
  const {id,instanceId}=G.getActiveContracts(s).find(job=>job.kind==='mission');
  assert.equal(G.surveySite(s,id).ok,false);
  assert.ok(G.getActiveContract(s,id).needsEntry);
  assert.match(renderTaskJournal(s,'contracts',{selectedId:id}),/「出港」.*当前位置的「临时航路」.*勘探基地/);
  ok(G.setDocked(s,false));
  ok(G.enterInstance(s,instanceId));
  s=reload(s);
  assert.equal(G.getActiveContract(s,id).targetMapId,instanceId);
  assert.equal(G.getContractBoard(s).offers.length,0);
  assert.match(renderTaskJournal(s,'instances'),/任务 · 虫洞遗迹勘测/);
  fly(s,'n5');
  s=reload(s);
  assert.ok(G.getActiveContract(s,id).canSurvey);
  let modal='', page=null;
  const ui={page:'map'};
  const getState=()=>s, getUI=()=>ui;
  const host={
    close(){modal='';ui.modal=null;},
    show(html,kind){modal=html;ui.modal=kind;},
  };
  const actions=createContractActions({getState,getUI,host,act:result=>result.ok,render(){},
    navigate:(name)=>{page=name;}});
  const task={dataset:{contract:id}};
  actions['survey-site'](task);
  assert.match(modal,/星图上方点击「撤离」/);
  assert.match(modal,/data-action="track-contract"[^]*返回星图撤离/);
  assert.doesNotMatch(modal,/data-action="exit-instance"/);
  actions['track-contract'](task);
  assert.equal(modal,'');
  assert.equal(page,'map');
  assert.equal(s.map.mapId,instanceId);
  createMapActions({getState,getUI,host,map:{isActive:()=>false}})['instance-prompt']();
  assert.match(modal,/确认撤离/);
  assert.equal(s.map.mapId,instanceId);
  assert.equal(G.surveySite(s,id).ok,false);
  assert.equal(G.deliverContract(s,id).ok,false);
  assert.equal(G.getActiveContract(s,id).targetMapId,'sector:1');
  s=reload(s);
  ok(G.leaveInstance(s));
  const before=s.credits;
  const amount=G.getActiveContract(s,id).credits;
  ok(G.deliverContract(s,id));
  assert.equal(s.credits,before+amount);
  assert.equal(s.instances.records[instanceId],undefined);
  assert.equal(G.deliverContract(s,id).ok,false);
  assert.equal(G.getActiveContracts(reload(s)).length,offers.length-1);
});

test('overlapping expeditions from the same port can only survey their own location and close their own entrance',()=>{
  // This port has a survey on two successive boards.
  let s=G.createGame(41,open);
  ok(G.acceptContract(s,offer(s,'mission').id));
  advanceWorldTime(s,12);
  ok(G.acceptContract(s,offer(s,'mission').id));
  const [first,next]=G.getActiveContracts(s);
  assert.notEqual(first.instanceId,next.instanceId);
  const names=[first,next].map(job=>s.instances.records[job.instanceId].name);
  assert.notEqual(names[0],names[1]);
  assert.ok(renderTaskJournal(s,'contracts',{selectedId:next.id}).includes(names[1]));
  ok(G.setDocked(s,false));
  ok(G.enterInstance(s,next.instanceId));
  fly(s,'n5');
  assert.equal(G.surveySite(s,first.id).ok,false);
  ok(G.surveySite(s,next.id));
  s=reload(s);
  ok(G.leaveInstance(s));
  ok(G.deliverContract(s,next.id));
  assert.ok(s.instances.records[first.instanceId]);
  assert.equal(s.instances.records[next.instanceId],undefined);
  assert.equal(G.getActiveContract(reload(s)).id,first.id);
});

test('loss of a mission entrance, expiry or cancellation inside releases it once and preserves safe withdrawal',()=>{
  for(const reason of ['expired','missing','cancelled']) {
    let s=G.createGame(44,open);
    const job=offer(s,'mission');
    ok(G.acceptContract(s,job.id));
    const {instanceId}=G.getActiveContract(s,job.id);
    const credits=s.credits;
    if(reason==='missing') {
      assert.ok(G.closeInstance(s,instanceId));
      assert.equal(s.contracts.history[0].reason,'勘测入口已关闭');
    } else {
      ok(G.setDocked(s,false));
      ok(G.enterInstance(s,instanceId));
      if(reason==='expired') advanceWorldTime(s,job.deadline-s.day+1);
      else ok(G.cancelContract(s,job.id));
      s=reload(s);
      assert.equal(G.getCurrentInstance(s).closed,true);
      assert.match(renderTaskJournal(s,'instances'),/请撤离/);
      ok(G.leaveInstance(s));
    }
    assert.equal(s.credits,credits);
    assert.equal(G.getFactionStanding(s,job.factionId),-job.failurePenalty);
    assert.deepEqual(G.checkContractFailures(s),[]);
    assert.equal(G.getActiveContracts(s).length,0);
    assert.equal(reload(s).instances.records[instanceId],undefined);
  }
});

test('turn history keeps more than the recent log and stale orders cannot be accepted again',()=>{
  const s=G.createGame(3,standard);
  for(let i=0;i<32;i++) {
    const job=offer(s,'escort');
    ok(G.acceptContract(s,job.id));
    ok(G.cancelContract(s,job.id));
    advanceWorldTime(s,12);
    assert.equal(G.acceptContract(s,job.id).ok,false);
  }
  const saved=reload(s);
  assert.equal(saved.log.length,30);
  assert.equal(saved.contracts.history.length,32);
  assert.equal(renderTaskJournal(saved,'history').match(/主动放弃/g).length,32);
});

test('the journal names assigned coordinates but hides unexplored wormholes on every non-battle page',()=>{
  const s=G.createGame(42,open);
  const hidden=s.map.nodes.filter(n=>!isKnownLocation(s,n) && !isLiveLocation(s,n));
  assert.ok(hidden.length>10);
  hidden.forEach((node,i)=>{node.name='HIDDEN-'+i;});
  const target=hidden[0];
  ok(G.createInstance(s,{name:'UNKNOWN-RIFT',entry:{mapId:s.map.mapId,nodeId:target.id}}));
  const board=renderContractBoard(s);
  assert.ok(board.includes('HIDDEN-'));
  assert.doesNotMatch(board,/UNKNOWN-RIFT/);
  for(const job of G.getContractBoard(s).offers) ok(G.acceptContract(s,job.id));
  const before=structuredClone(s);
  for(const section of ['records','contracts','market','history','story','factions','rumors','instances']) {
    const html=renderTaskJournal(s,section);
    assert.doesNotMatch(html,/UNKNOWN-RIFT|undefined|NaN/);
    if(section==='contracts')assert.match(html,/HIDDEN-/);
    else assert.doesNotMatch(html,/HIDDEN-/);
    assert.match(html,/航行日志/);
  }
  for (const page of ['map','hangar','commercial','trade','fleet','upgrade']) {
    const shell=renderShell({state:s,ui:{page},content:''});
    assert.equal(shell.match(/data-action="voyage-log"/g)?.length,1);
  }
  assert.deepEqual(s,before);
});

test('only visiting the supplier unlocks its persistent quote on the board and tracker',()=>{
  const s=G.createGame(42,open);
  const job=offer(s,'purchase');
  assert.ok(!isKnownLocation(s,job.source));
  const rumor={mapId:s.map.mapId,nodeId:job.source.id,day:s.day,expiresDay:s.day+8,message:'市场消息'};
  assert.ok(renderContractBoard(s).includes('货源 '+job.source.name+' · 进货价未知'));
  assert.doesNotMatch(renderContractBoard(s),/购入 \d/);
  s.campaign.rumors=[rumor];
  assert.doesNotMatch(renderContractBoard(s),/购入 \d/);
  const visited=structuredClone(s);
  visited.map.nodes.find(n=>n.id===job.source.id).visited=true;
  const price=job.sourcePrice.toLocaleString('zh-CN');
  assert.ok(renderContractBoard(visited).includes('购入 '+price));
  ok(G.acceptContract(s,job.id));
  assert.match(renderTaskJournal(s,'contracts'),/进货价未知/);
  assert.doesNotMatch(renderTaskJournal(s,'contracts'),/产地售价/);
  fly(s,job.source.id);
  fly(s,'n0');
  assert.ok(renderTaskJournal(s,'contracts').includes('产地售价 '+price));
  advanceWorldTime(s,8);
  assert.ok(renderTaskJournal(s,'contracts').includes('产地售价 '+price));
});

test('cross-sector relay keeps its destination on the chart of the recipient and only pays once',()=>{
  let s=G.createGame(11,open);
  const gate=s.map.nodes.find(n=>n.targetSector===2);
  fly(s,gate.id);
  ok(G.newSector(s));
  fly(s,'n0');
  const back=s.map.nodes.find(n=>n.targetSector===1);
  fly(s,back.id);
  ok(G.newSector(s));
  fly(s,'n0');
  const job=offer(s,'liaison');
  assert.ok(job);
  ok(G.acceptContract(s,job.id));
  assert.equal(G.deliverContract(s,job.id).ok,false);
  let target;
  createContractActions({getState:()=>s,host:{close(){}},navigate:(page,id)=>{target=id;}})['track-contract']({dataset:{contract:job.id}});
  assert.equal(target,gate.id);
  fly(s,gate.id);
  ok(G.newSector(s));
  s=reload(s);
  fly(s,'n0');
  assert.equal(G.getActiveContract(s).targetMapId,'sector:2');
  ok(G.deliverContract(s,job.id));
  assert.equal(G.deliverContract(s,job.id).ok,false);
});
