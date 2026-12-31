import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/voyage.js';
import { activateInvasion } from '../src/campaign-operations.js';
import { getSectorInfo, getSectorSize } from '../src/campaign.js';
import { previewChart } from '../src/campaign-pressure.js';
import { setDocked } from '../src/location-access.js';
import { getStationProfile } from '../src/location-profiles.js';
import { configureTroops } from '../src/troops.js';
import { createInstance, enterInstance } from '../src/instances.js';
import { getIntelSource, isKnownLocation, isLiveLocation, rememberInvestigationSignals, RUMOR_WEEKS } from '../src/intel.js';
import { chartDistances, findRoute } from '../src/routes.js';
import { createMapPreferences } from '../src/map-view.js';
import { createMapController } from '../src/ui/controllers/map-controller.js';
import { renderNodeIntel, renderNodeMenu, renderSectorMenu } from '../src/ui/views/map-menu.js';
import { renderChartRoute, renderRouteDetails, renderTravelStatus } from '../src/ui/views/navigation-status.js';
import { renderLocationEconomy, renderOccupationIntel, renderRouteRisk, renderSectorOccupationIntel } from '../src/ui/views/campaign-intel.js';
import { gateExitAlert } from '../src/ui/views/contact-intel.js';

function opening(pressure) {
  const state=createGame(42,{ruleset:'open',pressure});
  assert.ok(setDocked(state,false).ok);
  return state;
}
const pick=(state,type)=>state.map.nodes.find(n=>n.type===type && !isLiveLocation(state,n));
const selection=node=>({page:'map',mapView:'local',node:node.id,mapMenu:'expanded'});
const inspect=(state,node)=>{
  const ui=selection(node);
  return renderNodeMenu(state,ui,node)+renderNodeIntel({state,ui});
};
const pirates=[{id:'hunter',factionId:'pirates',name:'猎星号',respawn:4}];
const blocked=/猎星号|控制方|暂停服务|暂停贸易|可调查|可安全通行|敌舰强度|无拦截/;

test('a public starport landmark does not expose its services before discovery',()=>{
  const state=opening(),node=pick(state,'station');
  node.name='恒星<甲>';
  node.closedServices=['trade'];
  assert.ok(configureTroops(node,pirates,state));
  assert.ok(createInstance(state,{entry:{mapId:state.map.mapId,nodeId:node.id},name:'临时补给站'}).ok);
  const before=structuredClone(state);
  const ui=selection(node);
  const html=inspect(state,node);
  assert.match(html,/data-celestial-type/);
  assert.match(html,/星港 · 未探明/);
  assert.doesNotMatch(html,/特产供应|高价收购|供货等级|连接星区|临时补给站/);
  assert.equal(renderLocationEconomy(state,node),'');
  for (const view of [renderRouteDetails({state,ui}),renderChartRoute(state,findRoute(state.map,node.id))]) {
    const hop=view.split('<li ').at(-1);
    assert.match(hop,/星港 · 未探明/);
    assert.ok(!hop.includes(getStationProfile(node).name));
    assert.match(hop,/视野外 · 风险未知/);
  }
  for (const view of [html,renderRouteDetails({state,ui}),renderTravelStatus({state,travel:{destinationId:node.id}})]) {
    assert.match(view,/恒星&lt;甲&gt;/);
    assert.match(view,/星港 · 未探明/);
    assert.doesNotMatch(view,blocked);
  }
  assert.deepEqual(state,before);
  state.campaign.rumors=[{mapId:state.map.mapId,nodeId:node.id,day:state.day,expiresDay:state.day+RUMOR_WEEKS}];
  const rumored=inspect(state,node);
  assert.match(rumored,/旅店情报/);
  assert.match(rumored,/抵达后可探明/);
  assert.doesNotMatch(rumored,/特产供应|高价收购|供货等级|临时补给站/);
  assert.doesNotMatch(rumored,blocked);
  node.visited=true;
  const remote=inspect(state,node);
  assert.match(remote,/已到访/);
  assert.ok(remote.includes(getStationProfile(node).name));
  assert.match(remote,/特产供应[^]*购入[^]*高价收购/);
  assert.match(remote,/视野外[^]*敌情未知/);
  for (const view of [renderNodeMenu(state,ui,node),renderNodeIntel({state,ui})])
    assert.match(view,/临时补给站/);
  assert.doesNotMatch(remote,blocked);
  state.map.currentId=findRoute(state.map,node.id).at(-2);
  const live=inspect(state,node);
  for(const detail of ['猎星号','控制方','暂停贸易','临时补给站','舰载扫描']) assert.ok(live.includes(detail),detail);
});

test('scanning a public port reveals fleet contacts but not the industry, controller or temporary entrance',()=>{
  const state=opening(),node=pick(state,'station');
  node.region='隐藏区域名';
  node.closedServices=['trade'];
  assert.ok(configureTroops(node,[...pirates,{id:'merchant',name:'星舟号',factionId:'guild'}],state));
  assert.ok(createInstance(state,{entry:{mapId:state.map.mapId,nodeId:node.id},name:'临时补给站'}).ok);
  state.map.currentId=findRoute(state.map,node.id).at(-2);
  assert.equal(getIntelSource(state,node),'scan');
  assert.equal(isKnownLocation(state,node),false);
  assert.equal(renderLocationEconomy(state,node),'');
  const ui=selection(node), before=structuredClone(state);
  const menu=renderNodeMenu(state,ui,node), details=renderNodeIntel({state,ui});
  for (const view of [menu,details]) {
    assert.match(view,/星港 · 未探明/);
    assert.match(view,/抵达后可探明/);
    assert.match(view,/猎星号[^]*敌对 · 拦截/);
    assert.match(view,/星舟号[^]*中立 · 放行/);
    assert.doesNotMatch(view,/隐藏区域名|控制方|原属|临时补给站|暂停服务|供货等级|特产供应|高价收购|暂停贸易|区域难度|每 4 周/);
  }
  for (const view of [renderRouteDetails({state,ui}),renderChartRoute(state,findRoute(state.map,node.id))]) {
    const hop=view.split('<li ').at(-1);
    assert.match(hop,/星港 · 未探明/);
    assert.match(hop,/星舟号/);
    assert.match(hop,/海盗团[^]*级拦截/);
    assert.ok(!hop.includes(getStationProfile(node).name));
  }
  assert.deepEqual(state,before);
});

test('a one-off signal stays on the location card after leaving scan range until investigated',()=>{
  const state=opening(),node=pick(state,'salvage');
  const origin=state.map.currentId;
  node.investigationMode='once';
  assert.doesNotMatch(inspect(state,node),/调查信号/);
  state.map.currentId=findRoute(state.map,node.id).at(-2);
  rememberInvestigationSignals(state);
  const ui=selection(node);
  for(const current of [state.map.currentId,origin]) {
    state.map.currentId=current;
    for(const view of [renderNodeMenu(state,ui,node),renderNodeIntel({state,ui})]) {
      assert.match(view,/发现调查信号，抵达后可查看/);
      assert.doesNotMatch(view,/产出倾向|残骸打捞场|已收集|可调查|可采集|周后恢复|每 3 周|data-action="investigate"/);
    }
  }
  assert.equal(isLiveLocation(state,node),false);
  assert.equal(isKnownLocation(state,node),false);
  node.visited=true;
  assert.match(inspect(state,node),/待调查 · 单次/);
  state.map.currentId=node.id;
  assert.match(inspect(state,node),/data-action="investigate"[^]*>调查<\/button>/);
  node.lastInvestigationDay=state.day;
  assert.doesNotMatch(inspect(state,node),/data-action="investigate"/);
  state.map.currentId=origin;
  assert.doesNotMatch(inspect(state,node),/调查信号|待调查|可调查/);
});

test('repeatable resources are only disclosed on arrival, with a separate collection command label',()=>{
  const state=opening({preset:'standard'}),node=pick(state,'salvage');
  node.investigationMode='repeat';
  state.map.currentId=findRoute(state.map,node.id).at(-2);
  rememberInvestigationSignals(state);
  assert.doesNotMatch(inspect(state,node),/调查信号|采集|产出倾向|残骸打捞场|周后恢复/);
  const neighbor=state.map.currentId;
  state.map.currentId=node.id;
  node.visited=true;
  const ready=inspect(state,node);
  assert.match(ready,/可采集 · 每 3 周/);
  assert.match(ready,/data-action="investigate"[^>]*data-site="[^"]+"[^]*>采集<\/button>/);
  assert.doesNotMatch(ready,/可调查|>调查<\/button>/);
  node.lastInvestigationDay=state.day;
  state.day+=2;
  assert.match(inspect(state,node),/data-action="investigate"[^>]*disabled[^]*1 周后可采集/);
  state.map.currentId=neighbor;
  assert.match(inspect(state,node),/抵达时可采集/);
  node.visited=false;
  assert.ok(activateInvasion(state).ok);
  state.day=100001;
  const occupied=inspect(state,node);
  assert.match(occupied,/级占领军/);
  assert.doesNotMatch(occupied,/控制方|原属|服务封锁|产出倾向|残骸打捞场|可采集|调查信号/);
});

test('out-of-range collection estimates use the previous collection week without exposing live blockades',()=>{
  const state=opening({preset:'standard'}),node=pick(state,'salvage');
  node.investigationMode='repeat';
  node.visited=true;
  node.lastInvestigationDay=state.day;
  assert.ok(configureTroops(node,pirates,state));
  const route=findRoute(state.map,node.id);
  const hop=renderChartRoute(state,route).split('<li ').at(-1);
  assert.match(hop,/视野外 · 风险未知/);
  assert.doesNotMatch(hop,/拦截|敌对|安全通行|巡逻将恢复|未探明/);
  assert.match(inspect(state,node),/预计 3 周后可采集/);
  assert.doesNotMatch(inspect(state,node),/调查|猎星号|预计可采集/);
  state.day+=3;
  assert.match(inspect(state,node),/预计可采集/);
  assert.ok(activateInvasion(state).ok);
  state.day=100001;
  assert.match(inspect(state,node),/预计可采集/);
  assert.doesNotMatch(inspect(state,node),/封锁中|当前守军|调查点被封锁|猎星号/);
  assert.equal(renderOccupationIntel(state,node),'');
  const risk=renderRouteRisk(state,route);
  assert.ok(risk.includes(`${route.length-2} 处风险未知`));
  const count=state.map.nodes.filter(n=>isLiveLocation(state,n)).length;
  const summary=renderSectorOccupationIntel(state,state.sector,state.map);
  assert.ok(summary.includes(`视野内沦陷地点 · ${count} / ${count}`));
});

test('invasion uses collection for renewable sites and temporary one-off sites retain investigation',()=>{
  const invasion=createGame(42),temporary=opening();
  assert.ok(setDocked(invasion,false).ok);
  assert.ok(enterInstance(temporary,createInstance(temporary,{kind:'ruins'}).instance.id).ok);
  for (const state of [invasion,temporary]) {
    const node=state.map.nodes.find(n=>n.type==='salvage'&&n.investigationMode===(state===invasion?'repeat':'once'));
    state.map.currentId=node.id;
    const view=inspect(state,node);
    if (state===invasion) {
      assert.match(view,/可采集 · 每 3 周[^]*data-action="investigate"[^]*>采集<\/button>/);
      assert.doesNotMatch(view,/可调查|>调查<\/button>/);
    } else {
      assert.match(view,/data-action="investigate"[^]*>调查<\/button>/);
      assert.doesNotMatch(view,/可采集|>采集<\/button>/);
    }
  }
});

test('gates and their destination are public even before a scan, while access and exit threats remain private',()=>{
  const state=opening({preset:'standard'}),gate=pick(state,'gate');
  gate.closedServices=['gate'];
  const destination=getSectorInfo(gate.targetSector,state);
  const overview=()=>renderSectorMenu(state,{mapMenu:'expanded'},destination);
  assert.ok(overview().includes(`${getSectorSize(destination.id,state)} 个地点`));
  const origin=state.map.currentId;
  for(const current of [origin,findRoute(state.map,gate.id).at(-2)]) {
    state.map.currentId=current;
    const before=structuredClone(state),ui=selection(gate);
    const summary=overview();
    assert.equal(isKnownLocation(state,gate),false);
    assert.equal(isLiveLocation(state,gate),current!==origin);
    assert.equal(gateExitAlert(state,gate),'');
    assert.ok(summary.includes(`data-node-id="${gate.id}"`));
    assert.ok(summary.includes(`${gate.name} → 第 ${destination.id} 星区`));
    assert.doesNotMatch(summary,/星门待探明|星门已关闭|data-action="locate-gate"[^>]*disabled/);
    for (const view of [renderNodeMenu(state,ui,gate),renderNodeIntel({state,ui})]) {
      assert.match(view,/星门 · 未探明/);
      assert.match(view,/连接星区/);
      assert.ok(view.includes(destination.name));
      assert.doesNotMatch(view,/控制方|暂停服务|星门已关闭|目标敌舰强度|data-action="sector"/);
    }
    for (const view of [renderRouteDetails({state,ui}),renderChartRoute(state,findRoute(state.map,gate.id))]) {
      const hop=view.split('<li ').at(-1);
      assert.ok(hop.includes(`星门 → 第 ${destination.id} 星区 · 未探明`));
      assert.doesNotMatch(hop,/星门已关闭|跃迁出口/);
    }
    const travel=renderTravelStatus({state,travel:{destinationId:gate.id,total:3,completed:0}});
    assert.ok(travel.includes(`星门 → 第 ${destination.id} 星区 · 未探明`));
    assert.deepEqual(state,before);
  }
  state.map.currentId=origin;
  gate.visited=true;
  assert.ok(overview().includes(`data-node-id="${gate.id}"`));
  assert.ok(inspect(state,gate).includes(destination.name));
  assert.doesNotMatch(overview()+inspect(state,gate),/星门已关闭|暂停服务/);
  state.map.currentId=gate.id;
  assert.match(overview(),/星门已关闭/);
  gate.closedServices=[];
  const other=previewChart(state,destination.id);
  state.sectorMaps[destination.id]=other;
  const exit=other.nodes.find(n=>n.type==='gate'&&n.targetSector===state.sector);
  exit.visited=true;
  assert.ok(configureTroops(exit,pirates,state));
  assert.match(gateExitAlert(state,gate),/视野外，敌情未知/);
  assert.doesNotMatch(inspect(state,gate),/目标敌舰强度|猎星号/);
  assert.ok(activateInvasion(state).ok);
  state.day=100001;
  assert.equal(renderSectorOccupationIntel(state,destination.id,other),'');
  assert.doesNotMatch(overview()+gateExitAlert(state,gate),/级封锁|沦陷|失守|入侵预报|sector-occupation/);
});

test('choosing a non-adjacent sector points to the gate for the first hop in the ring',()=>{
  const state=opening(),target=getSectorInfo(3,state);
  const summary=renderSectorMenu(state,{mapMenu:'expanded'},target);
  const id=summary.match(/data-action="locate-gate"[^>]+data-node-id="([^"]+)"/)?.[1];
  const gate=state.map.nodes.find(n=>n.id===id);
  assert.equal(gate?.type,'gate');
  assert.equal(isKnownLocation(state,gate),false);
  assert.notEqual(gate.targetSector,target.id);
  assert.ok(summary.includes(`${gate.name} → 第 ${gate.targetSector} 星区`));
});

function chartController(state,ui,options={}) {
  return createMapController({
    getState:()=>state,getUI:()=>ui,document:{querySelector:()=>null,querySelectorAll:()=>[]},
    window:{matchMedia:()=>({matches:false})},audio:{play(){}},act(){},render(){},notify(){},
    animateStep:()=>true,...options,
  });
}

test('auto travel stops when a known route re-enters sensor range, including early detection at two hops', async ()=>{
  for(const range of [1,2]) {
    const state=opening(),distances=chartDistances(state.map,state.map.currentId);
    state.ship.upgrades.scanner=2*(range-1);
    const target=state.map.nodes.find(n=>distances.get(n.id)===range+1);
    const route=findRoute(state.map,target.id);
    for(const id of route.slice(1,-1))assert.ok(configureTroops(state.map.nodes.find(n=>n.id===id),[],state));
    target.visited=true;
    assert.ok(configureTroops(target,pirates,state));
    assert.equal(getIntelSource(state,target),'visited');
    assert.match(renderRouteRisk(state,route),/1 处风险未知/);
    const ui=selection(target),controller=chartController(state,ui);
    try {
      const stopped=await controller.begin().finished;
      assert.equal(stopped.reason,'scan-warning');
      assert.equal(stopped.completed,1);
      assert.equal(state.map.currentId,route[1]);
      assert.equal(state.encounter,null);
      assert.equal(ui.node,target.id);
      assert.equal(getIntelSource(state,target),'scan');
      assert.match(renderRouteDetails({state,ui}),/海盗团[^]*级拦截/);
    } finally {controller.destroy();}
  }
});

test('permanent chart settings are independent of the overview and temporary charts',()=>{
  const state=opening(),ui=selection(state.map.nodes[0]);
  const preferences=createMapPreferences(null);
  const names=Object.assign(new EventTarget(),{dataset:{mapOption:'names'},value:'none'});
  let controls;
  const controller=chartController(state,ui,{preferences,
    document:{querySelector:()=>null,querySelectorAll:selector=>selector==='[data-map-option]'?[names]:[]},
    createViewport(_view,options){controls=options;return {getZoom:()=>options.zoom,destroy(){}};},
  });
  try {
    controller.bind();
    controls.onZoom(1.25,{autoFit:false});
    names.dispatchEvent(new Event('change'));
    assert.equal(preferences.get('local').zoom,1.25);
    assert.equal(preferences.get('local').names,'none');
    assert.notEqual(preferences.get('instance').names,'none');
    ui.mapView='sectors';
    controller.bind();
    controls.onZoom(.75,{autoFit:false});
    assert.equal(preferences.get('sectors').zoom,.75);
    ui.mapView='local';
    assert.ok(enterInstance(state,createInstance(state,{kind:'ruins'}).instance.id).ok);
    controller.bind();
    controls.onZoom(1.5,{autoFit:false});
    assert.equal(preferences.get('instance').zoom,1.5);
    assert.equal(preferences.get('local').zoom,1.25);
  } finally {controller.destroy();}
});
