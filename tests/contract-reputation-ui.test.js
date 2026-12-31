import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/domain.js';
import { findRoute } from '../src/routes.js';
import { createContractActions } from '../src/ui/actions/contract-actions.js';
import { renderContractBoard, renderContractTracker, renderGateBountyAction, renderTaskJournal } from '../src/ui/views/contracts.js';
import { renderNodeIntel, renderNodeMenu } from '../src/ui/views/map-menu.js';
import { renderCommercialPage } from '../src/ui/views/port.js';
import { renderInstancePrompt } from '../src/ui/views/instances.js';
import { renderEncounterIntel } from '../src/ui/views/encounter-intel.js';
import { renderRescueRequest, renderBattleOutcome } from '../src/ui/views/battle-outcome.js';

const ok = result => assert.ok(result.ok,result.message);
const open={ruleset:'open'};
const mapUI={page:'map',mapMenu:'expanded'};
function fly(state,node,inspect) {
  for (const id of findRoute(state.map,node.id).slice(1)) {
    ok(G.moveTo(state,id));
    while (state.encounter) {
      if (id===node.id && inspect) inspect(renderEncounterIntel(state.encounter,{state}));
      ok(G.completeBattle(state,{victory:true,hull:110}));
    }
    if(state.pendingLoot.length)ok(G.discardPendingLoot(state));
  }
}

function dispatch(state) {
  let body='';
  const ui={...mapUI};
  const host={
    show(html,id){body=html;ui.modal=id;},
    close(){body='';ui.modal=null;},
  };
  const actions=createContractActions({
    getState:()=>state,getUI:()=>ui,host,act(result){ok(result);return true;},render(){},
  });
  return (action,job)=>{
    actions[action]({dataset:{contract:job?.id}});
    assert.doesNotMatch(body,/undefined|NaN/);
    return body;
  };
}

test('both modes show independent standing, hunt risk, instance details and the return to port',()=>{
  for(const settings of [open,{pressure:{preset:'off'}}]) {
    const state=G.createGame(42,settings);
    const run=dispatch(state);
    const job=G.getContractBoard(state).offers.find(j=>j.kind==='hunt');
    const rep=G.getReputation(state);
    for(const html of [run('contracts'),renderTaskJournal(state,'factions')]) {
      assert.ok(html.includes('个人声望 <b>'+rep.points));
      assert.ok(html.includes('匹配难度 <b>'+rep.level));
    }
    const journal=run('accept-contract',job);
    assert.match(journal,/临时航路/);
    assert.match(journal,/败给目标/);
    assert.ok(journal.includes('委托难度 '+job.difficulty));
    assert.ok(journal.includes('个人声望 +'+job.reputationBonus));
    assert.ok(journal.includes(G.FACTIONS[job.factionId].name+'声望 +'+job.successBonus));
    assert.ok(run('cancel-contract',job).includes('个人声望 −'+job.reputationPenalty));
    const active=G.getActiveContract(state,job.id);
    const record=state.instances.records[active.instanceId];
    ok(G.setDocked(state,false));
    for(const html of [renderInstancePrompt(state,job.origin),renderTaskJournal(state,'instances')]) {
      assert.ok(html.includes(record.map.theme));
      assert.ok(html.includes(record.map.nodes.length+' 个地点'));
      assert.ok(html.includes('委托难度 '+job.difficulty));
    }
    ok(G.enterInstance(state,record.id));
    const tracker=renderContractTracker(G.getActiveContract(state,job.id),state);
    assert.equal(tracker.split(active.targetName).length,2);
    assert.ok(tracker.includes(active.site.name));
    assert.ok(run('task-journal',job).includes(active.targetName));
    fly(state,active.site);
    assert.match(run('task-journal',job),/已击破.*撤离后/);
    ok(G.leaveInstance(state));
    assert.match(run('task-journal',job),/data-action="deliver-contract"/);
    run('deliver-contract',job);
    assert.ok(renderTaskJournal(state,'history').includes('个人声望 +'+job.reputationBonus));
  }
});

test('rescue identifies the failed hunt and previews only the standing that can actually be lost',()=>{
  for(const [personal,standing,expected] of [
    [10,0,'个人声望 −5 · 边境联邦声望 −6'],
    [2,-99,'个人声望 −2 · 边境联邦声望 −1'],
    [0,-100,'个人声望 不变 · 边境联邦声望 不变'],
  ]) {
    const state=G.createGame(51,open);
    const job=G.getContractBoard(state).offers.find(j=>j.kind==='hunt');
    ok(G.acceptContract(state,job.id));
    state.campaign.reputation=personal;
    ok(G.changeFactionStanding(state,job.factionId,standing));
    const {instanceId,site}=G.getActiveContract(state,job.id);
    ok(G.setDocked(state,false));
    ok(G.enterInstance(state,instanceId));
    for(const id of findRoute(state.map,site.id).slice(1))ok(G.moveTo(state,id));
    assert.equal(state.encounter.troopId,'hunt');

    const before=structuredClone(state);
    const preview=renderRescueRequest(state);
    assert.deepEqual(state,before);
    assert.match(preview,/呼叫救援视为战败.*清剿虫洞巢穴.*将失败，副本将关闭/);
    assert.ok(preview.includes(expected));

    const result={victory:false,hull:0,kills:0,bosses:0};
    const settlement=G.completeBattle(state,result);
    ok(settlement);
    assert.ok(preview.includes(`将收取 ${-settlement.credits} 信用点`));
    assert.deepEqual(settlement.huntFailure,state.contracts.history[0]);
    const outcome=renderBattleOutcome({state,result,before,settlement});
    assert.match(outcome,/清剿虫洞巢穴.*已失败，副本已关闭/);
    assert.ok(outcome.includes(expected));
    assert.equal(state.instances.records[instanceId],undefined);
  }
});

test('rescue in a different battle on the same chart leaves the hunt open without a warning',()=>{
  const state=G.createGame(51,open);
  const job=G.getContractBoard(state).offers.find(j=>j.kind==='hunt');
  ok(G.acceptContract(state,job.id));
  ok(G.setDocked(state,false));
  ok(G.enterInstance(state,G.getActiveContract(state,job.id).instanceId));
  ok(G.moveTo(state,'n1'));
  assert.ok(state.encounter && state.encounter.troopId!=='hunt');
  assert.doesNotMatch(renderRescueRequest(state),/清剿虫洞巢穴|副本将关闭|声望/);
  const settlement=G.completeBattle(state,{victory:false,hull:0});
  ok(settlement);
  assert.equal(settlement.huntFailure,undefined);
  assert.ok(G.getActiveContract(state,job.id).hunting);
});

test('only a signed warrant reveals a distant warden, and both gate views pay the signed claim',()=>{
  const state=G.createGame(42,open);
  const run=dispatch(state);
  const gate=state.map.nodes.find(n=>n.wardenId);
  const job=G.getGateBounty(state,gate);
  const menu=node=>renderNodeMenu(state,mapUI,node);
  const intel=node=>renderNodeIntel({state,ui:{...mapUI,node:node.id}});
  const terminal=()=>renderCommercialPage({state,ui:{page:'commercial',facility:'gate'}});
  assert.ok(!G.isLiveLocation(state,job.site));
  assert.match(menu(gate),/星门悬赏/);
  for (const html of [menu(gate),intel(gate),menu(job.site),intel(job.site)]) {
    assert.ok(!html.includes(job.targetName));
    assert.doesNotMatch(html,/悬赏发布|未接悬赏/);
  }
  fly(state,gate);
  for (const html of [menu(gate),terminal(),renderTaskJournal(state,'contracts')])
    assert.match(html,/data-action="contracts"/);
  const board=run('contracts');
  assert.ok(board.includes(job.targetName));
  assert.ok(board.includes('固定难度 '+job.difficulty));
  assert.match(board,/先接单再击破/);
  assert.match(board,/接取悬赏/);
  run('accept-contract',job);
  assert.match(menu(gate),/追踪悬赏/);
  assert.match(run('cancel-contract',job),/目标存活期间.*重新接取/);
  fly(state,state.map.nodes.find(n=>n.id===state.map.originId));
  assert.ok(!G.isLiveLocation(state,job.site));
  assert.ok(intel(job.site).includes(job.targetName));
  assert.ok(menu(job.site).includes(job.difficulty+' 级首领'));
  fly(state,job.site,html=>assert.doesNotMatch(html,/无法领取赏金/));
  assert.match(run('cancel-contract',job),/永久失去赏金/);
  fly(state,gate);
  for (const html of [menu(gate),terminal(),run('task-journal',job)]) {
    assert.match(html,/data-action="deliver-contract"/);
    assert.match(html,/领取赏金/);
  }
  run('deliver-contract',job);
  assert.equal(renderGateBountyAction(state),'');
  assert.doesNotMatch(menu(gate),/星门悬赏|领取赏金/);
  assert.doesNotMatch(renderContractBoard(state),/接取悬赏/);
});

test('shared rift entrances pair each mission and hunt with its own destination and entry button',()=>{
  const state=G.createGame(42,open);
  const offers=G.getContractBoard(state).offers.filter(j=>['mission','hunt'].includes(j.kind));
  assert.equal(offers.length,2);
  for(const job of offers)ok(G.acceptContract(state,job.id));
  ok(G.setDocked(state,false));
  const choices=renderInstancePrompt(state,offers[0].origin).split('<div class="rift-summary">').slice(1);
  assert.equal(choices.length,2);
  for(const job of G.getActiveContracts(state)) {
    const record=state.instances.records[job.instanceId];
    const choice=choices.find(html=>html.includes(`data-instance="${job.instanceId}"`));
    assert.ok(choice.includes(record.map.theme));
    assert.ok(choice.includes('进入'+record.name));
    assert.ok(choice.includes('委托难度 '+job.difficulty));
  }
});

test('cancelling a live warrant restores fog while the board remains open for a new claim',()=>{
  const state=G.createGame(42,open);
  const run=dispatch(state);
  const gate=state.map.nodes.find(n=>n.wardenId);
  const job=G.getGateBounty(state,gate);
  fly(state,gate);
  run('accept-contract',job);
  fly(state,state.map.nodes.find(n=>n.id===state.map.originId));
  run('confirm-cancel-contract',job);
  const html=renderNodeMenu(state,mapUI,job.site);
  assert.ok(!html.includes(job.targetName));
  assert.doesNotMatch(html,/悬赏发布|未接悬赏/);
  fly(state,gate);
  assert.match(run('contracts'),/接取悬赏/);
});

test('an unsigned warden warns before combat and cannot be claimed retroactively',()=>{
  const state=G.createGame(42,open);
  const gate=state.map.nodes.find(n=>n.wardenId);
  const job=G.getGateBounty(state,gate);
  let warned=false;
  fly(state,job.site,html=>{
    assert.ok(html.includes(gate.name));
    assert.match(html,/无法领取赏金/);
    warned=true;
  });
  assert.ok(warned);
  fly(state,gate);
  assert.equal(renderGateBountyAction(state),'');
  assert.doesNotMatch(renderContractBoard(state),/接取悬赏/);
});
