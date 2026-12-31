import { worldSteps } from '../src/world-clock.js';
import { advanceWorldTime } from '../src/campaign-operations.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/game.js';
import {getCommercialNpcs,getNpc,getNpcDialogue,getNpcActions,getNpcInteractionPolicy,ensureNpcState,getNpcRecord,NPC_REFRESH_STEPS,npcStockKey} from '../src/npcs.js';

const peacefulGame=seed=>G.createGame(seed,{pressure:{preset:'off'}});
const stationState=()=>{const s={campaign:{config:{pressure:{preset:'off'}}},seed:42,sector:1,day:1,encounter:null,shops:{},map:{currentId:'n0',nodes:[{id:'n0',name:'泊湾空间站',type:'station'},{id:'n4',name:'白塔中继站',type:'station'},{id:'n2',name:'灰烬航道',type:'combat'}]}};ensureNpcState(s);return s;};

test('commercial roster deterministically exposes two specialized merchants and four travelers',()=>{
  const state=stationState(),before=JSON.stringify(state),roster=getCommercialNpcs(state);
  assert.deepEqual(roster,getCommercialNpcs(structuredClone(state)));
  assert.equal(JSON.stringify(state),before,'listing NPCs must not mutate the save');
  assert.equal(roster.length,6);
  assert.equal(new Set(roster.map(n=>n.id)).size,6);
  assert.equal(new Set(roster.map(n=>n.name)).size,6);
  assert.deepEqual(roster.map(n=>n.kind),['standard','standard','traveler','traveler','traveler','traveler']);
  assert.deepEqual(roster.map(n=>n.stockRule),['standard','commodity','adventurer','adventurer','adventurer','adventurer']);
  assert.deepEqual(roster.slice(0,2).map(n=>n.role),['装备商','货物商']);
  assert.notEqual(roster[0].accent,roster[1].accent);
  for(const npc of roster){
    assert.match(npc.id,/^[A-Za-z0-9:._-]{1,100}$/);
    assert.deepEqual(getNpc(state,npc.id),npc);
    assert.ok(npc.name&&npc.role&&npc.bio&&npc.greeting&&npc.rumor);
    assert.ok(['vendor','pilot','mechanic','scout'].includes(npc.portrait));
    assert.ok(!['raven','cipher','vesper'].includes(npc.profileId),'removed brokers never enter the live roster');
  }
  roster[0].name='changed';
  assert.notEqual(getCommercialNpcs(state)[0].name,'changed','returned objects cannot mutate the canonical roster');
});

test('station owners persist, visiting travellers rotate by world week and UI reads do not reroll',()=>{
  const state=stationState(),first=getCommercialNpcs(state),visitorSets=new Set();
  for(let i=0;i<20;i++){
    const roster=getCommercialNpcs(state),snapshot=JSON.stringify(state);
    for(const owner of first.filter(n=>n.kind==='standard')){
      assert.equal(getNpc(state,owner.id).name,owner.name);
    }
    assert.deepEqual(getCommercialNpcs(state),roster);assert.equal(JSON.stringify(state),snapshot);
    visitorSets.add(roster.filter(n=>n.kind==='traveler').map(n=>n.id).join(':'));
    advanceWorldTime(state);
  }
  assert.ok(visitorSets.size>8);
  const before=getCommercialNpcs(state), sequential=structuredClone(state);
  advanceWorldTime(state,10);
  for(let i=0;i<10;i++)advanceWorldTime(sequential);
  assert.notDeepEqual(getCommercialNpcs(state).map(n=>n.id),before.map(n=>n.id));
  assert.deepEqual(getCommercialNpcs(state),getCommercialNpcs(sequential));
  assert.deepEqual(state,sequential);
});

test('every peaceful location can meet persistent NPCs, while encounters block all access',()=>{
  const state=stationState(),first=getCommercialNpcs(state);
  state.map.currentId='n4';
  for(const owner of first.filter(n=>n.kind==='standard'))assert.equal(getNpc(state,owner.id),null);
  assert.equal(getCommercialNpcs(state).length,6);assert.ok(getCommercialNpcs(state).every(n=>n.locationId==='n4'));
  state.map.currentId='n0';state.encounter={danger:1};assert.deepEqual(getCommercialNpcs(state),[]);
  state.encounter=null;state.map.currentId='n2';const counts=new Set();
  for(let i=0;i<80;i++){const roster=getCommercialNpcs(state);counts.add(roster.length);assert.ok(roster.every(n=>n.kind==='traveler'&&n.scene==='wild'));advanceWorldTime(state);}
  assert.deepEqual([...counts].sort(),[0,1,2]);state.map.currentId='missing';assert.deepEqual(getCommercialNpcs(state),[]);
});

test('all merchants share the dialogue entry and station protection policy',()=>{
  const state=stationState();
  for(const npc of getCommercialNpcs(state)){
    const greeting=getNpcDialogue(npc),chat=getNpcDialogue(npc,{topic:'chat'});
    assert.equal(greeting.title,npc.name);
    assert.equal(greeting.text,npc.greeting);
    assert.equal(chat.text,npc.rumor);
    assert.equal(getNpcDialogue(npc,{topic:'rumor'}).text,npc.rumor);
    assert.notEqual(chat.text,greeting.text);
    assert.deepEqual(greeting.actions.map(a=>a.id),['trade','chat','leave']);
    assert.equal(greeting.policy.protected,true);
    assert.equal(greeting.policy.canRob,false);
    assert.equal(greeting.policy.robberyEligible,false);
    assert.equal(greeting.policy.canTrade,true);
    assert.ok(greeting.context.includes('安全区'));
  }
});

test('future wilderness policy does not expose an unimplemented robbery action',()=>{
  const npc=getCommercialNpcs(stationState())[2];
  const wild=getNpcDialogue(npc,{scene:'wild'});
  assert.equal(wild.policy.protected,false);
  assert.equal(wild.policy.robberyEligible,true);
  assert.equal(wild.policy.canRob,false);
  assert.equal(wild.policy.canTrade,true);
  assert.equal(wild.actions.some(a=>a.id==='rob'),false);
  assert.equal(getNpcInteractionPolicy('unknown').canTrade,false);
  assert.deepEqual(getNpcActions(npc,{scene:'unknown'}).map(a=>a.id),['leave']);
  assert.equal(getNpcDialogue(null),null);
  assert.deepEqual(getNpcActions(null),[]);
});

function step(state){
  const target=state.map.currentId==='n0'?'n1':'n0';assert.equal(G.moveTo(state,target).ok,true);
  if(state.encounter)G.completeBattle(state,{victory:true,hull:80,kills:20,bosses:1});
  for(const item of [...state.pendingLoot])G.discardPendingLoot(state,[item.id]);
}

test('purchases, funds, sold-out inventories and relationships persist across travel and reload until 12 actual steps',()=>{
  const s=peacefulGame(42),supplier=getCommercialNpcs(s)[0],record=getNpcRecord(s,supplier.id),offer=G.getShop(s)[0],initialFunds=record.credits;
  s.credits=100000;assert.equal(G.transact(s,{buyIds:[offer.id]}).ok,true);assert.equal(record.credits,initialFunds+offer.price);
  const stock=structuredClone(G.getShop(s)),funds=record.credits;
  for(let i=0;i<2;i++)step(s);
  assert.deepEqual(G.getShop(s),stock);assert.equal(getNpc(s,supplier.id).credits,funds);
  const restored=structuredClone(s);assert.equal(G.validateState(restored),true);assert.deepEqual(G.getShop(restored),stock);assert.equal(getNpc(restored,supplier.id).credits,funds);
  for(let i=2;i<NPC_REFRESH_STEPS;i++)step(s);
  assert.equal(worldSteps(s),12);assert.equal(getNpc(s,supplier.id).refreshInSteps,12);assert.equal(record.credits,initialFunds);
  assert.ok(G.getShop(s).some(i=>i.type===offer.type));assert.ok(G.getShop(s).every(i=>!stock.some(old=>old.id===i.id)));
  assert.equal(getNpc(s,supplier.id).relationship,'friendly');assert.equal('level' in getNpc(s,supplier.id),false);
});

test('unsuccessful movement, dormant fuel and UI reads never grant extra refresh turns',()=>{
  const s=peacefulGame(4),npc=getCommercialNpcs(s)[0];getNpcRecord(s,npc.id).credits=0;
  for(let i=0;i<30;i++){assert.equal(G.moveTo(s,s.map.currentId).ok,false);getCommercialNpcs(s);G.getShop(s);}
  assert.equal(worldSteps(s),0);assert.equal(getNpc(s,npc.id).credits,0);
  s.fuel=0;step(s);assert.equal(s.day,2);assert.equal(worldSteps(s),1);
});

test('cash-poor NPCs refuse unaffordable sales atomically but can use proceeds from a simultaneous swap',()=>{
  const s=peacefulGame(7),npc=getCommercialNpcs(s)[0],record=getNpcRecord(s,npc.id),sale=G.getCargoItems(s).find(i=>i.type==='missile'),offer=G.getShop(s).find(i=>i.type==='beam');
  record.credits=0;const before=JSON.stringify(s),quote=G.quoteTrade(s,{sellIds:[sale.id]});
  assert.equal(quote.ok,false);assert.match(quote.message,/对方资金不足/);assert.equal(G.transact(s,{sellIds:[sale.id]}).ok,false);assert.equal(JSON.stringify(s),before);
  const result=G.transact(s,{buyIds:[offer.id],sellIds:[sale.id]});assert.equal(result.ok,true);assert.equal(record.credits,result.net);
  assert.equal(s.credits+record.credits,JSON.parse(before).credits,'net settlement conserves both credit balances');
});

test('traveller owned money and stock survive appearances at different locations',()=>{
  const s=peacefulGame(38),npc=getCommercialNpcs(s).find(n=>n.kind==='traveler'),record=getNpcRecord(s,npc.id),stock=G.getShop(s,npc.id);stock.splice(0,stock.length);record.credits=123;
  let found=false;
  for(let i=1;i<12;i++){
    step(s);const present=getCommercialNpcs(s).find(n=>n.id===npc.id);
    if(present){found=true;assert.equal(present.credits,123);assert.deepEqual(G.getShop(s,npc.id),[]);}
  }
  assert.ok(found,'same global traveller can be encountered again without regenerating their inventory');
});

test('NPC level biases appearances and equipment quality without hard-locking travel',()=>{
  const low=peacefulGame(4),high=peacefulGame(4);high.sector=10;high.map=G.generateMap(high.seed,10,high);high.sectorMaps[10]=high.map;ensureNpcState(high);
  let lowTotal=0,highTotal=0,farAtLow=0;
  for(let i=0;i<400;i++){
    for(const n of getCommercialNpcs(low).filter(n=>n.kind==='traveler')){const level=getNpcRecord(low,n.id).level;lowTotal+=level;if(level>=8)farAtLow++;}
    for(const n of getCommercialNpcs(high).filter(n=>n.kind==='traveler'))highTotal+=getNpcRecord(high,n.id).level;
    advanceWorldTime(low);advanceWorldTime(high);
  }
  assert.ok(highTotal>lowTotal*2);assert.ok(farAtLow>0);
  const lowOwner=getCommercialNpcs(low)[0],highOwner=getCommercialNpcs(high)[0];assert.ok(highOwner.credits>lowOwner.credits);
  const quality = (s,owner)=>G.getShop(s,owner.id).map(i=>G.resolveItem(i).affixScore);
  const lowRolls=quality(low,lowOwner),highRolls=quality(high,highOwner);
  assert.ok(G.getShop(high,highOwner.id).some(i=>i.type==='beam'));
  assert.ok(highRolls.every(score=>score<=1.5));
  assert.ok(highRolls.reduce((a,b)=>a+b) > lowRolls.reduce((a,b)=>a+b));
});

test('malformed persistent funds or clocks and obsolete pre-NPC saves fail validation',()=>{
  const old=peacefulGame(8);delete old.npcs;assert.equal(G.validateState(old),false);
  for(const change of [s=>s.campaign.legacyRescueWeeks=-1,s=>s.campaign.legacyRescueWeeks=s.day,s=>Object.values(s.npcs.records)[0].credits=-1,s=>Object.values(s.npcs.records)[0].lastRefreshStep=1,s=>Object.values(s.npcs.records)[0].level=11]){const invalid=peacefulGame(8);change(invalid);assert.equal(G.validateState(invalid),false);}
});
