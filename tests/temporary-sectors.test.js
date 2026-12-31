import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/domain.js';
import { advanceWorldTime } from '../src/campaign-operations.js';
import { createMapActions } from '../src/ui/actions/map-actions.js';
import { createUIState } from '../src/ui/model.js';
import { renderMapPage } from '../src/ui/views/map.js';
import { renderEntrances } from '../src/ui/views/instances.js';
import { findRoute } from '../src/routes.js';

const copy = state => JSON.parse(JSON.stringify(state));
const open = seed => G.createGame(seed,{ruleset:'open',sectorCount:3,sectorSize:50});
function reload(state) {
  const restored=copy(state);
  assert.equal(G.validateState(restored),true);
  const active=G.getCurrentInstance(restored);
  assert.equal(restored.map,active ? active.map : restored.sectorMaps[restored.sector]);
  assert.deepEqual(copy(restored),copy(state));
  return restored;
}
function make(state,options={}) {
  const created=G.createInstance(state,options);
  assert.equal(created.ok,true,created.message);
  return created.instance.id;
}
function depart(state,id) {
  G.setDocked(state,false);
  const result=G.enterInstance(state,id);
  assert.equal(result.ok,true,result.message);
}
function win(state) {
  const result=G.completeBattle(state,{victory:true,hull:90});
  assert.equal(result.ok,true,result.message);
  return result.loot[0].id;
}

test('every large open sector has a short trading loop and no unavoidable transit waypoint between gates and home',()=>{
  for (const size of [50,80]) for(let seed=1;seed<=10;seed++) for(let sector=1;sector<=3;sector++){
    const map=G.generateMap(seed,sector,{ruleset:'open',sectorSize:size,sectorCount:3});
    const ports=map.nodes.filter(n=>n.type==='station'&&n.id!=='n0');
    assert.ok(ports.some(p=>map.edges.some(edge=>edge.includes('n0')&&edge.includes(p.id))));
    const anchors=map.nodes.filter(n=>n.type==='gate'||n.id==='n0');
    assert.equal(anchors.length,3);
    for(const [i,start] of anchors.entries())for(const end of anchors.slice(i+1)){
      const path=findRoute(map,end.id,start.id);
      for(const blocked of path.slice(1,-1)){
        assert.ok(findRoute({...map,nodes:map.nodes.filter(n=>n.id!==blocked)},end.id,start.id));
      }
    }
  }
});

test('natural entrances are open-world only, stay at their real locations and never reappear on load',()=>{
  assert.deepEqual(G.getInstances(G.createGame(92)),[]);
  let s=open(92);
  const [hole,ruins]=G.getInstances(s);
  assert.deepEqual([hole.kind,ruins.kind],['wormhole','ruins']);
  assert.notDeepEqual(hole.entry,ruins.entry);
  assert.equal(G.enterInstance(s,hole.id).ok,false);
  G.setDocked(s,false);
  assert.equal(G.enterInstance(s,hole.id).ok,false);
  assert.equal(G.closeInstance(s,ruins.id),true);
  s=reload(s);
  assert.deepEqual(G.getInstances(s).map(r=>r.id),[hole.id]);
  assert.notEqual(make(s,{kind:'ruins'}),ruins.id);
});

test('ruins freeze world deadlines, merchants and invasion while combat, cargo and progress survive saves and withdrawal',()=>{
  let s=G.createGame(456);
  const offer=G.getContractBoard(s).offers.find(o=>o.kind==='freight');
  assert.ok(G.acceptContract(s,offer.id).ok);
  const id=make(s,{kind:'ruins'}),other=make(s,{duration:1});
  const home=copy(s.map),shops=copy(s.shops),pressure=G.getCampaignPressureInfo(s);
  depart(s,id);
  assert.deepEqual(G.getShop(s),[]);
  assert.equal(G.newSector(s).ok,false);
  assert.equal(G.createInstance(s).ok,false);
  assert.equal(G.enterInstance(s,other).ok,false);
  assert.ok(G.moveTo(s,'n1').ok);
  assert.equal(s.encounter.template,'beasts');
  assert.equal(G.leaveInstance(s).ok,false);
  assert.equal(G.closeInstance(s,id),false);
  s=reload(s);
  const item=win(s);
  assert.equal(G.leaveInstance(s).ok,false);
  s=reload(s);
  G.collectAllLoot(s);
  assert.ok(s.items.some(i=>i.id===item));
  advanceWorldTime(s,42);
  assert.equal(G.getCurrentInstance(s).localWeeks,43);
  assert.equal(s.day,1);
  assert.deepEqual(G.getCampaignPressureInfo(s),pressure);
  assert.deepEqual(s.shops,shops);
  assert.deepEqual(s.sectorMaps[1],home);
  assert.ok(G.leaveInstance(s).ok);
  assert.equal(G.enterInstance(s,id).ok,false);
  s=reload(s);
  assert.deepEqual(s.map,home);
  assert.ok(s.items.some(i=>i.id===item));
  assert.equal(G.getActiveContracts(s)[0].id,offer.id);
  assert.deepEqual(G.getInstances(s).map(r=>r.id),[other]);
});

test('two wormholes keep independent battles, surveys and timers, with deferred refresh until departure',()=>{
  let s=open(98);
  const a=make(s,{refresh:4}), b=make(s,{refresh:null,duration:2});
  depart(s,a);
  assert.ok(G.moveTo(s,'n1').ok);
  s=reload(s);
  win(s);
  G.discardPendingLoot(s);
  assert.ok(G.leaveInstance(s).ok);
  depart(s,a);
  assert.ok(G.moveTo(s,'n1').ok);
  assert.equal(s.encounter,null);
  assert.equal(s.instances.records[b],undefined);
  const site=s.map.nodes[1];
  const result=G.investigate(s);
  if(result.event)assert.ok(G.investigate(s,'n1',{key:result.event.key,choiceId:result.event.choices.find(c=>!c.disabledReason).id}).ok);
  G.discardPendingLoot(s);
  assert.ok(G.getInvestigationInfo(s,site).exhausted);
  advanceWorldTime(s,7);
  assert.equal(s.map.nodes[1],site);
  assert.equal(G.getCurrentInstance(s).generation,0);
  s=reload(s);
  assert.ok(G.leaveInstance(s).ok);
  assert.equal(s.instances.records[a].generation,2);
  assert.equal(s.instances.records[a].refreshDay,13);
  depart(s,a);
  assert.equal(G.getInvestigationInfo(s,s.map.nodes[1]).ready,true);
  assert.ok(G.moveTo(s,'n1').encounter);
  reload(s);
});

test('a wormhole collapsing on arrival retains combat and loot but forbids further travel, then frees the chart',()=>{
  let s=open(55);
  const id=make(s,{duration:1});
  assert.doesNotMatch(renderEntrances(s,s.map.nodes[0]),/刷新/);
  depart(s,id);
  assert.ok(G.moveTo(s,'n1').encounter);
  assert.equal(G.getCurrentInstance(s).closed,true);
  assert.ok(!G.getInstances(s).some(r=>r.id===id));
  s=reload(s);
  win(s);
  s=reload(s);
  assert.equal(G.leaveInstance(s).ok,false);
  G.discardPendingLoot(s);
  assert.equal(G.moveTo(s,'n3').ok,false);
  assert.equal(G.closeInstance(s,id),false);
  assert.equal(G.investigate(s).ok,false);
  assert.equal(G.leaveInstance(s).ok,true);
  assert.deepEqual(G.currentLocation(s),G.sectorLocation(1,'n0'));
  assert.equal(s.instances.records[id],undefined);
  reload(s);
});

test('rescue detaches temporary charts before seeking a permanent port and charges only the selected clock',()=>{
  for(const kind of ['ruins','wormhole']){
    const s=open(72),id=make(s,{kind});
    depart(s,id);
    assert.ok(G.moveTo(s,'n1').encounter);
    assert.equal(G.completeBattle(s,{victory:false}).defeat,true);
    assert.ok(G.isDocked(s));
    assert.equal(s.day,kind==='ruins'?1:3);
    assert.equal(s.map,s.sectorMaps[1]);
    assert.equal(!!s.instances.records[id],kind==='wormhole');
    reload(s);
  }
});

test('corrupt instance identities, returns, deadlines and links cannot become permanent charts or stranded voyages',()=>{
  const s=open(26),id=make(s);
  depart(s,id);
  for(const corrupt of [
    r=>{r.returnTo.nodeId='n42';},r=>{r.returnTo=null;},r=>{r.entry.mapId=id;},
    r=>{r.map.nodes[1].instanceId='instance:60';},r=>{r.map.nodes[0].type='station';},
    r=>{r.map.edges[0]=['n0','n0'];},r=>{r.expiresDay=String(r.expiresDay);},
    r=>{r.refreshDay+=1;},r=>{r.generation=-1;},r=>{r.map.nodes[1].targetSector=2;},
  ]){
    const bad=copy(s);corrupt(bad.instances.records[id]);
    assert.equal(G.validateState(bad),false,corrupt.toString());
  }
  const bad=copy(s);delete bad.instances.records[id];
  assert.equal(G.validateState(bad),false);
  assert.equal(G.closeInstance(s,'__proto__'),false);
  reload(s);
});

test('rift controls follow the current location, map access and active encounter',()=>{
  const s=open(21),id=make(s,{kind:'wormhole'});
  G.setDocked(s,false);
  const ui=createUIState(s);
  const page=(active=false)=>renderMapPage({state:s,ui,mapPreferences:{local:{}},travelState:{active,routeIds:[]}});
  const actions=()=>[...page().matchAll(/<button [^>]*data-action="instance-prompt"[^>]*>[^]*?<\/button>/g)].map(m=>m[0]);
  for(const menu of ['arrival','expanded']) {
    ui.mapMenu=menu;
    const buttons=actions();
    assert.equal(buttons.length,1);
    assert.match(buttons[0],/rift-enter[^]*aria-haspopup="dialog"[^]*signal-rift[^]*临时航路/);
  }
  ui.serviceOrigin={page:'map'};
  assert.deepEqual(actions(),[]);
  ui.serviceOrigin=null;
  assert.ok(G.enterInstance(s,id).ok);
  ui.node=s.map.nodes[2].id;
  assert.match(page(),/class="chart-header rift-header"[^]*rift-exit[^]*撤离[^]*同步计时/);
  assert.equal(actions().length,1);
  assert.doesNotMatch(actions()[0],/disabled|rift-enter/);
  assert.match(page(true),/rift-exit[^>]*disabled/);
  s.pendingLoot=[{type:'beam'}];
  assert.match(actions()[0],/disabled/);
  s.pendingLoot=[];
  ui.serviceOrigin={page:'map'};
  assert.deepEqual(actions(),[]);
  ui.serviceOrigin=null;
  assert.ok(G.moveTo(s,'n1').ok);
  assert.ok(s.encounter);
  ui.node=s.map.currentId;
  assert.match(actions()[0],/disabled/);
});

test('chart commands require confirmation, reset stale map selections and route back to the same port',()=>{
  const s=open(21),id=make(s,{kind:'ruins'});
  G.setDocked(s,false);
  const ui=createUIState(s);
  let html='';
  const actions=createMapActions({getState:()=>s,getUI:()=>ui,act:r=>r.ok,render(){},
    map:{isActive:()=>false,center(){}},host:{show(markup,modal){html=markup;ui.modal=modal;},close(){ui.modal=null;}}});
  const button={dataset:{instance:id}};
  assert.match(renderEntrances(s,s.map.nodes[0]),/主世界暂停/);
  actions['enter-instance'](button);
  assert.equal(G.getCurrentInstance(s),null);
  actions['instance-prompt']();
  assert.match(html,/进入沉眠遗迹/);
  ui.node='n38';ui.departureTarget='n39';
  actions['enter-instance'](button);
  assert.equal(ui.departureTarget,null);
  assert.equal(ui.node,'n0');
  assert.equal(G.getCurrentInstance(s).id,id);
  actions['instance-prompt']();
  assert.match(html,/入口消失/);
  actions['exit-instance']();
  assert.equal(ui.modal,null);
  assert.equal(s.map,s.sectorMaps[1]);
});

test('permanent commercial records cannot be forged for an instance with the same node ID',()=>{
  const s=open(45);
  const trader=Object.values(s.npcs.records).find(r=>r.kind==='standard' && r.home.nodeId==='n0');
  const fake=copy(trader);
  fake.id=fake.id.replace('-s1-','-snull-');
  fake.home.mapId=G.getInstances(s)[0].id;
  s.npcs.records[fake.id]=fake;
  assert.equal(G.validateState(copy(s)),false);
});
