import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/domain.js';
import { chartDistances } from '../src/routes.js';
import { createContractActions } from '../src/ui/actions/contract-actions.js';
import { renderContractBoard, renderTaskJournal } from '../src/ui/views/contracts.js';
import { renderJournalContent } from '../src/ui/views/voyage-log.js';
import { renderMarketReport } from '../src/ui/views/market-report.js';
import { renderInitialPreview } from '../src/ui/views/hangar.js';
import { renderNpcDialogue } from '../src/npc-dialogue.js';
import { getCommercialNpcs } from '../src/npcs.js';

const open = () => G.createGame(42,{ruleset:'open',sectorCount:3,sectorSize:50});
const ok = result => assert.ok(result.ok,result.message);
const offer = (state,kind) => G.getContractBoard(state).offers.find(job=>job.kind===kind);

function blockPort(state,node) {
  node.closedServices = ['trade'];
  ok(G.setTerritoryControl(state,node,'pirates'));
  assert.ok(G.configureTroops(node,[{id:'guards',factionId:'pirates'}],state));
}

function reports(state,item) {
  return {
    areas:renderJournalContent(state,'factions'),
    dangers:renderJournalContent(state,'rumors'),
    market:renderMarketReport(state,{}),
    cargo:renderInitialPreview({state,item}),
  };
}

test('a first scan identifies nearby ships without revealing the system or its entrance',()=>{
  const s=open(), d=chartDistances(s.map,s.map.currentId);
  const port=s.map.nodes.find(n=>n.type==='station' && d.get(n.id)===1);
  assert.equal(G.getIntelSource(s,port),'scan');
  assert.equal(G.isKnownLocation(s,port),false);
  const goods=G.getShop(s,'commodity')[0];
  const before=reports(s,goods);
  port.ownerId='guild';
  port.closedServices=['trade'];
  ok(G.setTerritoryControl(s,port,'crystals'));
  ok(G.createInstance(s,{name:'未发现裂缝',duration:4,entry:G.sectorLocation(1,port.id)}));
  assert.ok(G.configureTroops(port,[
    {id:'hostile',name:'回声哨兵',factionId:'pirates'},
    {id:'passer',name:'科研护航队',factionId:'federation'},
    {id:'absent',name:'缺席部队',factionId:'beasts',initialChance:0,respawn:8},
  ],s));
  const visible=reports(s,goods);
  assert.match(visible.dangers,/海盗团 · 回声哨兵（敌对）/);
  assert.match(visible.dangers,/边境联邦 · 科研护航队（中立）/);
  assert.match(visible.dangers,/级拦截/);
  assert.doesNotMatch(visible.dangers,/缺席部队/);
  assert.doesNotMatch(visible.areas,/星际商会|晶核异种|部分服务暂停/);
  assert.ok(!visible.areas.includes(port.name));
  assert.equal(visible.market,before.market);
  assert.equal(visible.cargo,before.cargo);
  assert.ok(!visible.market.includes(port.name) && !visible.cargo.includes(port.name));
  assert.doesNotMatch(renderJournalContent(s,'instances'),/未发现裂缝/);
  assert.doesNotMatch(G.getInnPreview(s,5).warnings.join(''),/未发现裂缝/);
});

test('a visited port outside a scan keeps its prices and entrance timer but loses all live warnings',()=>{
  const s=open();
  const home=s.map.currentId, distance=chartDistances(s.map,home);
  const port=s.map.nodes.find(n=>distance.get(n.id)===1 && n.type==='station');
  const far=s.map.nodes.find(n=>distance.get(n.id)===1 && chartDistances(s.map,n.id).get(port.id)===2);
  s.credits=20000;
  const goods=G.getShop(s,'commodity')[0];
  ok(G.transact(s,{npcId:'commodity',buyIds:[goods.id]}));
  const item=s.items.find(i=>i.type===goods.type);
  ok(G.moveTo(s,port.id));
  ok(G.createInstance(s,{name:'档案虫洞',duration:8}));
  ok(G.moveTo(s,home));
  ok(G.moveTo(s,far.id));
  assert.equal(G.getIntelSource(s,port),'visited');
  const distant=reports(s,item);
  assert.ok(distant.market.includes(port.name));
  assert.match(distant.market,/视野外，风险未知/);
  assert.ok(distant.cargo.includes(port.name+'<small>2 周 · 视野外'));
  assert.ok(!distant.areas.includes(port.name) && !distant.dangers.includes(port.name));
  assert.match(renderJournalContent(s,'instances'),/档案虫洞[^]*第 10 周关闭/);
  blockPort(s,port);
  assert.deepEqual(reports(s,item),distant);

  s.ship.upgrades.scanner=2;
  assert.equal(G.getIntelSource(s,port),'scan');
  const before=structuredClone(s), live=reports(s,item);
  assert.ok(live.areas.includes(port.name+'（部分服务暂停）'));
  assert.ok(live.dangers.includes(port.name+' · 距离 2 周'));
  assert.match(live.market,/暂停贸易 · 海盗团 \d+ 级拦截/);
  assert.doesNotMatch(live.cargo,/视野外/);
  assert.deepEqual(s,before);
  s.ship.upgrades.scanner=0;
  assert.deepEqual(reports(s,item),distant);
});

test('a port contact’s clue preserves its text without unlocking remote prices, services or contacts',()=>{
  const s=open();
  const clue=G.hearRumor(structuredClone(s)).rumor;
  const node=s.map.nodes.find(n=>n.id===clue.nodeId);
  assert.equal(node.type,'station');
  const goods=G.getShop(s,'commodity')[0];
  assert.ok(!renderMarketReport(s,{}).includes(node.name));
  assert.ok(!renderInitialPreview({state:s,item:goods}).includes(node.name));
  blockPort(s,node);
  assert.deepEqual(G.hearRumor(s).rumor,clue);
  const npc=getCommercialNpcs(s)[0];
  assert.match(renderNpcDialogue(npc,{topic:'chat',rumor:clue}),/到访后可查地点详情/);
  assert.equal(G.getIntelSource(s,node),'rumor');
  assert.ok(!renderMarketReport(s,{}).includes(node.name));
  assert.ok(!renderInitialPreview({state:s,item:goods}).includes(node.name));
  assert.doesNotMatch(renderMarketReport(s,{}),/暂停贸易|海盗团/);
  assert.ok(!renderJournalContent(s,'factions').includes(node.name));
  s.campaign.rumors[0].message='旧航报：曾见海盗';
  ok(G.restAtInn(s,1));
  const journal=renderJournalContent(s,'rumors');
  assert.match(journal,/第 1 周听闻 · 第 9 周失效[^]*旧航报：曾见海盗/);
  assert.ok(!journal.includes(node.name));
  ok(G.restAtInn(s,7));
  assert.ok(!renderMarketReport(s,{}).includes(node.name));
  assert.doesNotMatch(renderJournalContent(s,'rumors'),/旧航报/);
});

test('a clue about an unvisited scanned system is never issued twice while active',()=>{
  const s=open();
  const port=s.map.nodes.find(n=>n.type==='station' && !n.visited && G.getIntelSource(s,n)==='scan');
  for(const n of s.map.nodes) n.visited=n!==port;
  assert.equal(G.hearRumor(s).rumor.nodeId,port.id);
  ok(G.restAtInn(s,1));
  assert.equal(G.hearRumor(s).ok,false);
  assert.equal(G.getRumors(s).length,1);
  assert.ok(G.validateState(JSON.parse(JSON.stringify(s))));
  ok(G.restAtInn(s,7));
  assert.equal(G.hearRumor(s).rumor.nodeId,port.id);
});

test('a contract identifies an unexplored destination and permits marking it without exposing port details',()=>{
  const s=open(), job=offer(s,'freight');
  assert.equal(G.getIntelSource(s,job.destination),'unknown');
  assert.ok(renderContractBoard(s).includes('运至 '+job.destination.name));
  ok(G.acceptContract(s,job.id));
  const active=G.getActiveContract(s,job.id);
  const parcel=s.items.find(i=>i.id===active.parcelId);
  assert.ok(renderInitialPreview({state:s,item:parcel}).includes(job.destination.name));
  assert.ok(renderTaskJournal(s,'contracts').includes(job.destination.name));
  assert.ok(!renderMarketReport(s,{}).includes(job.destination.name));
  let target;
  createContractActions({getState:()=>s,host:{close(){}},navigate:(page,id)=>{target=id;}})
    ['track-contract']({dataset:{contract:job.id}});
  assert.equal(target,job.destination.id);
  assert.equal(G.getIntelSource(s,job.destination),'unknown');
});

test('a relay can mark the public gate at any range without visiting it or revealing local details',()=>{
  const s=open();
  s.sectorMaps[2]=G.generateMap(s.seed,2,s);
  const job=offer(s,'liaison');
  const gate=s.map.nodes.find(n=>n.targetSector===job.destinationSector);
  ok(G.acceptContract(s,job.id));
  assert.equal(job.destination.id,s.map.currentId);
  const entry=G.sectorLocation(job.destinationSector,job.destination.id);
  ok(G.createInstance(s,{name:'远方裂缝',duration:4,entry}));
  blockPort(s,job.destination);
  assert.ok(!renderJournalContent(s,'factions').includes(job.destination.name));
  assert.match(renderJournalContent(s,'instances'),/远方裂缝[^]*第 5 周关闭/);
  assert.match(G.getInnPreview(s,5).warnings.join(''),/远方裂缝/);
  assert.equal(G.getIntelSource(s,gate),'unknown');
  const targets=[];
  const follow=createContractActions({getState:()=>s,host:{close(){}},navigate:(page,id)=>targets.push([page,id])})['track-contract'];
  const before=structuredClone(s);
  const html=renderTaskJournal(s,'contracts');
  assert.ok(html.includes(job.destination.name));
  assert.ok(html.includes(gate.name+' → 第 '+gate.targetSector+' 星区'));
  assert.match(html,/距星门 \d+ 周/);
  assert.match(html,/data-action="track-contract"/);
  assert.doesNotMatch(html,/星门未探明|部分服务暂停|远方裂缝/);
  follow({dataset:{contract:job.id}});
  assert.deepEqual(targets,[['map',gate.id]]);
  assert.deepEqual(s,before);
  s.ship.upgrades.scanner=4;
  assert.equal(G.getIntelSource(s,gate),'scan');
  assert.equal(renderTaskJournal(s,'contracts'),html);
  follow({dataset:{contract:job.id}});
  assert.equal(G.isKnownLocation(s,gate),false);
  assert.ok(!renderJournalContent(s,'factions').includes(gate.name));
  ok(G.setDocked(s,false));
  assert.match(renderTaskJournal(s,'contracts'),/定位航线星门/);
  gate.visited=true;
  assert.match(renderTaskJournal(s,'contracts'),/距星门 \d/);
  follow({dataset:{contract:job.id}});
  assert.deepEqual(targets,[['map',gate.id],['map',gate.id],['map',gate.id]]);
});

test('classic invasion sectors and temporary interiors keep full contact information',()=>{
  const s=G.createGame(42);
  const port=s.map.nodes.find(n=>n.type==='station' && !n.visited);
  blockPort(s,port);
  assert.ok(renderJournalContent(s,'factions').includes(port.name+'（部分服务暂停）'));
  assert.match(renderMarketReport(s,{}),/暂停贸易/);
  const world=open(), {instance}=G.createInstance(world,{kind:'ruins'});
  ok(G.setDocked(world,false));
  ok(G.enterInstance(world,instance.id));
  const journal=renderJournalContent(world,'rumors');
  assert.match(journal,/晶核巢穴 · 距离 2 周/);
  assert.match(journal,/晶核异种 · \d+ 级拦截/);
});
