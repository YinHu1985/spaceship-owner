import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, moveTo } from '../src/voyage.js';
import { setDocked } from '../src/location-access.js';
import { configureTroops } from '../src/troops.js';
import { changeFactionStanding, setTerritoryControl } from '../src/factions.js';
import { getArrivalInfo } from '../src/contacts.js';
import { findRoute } from '../src/routes.js';
import { validateState } from '../src/save-state.js';
import { createMapController } from '../src/ui/controllers/map-controller.js';
import { renderStarMap } from '../src/ui/views/star-chart.js';
import { renderNodeMenu, renderNodeIntel } from '../src/ui/views/map-menu.js';
import { renderRouteDetails } from '../src/ui/views/navigation-status.js';
import { renderRouteRisk } from '../src/ui/views/campaign-intel.js';
import { renderEncounterIntel } from '../src/ui/views/encounter-intel.js';

const chartButton = (state,id) => renderStarMap(state,id).split(`data-node="${id}"`)[1].split('</button>')[0];
const game = () => createGame(42,{pressure:{preset:'off'}});
const menu = (state,node) => renderNodeMenu(state,{page:'map',node:node.id,mapMenu:'expanded'},node);

test('territorial control, fleet affiliation and actual interception are independent chart signals', () => {
  const state=game(), node=state.map.nodes[2];
  assert.ok(setTerritoryControl(state,node,'guild').ok);
  assert.ok(configureTroops(node,[{id:'watch',factionId:'federation',respawn:[5,8]}],state));
  const ui={page:'map',node:node.id,mapMenu:'expanded'};
  assert.match(renderStarMap(state),/data-territory="guild"/);
  assert.match(menu(state,node),/控制方[^]*星际商会[^]*边境联邦[^]*中立 · 放行/);
  assert.match(chartButton(state,node.id),/data-hostile="false"[^]*data-chart-signal="passing" data-faction="federation"/);
  assert.doesNotMatch(menu(state,node)+renderRouteDetails({state,ui}),/敌对巡逻|敌对 · 拦截|处拦截/);
  assert.ok(changeFactionStanding(state,'federation',45).ok);
  assert.match(renderNodeIntel({state,ui}),/友好 · 放行 · 每 5～8 周/);
  assert.ok(changeFactionStanding(state,'federation',-90).ok);
  assert.match(chartButton(state,node.id),/data-hostile="true"[^]*data-chart-signal="hostile" data-faction="federation"/);
  assert.match(menu(state,node),/敌对 · 拦截/);
  assert.match(renderRouteDetails({state,ui}),/边境联邦 1 级拦截/);
  assert.ok(moveTo(state,node.id).ok);
  assert.equal(state.encounter.factionId,'federation');
});

test('a returning patrol is flagged at the right hop and stops auto travel exactly as forecast', async () => {
  const state=game(), middle=state.map.nodes[1], target=state.map.nodes[4];
  const route=findRoute(state.map,target.id);
  assert.deepEqual(route,['n0','n1','n4']);
  assert.ok(setDocked(state,false).ok);
  assert.ok(configureTroops(middle,[{id:'escort',factionId:'guild'}],state));
  assert.ok(configureTroops(target,[
    {id:'friend',factionId:'federation',priority:10},
    {id:'raid',name:'赤潮 <旗舰>',factionId:'pirates',initialChance:0,respawn:2,difficultyRule:{enemy:{base:6}}},
    {id:'story',name:'远古守卫',factionId:'ai',trigger:'story',respawn:null},
  ],state));
  const ui={page:'map',node:target.id,mapMenu:'expanded'};
  const before=structuredClone(state);
  assert.equal(getArrivalInfo(state,target,{day:state.day+1}).threat,null);
  const forecast=getArrivalInfo(state,target,{day:state.day+2});
  assert.ok(forecast.recovering);
  assert.match(chartButton(state,target.id),/抵达前巡逻将恢复[^]*data-faction="pirates"[^]*data-recovering="true"/);
  assert.match(renderRouteRisk(state,route),/1 处拦截 · 抵达前巡逻将恢复/);
  const stops=renderRouteDetails({state,ui}).match(/<li class="route-step[^]*?<\/li>/g);
  assert.doesNotMatch(stops[1],/拦截|恢复/);
  assert.match(stops[2],/抵达前巡逻将恢复 · 海盗团 6 级拦截/);
  const html=menu(state,target);
  assert.match(html,/中立 · 放行[^]*赤潮 &lt;旗舰&gt;[^]*敌对 · 拦截[^]*远古守卫[^]*待命/);
  assert.doesNotMatch(html,/<旗舰>/);
  assert.deepEqual(state,before);
  const saved=JSON.parse(JSON.stringify(state));
  assert.ok(validateState(saved));
  assert.deepEqual(getArrivalInfo(saved,saved.map.nodes[4],{day:saved.day+2}),forecast);
  assert.equal(menu(saved,saved.map.nodes[4]).split('</header>')[1],html.split('</header>')[1]);
  const moves=[];
  const controller=createMapController({
    getState:()=>saved,getUI:()=>ui,document:{querySelector:()=>null,querySelectorAll:()=>[]},
    window:{matchMedia:()=>({matches:false})},audio:{play(){}},render(){},notify(){},
    act:()=>moves.push(saved.map.currentId),animateStep:()=>true,
  });
  try {
    const result=await controller.begin().finished;
    assert.equal(result.reason,'encounter');
    assert.deepEqual(moves,route.slice(1));
    assert.equal(saved.encounter.troopId,forecast.threat.troopId);
    assert.equal(saved.encounter.difficulty,forecast.threat.difficulty);
    assert.match(renderEncounterIntel(saved.encounter,{state:saved}),/海盗团 · 赤潮 &lt;旗舰&gt;/);
  } finally { controller.destroy(); }
});

test('AI blockade intel keeps the original owner visible and a pass suppresses local intercept warnings', () => {
  const state=createGame(42,{start:'mobilize'});
  const node=state.map.nodes[4], ui={page:'map',node:node.id};
  assert.ok(configureTroops(node,[{id:'patrol',factionId:'pirates'}],state));
  state.day=11;
  const details=renderNodeIntel({state,ui});
  assert.match(details,/原属[^]*边境联邦[^]*控制方[^]*失控 AI/);
  assert.match(details,/当前守军[^]*级占领军/);
  assert.match(details,/海盗团[^]*敌对 · 未拦截/);
  assert.match(chartButton(state,node.id),/data-hostile="true"[^]*data-faction="ai"/);
  state.campaign.invasion={startedAt:0,delays:{3:2},passageUntil:12};
  assert.match(chartButton(state,node.id),/data-hostile="false"[^]*可安全通行/);
  assert.doesNotMatch(renderRouteDetails({state,ui}),/级拦截|已沦陷/);
  assert.equal(renderRouteRisk(state,findRoute(state.map,node.id)),'');
});

test('service closures are visible without inventing an AI blockade or a hostile fleet', () => {
  const state=game(), gate=state.map.nodes.find(node=>node.type==='gate');
  const station=state.map.nodes[4];
  station.closedServices=['trade','repair'];
  const intel=renderNodeIntel({state,ui:{node:station.id}});
  assert.match(intel,/暂停服务[^]*贸易、维修/);
  assert.match(intel,/暂停贸易/);
  assert.doesNotMatch(intel,/封锁中|级拦截/);
  assert.ok(setDocked(state,false).ok);
  state.map.currentId=gate.id;
  gate.closedServices=['gate'];
  const html=menu(state,gate);
  assert.match(html,/data-action="sector"[^>]*disabled[^]*星门已关闭/);
  assert.doesNotMatch(html,/进入跃迁站|星门封锁/);
});
