import { worldSteps } from '../src/world-clock.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,moveTo,setDocked,validateState} from '../src/domain.js';
import {createMapPreferences} from '../src/map-view.js';
import {createBattleController} from '../src/ui/controllers/battle-controller.js';
import {createMapController} from '../src/ui/controllers/map-controller.js';
import {createMapActions} from '../src/ui/actions/map-actions.js';
import {getOccupationInfo} from '../src/campaign-pressure.js';

function battleFixture(){
  let state=createGame(42);moveTo(state,'n2');assert.ok(state.encounter);
  const ui={screen:'game',page:'map',quality:'high',autoPreferred:true,battleSpeed:1,modal:null};
  const calls={renders:0,saves:0,dialogs:[],notices:[],sounds:[],runtimes:[]};
  const canvas={focus(){}};
  const controller=createBattleController({
    getState:()=>state,getUI:()=>ui,
    document:{querySelector:selector=>selector==='#combat-canvas'?canvas:null,querySelectorAll:()=>[]},
    audio:{setPaused(){},setScene(){},combatEvent:event=>calls.sounds.push(event),play:sound=>calls.sounds.push(sound)},
    flightSettings:{getSettings:()=>({testAutopilot:false})},
    render:()=>calls.renders++,persist:()=>calls.saves++,
    notify:(message,bad)=>calls.notices.push({message,bad}),showModal:(body,kind)=>calls.dialogs.push({body,kind}),
    closeModal:()=>{ui.modal=null;},act:result=>result.ok,clearToast(){},
    startCombat(_canvas,options){
      const runtime={options,destroyed:0,quality:null,manual:[],
        destroy(){this.destroyed++;},setQuality(value){this.quality=value;},
        pause(){},resume(){},setAutopilot(){},setSpeed(){},setTestAutopilot(){},updateLoadout(){},
        snapshot:()=>({hull:100,kills:2,bosses:0,weaponStatus:[]}),
        manualFire(id){this.manual.push(id);return {ok:true};},
      };
      calls.runtimes.push(runtime);return runtime;
    },
  });
  return {controller,ui,calls,get state(){return state;},replaceState(value){state=value;}};
}

test('battle controller owns one runtime and rejects callbacks from completed or replaced sessions',()=>{
  const fixture=battleFixture(),{controller,calls}=fixture;
  assert.equal(controller.launch(),true);
  assert.equal(controller.launch(),false);
  assert.equal(calls.runtimes.length,1);
  const first=calls.runtimes[0];
  assert.equal(first.quality,'high');
  first.options.onUpdate({hull:100,paused:false,weaponStatus:[]});
  assert.equal(controller.getHud().hull,100);
  const result={victory:true,hull:100,kills:10,bosses:1};
  first.options.onComplete(result);
  assert.equal(first.destroyed,1);
  assert.equal(controller.isActive(),false);
  assert.equal(calls.saves,1);
  assert.equal(calls.dialogs[0].kind,'result-modal');
  const settled=structuredClone(fixture.state);
  first.options.onComplete(result);
  assert.deepEqual(fixture.state,settled,'a delayed completion cannot grant rewards twice');

  const next=createGame(7);moveTo(next,'n2');fixture.replaceState(next);
  assert.equal(controller.launch(),true);
  const before=structuredClone(next),sounds=calls.sounds.length;
  first.options.onUpdate({hull:1,paused:true});
  first.options.onSound({type:'explosion'});
  first.options.onComplete(result);
  assert.deepEqual(next,before);
  assert.equal(calls.sounds.length,sounds);
  controller.destroy();controller.destroy();
  assert.equal(calls.runtimes[1].destroyed,1);
  assert.equal(controller.getHud(),null);
});

test('rejected battle settlement preserves the encounter and never presents or saves a victory',()=>{
  const fixture=battleFixture(),{controller,calls,ui}=fixture;
  fixture.state.nextId=Number.MAX_SAFE_INTEGER;
  const before=structuredClone(fixture.state);
  controller.launch();
  calls.runtimes[0].options.onComplete({victory:true,hull:100,kills:10,bosses:1});
  assert.deepEqual(fixture.state,before);
  assert.equal(controller.isActive(),false);
  assert.equal(calls.saves,0);
  assert.equal(calls.dialogs.length,0);
  assert.deepEqual(calls.sounds,[]);
  assert.equal(calls.notices.at(-1).bad,true);
  assert.equal(ui.page,'map');
});

class Control extends EventTarget {
  constructor(dataset){super();this.dataset=dataset;this.handlers=new Set();}
  addEventListener(type,handler,options){this.handlers.add(handler);super.addEventListener(type,handler,options);}
  removeEventListener(type,handler,options){this.handlers.delete(handler);super.removeEventListener(type,handler,options);}
}
function mapFixture(animateStep,{docked=false,elements={},window={matchMedia:()=>({matches:false})}}={}){
  const state=createGame(17),ui={page:'map',node:'n2',mapView:'local',sector:1,modal:null,buy:[],sell:[]};
  if(!docked)assert.ok(setDocked(state,false).ok);
  const node=new Control({node:'n1'}),sector=new Control({sectorSelect:'2'}),zoom=new Control({mapAction:'zoom-in'});
  const cameras=[],calls={renders:0,notices:[],moves:0,animations:0};
  const controller=createMapController({
    getState:()=>state,getUI:()=>ui,
    document:{hidden:false,querySelector:selector=>elements[selector]||null,querySelectorAll:selector=>({'[data-node]':[node],'[data-sector-select]':[sector],'[data-map-action]':[zoom]}[selector]||[])},
    window,preferences:createMapPreferences(null),audio:{play(){}},
    act:()=>calls.moves++,render:()=>calls.renders++,notify:message=>calls.notices.push(message),showModal(){},
    animateStep(...args){calls.animations++;return animateStep?.(...args)??Promise.resolve(true);},
    createViewport(_view,options){
      const camera={destroyed:0,zoom:1,options,getZoom(){return this.zoom;},setZoom(value){this.zoom=value;},fit(){},refreshAnnotations(){},destroy(){this.destroyed++;}};
      cameras.push(camera);return camera;
    },
  });
  return {controller,state,ui,node,sector,zoom,cameras,calls};
}

test('a viewer keeps its zoom between selections without moving the flight camera',()=>{
  const {controller,ui,cameras}=mapFixture();
  const bind=()=>{controller.bind();return cameras.at(-1).options;};
  bind().onZoom(1.25,{autoFit:false});
  ui.serviceOrigin={page:'map'};
  const preview=bind();
  assert.equal(preview.zoom,1.25);
  preview.onZoom(.75,{autoFit:true});
  assert.equal(bind().zoom,.75);
  ui.mapView='sectors';
  bind().onZoom(1.5,{autoFit:false});
  ui.mapView='local';
  assert.equal(bind().zoom,.75);
  ui.serviceOrigin=null;
  const restored=bind();
  assert.equal(restored.zoom,1.25);
  assert.equal(restored.autoFit,false);
  controller.destroy();
});

test('a docked chart allows inspection but rejects stale departure, detail and gate commands',()=>{
  const {controller,state,ui,node,sector,calls}=mapFixture(undefined,{docked:true});
  const before=structuredClone(state);
  const actions=createMapActions({
    getState:()=>state,getUI:()=>ui,map:controller,
    host:{close(){ui.modal=null;}},act:()=>assert.fail('unexpected sector action'),render(){},
  });
  controller.bind();
  node.dispatchEvent(new Event('click'));
  assert.equal(ui.node,'n1');
  assert.equal(ui.mapMenu,'expanded');
  controller.begin();
  for(const modal of [null,'chart-intel-modal','route-detail-modal']){
    ui.modal=modal;
    actions.travel();
    actions.sector();
    assert.equal(ui.modal,modal);
  }
  ui.modal=null;
  actions['map-view']({dataset:{view:'sectors'}});
  sector.dispatchEvent(new Event('click'));
  assert.equal(ui.sector,2);
  const gate=state.map.nodes.find(n=>n.type==='gate');
  actions['locate-gate']({dataset:{nodeId:gate.id}});
  assert.equal(ui.node,gate.id);
  assert.equal(ui.mapView,'local');
  actions.travel();
  assert.equal(controller.isActive(),false);
  assert.equal(calls.animations,0);
  assert.equal(calls.moves,0);
  assert.deepEqual(state,before);
  controller.destroy();
});

test('a hop finishing after docking cannot move the ship or clear a pending trade',async()=>{
  let finish;
  const {controller,state,ui,calls}=mapFixture(()=>new Promise(resolve=>{finish=resolve;}));
  const run=controller.begin();
  assert.ok(run.ok);
  assert.ok(setDocked(state,true).ok);
  const before=structuredClone(state);
  ui.buy=['stock'];ui.sell=['cargo'];
  finish(true);
  await run.finished;
  assert.equal(controller.isActive(),false);
  assert.equal(calls.moves,0);
  assert.deepEqual(state,before);
  assert.deepEqual(ui.buy,['stock']);
  assert.deepEqual(ui.sell,['cargo']);
  controller.destroy();
});

test('departure reveals only an offscreen panel without scrolling the zoomed chart away from the ship',async()=>{
  for(const [width,height,top,bottom,expected] of [[568,260,45,255,0],[568,260,-80,210,1],[568,260,45,530,1],[390,844,100,720,0],[390,844,170,900,1]]){
    let jumps=0;
    const view={scrollLeft:0,scrollTop:0,clientWidth:300,clientHeight:200,clientTop:0,clientLeft:0,
      scrollWidth:2000,scrollHeight:1800,getBoundingClientRect:()=>({left:0,top:0}),
      querySelectorAll:()=>['n0','n1','n2'].map((node,i)=>({dataset:{node},
        getBoundingClientRect:()=>({left:800+250*i,top:600+250*i,width:40,height:40})}))};
    const {controller}=mapFixture(undefined,{
      window:{matchMedia:()=>({matches:true}),innerWidth:width,innerHeight:height},
      elements:{
        '.starmap-viewport':view,
        '.galaxy-panel':{getBoundingClientRect:()=>({top,bottom}),scrollIntoView:()=>jumps++},
        '#galaxy':{scrollIntoView:()=>assert.fail('stage scroll would reset the flight camera')},
      },
    });
    const start=controller.begin();
    assert.ok(start.ok);
    assert.equal(jumps,expected);
    assert.deepEqual([view.scrollLeft,view.scrollTop],[670,520],'depart at the current node, even on a long route');
    controller.destroy();
    await start.finished;
  }
});

test('rebinding a map releases the previous camera and event handlers',()=>{
  const {controller,ui,node,sector,zoom,cameras,calls}=mapFixture();
  controller.bind();controller.bind();
  assert.equal(cameras[0].destroyed,1);
  assert.equal(node.handlers.size,1);
  node.dispatchEvent(new Event('click'));
  assert.equal(ui.node,'n1');assert.equal(calls.renders,1);
  cameras[1].options.onSelectNode(sector);
  assert.equal(ui.sector,2);assert.equal(calls.renders,2);
  zoom.dispatchEvent(new Event('click'));
  assert.equal(cameras[1].zoom,1.2);
  controller.disposeView();
  assert.equal(cameras[1].destroyed,1);
  assert.equal(node.handlers.size,0);assert.equal(sector.handlers.size,0);assert.equal(zoom.handlers.size,0);
  node.dispatchEvent(new Event('click'));assert.equal(calls.renders,2);
  controller.destroy();
});

test('destroying navigation cancels the pending hop without late model writes or renders',async()=>{
  let completeAnimation;
  const fixture=mapFixture(()=>new Promise(resolve=>{completeAnimation=resolve;}));
  const {controller,state,calls}=fixture,before=structuredClone(state);
  const run=controller.begin();
  assert.equal(run.ok,true);assert.equal(controller.isActive(),true);assert.equal(calls.animations,1);
  const projection=controller.getTravel();projection.routeIds.length=0;
  assert.ok(controller.getTravel().routeIds.length>0);
  const renders=calls.renders;
  controller.destroy();
  const result=await run.finished;
  completeAnimation(true);await Promise.resolve();
  assert.equal(result.reason,'destroyed');assert.equal(controller.isActive(),false);
  assert.deepEqual(state,before);assert.equal(calls.moves,0);assert.equal(calls.renders,renders);
  assert.equal(controller.begin(),undefined);
});

test('automatic navigation stops before a later hop enters AI loss warnings and selects that destination',async()=>{
  const {controller,state,ui,calls}=mapFixture();
  state.campaign.config.pressure={preset:'custom',graceSteps:10,intervalSteps:1};
  const middle=state.map.nodes[1],destination=state.map.nodes[4];
  const initial=getOccupationInfo(state,destination).fallAtStep-4;
  state.day=initial+1;
  ui.node=destination.id;
  const run=controller.begin(),result=await run.finished;
  assert.equal(result.reason,'occupation-warning');assert.equal(state.map.currentId,middle.id);
  assert.equal(worldSteps(state),initial+1);assert.equal(calls.animations,1);assert.equal(calls.moves,1);
  assert.equal(ui.node,destination.id);assert.match(calls.notices.at(-1),/失守预警/);
  controller.destroy();
});

test('automatic travel can use both protected hops and stops before the third occupied system',async()=>{
  const {controller,state,ui,calls}=mapFixture();
  state.day=19;
  state.campaign.storyFlags.aiAwakened=true;
  state.campaign.invasion={delays:{3:2},passageUntil:20};
  ui.node='n7'; // n0 → n2 → n14 → n7
  const result=await controller.begin().finished;
  assert.equal(result.reason,'occupation-warning');
  assert.equal(worldSteps(state),20);
  assert.equal(state.map.currentId,'n14');
  assert.equal(state.encounter,null);
  assert.match(calls.notices.at(-1),/5 级守军/);
  controller.destroy();
});

test('an intermediate encounter remembers the remaining route through settlement without launching another hop',async()=>{
  const {state,ui,controller,calls}=mapFixture();
  const destination='n14';
  ui.node=destination;
  const result=await controller.begin().finished;
  assert.equal(result.reason,'encounter');
  assert.equal(state.encounter.routeDestination,destination);
  const battle=battleFixture();
  const saved=JSON.parse(JSON.stringify(state));
  assert.ok(validateState(saved));
  assert.equal(saved.encounter.routeDestination,destination);
  battle.replaceState(saved);
  assert.ok(battle.controller.launch());
  battle.calls.runtimes[0].options.onComplete({victory:true,hull:100,kills:5,bosses:1});
  assert.equal(battle.state.map.currentId,'n2');
  assert.equal(battle.ui.node,destination);
  assert.equal(battle.ui.mapMenu,'expanded');
  assert.equal(calls.moves,1);
  assert.equal(battle.state.day,2);
  battle.controller.destroy();controller.destroy();
});
