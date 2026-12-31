import { worldSteps } from '../src/world-clock.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, newSector, escapeEncounter } from '../src/voyage.js';
import { normalizeCampaignConfig } from '../src/campaign.js';
import { validateState } from '../src/save-state.js';
import { grantVisitAccess } from '../src/campaign-operations.js';
import { getOccupationInfo } from '../src/campaign-pressure.js';
import { getStationProfile, stationDemandGoods } from '../src/location-profiles.js';
import { renderNewGame } from '../src/main-menu.js';
import { campaignIntro } from '../src/ui/views/officer.js';
import { renderLocationEconomy, renderSectorOccupationIntel } from '../src/ui/views/campaign-intel.js';
import { renderMapPage } from '../src/ui/views/map.js';
import { renderRouteDetails } from '../src/ui/views/navigation-status.js';
import { renderCommercialPage } from '../src/ui/views/commerce.js';
import { createMenuController } from '../src/ui/controllers/menu-controller.js';
import { createUIState } from '../src/ui/model.js';
import { createMapPreferences } from '../src/map-view.js';
import { getTradePrice } from '../src/commerce.js';

test('recommended starts grant the advertised balance once and retain legacy defaults',()=>{
  const original=createGame(42);
  assert.deepEqual(createGame(42,{start:'standard'}),original);
  assert.equal(createGame(42,{pressure:{preset:'urgent'}}).credits,1240);
  for(const [start,credits,preset,graceSteps,restSteps] of [
    ['standard',1240,'standard',16,6],['mobilize',6200,'urgent',8,3],['salvage',620,'relaxed',32,15],
  ]){
    const state=createGame(42,{start});
    assert.equal(state.credits,credits);
    assert.deepEqual(state.campaign.config.pressure,{preset,graceSteps,intervalSteps:1,restSteps});
    const html=renderNewGame(state.campaign.config);
    assert.equal((html.match(/data-action="campaign-start"/g)||[]).length,3);
    assert.match(html,new RegExp(`data-start="${start}"[^>]*aria-pressed="true"`));
    assert.ok(html.includes(`${credits.toLocaleString('zh-CN')} 信用点 · ${graceSteps} 周后入侵 · 连推 3 周 · 休整 ${restSteps} 周`));
    const save=JSON.parse(JSON.stringify(state));
    save.credits=25;
    assert.ok(validateState(save));
    assert.equal(save.credits,25);
    assert.deepEqual(save.campaign.config,state.campaign.config);
  }
  for(const start of [null,42,'__proto__','unknown',['mobilize']]){
    assert.equal(normalizeCampaignConfig({start}),null);
  }
});

test('selecting a start preserves ship and world settings and manual clock edits keep the grant',()=>{
  let state=createGame(17),confirm;
  const ui=createUIState(state),listeners=new Map(),fields={};
  ui.screen='new';
  ui.newConfig=normalizeCampaignConfig({sectorCount:30,sectorSize:80});
  ui.newShip={...ui.newShip,name:'拾光',hullType:'assault'};
  const controller=createMenuController({session:{hasSave:()=>true,replace:next=>{state=next;}},getUI:()=>ui,
    document:{querySelector:key=>fields[key]||null,addEventListener:(key,fn)=>listeners.set(key,fn),removeEventListener:key=>listeners.delete(key)},
    window:{scrollTo(){}},battle:{destroy(){}},map:{stop(){}},host:{close(){},show(html,id){ui.modal=id;confirm=html;}},
    playIntro(){},persist(){},render(){},notify:message=>assert.fail(message),
  });
  controller.mount();
  const actions=controller.actions;
  actions['campaign-start']({dataset:{start:'mobilize'}});
  assert.equal(ui.newConfig.sectorCount,30);
  assert.equal(ui.newConfig.sectorSize,80);
  assert.equal(ui.newConfig.pressure.graceSteps,36);
  actions['campaign-mode']({dataset:{mode:'single'}});
  assert.equal(ui.newConfig.start,'mobilize');
  assert.equal(ui.newConfig.pressure.preset,'urgent');
  assert.equal(ui.newConfig.pressure.graceSteps,12);
  for(const id of ['#voyage-difficulty-preview','#voyage-summary','#voyage-pressure-config','.voyage-starts'])fields[id]={};
  fields['#voyage-size']={value:'80'};
  const target=fields['#voyage-pressure-preset']={id:'voyage-pressure-preset',value:'off'};
  listeners.get('input')({target});
  assert.match(fields['.voyage-starts'].outerHTML,/自定义 · 6,200 信用点 · 入侵关闭/);
  assert.doesNotMatch(fields['.voyage-starts'].outerHTML,/aria-pressed="true"/);
  actions['start-new-game']();
  assert.equal(ui.modal,'new-game-confirm');
  assert.match(confirm,/确认航程/);
  assert.match(confirm,/逃亡模式/);
  assert.match(confirm,/拾光/);
  assert.match(confirm,/突击舰/);
  assert.match(confirm,/6,200/);
  assert.match(confirm,/信用点/);
  assert.match(confirm.replace(/<[^>]*>/g,' '),/入侵(?:节奏)?\s*已?关闭/);
  assert.match(confirm,/副官教程/);
  assert.match(confirm,/data-action="confirm-new-game"/);
  assert.equal(state.credits,1240);
  actions['confirm-new-game']();
  assert.equal(state.credits,6200);
  assert.equal(state.ship.name,'拾光');
  assert.equal(state.ship.hullType,'assault');
  assert.equal(state.campaign.config.mode,'single');
  assert.equal(state.campaign.config.pressure.preset,'off');
  controller.destroy();
});

test('new voyage shows all pressure choices and the selected literal custom schedule',()=>{
  const state=createGame(42,{mode:'single',sectorCount:1,sectorSize:80,pressure:{preset:'custom',graceSteps:17,intervalSteps:4}});
  const html=renderNewGame(state.campaign.config);
  for(const key of ['off','relaxed','standard','urgent','custom'])assert.match(html,new RegExp(`option value="${key}"`));
  assert.match(html,/value="custom" selected/);
  assert.match(html,/id="voyage-pressure-grace"[^>]*value="17"/);
  assert.match(html,/id="voyage-pressure-interval"[^>]*value="4"/);
  assert.doesNotMatch(html,/readonly/);
  const intro=campaignIntro(state);
  assert.match(intro.lines.at(-1).text,/17 周.*每 4 周/);
  assert.match(intro.lines.at(-2).text,/远端高威胁区域.*归零者/);
  const peaceful=createGame(42,{mode:'single',sectorCount:1,sectorSize:80,pressure:{preset:'off'}});
  assert.match(campaignIntro(peaceful).lines.at(-1).text,/未启用侵攻推进/);
  assert.match(renderNewGame({pressure:{preset:'off'}}),/voyage-pressure-fields" hidden/);
});

test('map supply and demand quotes match station types without reading or creating NPC stock',()=>{
  const state=createGame(18),before=JSON.stringify(state);
  for(const stationType of ['mining','industrial','energy','research']){
    const node={...state.map.nodes[0],stationType},profile=getStationProfile(node),html=renderLocationEconomy(state,node);
    const atPort={...state,map:{...state.map,nodes:[node,...state.map.nodes.slice(1)],currentId:node.id}};
    assert.match(html,new RegExp(profile.name));
    assert.doesNotMatch(html,/半价/);
    for(const type of profile.specialties)assert.ok(html.includes(`购入 ${getTradePrice(atPort,type,'buy').toLocaleString('zh-CN')}`));
    for(const type of stationDemandGoods(node))assert.ok(html.includes(`回收 ${getTradePrice(atPort,type,'sell').toLocaleString('zh-CN')}`));
  }
  assert.equal(JSON.stringify(state),before);
});

test('map and route preview flag a port that falls before arrival and keep departure outside the scrolling dossier',()=>{
  const state=createGame(42),ui=createUIState(state),node=state.map.nodes.find(n=>n.id==='n4');
  ui.page='map';ui.node=node.id;
  state.day=getOccupationInfo(state,node).fallAtStep;
  const before=JSON.stringify(state),preferences=createMapPreferences(null);
  const html=renderMapPage({state,ui,mapPreferences:{local:preferences.get('local'),sectors:preferences.get('sectors')},travelState:{active:false}});
  assert.match(html,/destination-occupation imminent[^]*下周失守/);assert.match(html,/预计抵达时已沦陷 · 5 级守军/);
  assert.match(html,/高价收购/);assert.match(html,/data-occupation="warning"/);
  assert.match(html,/destination-actions[\s\S]*data-action="travel"/);
  assert.match(renderRouteDetails({state,ui}),/抵达时已沦陷 · 难度 5/);
  assert.equal(JSON.stringify(state),before);
});

test('occupied and emergency docking hide commerce while preserving known supply intelligence',()=>{
  const state=createGame(32),ui=createUIState(state),node=state.map.nodes[0];
  state.day=getOccupationInfo(state,node).fallAtStep+1;
  let html=renderCommercialPage({state,ui});
  assert.match(html,/港口服务封锁/);assert.match(html,/高价收购/);assert.doesNotMatch(html,/data-action="npc-talk"/);
  state.campaign.occupationClearance={mapId:state.map.mapId,nodeId:node.id,step:worldSteps(state)};
  html=renderCommercialPage({state,ui});assert.match(html,/本次停靠已取得通行许可/);
  assert.match(html,/data-facility="shop"/);assert.doesNotMatch(html,/data-action="npc-talk"/);
  ui.facility='shop';assert.match(renderCommercialPage({state,ui}),/data-action="npc-talk"/);
  state.campaign.emergencyShelter=true;
  html=renderCommercialPage({state,ui});assert.match(html,/应急避难/);assert.doesNotMatch(html,/data-action="npc-talk"/);
});

test('unvisited sector forecasts are deterministic and need no new map or NPC records',()=>{
  const state=createGame(32),before=JSON.stringify(state),html=renderSectorOccupationIntel(state,3);
  assert.match(html,/首批地点/);assert.match(html,/尚未失守/);assert.equal(JSON.stringify(state),before);
  state.day=100001;assert.match(renderSectorOccupationIntel(state,3),/全区沦陷/);
  state.campaign.finalBossDefeated=true;assert.equal(renderSectorOccupationIntel(state,3),'');
});

test('new-game controller commits the shown pressure settings and tutorial choice only once',()=>{
  let state=createGame(32),confirmation;
  const ui=createUIState(state),stories=[],listeners=new Map(),preferences=[];
  const fields=Object.fromEntries(Object.entries({'voyage-count':'5','voyage-size':'30','voyage-pressure-preset':'custom','voyage-pressure-grace':'23','voyage-pressure-interval':'4','voyage-pressure-rest':'7','voyage-ship-name-input':'测试舰'}).map(([id,value])=>[`#${id}`,{id,value,reportValidity:()=>true}]));
  const controller=createMenuController({session:{hasSave:()=>false,replace:next=>{state=next;}},getUI:()=>ui,
    document:{querySelector:key=>fields[key]||null,querySelectorAll:()=>[],addEventListener:(key,fn)=>listeners.set(key,fn),removeEventListener:key=>listeners.delete(key)},window:{scrollTo(){}},
    audio:{},files:{writeTutorials:enabled=>preferences.push(enabled)},flightSettings:{},battle:{destroy(){},pause(){}},map:{stop(){}},
    host:{close(){ui.modal=null;},show(html,id){ui.modal=id;confirmation=html;}},
    playIntro:script=>stories.push(script),persist(){},render(){},notify:message=>assert.fail(message),
  });
  controller.actions['new-invasion']();
  controller.actions['start-new-game']();
  const summary=confirmation.replace(/<[^>]*>/g,' ');
  assert.match(summary,/测试舰/);
  assert.match(summary,/自定义/);
  for(const weeks of [23,4,7])assert.match(summary,new RegExp(weeks+'\\s*周'));
  const status={};
  const toggle={setAttribute(key,value){this[key]=value;},querySelector:()=>status};
  controller.actions['toggle-new-tutorials'](toggle);
  assert.equal(toggle['aria-pressed'],'false');
  assert.equal(status.textContent,'已关闭');
  assert.equal(ui.tutorials,true);
  assert.deepEqual(preferences,[]);
  assert.equal(stories.length,0);
  controller.actions['confirm-new-game']();
  controller.actions['confirm-new-game']();
  assert.deepEqual(preferences,[false]);
  assert.equal(ui.tutorials,false);
  assert.equal(state.campaign.config.sectorCount,5);assert.equal(state.campaign.config.sectorSize,30);
  assert.deepEqual(state.campaign.config.pressure,{preset:'custom',graceSteps:23,intervalSteps:4,restSteps:7});
  assert.equal(stories.length,1);
  assert.equal(stories[0].title,'航路接管警报');
  assert.match(stories[0].lines.at(-2).text,/最后一个星区/);
  assert.match(stories[0].lines.at(-1).text,/23 周.*每 4 周.*休整 7 周/);
  controller.actions['campaign-mode']({dataset:{mode:'single'}});
  assert.deepEqual(ui.newConfig.pressure,state.campaign.config.pressure,'changing world mode must not erase a chosen custom schedule');
  controller.destroy();
});

test('retreating across an occupied gate disables its jump action until this visit gains access again',()=>{
  const state=createGame(3,{pressure:{preset:'custom',graceSteps:1,intervalSteps:1}});
  state.day=101;state.map.currentId='n14';grantVisitAccess(state);
  assert.equal(newSector(state).ok,true);assert.equal(state.encounter.occupation,true);
  assert.equal(escapeEncounter(state).escaped,true);assert.equal(state.sector,1);assert.equal(state.map.currentId,'n14');
  const ui=createUIState(state),preferences=createMapPreferences(null);
  const render=()=>renderMapPage({state,ui,mapPreferences:{local:preferences.get('local'),sectors:preferences.get('sectors')},travelState:{active:false}});
  const button=html=>html.match(/<button\b[^>]*data-action="sector"[^>]*>[\s\S]*?<\/button>/)?.[0];
  let html=render();
  assert.match(button(html),/ disabled>/);assert.match(button(html),/星门封锁/);
  assert.match(html,/<span>基础区域难度<\/span><b>1 \/ 10<\/b>/);
  assert.match(html,/<span>当前守军<\/span><b>10 级占领军<\/b>/);
  assert.doesNotMatch(html,/<span>当地威胁<\/span>[\s\S]*?安全/);
  grantVisitAccess(state);html=render();
  assert.doesNotMatch(button(html),/disabled/);assert.match(button(html),/跃迁至 02 星区/);
  assert.match(html,/<span>当前守军<\/span><b>本次已突破<\/b>/);
});
