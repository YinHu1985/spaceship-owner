import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame, configureTroops, getMarkedEnemies, getArrivalInfo, isLiveLocation, isKnownLocation,
  getIntelSource, getStationProfile, changeFactionStanding, setTerritoryControl, createInstance,
  activateInvasion, setDocked, validateState,
} from '../src/domain.js';
import { defeatTroop } from '../src/troops.js';
import { findRoute } from '../src/routes.js';
import { createSaveRepository } from '../src/platform/save-storage.js';
import { renderStarMap } from '../src/ui/views/star-chart.js';
import { renderNodeMenu, renderNodeIntel } from '../src/ui/views/map-menu.js';
import { renderRouteDetails } from '../src/ui/views/navigation-status.js';

const target={id:'quarry',name:'猎星号<首领>',factionId:'pirates'};
const ambush={id:'ambush',name:'隐蔽伏兵',factionId:'crystals'};
const guard={id:'guard',name:'驻港警卫',factionId:'controller',template:'guard'};

function fixture(pressure) {
  const state=createGame(42,{ruleset:'open',pressure});
  assert.ok(setDocked(state,false).ok);
  const here=state.map.nodes.find(n=>n.id===state.map.currentId);
  const node=state.map.nodes.find(n=>n.type==='station' && n.stationType!==here.stationType &&
    findRoute(state.map,n.id).length>=4);
  const approach=findRoute(state.map,node.id).at(-2);
  const neighbor=state.map.nodes.find(n=>n.id===approach);
  assert.ok(!isLiveLocation(state,neighbor)&&!isLiveLocation(state,node)&&!isKnownLocation(state,node));
  assert.ok(configureTroops(neighbor,[{id:'scout',name:'邻星侦察队',factionId:'beasts'}],state));
  assert.ok(setTerritoryControl(state,node,'guild').ok);
  node.closedServices=['trade'];
  assert.ok(createInstance(state,{entry:{mapId:state.map.mapId,nodeId:node.id},name:'隐蔽入口'}).ok);
  return {state,node,neighbor};
}

function roundTrip(state,node) {
  const data=new Map();
  const saves=createSaveRepository({getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value)});
  assert.ok(saves.save(state));
  const loaded=saves.load();
  assert.ok(loaded);
  return {state:loaded,node:loaded.map.nodes.find(n=>n.id===node.id)};
}

function previews(state,node) {
  const ui={page:'map',mapView:'local',node:node.id,mapMenu:'expanded'};
  const chart=renderStarMap(state,node.id,{names:'all',difficulty:true,markers:true});
  const marker=chart.match(new RegExp(`<button [^>]*data-node="${node.id}"[^>]*>[^]*?</button>`))[0];
  return {chart,marker,menu:renderNodeMenu(state,ui,node),detail:renderNodeIntel({state,ui}),route:renderRouteDetails({state,ui})};
}

test('one marked hostile is visible beyond sensors without revealing its system or changing the actual interception',()=>{
  const {state,node,neighbor}=fixture();
  assert.ok(configureTroops(node,[guard,{...ambush,priority:10},{...target,alwaysVisible:true,respawn:null}],state));
  const before=structuredClone(state);
  assert.deepEqual(getMarkedEnemies(state,node),[target]);
  assert.deepEqual(getMarkedEnemies(state,neighbor),[]);
  assert.equal(getArrivalInfo(state,node).threat.troopId,ambush.id);
  const {chart,marker,menu,detail,route}=previews(state,node);
  for(const html of [marker,menu,detail]) {
    assert.match(html,/猎星号&lt;首领&gt;/);
    assert.doesNotMatch(html,/<首领>|控制方|原属|星际商会控制|隐蔽入口|暂停服务|特产供应|供货等级/);
    assert.ok(!html.includes(getStationProfile(node).name));
  }
  assert.match(marker,/data-explored="false"/);
  assert.match(marker,/data-chart-signal="target"/);
  assert.match(marker,/signal-port/);
  assert.doesNotMatch(marker,/data-occupation=|data-hostile=|signal-rift/);
  assert.doesNotMatch(chart+menu+detail+route,/驻港警卫|隐蔽伏兵|邻星侦察队/);
  assert.equal(getIntelSource(state,node),'unknown');
  assert.equal(isKnownLocation(state,node),false);
  assert.equal(isLiveLocation(state,node),false);
  assert.deepEqual(state,before);
  const saved=roundTrip(state,node);
  assert.deepEqual(getMarkedEnemies(saved.state,saved.node),[target]);
  assert.match(previews(saved.state,saved.node).marker,/猎星号/);
  assert.ok(defeatTroop(saved.state,saved.node,target.id));
  const cleared=roundTrip(saved.state,saved.node);
  assert.deepEqual(getMarkedEnemies(cleared.state,cleared.node),[]);
  assert.doesNotMatch(Object.values(previews(cleared.state,cleared.node)).join(''),/猎星号|隐蔽伏兵|data-chart-signal="target"/);
});

test('an individual bounty does not reveal the occupation force that would intercept the ship first',()=>{
  const {state,node}=fixture({preset:'standard'});
  assert.ok(configureTroops(node,[{...target,alwaysVisible:true}],state));
  assert.ok(activateInvasion(state).ok);
  state.day=100001;
  assert.equal(getArrivalInfo(state,node).threat.source,'occupation');
  assert.deepEqual(getMarkedEnemies(state,node),[target]);
  const {marker,menu,detail}=previews(state,node);
  assert.doesNotMatch(marker,/data-occupation=|失守|沦陷|占领军|控制/);
  for(const html of [marker,menu,detail]) {
    assert.match(html,/猎星号/);
    assert.doesNotMatch(html,/占领军|当前守军|控制方/);
  }
  node.alwaysShowEnemies=true;
  assert.ok(getMarkedEnemies(state,node).some(unit=>unit.factionId==='ai'));
});

test('system-wide marking only tracks present enemies and rechecks controller allegiance and story activation',()=>{
  const {state,node,neighbor}=fixture();
  const dormant={id:'dormant',name:'沉睡旗舰',factionId:'ai',trigger:'story',requiresFlag:'awake'};
  assert.ok(configureTroops(node,[target,ambush,guard,dormant],state));
  assert.deepEqual(getMarkedEnemies(state,node),[]);
  node.alwaysShowEnemies=true;
  const saved=roundTrip(state,node);
  assert.equal(saved.node.alwaysShowEnemies,true);
  const marked=()=>getMarkedEnemies(saved.state,saved.node);
  assert.deepEqual(marked().map(t=>t.id).sort(),['ambush','quarry']);
  assert.deepEqual(getMarkedEnemies(saved.state,saved.state.map.nodes.find(n=>n.id===neighbor.id)),[]);
  const {menu,detail}=previews(saved.state,saved.node);
  for (const html of [menu,detail]) {
    assert.match(html,/隐蔽伏兵/);
    assert.match(html,/猎星号/);
    assert.doesNotMatch(html,/沉睡旗舰|驻港警卫|邻星侦察队|控制方/);
  }
  assert.ok(changeFactionStanding(saved.state,'guild',-50).ok);
  assert.deepEqual(marked().find(t=>t.id===guard.id),{id:'guard',name:guard.name,factionId:'guild'});
  assert.ok(changeFactionStanding(saved.state,'guild',100).ok);
  assert.ok(!marked().some(t=>t.id===guard.id));
  saved.state.campaign.storyFlags.awake=true;
  assert.ok(marked().some(t=>t.id===dormant.id));
  saved.state.campaign.storyFlags.awake=false;
  assert.ok(!marked().some(t=>t.id===dormant.id));
  saved.node.alwaysShowEnemies=false;
  assert.deepEqual(marked(),[]);
  assert.doesNotMatch(Object.values(previews(saved.state,saved.node)).join(''),/猎星号|隐蔽伏兵/);
});

test('an individual mark reports the current week, never a future spawn forecast',()=>{
  const {state,node}=fixture();
  const delayed={...target,alwaysVisible:true,initialChance:0,respawn:2};
  assert.ok(configureTroops(node,[delayed],state));
  assert.ok(getArrivalInfo(state,node,{day:state.day+2}).threat);
  const hidden=()=>{
    assert.deepEqual(getMarkedEnemies(state,node),[]);
    assert.doesNotMatch(Object.values(previews(state,node)).join(''),/猎星号/);
  };
  hidden();
  state.day+=2;
  assert.deepEqual(getMarkedEnemies(state,node),[target]);
  assert.ok(defeatTroop(state,node,target.id));
  state.day++;
  hidden();
  state.day++;
  assert.deepEqual(getMarkedEnemies(state,node),[target]);
  assert.ok(configureTroops(node,[{...target,alwaysVisible:false}],state));
  hidden();
});

test('non-boolean marker flags are rejected on configuration and on save import',()=>{
  const {state,node}=fixture();
  assert.ok(configureTroops(node,[target],state));
  assert.ok(validateState(structuredClone(state)));
  const before=structuredClone(state);
  for(const value of [0,1,'true',null,{},[]]) {
    assert.equal(configureTroops(node,[{...target,alwaysVisible:value}],state),false);
    const invalidNode=structuredClone(state),invalidTroop=structuredClone(state);
    invalidNode.map.nodes.find(n=>n.id===node.id).alwaysShowEnemies=value;
    invalidTroop.map.nodes.find(n=>n.id===node.id).troops[0].alwaysVisible=value;
    assert.equal(validateState(invalidNode),false);
    assert.equal(validateState(invalidTroop),false);
  }
  assert.deepEqual(state,before);
});
