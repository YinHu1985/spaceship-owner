import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, newSector } from '../src/voyage.js';
import { getCampaignPressureInfo } from '../src/campaign-pressure.js';
import { OPEN_CHART_SIZES, normalizeCampaignConfig } from '../src/campaign.js';
import { activateInvasion } from '../src/campaign-operations.js';
import { acceptContract, getActiveContracts, getContractBoard } from '../src/contracts.js';
import { createInstance, enterInstance, leaveInstance } from '../src/instances.js';
import { canAwakenInvasion, awakenInvasion, getInnPreview, hearRumor, restAtInn } from '../src/inn.js';
import { getScanRange, getIntelSource, getRumors, isKnownLocation, isLiveLocation } from '../src/intel.js';
import { setDocked } from '../src/location-access.js';
import { chartDistances, findRoute } from '../src/routes.js';
import { configureTroops, defeatTroop, getTroops } from '../src/troops.js';
import { validateState } from '../src/save-state.js';
import { createInnActions } from '../src/ui/actions/inn-actions.js';
import { createMenuController } from '../src/ui/controllers/menu-controller.js';
import { createMapController } from '../src/ui/controllers/map-controller.js';
import { createUIState } from '../src/ui/model.js';
import { renderNewGame } from '../src/main-menu.js';
import { renderCommercialPage } from '../src/ui/views/port.js';
import { renderWakeSignal } from '../src/ui/views/inn.js';
import { renderHelpContent } from '../src/ui-help.js';
import { renderJournalContent } from '../src/ui/views/voyage-log.js';
import { renderMarketReport } from '../src/ui/views/market-report.js';
import { renderNodeIntel, renderNodeMenu } from '../src/ui/views/map-menu.js';
import { renderStarMap } from '../src/ui/views/star-chart.js';
import { renderMapPage } from '../src/ui/views/map.js';
import { renderRouteDetails, renderTravelStatus } from '../src/ui/views/navigation-status.js';

const open = () => createGame(42,{ruleset:'open'});
const copy = state => JSON.parse(JSON.stringify(state));
const restore = state => {
  const loaded=copy(state);
  assert.ok(validateState(loaded));
  return loaded;
};
const atDistance = (state,count) => {
  const distance=chartDistances(state.map,state.map.currentId);
  return state.map.nodes.find(n=>distance.get(n.id)===count);
};
const mapButton = (state,node) => renderStarMap(state,node.id).match(new RegExp(`<button [^>]*data-node="${node.id}"[^>]*>[^]*?</button>`))[0];
const mapPage = (state,ui) => renderMapPage({state,ui,mapPreferences:{local:{},sectors:{}},travelState:{active:false}});

test('the menu keeps original invasion defaults and starts the four-sector ring at every primary size', () => {
  const standard=normalizeCampaignConfig();
  assert.match(renderNewGame(),/<h1>逃亡模式<\/h1>/);
  const config=normalizeCampaignConfig({ruleset:'open'});
  assert.equal(config.sectorCount,4);
  assert.equal(config.sectorSize,80);
  assert.equal(config.smallSectorSize,30);
  for (const start of ['standard','mobilize','salvage']) {
    assert.equal(normalizeCampaignConfig({ruleset:'open',start}).pressure.preset,'off');
  }
  const html=renderNewGame(config);
  assert.match(html,/<h1>开放世界<\/h1>/);
  assert.match(html,/主星区规模[^]*value="50"[^]*value="80" selected/);
  assert.doesNotMatch(html,/campaign-ruleset|voyage-count|voyage-pressure-preset|最终目标 · 难度|周后入侵|航程概况|星港旅店/);
  assert.match(html,/data-action="context-help" data-topic="campaign"/);
  const help=renderHelpContent('campaign');
  assert.match(help,/没有 AI 入侵/);
  assert.match(help,/聊聊近况.*传闻/);
  assert.doesNotMatch(help,/第三星区的旅店|接通信号|唤醒/);
  for(const size of OPEN_CHART_SIZES) {
    let state=createGame(73),intro,confirmation;
    const ui=createUIState(state);
    const controls={'#voyage-size':{value:String(size)}};
    const {actions}=createMenuController({
      getUI:()=>ui,document:{querySelector:key=>controls[key]},window:{scrollTo(){}},
      session:{hasSave:()=>false,replace:s=>{state=s;}},map:{stop(){}},battle:{destroy(){},pause(){}},host:{close(){},show(html,id){ui.modal=id;confirmation=html;}},
      playIntro:data=>{intro=data;},persist(){},render(){},notify:message=>assert.fail(message),
    });
    actions['new-invasion']();
    assert.deepEqual(ui.newConfig,standard);
    actions['main-menu']();
    actions['new-open']();
    assert.deepEqual(ui.newConfig,config);
    actions['campaign-start']({dataset:{start:'mobilize'}});
    actions['start-new-game']();
    assert.equal(intro,undefined);
    const summary=confirmation.replace(/<[^>]*>/g,' ');
    assert.match(summary,/开放世界/);
    assert.match(summary,/富裕/);
    assert.match(summary,/6,200/);
    assert.match(summary,/开局全探索\s*已关闭/);
    assert.match(summary,/无战争迷雾\s*已关闭/);
    assert.doesNotMatch(summary,/入侵/);
    actions['confirm-new-game']();
    assert.equal(state.campaign.config.ruleset,'open');
    assert.equal(state.map.nodes.length,size);
    assert.equal(state.credits,6200);
    assert.equal(state.campaign.config.pressure.preset,'off');
    assert.equal(activateInvasion(state).ok,false);
    assert.equal(getCampaignPressureInfo(state).enabled,false);
    assert.deepEqual(state.map.nodes.filter(n=>n.type==='gate').map(n=>n.targetSector).sort(),[2,4]);
    assert.equal(state.campaign.config.smallSectorSize,30);
    assert.doesNotMatch(JSON.stringify(intro),/归零者|静默中枢/);
    assert.match(renderCommercialPage({state,ui}),/data-action="inn"/);
    assert.equal(restore(state).campaign.invasion.startedAt,null);
  }
  assert.match(renderCommercialPage({state:createGame(73),ui:{}}),/data-action="inn"[^]*休息/);
});

test('uncharted contacts cannot leak via markers, market, route, travel labels, log or fallback dialogs', () => {
  const state=open(), node=state.map.nodes.find(n=>n.type==='station'&&!isLiveLocation(state,n));
  node.name='远星甲';
  assert.ok(configureTroops(node,[{id:'elite',factionId:'pirates',name:'隐藏敌舰甲'}],state));
  assert.ok(createInstance(state,{kind:'wormhole',entry:{mapId:state.map.mapId,nodeId:node.id},name:'隐藏入口甲',duration:3}).ok);
  const ui={...createUIState(state),page:'map',node:node.id,mapMenu:'expanded'};
  const before=structuredClone(state),button=mapButton(state,node);
  assert.match(button,/uncharted[^]*未探明星系，风险未知/);
  assert.match(button,/data-celestial-type=/);
  assert.match(button,/data-explored="false"/);
  assert.match(button,/<strong>远星甲<\/strong>/);
  assert.match(button,/星港，未探明星系[^]*signal-port/);
  assert.doesNotMatch(button,/data-hostile|data-occupation|signal-rift|signal-enemy|uncharted-pip/);
  const views=[renderNodeMenu(state,ui,node),renderNodeIntel({state,ui}),mapPage(state,ui),
    renderRouteDetails({state,ui}),renderTravelStatus({state,travel:{destinationId:node.id,total:3,completed:0}}),
    renderMarketReport(state,ui),...['factions','instances','rumors'].map(tab=>renderJournalContent(state,tab))];
  for(const html of views)assert.doesNotMatch(html,/隐藏敌舰甲|隐藏入口甲/);
  for(const html of views.slice(0,5))assert.match(html,/远星甲/);
  assert.doesNotMatch(views[5],/远星甲/);
  assert.match(views[0],/未探明/);
  assert.match(views[3],/风险未知/);
  assert.doesNotMatch(getInnPreview(state,5).warnings.join(''),/隐藏入口甲/);
  assert.deepEqual(state,before);
});

test('scanner and navigation computer increase live sensor range while visits remain known after removing equipment', () => {
  const state=open(), second=atDistance(state,2), third=atDistance(state,3);
  assert.equal(getScanRange(state),1);
  assert.equal(getIntelSource(state,second),'unknown');
  const scanner={type:'scanner',x:null,y:null};
  state.items.push(scanner);
  assert.equal(getScanRange(state),1);
  Object.assign(scanner,{x:2,y:2,mode:'off'});
  assert.equal(getScanRange(state),1);
  scanner.mode='auto';
  assert.equal(getIntelSource(state,second),'scan');
  state.ship.upgrades.scanner=2;
  assert.equal(getIntelSource(state,third),'scan');
  assert.match(mapPage(state,createUIState(state)),/扫描 3 跳/);
  third.visited=true;
  assert.equal(getIntelSource(state,third),'scan');
  scanner.mode='off';state.ship.upgrades.scanner=0;
  assert.equal(getIntelSource(state,second),'unknown');
  assert.equal(getIntelSource(state,third),'visited');
  const ai=createGame(42);
  assert.ok(ai.map.nodes.every(n=>isKnownLocation(ai,n)));
});

test('rumours expire on the same week in the star map and the journal, with no passive reroll or save bypass', () => {
  let state=open();
  const {rumor}=hearRumor(state);
  const before=structuredClone(state);
  assert.equal(hearRumor(state).ok,false);
  assert.equal(state.day,1);
  assert.ok(renderJournalContent(state,'rumors').includes(rumor.message));
  assert.deepEqual(state,before);
  state=restore(state);
  const node=state.map.nodes.find(n=>n.id===rumor.nodeId);
  assert.equal(getIntelSource(state,node),'rumor');
  assert.match(mapButton(state,node),/data-intel="rumor"/);
  assert.equal(isKnownLocation(state,node),false);
  assert.ok(!renderMarketReport(state,createUIState(state)).includes(node.name));
  for(const change of [r=>{r.nodeId='missing';},r=>{r.mapId='sector:30';},r=>{r.expiresDay++;}]) {
    const corrupt=copy(state);
    change(corrupt.campaign.rumors[0]);
    assert.equal(validateState(corrupt),false);
  }
  assert.ok(restAtInn(state,7).ok);
  assert.equal(getRumors(state).length,1);
  assert.match(getInnPreview(state,1).warnings.join(''),/传闻将过期/);
  assert.ok(restAtInn(state,1).ok);
  assert.equal(getIntelSource(state,node),'unknown');
  assert.match(mapButton(state,node),/未探明星系/);
  assert.ok(!renderJournalContent(state,'rumors').includes(rumor.message));
  assert.deepEqual(getRumors(restore(state)),[]);
});

test('a long inn stay warns of deadlines and known closures, and matches single-week settlement', () => {
  const state=open(), freight=getContractBoard(state).offers.find(j=>j.kind==='freight');
  assert.ok(acceptContract(state,freight.id).ok);
  const {deadline}=getActiveContracts(state)[0];
  while (deadline-state.day>=12)assert.ok(restAtInn(state,10).ok);
  assert.ok(createInstance(state,{kind:'wormhole',name:'回航警报',duration:2}).ok);
  const before=structuredClone(state);
  const preview=getInnPreview(state,12);
  assert.match(preview.warnings.join(''),/将超时，声望/);
  assert.match(preview.warnings.join(''),/回航警报.*入口将/);
  for(const invalid of [0,-1,1.4,13,'3'])assert.equal(restAtInn(state,invalid).ok,false);
  assert.deepEqual(state,before);
  const step=restore(state);
  assert.ok(restAtInn(state,12).ok);
  for(let i=0;i<12;i++)assert.ok(restAtInn(step,1).ok);
  assert.equal(getActiveContracts(state).length,0);
  const mechanics=s=>{const {log,...data}=copy(s);return data;};
  assert.deepEqual(mechanics(restore(state)),mechanics(restore(step)));
});

test('rest stops as a port falls and cannot be repeated outside a usable station', () => {
  const state=createGame(42,{ruleset:'open',pressure:{preset:'custom',graceSteps:3}});
  assert.ok(activateInvasion(state).ok);
  const preview=getInnPreview(state,6);
  assert.equal(preview.duration,3);
  assert.match(preview.warnings.join(''),/本港将被封锁/);
  assert.match(preview.warnings.join(''),/AI 将在第 4 周推进/);
  const result=restAtInn(state,6);
  assert.equal(state.day,4);
  assert.equal(state.docked,false);
  assert.equal(result.campaignNotice.key,'aiAwakened');
  assert.equal(restAtInn(state,1).ok,false);
  assert.equal(hearRumor(state).ok,false);
  assert.equal(restore(state).day,4);
});

function restFixture(state) {
  const ui={page:'commercial',modal:null};
  const controls={};
  const modal={querySelector:key=>controls[key]??={classList:{toggle(){}}}};
  const host={show(body,id){this.html=body;ui.modal=id;},close(){ui.modal=null;}};
  const actions=createInnActions({getState:()=>state,getUI:()=>ui,act:r=>r.ok,render(){},host});
  const choose=value=>actions['inn-preview']({value:String(value),max:12,closest:()=>modal,style:{setProperty(){}},setAttribute(){}});
  return {ui,actions,host,controls,choose};
}

test('both modes offer one continuous rest control and only explicit confirmation passes time', () => {
  for(const state of [open(),createGame(42)]) {
    const {ui,actions,host,choose,controls}=restFixture(state);
    const before=structuredClone(state);
    actions.inn();
    assert.match(host.html,/type="range" id="rest-weeks" min="1" max="12" step="1" value="1"/);
    assert.doesNotMatch(host.html,/inn-news|打听消息|旅店|data-weeks=/);
    assert.ok(!('inn-news' in actions));
    for(let weeks=1;weeks<=12;weeks++){
      choose(weeks);
      assert.equal(controls.output.value,weeks+' 周');
      assert.equal(controls['#rest-wake'].textContent,'第 '+(weeks+1)+' 周');
    }
    host.close();
    actions['inn-confirm-wait']();
    assert.deepEqual(state,before);
    actions.inn();
    assert.match(host.html,/确认休息 1 周/);
    choose(7);
    actions['inn-confirm-wait']();
    actions['inn-confirm-wait']();
    assert.equal(ui.modal,null);
    assert.equal(state.day,8);
    assert.equal(restore(state).day,8);
  }
});

test('escape mode previews a blockade before rest, then disembarks on the actual week of capture',()=>{
  const state=createGame(42,{pressure:{preset:'custom',graceSteps:3},fullExploration:false});
  assert.equal(hearRumor(state).ok,false,'rest does not enable open world rumours');
  const {ui,actions,choose,controls}=restFixture(state);
  actions.inn();choose(2);
  assert.doesNotMatch(controls['#rest-report'].innerHTML,/封锁/);
  choose(10);
  assert.match(controls['#rest-report'].innerHTML,/第 4 周本港将被封锁/);
  assert.equal(controls['#rest-wake'].textContent,'第 4 周');
  assert.equal(controls['[data-action="inn-confirm-wait"]'].textContent,'确认休息 3 周');
  assert.equal(state.day,1);
  actions['inn-confirm-wait']();
  assert.equal(state.day,4);
  assert.equal(state.docked,false);
  assert.equal(ui.page,'map');
  assert.equal(restore(state).day,4);
});

test('third-sector inns cannot awaken an invasion, even with a scripted clock or stale confirmation',()=>{
  for(const pressure of [undefined,{preset:'standard'}]) {
    const state=createGame(42,{ruleset:'open',pressure}),ui={page:'commercial',modal:null};
    let html;
    const host={show:(body,id)=>{html=body;ui.modal=id;},close:()=>{ui.modal=null;}};
    const actions=createInnActions({getState:()=>state,getUI:()=>ui,act:r=>r.ok,render(){},host});
    assert.ok(setDocked(state,false).ok);
    for(const id of [2,3]) {
      state.map.currentId=state.map.nodes.find(n=>n.targetSector===id).id;
      assert.ok(newSector(state).ok);
    }
    state.map.currentId=state.map.originId;
    assert.ok(setDocked(state,true).ok);
    const before=structuredClone(state);
    actions.inn();
    assert.doesNotMatch(html,/打听消息|旅店/);
    assert.doesNotMatch(html,/inn-signal|旧航路|辨认信号|唤醒/);
    assert.equal(renderWakeSignal(state),'');
    actions['inn-signal']();
    assert.equal(ui.modal,'inn-modal');
    ui.modal='inn-signal-modal';
    actions['inn-confirm-signal']();
    assert.equal(canAwakenInvasion(state),false);
    assert.equal(awakenInvasion(state).ok,false);
    assert.deepEqual(state,before);
    assert.ok(restAtInn(state,12).ok);
    assert.equal(getCampaignPressureInfo(state).enabled,false);
    assert.equal(state.campaign.invasion.startedAt,null);
  }
});

function autoRoute(state,destination) {
  const ui={...createUIState(state),page:'map',node:destination};
  const alerts=[],hops=[];
  const controller=createMapController({
    getState:()=>state,getUI:()=>ui,document:{querySelector:()=>null,querySelectorAll:()=>[]},
    window:{matchMedia:()=>({matches:false})},audio:{play(){}},act(){},render(){},
    notify:message=>alerts.push(message),animateStep:(_element,_map,_from,to)=>{hops.push(to);return true;},
  });
  return {ui,controller,alerts,hops};
}

test('auto navigation stops before a previously hidden hostile and resumes only after a new departure', async () => {
  const state=open(), target=atDistance(state,2),route=findRoute(state.map,target.id);
  assert.ok(setDocked(state,false).ok);
  assert.ok(configureTroops(state.map.nodes.find(n=>n.id===route[1]),[],state));
  assert.ok(configureTroops(target,[{id:'guard',factionId:'pirates'}],state));
  const {controller,alerts}=autoRoute(state,target.id);
  try {
    assert.equal(isKnownLocation(state,target),false);
    assert.equal((await controller.begin().finished).reason,'scan-warning');
    assert.equal(state.map.currentId,route[1]);
    assert.equal(state.encounter,null);
    assert.equal(getIntelSource(state,target),'scan');
    assert.match(alerts.at(-1),/扫描发现.*自动航行已暂停/);
    assert.equal((await controller.begin().finished).reason,'encounter');
    assert.equal(state.encounter.troopId,'guard');
  } finally {controller.destroy();}
});

test('a collapsing wormhole halts before the next animation and allows withdrawal after reloading', async () => {
  const state=open(), home=state.map.mapId, origin=state.map.currentId, day=state.day;
  assert.ok(setDocked(state,false).ok);
  const {instance}=createInstance(state,{kind:'wormhole',duration:1});
  assert.ok(enterInstance(state,instance.id).ok);
  const {ui,controller,alerts,hops}=autoRoute(state,'n6');
  try {
    const stop=await controller.begin().finished;
    assert.equal(stop.reason,'instance-closed');
    assert.equal(stop.completed,1);
    assert.equal(controller.isActive(),false);
    assert.deepEqual(hops,['n2']);
    assert.equal(state.day,day+1);
    assert.equal(ui.node,'n2');
    assert.match(alerts.at(-1),/已关闭.*撤离/);
    ui.node='n6';
    assert.equal(controller.begin().reason,'instance-closed');
    assert.deepEqual(hops,['n2']);
    const saved=restore(state);
    const html=mapPage(saved,ui);
    assert.match(html,/入口已关闭/);
    assert.match(html,/data-action="instance-prompt"/);
    assert.doesNotMatch(html+renderRouteDetails({state:saved,ui}),/data-action="travel"/);
    assert.ok(leaveInstance(saved).ok);
    assert.equal(saved.map.mapId,home);
    assert.equal(saved.map.currentId,origin);
    assert.equal(saved.instances.records[instance.id],undefined);
    restore(saved);
  } finally {controller.destroy();}
});

test('an interception on collapse takes precedence and cannot resume a defunct route', async () => {
  const state=open();
  assert.ok(setDocked(state,false).ok);
  const {instance}=createInstance(state,{kind:'wormhole',duration:1});
  assert.ok(enterInstance(state,instance.id).ok);
  const {controller,hops}=autoRoute(state,'n4');
  try {
    assert.equal((await controller.begin().finished).reason,'encounter');
    assert.deepEqual(hops,['n1']);
    assert.equal(instance.closed,true);
    assert.equal(state.encounter.routeDestination,undefined);
    assert.equal(leaveInstance(restore(state)).ok,false);
  } finally {controller.destroy();}
});

test('temporary charts have separate clocks, no overview switch, and do not reveal the outside world', () => {
  const state=open(), origin=state.map, known=atDistance(state,1);
  assert.ok(setDocked(state,false).ok);
  const {instance}=createInstance(state,{kind:'ruins',name:'孤立的天文台'});
  assert.ok(enterInstance(state,instance.id).ok);
  const html=mapPage(state,{...createUIState(state),page:'map',mapView:'sectors'});
  assert.match(html,/孤立的天文台/);
  assert.match(html,/主世界暂停/);
  assert.doesNotMatch(html,/data-action="map-view"|未探明星系/);
  assert.ok(state.map.nodes.every(n=>isKnownLocation(state,n)));
  assert.equal(isKnownLocation(state,known,origin),!!known.visited);
  assert.equal(restAtInn(state,1).ok,false);
});

test('open suppliers have stable local grades independent of encounters, with a beginner route and high-end stock in each sector',()=>{
  for(const size of OPEN_CHART_SIZES){
    const s=createGame(22,{ruleset:'open',sectorSize:size});
    for(const sector of [1,2,3,4]){
      if(sector!==1){
        s.map.currentId=s.map.nodes.find(n=>n.targetSector===sector).id;
        assert.equal(newSector(s).ok,true);
      }
      assert.equal(s.map.nodes.length,sector===1?size:30);
      const ports=s.map.nodes.filter(n=>n.type==='station');
      assert.equal(ports.find(n=>n.id==='n0').marketLevel,1);
      assert.ok(ports.some(n=>n.marketLevel===2&&s.map.edges.some(e=>e.includes('n0')&&e.includes(n.id))));
      assert.ok(ports.some(n=>n.marketLevel===10));
      for(const port of ports){
        const suppliers=Object.values(s.npcs.records).filter(r=>r.home?.mapId===s.map.mapId&&r.home.nodeId===port.id);
        assert.equal(suppliers.length,2);
        assert.ok(suppliers.every(npc=>npc.level===port.marketLevel));
        assert.equal(port.difficulty,1);
      }
    }
    const saved=restore(s);
    assert.deepEqual(saved.npcs,s.npcs);
    saved.map.nodes[0].marketLevel=11;
    assert.equal(validateState(saved),false);
  }
  assert.ok(createGame(22,{sectorSize:50}).map.nodes.every(n=>n.marketLevel===undefined));
});

test('open fleets can use a different difficulty rule for each encounter template',()=>{
  const fleet=new Map();
  for(let seed=1;seed<=6;seed++){
    const s=createGame(seed,{ruleset:'open',sectorSize:80});
    for(const unit of s.map.nodes.flatMap(n=>n.troops??[]))fleet.set(unit.template,unit.difficultyRule?.enemy);
  }
  assert.deepEqual(fleet.get('beasts').base,[1,3]);
  assert.ok(fleet.get('expedition').weights.power>0);
  assert.ok(fleet.get('pirates').weights.weeks>0);
  assert.ok(fleet.get('crystal').weights.danger>0);
});

test('compact open charts also distribute supplier grades across the local stations',()=>{
  const s=createGame(22,{ruleset:'open',sectorCount:3,sectorSize:15});
  const ports=s.map.nodes.filter(n=>n.type==='station');
  assert.deepEqual(ports.map(n=>n.marketLevel).sort((a,b)=>a-b),[1,2,10]);
  assert.match(mapPage(s,{page:'map',mapView:'sectors',sector:2}),/16 个地点/);
  for(const port of ports) {
    const merchants=Object.values(s.npcs.records).filter(r=>r.home?.nodeId===port.id);
    assert.equal(merchants.length,2);
    assert.ok(merchants.every(npc=>npc.level===port.marketLevel));
  }
});

test('one-shot local patrols stay defeated while regular port guards return after five weeks',()=>{
  const s=createGame(1,{ruleset:'open'});
  const local=s.map.nodes.filter(n=>n.troops?.some(t=>t.id==='local'));
  const once=local.find(n=>n.patrolMode==='once');
  const regular=local.find(n=>n.type==='station');
  for(const node of [once,regular]) {
    assert.ok(node);
    const context={controllerId:'ai'};
    assert.ok(defeatTroop(s,node,'local',context));
    const unitAfter=weeks=>getTroops(s,node,{...context,day:s.day+weeks}).find(t=>t.id==='local');
    assert.equal(unitAfter(4).present,false);
    assert.equal(unitAfter(5).present,node===regular);
    assert.equal(unitAfter(100).exhausted,node===once);
  }
});
