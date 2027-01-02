import { worldSteps } from '../src/world-clock.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,moveTo} from '../src/voyage.js';
import {getInstances} from '../src/instances.js';
import {setDocked} from '../src/location-access.js';
import {createGameApplication} from '../src/ui/application.js';
import {createInputController} from '../src/ui/controllers/input-controller.js';
import {getCommercialNpcs, getNpcRecord} from '../src/npcs.js';
import {getShop, getTradePrice, getTradeUnitPrice} from '../src/commerce.js';
import {getActiveContract, getContractBoard} from '../src/contracts.js';
import {createOwnedItem} from '../src/item-instances.js';
import {resolveItem} from '../src/equipment.js';
import {createBrowserFiles} from '../src/platform/browser-files.js';
import {createBrowserSaveLibrary} from '../src/platform/browser-saves.js';
import {getRefitInfo,getBatchDismantleInfo} from '../src/refit.js';
import {autoArrangeCargo,placeItem} from '../src/inventory.js';
import {suggestedPlacement} from '../src/loadout-preview.js';
import {buyShip,toggleEscort} from '../src/fleet.js';
import {validateState} from '../src/save-state.js';

/** Minimal host surface: no HTML parser or fake inventory implementation. */
function browserFixture({phonePortrait=false}={}){
  function eventSurface(){
    const listeners=[];
    const capture=options=>options===true||options?.capture===true;
    return {
      addEventListener(type,handler,options){
        if(!listeners.some(row=>row.type===type&&row.handler===handler&&row.capture===capture(options)))listeners.push({type,handler,capture:capture(options)});
      },
      removeEventListener(type,handler,options){
        const index=listeners.findIndex(row=>row.type===type&&row.handler===handler&&row.capture===capture(options));
        if(index>=0)listeners.splice(index,1);
      },
      emit(type,event){
        let stopped=false;
        const input={type,detail:0,preventDefault(){},stopPropagation(){},stopImmediatePropagation(){stopped=true;},...event};
        for(const row of [...listeners].filter(row=>row.type===type).sort((a,b)=>Number(b.capture)-Number(a.capture))){
          row.handler(input);if(stopped)break;
        }
      },
      listenerCount:()=>listeners.length,
    };
  }
  const document={...eventSurface(),hidden:false,activeElement:null};
  const closeButton={focus(){document.activeElement=this;},isConnected:true,getClientRects:()=>[{}]};
  const roots=Object.fromEntries(['app','title-root','toast-root','modal-root','save-status'].map(id=>[id,{
    id,innerHTML:'',className:'',hidden:false,inert:false,
    querySelector:selector=>id==='modal-root'&&selector==='button'?closeButton:null,
    querySelectorAll:()=>[],
  }]));
  roots['story-root']={
    ...eventSurface(),open:false,innerHTML:'',classList:{toggle(){},remove(){}},
    showModal(){this.open=true;},close(){this.open=false;},
    contains:node=>node.dataset.action.startsWith('story-'),
    querySelector:selector=>selector==='.story-text'?{}:{setAttribute(){},focus(){}},
  };
  const heading={};
  document.querySelector=selector=>selector==='#modal-root h2'?heading:roots[selector.replace(/^#/,'')]||null;
  document.querySelectorAll=()=>[];
  document.getElementById=id=>roots[id]||null;
  const timers=new Map();let nextTimer=0;
  const phone={
    ...eventSurface(),media:'(orientation: portrait) and (max-width: 620px) and (pointer: coarse)',
    matches:phonePortrait,queried:false,
    rotate(matches){this.matches=matches;this.emit('change',{matches,media:this.media});},
  };
  const window={
    ...eventSurface(),performance:{now:()=>0},CSS:{escape:value=>value},
    setTimeout(callback){const id=++nextTimer;timers.set(id,callback);return id;},
    clearTimeout:id=>timers.delete(id),scrollTo(){},
    matchMedia(query){
      if(query!==phone.media)return {matches:false};
      phone.queried=true;
      return phone;
    },
  };
  function click(action,dataset={}){
    const button={
      dataset:{action,...dataset},disabled:false,getAttribute:()=>null,
      setAttribute(name,value){this[name]=value;},
      querySelector:selector=>selector==='.flight-setting-state'?{}:null,
      closest(selector){return ['button,[role="button"]','[data-action]'].includes(selector)?this:null;},
    };
    document.emit('click',{target:button});
    return button;
  }
  return {document,window,roots,timers,click,phone,eventSurface};
}

test('a second thumb fires each hotkey or ability once, with or without a compatibility click',()=>{
  const browser=browserFixture(),shots=[],ui={screen:'game',modal:null};
  const input=createInputController({...browser,getUI:()=>ui,battle:{isActive:()=>true},
    inventory:{hasDrag:()=>false},audio:{unlock(){},play(){}},
    router:{dispatch:name=>shots.push(name)}});
  input.mount();
  for(const action of ['hotkey-fire','activate-ability','escort-ability','escort-ability-mode']){
    const target={dataset:{action},getAttribute:()=>null,closest:q=>q==='[data-action]'?target:null};
    const down=()=>browser.document.emit('pointerdown',{target,pointerType:'touch',isPrimary:false});
    const click=detail=>browser.document.emit('click',{target,detail});
    down();
    assert.deepEqual(shots,[action]);
    click(1);
    assert.deepEqual(shots,[action]);
    down();down();
    assert.equal(shots.length,3);
    click(0); // keyboard activation
    browser.document.emit('pointerdown',{target,pointerType:'mouse'});click(1);
    assert.equal(shots.length,5);
    target.disabled=true;down();target.disabled=false;click(1);
    ui.modal='settings';down();ui.modal=null;
    assert.equal(shots.length,5);
    shots.length=0;
  }
  input.destroy();
  assert.equal(browser.document.listenerCount(),0);
});

test('audio unlock follows the activating gesture for mouse, touch, pen and keyboard',()=>{
  const browser=browserFixture(),target={closest:()=>null,matches:()=>false};
  let unlocks=0;
  const input=createInputController({...browser,getUI:()=>({screen:'menu'}),
    battle:{isActive:()=>false},map:{isActive:()=>false},host:{trapFocus:()=>false},
    audio:{unlock(){unlocks++;}}});
  input.mount();
  for(const pointerType of ['mouse','touch','pen']){
    const before=unlocks;
    browser.document.emit('pointerdown',{pointerType,target});
    assert.equal(unlocks,before+Number(pointerType==='mouse'));
    browser.document.emit('pointerup',{pointerType,target});
    assert.equal(unlocks,before+1);
  }
  browser.document.emit('keydown',{key:'Enter',target});
  assert.equal(unlocks,4);
  input.destroy();
});

function serviceFixture(){
  const calls={audioDestroyed:0,filesDestroyed:0,sounds:[],scenes:[],exports:[],saves:0};
  return {
    calls,
    repository:{save(){calls.saves++;return true;}},
    files:{
      readQuality:()=> 'high',writeQuality(){},exportSave:state=>calls.exports.push(state),
      destroy(){calls.filesDestroyed++;},
    },
    audio:{
      play:sound=>calls.sounds.push(sound),setScene:scene=>calls.scenes.push(scene),
      setPaused(){},setHidden(){},unlock:()=>Promise.resolve(true),
      getSettings:()=>({music:.5,effects:.6,muted:false}),setSettings(){},
      destroy(){calls.audioDestroyed++;},
    },
    flightSettings:{getSettings:()=>({testAutopilot:false})},
    mapPreferences:{get:()=>({zoom:1,autoFit:true})},
  };
}

function mountPhone(phonePortrait){
  const browser=browserFixture({phonePortrait});
  const app=createGameApplication({...browser,...serviceFixture(),state:createGame(42),hasSave:true});
  app.mount();
  assert.ok(browser.phone.queried,'startup checks the narrow portrait touch media query');
  return {...browser,app,modal:()=>browser.roots['modal-root'].innerHTML};
}

test('a portrait phone gets one optional orientation prompt that closes on rotation',()=>{
  const {phone,roots,app,modal}=mountPhone(true);
  assert.match(modal(),/建议横屏游玩/);
  assert.match(modal(),/继续竖屏/);
  assert.equal(roots['title-root'].inert,true);
  phone.rotate(false);
  assert.equal(modal(),'');
  assert.equal(roots['title-root'].inert,false);
  phone.rotate(true);
  assert.equal(modal(),'','returning to portrait does not repeat the startup prompt');
  app.destroy();
});

test('continuing in portrait unlocks the menu and later rotations leave other dialogs open',()=>{
  const {phone,roots,app,click,modal}=mountPhone(true);
  assert.match(modal(),/建议横屏游玩/);
  click('close-modal');
  assert.equal(modal(),'');
  assert.equal(roots['title-root'].inert,false);
  click('new-invasion');
  assert.match(roots['title-root'].innerHTML,/data-action="start-new-game"/);
  assert.equal(modal(),'');
  click('settings');
  const settings=modal();
  assert.match(settings,/settings-modal/);
  phone.rotate(false);
  assert.equal(modal(),settings);
  click('close-modal');
  phone.rotate(true);
  assert.equal(modal(),'');
  app.destroy();
});

test('if the startup media query did not match, rotating later never prompts',()=>{
  const {phone,app,modal}=mountPhone(false);
  assert.equal(modal(),'');
  phone.rotate(true);
  assert.equal(modal(),'');
  app.destroy();
  assert.equal(phone.listenerCount(),0);
});

test('destroy unsubscribes from orientation changes even while the prompt is open',()=>{
  const {phone,app,modal}=mountPhone(true);
  assert.match(modal(),/建议横屏游玩/);
  assert.ok(phone.listenerCount()>0);
  app.destroy();
  assert.equal(phone.listenerCount(),0);
});

test('application composition is inert before mount, mounts once, and routes menu/modal actions',()=>{
  const browser=browserFixture(),services=serviceFixture(),state=createGame(40);
  const app=createGameApplication({...browser,...services,state,hasSave:true});
  assert.equal(browser.document.listenerCount(),0);
  assert.equal(browser.window.listenerCount(),0);
  assert.equal(browser.roots['title-root'].innerHTML,'');

  app.mount();
  const listenerCounts=[browser.document.listenerCount(),browser.window.listenerCount()];
  assert.ok(listenerCounts.every(count=>count>0));
  assert.match(browser.roots['title-root'].innerHTML,/data-action="continue-game"/);
  assert.equal(browser.roots.app.hidden,true);
  assert.equal(browser.roots['title-root'].hidden,false);
  const initialScenes=services.calls.scenes.length;
  app.mount();
  assert.deepEqual([browser.document.listenerCount(),browser.window.listenerCount()],listenerCounts);
  assert.equal(services.calls.scenes.length,initialScenes,'second mount does not rebuild the menu');

  browser.click('new-invasion');
  assert.match(browser.roots['title-root'].innerHTML,/id="voyage-ship-name-input"/);
  assert.match(browser.roots['title-root'].innerHTML,/data-action="start-new-game"/);
  browser.click('settings');
  assert.match(browser.roots['modal-root'].innerHTML,/settings-modal/);
  assert.match(browser.roots['modal-root'].innerHTML,/data-action="export"/);
  assert.equal(browser.roots['title-root'].inert,true);
  browser.click('close-modal');
  assert.equal(browser.roots['modal-root'].innerHTML,'');
  assert.equal(browser.roots['title-root'].inert,false);
  assert.match(browser.roots['title-root'].innerHTML,/data-action="start-new-game"/,'closing settings returns to the configured title screen');
  assert.deepEqual(services.calls.sounds,['click','click','click'],'each click is handled exactly once');
  app.destroy();
});

function saveHost(initial=[]) {
  const storage=new Map(initial);
  const localStorage={
    get length(){return storage.size;},
    key:i=>[...storage.keys()][i]??null,
    getItem:key=>storage.get(key)??null,
    setItem:(key,value)=>storage.set(key,value),
    removeItem:key=>storage.delete(key),
  };
  return {storage,localStorage};
}

function saveGameTab(localStorage,locks) {
  const browser=browserFixture(),services=serviceFixture();
  const library=createBrowserSaveLibrary(localStorage,locks);
  services.files.readTutorials=()=>false;
  services.files.readTestMode=()=>true;
  services.files.readSave=async file=>file.data;
  const app=createGameApplication({...browser,...services,library,state:createGame(42)});
  app.mount();
  browser.click('continue-game');
  return {...browser,library,app,calls:services.calls,
    alert:()=>browser.roots['save-status'].innerHTML,
    modal:()=>browser.roots['modal-root'].innerHTML};
}

test('loading a flight from the map or the title centers its ship instead of restoring an old corner',()=>{
  const {localStorage}=saveHost(),first=createGame(17),second=createGame(42);
  first.docked=false;second.docked=false;
  assert.ok(moveTo(second,'n1').ok);
  const library=createBrowserSaveLibrary(localStorage);
  const slot=library.write(second,{kind:'manual'});
  library.write(first,{kind:'auto'});
  const b=saveGameTab(localStorage);
  const view={scrollLeft:0,scrollTop:0,clientLeft:0,clientTop:0,clientWidth:400,clientHeight:300,
    scrollWidth:1600,scrollHeight:1200,getBoundingClientRect:()=>({left:0,top:0}),
    querySelectorAll:()=>[{dataset:{node:'n1'},getBoundingClientRect:()=>({left:890,top:590,width:20,height:20})}]};
  b.roots['.starmap-viewport']=view;
  b.document.querySelectorAll=selector=>selector==='.starmap-viewport'?[view]:[];
  for(const action of ['settings','main-menu']){
    view.scrollLeft=view.scrollTop=0;
    b.click(action);b.click('load-game');b.click('load-slot',{slot:slot.id});
    assert.deepEqual([view.scrollLeft,view.scrollTop],[700,450]);
  }
  b.app.destroy();
});

test('a failed autosave survives success toasts, title and canceled replacements until retry',async()=>{
  const {localStorage}=saveHost(),{setItem}=localStorage;
  const original=createBrowserSaveLibrary(localStorage).write(createGame(81));
  const {click,app,roots,calls,library,alert,modal,window,document}=saveGameTab(localStorage);
  localStorage.setItem=()=>{throw Error('quota');};
  click('test-credits');
  assert.match(roots['toast-root'].innerHTML,/已增加/);
  assert.match(alert(),/进度未保存[^]*重试保存[^]*导出存档/);
  assert.equal(library.latest().savedAt,original.savedAt);
  let prevented=0;
  const leave=()=>window.emit('beforeunload',{preventDefault(){prevented++;}});
  leave();
  assert.equal(prevented,1);
  click('main-menu');click('retry-save');
  assert.match(alert(),/进度未保存/);
  click('load-game');click('load-slot',{slot:original.id});
  assert.match(modal(),/放弃进度并读取存档/);
  assert.equal(roots['save-status'].inert,true);
  click('export');click('close-modal');click('discard-unsaved');
  assert.equal(calls.exports[0].credits,original.state.credits+100000);
  assert.equal(roots['save-status'].inert,false);
  click('load-game');
  document.emit('change',{target:{id:'save-import',dataset:{},files:[{data:createGame(88)}]}});
  await Promise.resolve();
  assert.match(modal(),/放弃进度并导入存档/);
  click('close-modal');click('new-open');click('start-new-game');click('confirm-new-game');
  assert.match(modal(),/放弃进度并开始新航程/);
  click('close-modal');click('main-menu');click('continue-game');
  assert.match(alert(),/进度未保存/);
  localStorage.setItem=setItem;
  click('retry-save');leave();
  assert.equal(prevented,1);
  assert.equal(alert(),'');
  assert.equal(library.latest().id,original.id);
  assert.equal(library.latest().state.credits,original.state.credits+100000);
  app.destroy();
  assert.equal(window.listenerCount(),0);
});

test('discarding unsaved changes only loads a still-current slot after explicit confirmation',()=>{
  const {localStorage}=saveHost(),{setItem}=localStorage;
  const original=createBrowserSaveLibrary(localStorage).write(createGame(82));
  const {app,click,library,alert,calls}=saveGameTab(localStorage);
  localStorage.setItem=()=>{throw Error('quota');};
  click('test-credits');
  const load=()=>{click('settings');click('load-game');click('load-slot',{slot:original.id});};
  load();
  localStorage.setItem=setItem;
  const newer=library.write(createGame(83),{id:original.id});
  click('discard-unsaved');
  assert.match(alert(),/进度未保存/);
  load();click('discard-unsaved');
  assert.equal(alert(),'');
  click('export');
  assert.equal(calls.exports[0].seed,newer.state.seed);
  app.destroy();
});

test('saves made before the browser lock decision retry once, or branch when a second tab owns the slot',()=>{
  const {localStorage}=saveHost(),requests=[];
  const locks={request(key,options,grant){
    assert.equal(options.ifAvailable,true);
    return new Promise(resolve=>requests.push(lock=>resolve(grant(lock))));
  }};
  const original=createBrowserSaveLibrary(localStorage).write(createGame(91));
  const a=saveGameTab(localStorage,locks),b=saveGameTab(localStorage,locks);
  a.click('test-credits');a.click('test-credits');
  assert.equal(a.alert(),'');
  assert.equal(a.library.list().length,1);
  let prevented=0;
  const leave=()=>a.window.emit('beforeunload',{preventDefault(){prevented++;}});
  leave();
  assert.equal(prevented,1,'waiting for a lock protects the unsaved changes without showing an error');
  requests.shift()({});
  leave();
  assert.equal(prevented,1);
  assert.equal(a.library.read(original.id).state.credits,original.state.credits+200000);
  b.click('depart-port');
  requests.shift()(null);
  assert.match(b.alert(),/当前进度已另存/);
  assert.equal(b.library.list().length,2);
  assert.equal(b.library.read(original.id).state.docked,true);
  assert.equal(b.library.latest().state.docked,false);
  b.click('acknowledge-save');b.click('test-credits');
  assert.equal(b.alert(),'');
  b.click('settings');b.click('load-game');
  assert.match(b.modal(),/另存副本[^]*当前/);
  b.app.destroy();a.app.destroy();
  requests.shift()({});
  assert.equal(a.library.list().length,2);
});

test('an incompatible legacy save survives failed import and new voyages until explicitly deleted', async () => {
  const {mountBrowserGame} = await import('../src/ui/browser-entry.js');
  const {SAVE_KEY,createSaveLibrary} = await import('../src/platform/save-storage.js');
  const browser = browserFixture(), {click, roots} = browser;
  const original = '{"version":999}', {localStorage,storage} = saveHost([[SAVE_KEY,original]]);
  browser.window.localStorage=localStorage;
  const app = mountBrowserGame(browser);
  assert.match(roots['title-root'].innerHTML, /版本不兼容/);
  assert.match(roots['title-root'].innerHTML, /data-action="continue-game" disabled/);
  click('load-game');
  assert.match(roots['modal-root'].innerHTML,/不兼容/);
  assert.match(roots['modal-root'].innerHTML,/data-action="load-slot"[^>]*disabled/);
  const file = {size:original.length, text:async()=>original};
  browser.document.emit('change',{target:{id:'save-import',dataset:{},files:[file]}});
  await Promise.resolve();
  await Promise.resolve();
  assert.match(roots['toast-root'].innerHTML, /导入失败.*版本不兼容/);
  click('close-modal');click('new-invasion');click('start-new-game');click('toggle-new-tutorials');click('confirm-new-game');click('story-skip');
  assert.equal(storage.get(SAVE_KEY),original);
  const library=createSaveLibrary(localStorage);
  assert.equal(library.list().length,2);
  assert.equal(library.latest().kind,'auto');
  click('main-menu');click('load-game');click('delete-slot',{slot:'legacy'});
  assert.match(roots['modal-root'].innerHTML,/确认删除/);
  click('cancel-slot');
  assert.equal(storage.get(SAVE_KEY),original);
  click('delete-slot',{slot:'legacy'});click('confirm-slot');
  assert.equal(storage.has(SAVE_KEY),false);
  assert.equal(library.list().length,1);
  app.destroy();
});

test('the voyage summary stages tutorial changes until launch and continuing never asks again',async()=>{
  const {createSaveLibrary}=await import('../src/platform/save-storage.js');
  const {localStorage,storage}=saveHost(),library=createSaveLibrary(localStorage);
  const browser=browserFixture(),{click,roots}=browser;
  browser.window.localStorage=localStorage;
  const files=createBrowserFiles(browser);
  const app=createGameApplication({...browser,...serviceFixture(),files,state:createGame(42),library});
  app.mount();
  click('new-open');click('campaign-start',{start:'mobilize'});click('start-new-game');
  const popup=()=>roots['modal-root'].innerHTML;
  assert.match(popup(),/确认航程[^]*开放世界[^]*富裕[^]*6,200[^]*信用点[^]*主星区/);
  assert.match(popup(),/aria-label="副官教程" aria-pressed="true"/);
  assert.match(popup(),/返回修改[^]*data-action="confirm-new-game"[^]*开始航程/);
  assert.doesNotMatch(popup(),/跳过教程|开启教程|入侵/);
  assert.equal(click('toggle-new-tutorials')['aria-pressed'],'false');
  assert.equal(storage.has('frontier-tutorials'),false);
  assert.equal(library.list().length,0);
  assert.equal(roots['story-root'].open,false);
  click('close-modal');
  click('confirm-new-game'); // A stale confirmation must have no effect.
  assert.equal(storage.has('frontier-tutorials'),false);
  assert.equal(library.list().length,0);
  assert.match(roots['title-root'].innerHTML,/data-start="mobilize"\s+aria-pressed="true"/);
  click('start-new-game');
  assert.match(popup(),/aria-label="副官教程" aria-pressed="true"/);
  click('toggle-new-tutorials');
  click('confirm-new-game');
  assert.equal(files.readTutorials(),false);
  assert.ok(roots['story-root'].open);
  const first=library.latest();
  assert.equal(first.state.credits,6200);
  assert.equal(first.state.campaign.storyFlags['tutorial:port'],undefined);
  click('story-skip');click('main-menu');click('continue-game');
  assert.equal(popup(),'');
  click('main-menu');click('new-invasion');click('start-new-game');
  assert.match(popup(),/aria-label="副官教程" aria-pressed="false"/);
  assert.equal(click('toggle-new-tutorials')['aria-pressed'],'true');
  assert.equal(files.readTutorials(),false);
  click('confirm-new-game');
  assert.equal(files.readTutorials(),true);
  assert.equal(library.list().length,2);
  assert.equal(library.latest().state.campaign.storyFlags['tutorial:port'],true);
  assert.equal(library.read(first.id).state.campaign.storyFlags['tutorial:port'],undefined);
  app.destroy();
});

test('two modes, manual saves and independent autosaves share a load screen across reloads',async()=>{
  const {createSaveLibrary}=await import('../src/platform/save-storage.js');
  const {localStorage}=saveHost(),library=createSaveLibrary(localStorage);
  const start=()=>{
    const browser=browserFixture(),services=serviceFixture();
    const app=createGameApplication({...browser,...services,state:createGame(42),library,tutorials:false});
    app.mount();
    return {...browser,app,modal:()=>browser.roots['modal-root'].innerHTML};
  };
  const b=start(),{click,modal}=b;
  click('new-open');click('start-new-game');click('toggle-new-tutorials');click('confirm-new-game');click('story-skip');
  const first=library.latest();
  assert.equal(first.ruleset,'open');
  click('settings');
  assert.match(modal(),/手动存档/);
  click('save-game');
  b.roots['save-name']={value:'返航前'};
  click('create-slot');
  const manual=library.latest();
  assert.equal(manual.kind,'manual');
  assert.equal(manual.name,'返航前');
  assert.equal(library.list().length,2);
  click('close-modal');click('main-menu');click('new-invasion');click('start-new-game');
  assert.match(modal(),/确认航程[^]*副官教程/);
  assert.doesNotMatch(modal(),/替换存档|覆盖原存档|开始新的航程/);
  assert.equal(library.list().length,2);
  click('toggle-new-tutorials');click('confirm-new-game');click('story-skip');
  const second=library.latest();
  assert.notEqual(first.id,second.id);
  assert.equal(second.ruleset,'invasion');
  assert.equal(library.list().length,3);
  click('settings');click('load-game');
  assert.match(modal(),/开放世界/);
  assert.match(modal(),/逃亡模式/);
  assert.match(modal(),/返航前/);
  click('load-slot',{slot:manual.id});
  assert.equal(modal(),'');
  click('depart-port');
  const branch=library.latest();
  assert.equal(branch.ruleset,'open');
  assert.equal(branch.kind,'auto');
  assert.equal(branch.state.docked,false);
  assert.equal(library.read(manual.id).state.docked,true);
  assert.equal(library.read(first.id).state.docked,true);
  assert.equal(library.list().length,4);
  click('settings');click('save-game');click('overwrite-slot',{slot:manual.id});
  assert.match(modal(),/确认覆盖/);
  assert.equal(library.read(manual.id).state.docked,true);
  click('confirm-slot');
  assert.equal(library.latest().id,manual.id);
  assert.equal(library.read(manual.id).state.docked,false);
  assert.equal(library.list().length,4);
  b.app.destroy();

  const c=start();
  assert.match(c.roots['title-root'].innerHTML,/开放世界/);
  c.click('continue-game');
  assert.match(c.roots.app.innerHTML,/星系地图视窗/);
  c.click('main-menu');c.click('load-game');
  for(const slot of [manual.id,branch.id]) {
    c.click('delete-slot',{slot});c.click('confirm-slot');
  }
  c.click('close-modal');
  assert.match(c.roots['title-root'].innerHTML,/逃亡模式/);
  c.click('continue-game');
  assert.match(c.roots.app.innerHTML,/星港全图/);
  c.click('settings');c.click('load-game');c.click('delete-slot',{slot:second.id});c.click('confirm-slot');
  c.click('close-modal');c.click('main-menu');
  assert.equal(library.read(second.id),null);
  assert.equal(library.latest().id,first.id);
  c.click('load-game');c.click('delete-slot',{slot:first.id});c.click('confirm-slot');c.click('close-modal');
  assert.equal(library.list().length,0);
  assert.match(c.roots['title-root'].innerHTML,/data-action="continue-game" disabled/);
  c.app.destroy();
});

test('music follows docking through tool windows, settings, the title and restored voyages',async()=>{
  const browser=browserFixture(),services=serviceFixture(),state=createGame(42),{click}=browser;
  const app=createGameApplication({...browser,...services,state,hasSave:true});
  const scene=()=>services.calls.scenes.at(-1);
  app.mount();
  assert.equal(scene(),'ambient');
  click('new-invasion');
  assert.equal(scene(),'ambient');
  click('main-menu');click('continue-game');
  assert.equal(scene(),'port');
  click('nav',{page:'map'});
  assert.equal(scene(),'port','previewing the chart does not undock');
  click('service-return');click('visit-facility',{facility:'arena'});
  click('settings');click('close-modal');
  assert.equal(scene(),'port');
  // This fixture has no canvas. A failed launch should return to lobby music.
  click('arena-select',{opponent:'prism'});click('arena-start',{opponent:'prism'});
  assert.deepEqual(services.calls.scenes.slice(-2),['battle','port']);
  click('nav',{page:'commercial'});click('depart-port');
  assert.equal(scene(),'ambient','station orbit uses the flight theme');
  click('main-menu');click('continue-game');
  assert.equal(scene(),'ambient');
  click('nav',{page:'commercial'});
  assert.equal(scene(),'port');
  click('main-menu');
  assert.equal(scene(),'ambient');
  services.files.readSave=async()=>createGame(43);
  browser.document.emit('change',{target:{id:'save-import',dataset:{},files:[{}]}});
  await Promise.resolve();
  assert.equal(scene(),'port','loading a docked save restores the port theme');
  app.destroy();
});

function stageTrade(browser,id,side) {
  const item={dataset:{tradeId:id,side},getAttribute:()=>null};
  browser.document.emit('click',{target:{...item,closest:selector=>selector==='[data-trade-id]'?item:null}});
}

test('the tutorial setting persists independently of the voyage and never suppresses the opening story',async()=>{
  const storage=new Map();
  function start(){
    const b=browserFixture();
    b.window.localStorage={getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)};
    const files=createBrowserFiles(b),writes=[];
    const app=createGameApplication({...b,...serviceFixture(),files,state:createGame(42),hasSave:false,
      repository:{save:s=>{writes.push(structuredClone(s));return true;}}});
    app.mount();
    return {...b,app,writes,story:b.roots['story-root']};
  }
  const first=start();
  first.click('settings');
  assert.match(first.roots['modal-root'].innerHTML,/aria-label="副官教程" aria-pressed="true"/);
  assert.equal(first.click('toggle-tutorials')['aria-pressed'],'false');
  assert.equal(first.writes.length,0);
  first.app.destroy();

  const game=start(),{click}=game;
  click('settings');
  assert.match(game.roots['modal-root'].innerHTML,/aria-label="副官教程" aria-pressed="false"/);
  click('close-modal');click('new-invasion');click('start-new-game');
  assert.match(game.roots['modal-root'].innerHTML,/aria-label="副官教程" aria-pressed="false"/);
  click('confirm-new-game');
  await Promise.resolve();
  assert.match(game.story.innerHTML,/航路接管警报/);
  click('story-skip');
  assert.equal(game.writes.at(-1).campaign.storyFlags['tutorial:port'],undefined);
  click('settings');click('toggle-tutorials');click('close-modal');
  await Promise.resolve();
  assert.match(game.story.innerHTML,/副官教程/);
  assert.ok(game.writes.at(-1).campaign.storyFlags['tutorial:port']);
  click('story-skip');game.app.destroy();
});

test('the opening flows into the port guide and other first visits use the real flagship once per voyage',async()=>{
  const b=browserFixture(),saves=[],{click}=b,story=b.roots['story-root'];
  const app=createGameApplication({...b,...serviceFixture(),state:createGame(42),hasSave:false,eventCatalog:[],
    repository:{save:state=>{saves.push(structuredClone(state));return true;}}});
  app.mount();click('new-invasion');click('new-ship-hull',{hullType:'guardian'});click('start-new-game');click('confirm-new-game');
  await Promise.resolve();
  assert.match(story.innerHTML,/主线通讯/);
  for(let i=0;i<8;i++)click('story-next');
  assert.match(story.innerHTML,/副官教程/);
  assert.match(story.innerHTML,/data-speaker="guardian"/);
  click('story-skip');
  for(const facility of ['shop','market','yard','arena']){
    click('visit-facility',{facility});
    await Promise.resolve();
    assert.ok(saves.at(-1).campaign.storyFlags['tutorial:'+facility],facility);
    assert.match(story.innerHTML,/data-speaker="guardian"/);
    click('story-skip');
    click('nav',{page:'commercial'});
    await Promise.resolve();
    assert.ok(!story.open);
  }
  const saved=JSON.parse(JSON.stringify(saves.at(-1)));
  assert.ok(validateState(saved));
  app.destroy();
  const next=browserFixture(),resumed=createGameApplication({...next,...serviceFixture(),state:saved,hasSave:true,eventCatalog:[]});
  resumed.mount();next.click('continue-game');await Promise.resolve();
  assert.ok(!next.roots['story-root'].open);
  next.click('visit-facility',{facility:'shop'});await Promise.resolve();
  assert.ok(!next.roots['story-root'].open,'no replay after save/load');
  next.click('new-invasion');next.click('start-new-game');next.click('confirm-new-game');next.click('story-skip');
  next.click('visit-facility',{facility:'shop'});await Promise.resolve();
  assert.ok(next.roots['story-root'].open,'new voyage gets independent guides');
  resumed.destroy();
});

test('test mode persists locally while credits and catalog items persist in the current voyage',()=>{
  const state=createGame(42),initial=state.credits,storage=new Map(),writes=[];
  const mount=()=>{
    const browser=browserFixture();
    browser.window.localStorage={getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)};
    const app=createGameApplication({...browser,...serviceFixture(),state,hasSave:true,files:createBrowserFiles(browser),
      repository:{save(s){writes.push(structuredClone(s));return true;}}});
    app.mount();
    return {...browser,app,html:()=>browser.roots.app.innerHTML};
  };
  const first=mount();
  assert.doesNotMatch(first.roots['title-root'].innerHTML,/测试模式/);
  first.click('test-mode');
  first.click('settings');
  assert.match(first.roots['modal-root'].innerHTML,/aria-label="测试模式" aria-pressed="false"/);
  assert.equal(first.click('test-mode')['aria-pressed'],'true');
  first.click('close-modal');
  assert.doesNotMatch(first.roots['title-root'].innerHTML,/测试模式/);
  assert.equal(writes.length,0);
  first.app.destroy();
  const {app,click,roots,html}=mount();
  assert.doesNotMatch(roots['title-root'].innerHTML,/测试模式/);
  click('continue-game');
  assert.doesNotMatch(html(),/data-action="test-mode"/);
  assert.match(html(),/data-action="test-credits"/);
  click('test-credits');
  assert.equal(writes.at(-1).credits,initial+100000);
  assert.equal(roots['modal-root'].innerHTML,'');
  click('nav',{page:'catalog'});
  assert.match(html(),/领取橙色/);
  const grant=()=>click('catalog-grant',{type:'missile',quantity:'1'});
  grant();
  assert.equal(resolveItem(writes.at(-1).items.at(-1)).rarity,'orange');
  click('catalog-rarity',{rarity:'purple'});
  assert.match(html(),/领取紫色/);
  grant();
  assert.equal(resolveItem(writes.at(-1).items.at(-1)).rarity,'purple');
  click('catalog-rarity',{rarity:'all'});
  click('catalog-grant',{type:'refit_core',quantity:'10'});
  assert.equal(writes.at(-1).items.at(-1).quantity,10);
  click('catalog-category',{category:'hullPart'});
  assert.match(html(),/领取武库舰零件 × 10/);
  const parts=state.fleet.parts.arsenal;
  click('catalog-grant',{type:'hull_part_arsenal',quantity:'10'});
  assert.equal(writes.at(-1).fleet.parts.arsenal,parts+10);
  assert.equal(roots['modal-root'].innerHTML,'');
  assert.ok(!Object.hasOwn(writes.at(-1),'testMode'));
  const before=structuredClone(state),count=writes.length;
  click('catalog-tab',{tab:'enemies'});
  grant();
  click('catalog-tab',{tab:'equipment'});
  click('settings');
  assert.match(roots['modal-root'].innerHTML,/aria-label="测试模式" aria-pressed="true"/);
  assert.equal(click('test-mode')['aria-pressed'],'false');
  click('close-modal');
  assert.doesNotMatch(html(),/data-action="(test-credits|catalog-grant)"/);
  assert.doesNotMatch(html(),/data-category="hullPart"/);
  assert.match(html(),/化学蓄电池/);
  grant();
  click('test-credits');
  assert.deepEqual(state,before);
  assert.equal(writes.length,count);
  app.destroy();
});

test('shop street allows a batch order and switches back to the equipment counter without a dialog',()=>{
  const browser=browserFixture(),state=createGame(42);
  state.credits=500000;
  const [equipment,goods]=getCommercialNpcs(state).filter(n=>n.kind==='standard');
  const app=createGameApplication({...browser,...serviceFixture(),state,hasSave:true});
  const html=()=>browser.roots.app.innerHTML;
  app.mount();browser.click('continue-game');
  browser.click('visit-facility',{facility:'shop'});
  assert.ok(html().includes('商店街')&&html().includes('装备商')&&html().includes('货物商'));
  assert.equal((html().match(/data-action="npc-talk"/g)||[]).length,2);
  browser.click('npc-talk',{npc:equipment.id});
  browser.click('npc-trade',{npc:equipment.id});
  assert.equal(browser.roots['modal-root'].innerHTML,'');
  assert.match(html(),/trade-partner[^]*class="window-close" data-action="leave-trade" aria-label="关闭，返回商店街"/);
  assert.doesNotMatch(html(),/page-heading|depart-port|返回星港/);
  const switchTo=merchant=>{
    const next=html().match(/<button[^>]*trade-next[^>]*>/)[0];
    assert.ok(next.includes(`data-npc="${merchant.id}"`));
    browser.click(next.match(/data-action="([^"]+)"/)[1],{npc:merchant.id});
    assert.equal(browser.roots['modal-root'].innerHTML,'');
    assert.ok(html().includes(merchant.stockLabel));
  };
  switchTo(goods);
  const initialCount=getShop(state,goods.id).length;
  const batch=getShop(state,goods.id).slice(0,4);
  for(const item of batch)stageTrade(browser,item.id,'buy');
  assert.match(html(),/购入 4/);
  browser.click('voyage-log');
  assert.match(browser.roots['modal-root'].innerHTML,/航行记录/);
  browser.click('task-journal',{section:'market'});
  assert.match(browser.roots['modal-root'].innerHTML,/journal-modal[^]*航行日志[^]*当前交易对象[^]*在售货物/);
  assert.match(html(),/购入 4/);
  browser.click('task-journal',{section:'contracts'});
  assert.doesNotMatch(browser.roots['modal-root'].innerHTML,/查看港口委托/);
  browser.click('close-modal');
  assert.match(html(),/购入 4/);
  browser.click('confirm-trade');
  assert.equal(state.credits,500000-batch.reduce((total,item)=>total+item.price,0));
  assert.equal(getShop(state,goods.id).length,initialCount-batch.length);
  switchTo(equipment);
  assert.equal(getNpcRecord(state,equipment.id).credits,equipment.credits);
  browser.click('leave-trade');
  assert.ok(html().includes('常驻店主'));
  assert.equal(browser.roots['modal-root'].innerHTML,'');
  app.destroy();
});

test('a mixed merchant purchase stores materials and credits hull parts directly to the fleet',()=>{
  const browser=browserFixture(),state=createGame(31),services=serviceFixture();
  const npc=getCommercialNpcs(state).find(n=>n.stockRule==='standard');
  const shop=getShop(state,npc.id),part=shop.find(i=>i.type==='hull_part_spinal'),material=shop.find(i=>i.type==='refit_optics');
  const core=createOwnedItem(state,'refit_core');
  state.items.push(core);
  assert.ok(autoArrangeCargo(state).ok);
  const app=createGameApplication({...browser,...services,state,hasSave:true});
  const html=()=>browser.roots.app.innerHTML;
  app.mount();browser.click('continue-game');
  browser.click('visit-facility',{facility:'shop'});
  browser.click('npc-trade',{npc:npc.id});
  assert.match(html(),/data-hull-part="spinal"/);
  stageTrade(browser,part.id,'buy');
  stageTrade(browser,material.id,'buy');
  stageTrade(browser,core.id,'sell');
  assert.match(html(),/主炮舰零件[^]*舰队零件 2 → 3 · 不占货仓/);
  assert.match(html(),/光学基片 ×3/);
  assert.doesNotMatch(html(),/出售后无法回购|商店将回收处理/);
  assert.equal(state.fleet.parts.spinal,2);
  browser.click('confirm-trade');
  assert.equal(state.fleet.parts.spinal,3);
  assert.equal(state.storedMaterials.find(i=>i.type===material.type).quantity,3);
  assert.ok(!state.storedMaterials.some(i=>i.id===core.id));
  assert.ok(!state.items.some(i=>i.type===part.type||i.id===core.id));
  assert.ok(!getShop(state,npc.id).some(i=>i.id===part.id));
  assert.ok(getShop(state,npc.id).some(i=>i.id===core.id));
  stageTrade(browser,core.id,'buy');
  assert.match(html(),/稳态晶核[^]*需要支付/);
  browser.click('confirm-trade');
  assert.ok(state.storedMaterials.some(i=>i.type==='refit_core'));
  assert.ok(!getShop(state,npc.id).some(i=>i.id===core.id));
  assert.equal(state.scrap,0);
  app.destroy();
});

test('the trade ship picker switches only the inspected loadout and keeps cargo, bids and formation intact',()=>{
  const browser=browserFixture(),services=serviceFixture(),state=createGame(42);
  state.credits=500000;state.scrap=500;
  state.fleet.parts.guardian=20;state.fleet.parts.carrier=20;
  const escort=buyShip(state,'guardian').shipId,reserve=buyShip(state,'carrier').shipId;
  assert.ok(toggleEscort(state,escort).ok);
  const npc=getCommercialNpcs(state)[0],offer=getShop(state,npc.id).find(item=>item.type==='beam');
  const cargo=state.items.find(item=>item.x===null),gun=state.items.find(item=>item.type==='beam');
  const wingGun=state.fleet.ships[0].items.find(item=>item.type==='beam');
  const app=createGameApplication({...browser,...services,state,hasSave:true});
  const html=()=>browser.roots.app.innerHTML;
  app.mount();browser.click('continue-game');
  browser.click('visit-facility',{facility:'shop'});
  browser.click('npc-trade',{npc:npc.id});
  stageTrade(browser,offer.id,'buy');stageTrade(browser,cargo.id,'sell');
  browser.click('trade-inspect',{moduleId:gun.id});
  const before=structuredClone(state),saves=services.calls.saves;
  assert.ok(html().includes(`data-action="select-ship" data-ship-id="${escort}"`));
  assert.ok(html().includes(`data-module-id="${gun.id}" aria-pressed="true"`));
  assert.doesNotMatch(html(),/trade-comparison|data-match=/);
  browser.click('select-ship',{shipId:escort});
  assert.doesNotMatch(html(),/data-action="unload-equipped"/);
  assert.ok(html().includes(`data-module-id="${wingGun.id}" aria-pressed="false"`));
  browser.click('trade-inspect',{moduleId:gun.id});
  assert.doesNotMatch(html(),/data-action="unload-equipped"/);
  browser.click('trade-inspect',{moduleId:wingGun.id});
  assert.ok(html().includes(`data-action="unload-equipped" data-ship-id="${escort}" data-module-id="${wingGun.id}"`));
  browser.document.emit('change',{target:{matches:q=>q==='select[data-ship-picker]',dataset:{},value:reserve}});
  assert.ok(html().includes(`value="${reserve}" selected`));
  assert.doesNotMatch(html(),/trade-comparison|未装备同类物品|data-action="unload-equipped"/);
  assert.match(html(),/id="own-trade-grid"/);
  assert.match(html(),/购入 1[\s\S]*出售 1/);
  assert.deepEqual(state,before);
  assert.equal(services.calls.saves,saves);
  app.destroy();
});

test('arranging cargo in trade preserves quoted stacks, bids and the inspected ship',()=>{
  const browser=browserFixture(),services=serviceFixture(),state=createGame(42),{click}=browser;
  state.credits=20000;state.scrap=500;state.fleet.parts.guardian=10;
  const shipId=buyShip(state,'guardian').shipId,gun=state.fleet.ships[0].items[0];
  const stacks=[1,3,6].map((quantity,index)=>({
    ...createOwnedItem(state,'refit_conductor',null,null,0,{quantity}),cargoX:5+index,cargoY:7,
  }));
  state.items.push(...stacks);
  const npc=getCommercialNpcs(state)[0],offer=getShop(state,npc.id)[0],sale=stacks[1];
  const app=createGameApplication({...browser,...services,state,hasSave:true,eventCatalog:[]});
  const html=()=>browser.roots.app.innerHTML;
  app.mount();click('continue-game');
  click('visit-facility',{facility:'shop'});click('npc-trade',{npc:npc.id});
  stageTrade(browser,offer.id,'buy');stageTrade(browser,sale.id,'sell');
  click('select-ship',{shipId});click('trade-inspect',{moduleId:gun.id});
  const saves=services.calls.saves,credits=state.credits,ships=structuredClone(state.fleet.ships);
  const salePrice=getTradeUnitPrice(state,sale,'sell',npc.id);
  assert.match(html(),/我的货仓[^]*?data-action="cargo-arrange"[^]*?id="own-trade-grid"/);
  assert.equal(html().match(/data-action="cargo-arrange"/g).length,1);
  click('cargo-arrange');
  assert.equal(services.calls.saves,saves+1);
  assert.equal(sale.cargoY,7);
  assert.deepEqual(state.items.filter(i=>i.type==='refit_conductor').map(i=>[i.id,i.quantity]),[[sale.id,3]]);
  assert.equal(state.storedMaterials.find(i=>i.type==='refit_conductor').quantity,7);
  assert.deepEqual(state.fleet.ships,ships);
  assert.ok(html().includes(`data-action="unload-equipped" data-ship-id="${shipId}" data-module-id="${gun.id}"`));
  assert.match(html(),/购入 1[^]*出售 1/);
  assert.match(html(),/普通货仓 · 单价[^]*售后剩余 2 件/);
  click('confirm-trade');
  assert.equal(state.credits,credits+salePrice-offer.price);
  assert.equal(state.items.find(i=>i.id===sale.id).quantity,2);
  assert.equal(state.storedMaterials.find(i=>i.type==='refit_conductor').quantity,7);
  app.destroy();
});

test('trade edits ordinary and dedicated stacks independently without rebuilding either hold',()=>{
  const browser=browserFixture(),services=serviceFixture(),state=createGame(42),{click,document}=browser;
  const make=quantity=>createOwnedItem(state,'refit_optics',null,null,0,{quantity});
  const ordinary=make(12),stored=make(36);
  state.items.push(Object.assign(ordinary,{cargoX:7,cargoY:7}));
  state.storedMaterials.push(stored);
  const npc=getCommercialNpcs(state)[0],price=getTradeUnitPrice(state,ordinary,'sell',npc.id);
  const app=createGameApplication({...browser,...services,state,hasSave:true,eventCatalog:[]});
  const html=()=>browser.roots.app.innerHTML;
  app.mount();click('continue-game');
  click('visit-facility',{facility:'shop'});click('npc-trade',{npc:npc.id});
  stageTrade(browser,stored.id,'sell');stageTrade(browser,ordinary.id,'sell');
  const before=html(),credits=state.credits,saves=services.calls.saves;
  assert.match(before,/出售 2/);
  assert.match(before,/type="range"[^>]*普通货仓[^>]*max="12" step="1" value="1"/);
  assert.match(before,/type="range"[^>]*专用收纳[^>]*max="36" step="1" value="1"/);

  // Only the existing controls and totals are patched during input. The
  // minimal test host provides those targets, without implementing a browser.
  const counts={},summary={},confirm={};
  const panel={querySelector:q=>({'.offer-label':counts,'.trade-summary':summary,'[data-action="confirm-trade"]':confirm})[q]};
  function controls(item){
    const fields={},row={dataset:{saleId:item.id},closest:()=>panel,querySelector:q=>fields[q]??={}};
    const input=type=>fields['input[type="'+type+'"]']={
      dataset:{saleQuantity:''},max:item.quantity,closest:()=>row,validity:{valid:true},
      get valueAsNumber(){return Number(this.value);},
    };
    const number=input('number'),range=input('range');
    return {number,range,fields,
      enter(target,value){target.value=value;document.emit('input',{target});},
      adjust(saleAdjust){
        const control={dataset:{saleAdjust},getAttribute:()=>null,closest:q=>q==='[data-sale-id]'?row:q==='button,[role="button"]'?control:null};
        document.emit('click',{target:control});
      }};
  }
  const a=controls(ordinary),b=controls(stored);
  a.enter(a.number,5);assert.equal(a.range.value,5);
  b.enter(b.range,10);assert.equal(b.number.value,10);
  assert.match(counts.innerHTML,/出售 15/);
  assert.match(summary.innerHTML,new RegExp('出售抵扣[^]*− '+15*price+'<'));
  a.adjust('all');assert.equal(a.number.value,12);
  assert.equal(a.fields['.sale-subtotal span'].textContent,'售后剩余 0 件');
  a.adjust('less');assert.equal(a.range.value,11);
  b.adjust('more');assert.equal(b.number.value,11);
  b.enter(b.number,37);assert.equal(confirm.disabled,true);
  assert.equal(b.fields['.sale-warning'].hidden,false);
  b.number.validity.valid=false;
  document.emit('focusout',{target:b.number});
  assert.equal(b.number.value,11);
  assert.equal(b.fields['.sale-warning'].hidden,true);
  assert.equal(html(),before);
  assert.equal(services.calls.saves,saves);
  assert.deepEqual([ordinary.quantity,stored.quantity],[12,36]);
  click('nav',{page:'catalog'});click('catalog-return');
  assert.match(html(),/出售 22/);
  stageTrade(browser,ordinary.id,'sell');stageTrade(browser,ordinary.id,'sell');
  assert.match(html(),/出售 12/,'reselecting one of two stacks starts that stack at one');
  click('confirm-trade');
  assert.equal(state.credits,credits+12*price);
  assert.deepEqual([ordinary.quantity,stored.quantity],[11,25]);
  assert.ok(validateState(structuredClone(state)));
  app.destroy();
});

test('completed purchases and sales update balances without interrupting the trade screen',()=>{
  const browser=browserFixture(),services=serviceFixture(),state=createGame(42);
  const npc=getCommercialNpcs(state)[0],offer=getShop(state,npc.id).find(item=>item.type==='beam');
  const app=createGameApplication({...browser,...services,state,hasSave:true});
  app.mount();browser.click('continue-game');
  assert.ok(browser.roots.app.innerHTML.includes('星港全图'));
  assert.ok(!browser.roots.app.innerHTML.includes('data-action="npc-talk"'));
  browser.click('visit-facility',{facility:'shop'});
  browser.click('npc-talk',{npc:npc.id});
  assert.ok(browser.roots['modal-root'].innerHTML.includes('npc-trade'));
  browser.click('npc-trade',{npc:npc.id});
  const total=state.credits+getNpcRecord(state,npc.id).credits;
  const buyPrice=getTradePrice(state,offer,'buy',npc.id),credits=state.credits,ids=new Set(state.items.map(item=>item.id));
  stageTrade(browser,offer.id,'buy');
  browser.click('nav',{page:'catalog'});
  assert.ok(browser.roots.app.innerHTML.includes('catalog-return'));
  browser.click('catalog-return');
  assert.ok(browser.roots.app.innerHTML.includes('移除购入项'));
  assert.match(browser.roots.app.innerHTML,/id="own-trade-grid"[\s\S]*id="trade-installed-grid"/);
  assert.doesNotMatch(browser.roots.app.innerHTML,/trade-comparison|data-match=/);
  const original = state.items.find(item=>item.type==='beam');
  browser.click('trade-inspect',{moduleId:original.id});
  assert.ok(browser.roots.app.innerHTML.includes(`data-module-id="${original.id}" aria-pressed="true"`));
  browser.click('confirm-trade');
  const bought=state.items.find(item=>!ids.has(item.id));
  assert.ok(bought);
  assert.equal(state.credits,credits-buyPrice);
  assert.equal(state.credits+getNpcRecord(state,npc.id).credits,total);
  assert.equal(browser.roots['modal-root'].innerHTML,'');
  assert.match(browser.roots['toast-root'].innerHTML,/交易完成：买入 1 件/);
  assert.match(browser.roots.app.innerHTML,/与.*交易/);
  assert.doesNotMatch(browser.roots.app.innerHTML,/trade-comparison|待选装备|移除购入项/);
  assert.ok(browser.roots.app.innerHTML.includes(`data-trade-id="${bought.id}"`));
  assert.ok(!browser.roots.app.innerHTML.includes(`data-trade-id="${original.id}"`));

  const salePrice=getTradePrice(state,bought,'sell',npc.id);
  stageTrade(browser,bought.id,'sell');browser.click('confirm-trade');
  assert.ok(!state.items.some(item=>item.id===bought.id));
  assert.equal(state.credits,credits-buyPrice+salePrice);
  assert.equal(state.credits+getNpcRecord(state,npc.id).credits,total);
  assert.equal(browser.roots['modal-root'].innerHTML,'');
  assert.match(browser.roots['toast-root'].innerHTML,/获得 .* 信用点/);
  browser.click('leave-trade');
  assert.ok(browser.roots.app.innerHTML.includes('常驻店主'));
  browser.click('nav',{page:'hangar'});
  assert.equal(browser.roots['modal-root'].innerHTML,'','trade income cannot reappear on the next page render');
  app.destroy();
});

test('destroy releases every host subscription and service, and a fresh application can restart cleanly',()=>{
  const browser=browserFixture(),services=serviceFixture(),state=createGame(41);
  const app=createGameApplication({...browser,...services,state,hasSave:true});
  app.mount();browser.click('settings');browser.click('export');
  assert.equal(services.calls.exports.length,1);
  assert.equal(services.calls.exports[0],state);
  assert.equal(browser.roots['toast-root'].className,'visible ');
  assert.equal(browser.timers.size,1);
  assert.notEqual(browser.roots['modal-root'].innerHTML,'');

  app.destroy();app.destroy();
  assert.equal(browser.document.listenerCount(),0);
  assert.equal(browser.window.listenerCount(),0);
  assert.equal(browser.timers.size,0);
  assert.equal(browser.roots['toast-root'].className,'');
  assert.equal(browser.roots['modal-root'].innerHTML,'');
  assert.equal(browser.roots['title-root'].inert,false);
  assert.equal(services.calls.audioDestroyed,1);
  assert.equal(services.calls.filesDestroyed,1);
  assert.throws(()=>app.mount(),/Create a new application/);
  const sounds=services.calls.sounds.length;
  browser.click('settings');
  assert.equal(browser.roots['modal-root'].innerHTML,'');
  assert.equal(services.calls.sounds.length,sounds,'disposed actions cannot run again');

  const nextServices=serviceFixture();
  const next=createGameApplication({...browser,...nextServices,state:createGame(42),hasSave:false});
  assert.equal(browser.document.listenerCount(),0);
  next.mount();
  assert.match(browser.roots['title-root'].innerHTML,/暂无可继续的航程/);
  browser.click('settings');browser.click('close-modal');
  assert.deepEqual(nextServices.calls.sounds,['click','click']);
  assert.equal(services.calls.sounds.length,sounds,'new instances do not retain old service callbacks');
  next.destroy();
  assert.equal(browser.document.listenerCount(),0);assert.equal(browser.window.listenerCount(),0);
  assert.equal(nextServices.calls.audioDestroyed,1);assert.equal(nextServices.calls.filesDestroyed,1);
});

test('preflight can enter and remain in hangar, reopen the same intel, and blocks service navigation',()=>{
  const browser=browserFixture(),services=serviceFixture(),state=createGame(42);
  moveTo(state,'n2');
  const encounter=structuredClone(state.encounter),beam=state.items.find(item=>item.type==='beam');
  const app=createGameApplication({...browser,...services,state,hasSave:true});
  app.mount();browser.click('continue-game');
  const briefing=browser.roots['modal-root'].innerHTML;
  assert.match(briefing,/战前情报/);assert.match(briefing,/data-action="encounter-loadout"/);
  const briefingPanel={scrollTop:165}, originalQuery=browser.document.querySelector;
  browser.document.activeElement={dataset:{action:'flight-speed'}};
  let focus;
  browser.document.querySelector=selector=>{
    if(selector==='#modal-root .modal')return briefingPanel;
    if(selector==='#modal-root [data-action="flight-speed"][aria-pressed="true"]')return {focus:opt=>{focus=opt;}};
    return originalQuery(selector);
  };
  browser.roots['modal-root'].querySelector=()=>({focus(){briefingPanel.scrollTop=0;}});
  browser.click('flight-speed',{speed:'4'});
  assert.equal(briefingPanel.scrollTop,165);
  assert.deepEqual(focus,{preventScroll:true});
  assert.match(browser.roots['modal-root'].innerHTML,/data-speed="4" aria-pressed="true"/);
  browser.click('encounter-loadout');
  assert.equal(browser.roots['modal-root'].innerHTML,'');
  assert.equal(browser.roots.app.inert,false);
  assert.match(browser.roots.app.innerHTML,/返回战斗准备/);
  browser.click('module-mode',{moduleId:beam.id,mode:'manual'});
  browser.click('cargo-arrange');
  assert.equal(browser.roots['modal-root'].innerHTML,'','a loadout render cannot reopen the blocking briefing');
  assert.equal(beam.mode,'manual');
  for(const page of ['commercial','trade','upgrade','refit','fleet']){
    browser.click('nav',{page});
    assert.match(browser.roots.app.innerHTML,/page-hangar/);
    assert.equal(browser.roots['modal-root'].innerHTML,'');
  }
  browser.click('service-return');
  assert.match(browser.roots.app.innerHTML,/page-map/);
  assert.ok(browser.roots.app.innerHTML.includes('返回战斗准备'));
  assert.ok(!/data-action="(?:npc-talk|travel|visit-facility)"/.test(browser.roots.app.innerHTML));
  assert.equal(browser.roots.app.inert,true,'closing the bay immediately restores the blocking briefing');
  assert.match(browser.roots['modal-root'].innerHTML,/战前情报/);
  assert.deepEqual(state.encounter,encounter);
  browser.click('close-modal');
  assert.equal(browser.roots['modal-root'].innerHTML,'','the X button also returns to loadout');
  assert.match(browser.roots.app.innerHTML,/返回战斗准备/);
  app.destroy();
});

test('leaving the voyage log restores hangar previews and placement without replacing the bay',()=>{
  const browser=browserFixture(),services=serviceFixture(),state=createGame(42);
  const {roots,click,document,eventSurface}=browser;
  const app=createGameApplication({...browser,...services,state,hasSave:true});
  const job=getContractBoard(state).offers.find(j=>j.kind==='escort');
  app.mount();click('continue-game');click('contracts');click('accept-contract',{contract:job.id});click('close-modal');
  const highlights=[];
  const grid=roots['cargo-grid']={
    ...eventSurface(),dataset:{grid:'cargo',cols:'8',rows:'8'},
    querySelector(selector){
      const [,x,y]=selector.match(/data-x="(\d+)".*data-y="(\d+)"/);
      return {
        getBoundingClientRect:()=>({left:x*39,top:y*39,right:x*39+36,bottom:y*39+36,width:36,height:36}),
        classList:{add:name=>highlights.push(name)},
      };
    },
  };
  click('nav',{page:'hangar'});
  const armor=state.items.find(i=>i.type==='armor');
  const item={dataset:{item:armor.id},closest:q=>q==='[data-item]'?item:null};
  document.emit('click',{target:item});
  const cell={dataset:{x:'4',y:'3'},closest:q=>q==='[data-x]'?cell:null};
  const opener={isConnected:true,focus(){document.activeElement=this;}};
  const saves=services.calls.saves;
  let html=roots.app.innerHTML;
  Object.defineProperty(roots.app,'innerHTML',{get:()=>html,set(value){html=value;opener.isConnected=false;}});
  for(const exit of ['close-modal','Escape','track-contract']){
    document.activeElement=opener;
    click('voyage-log');click('task-journal',{section:'contracts'});
    assert.match(roots['modal-root'].innerHTML,/标记出港目标/);
    assert.equal(grid.listenerCount(),0);
    if(exit==='Escape')document.emit('keydown',{key:'Escape',target:document.activeElement});
    else click(exit);
    assert.equal(roots['modal-root'].innerHTML,'');
    assert.equal(document.activeElement,opener);
    assert.ok(opener.isConnected,'the existing scrollers and opener must survive');
    for(const type of ['mousemove','focusin']){
      highlights.length=0;
      grid.emit(type,{target:cell,clientX:4*39+18,clientY:3*39+18});
      assert.deepEqual(highlights,Array(3).fill('preview-good'),type+' after '+exit);
    }
  }
  assert.equal(services.calls.saves,saves);
  grid.emit('click',{target:cell});
  assert.deepEqual([armor.cargoX,armor.cargoY],[4,3]);
  assert.equal(services.calls.saves,saves+1);
  app.destroy();
  assert.equal(grid.listenerCount(),0);
});

test('escort journal follows the survey and delivery stops with or without a normal investigation',()=>{
  for(const seed of [2,15]){
    const state=createGame(seed),browser=browserFixture();
    const job=getContractBoard(state).offers.find(j=>j.kind==='escort');
    const ref={contract:job.id}, {click}=browser;
    const modal=()=>browser.roots['modal-root'].innerHTML,html=()=>browser.roots.app.innerHTML;
    const app=createGameApplication({...browser,...serviceFixture(),state,hasSave:true,eventCatalog:[]});
    app.mount();click('continue-game');
    assert.match(html(),/aria-label="航行日志"/);
    click('voyage-log');
    click('task-journal',{section:'contracts'});
    assert.match(modal(),/暂无进行中的委托/);
    click('contracts');click('accept-contract',ref);
    assert.ok(modal().includes(job.site.name)&&modal().includes(job.destination.name));
    click('task-journal',{section:'story'});assert.match(modal(),/摧毁静默中枢/);
    click('task-journal',{section:'rumors'});assert.match(modal(),/暂无传闻/);
    click('task-journal',{section:'contracts'});assert.match(modal(),/还有 1 周/);
    assert.match(modal(),/标记出港目标/);
    click('track-contract');
    assert.match(html(),/星港全图/);
    assert.match(browser.roots['toast-root'].innerHTML,/已标记.*出港/);
    click('depart-port');
    assert.match(html(),/委托目标[\s\S]*现场勘测/);
    assert.doesNotMatch(html(),/data-action="survey-site"/,'previewing a target does not enable its command');
    assert.ok(moveTo(state,job.site.id).ok);
    click('map-view',{view:'local'});
    assert.match(html(),/chart-shortcut[^]*data-action="survey-site"/);
    assert.equal(html().includes('data-action="investigate"'),seed===2);
    click('map-center');
    assert.match(html(),/destination-actions[^]*data-action="survey-site"/);
    click('survey-site',ref);
    assert.equal(getActiveContract(state).target.id,job.destination.id);
    assert.ok(modal().includes('勘测完成')&&modal().includes(job.destination.name));
    click('track-contract');
    assert.ok(moveTo(state,job.destination.id).ok);
    click('map-view',{view:'local'});
    assert.match(html(),/chart-shortcut[^]*data-action="deliver-contract"/);
    if(seed===15){
      click('nav',{page:'commercial'});
      assert.match(html(),/data-action="deliver-contract"/);
    }
    const credits=state.credits;
    click('deliver-contract',ref);
    assert.match(modal(),/委托结算/);
    assert.equal(state.credits,credits+job.credits);
    assert.equal(getActiveContract(state),null);
    click('close-modal');
    assert.doesNotMatch(html(),/data-action="deliver-contract"/);
    click('deliver-contract',ref);
    assert.equal(state.credits,credits+job.credits);
    app.destroy();
  }
});

test('full cargo from a contract board has an immediate return to that board only for this visit',()=>{
  const browser=browserFixture(),state=createGame(51);
  state.items=state.items.filter(i=>i.x!==null);
  for(let y=0;y<state.cargo.height;y++) for(let x=0;x<state.cargo.width;x++)
    state.items.push({...createOwnedItem(state,'refit_actuator'),cargoX:x,cargoY:y});
  const app=createGameApplication({...browser,...serviceFixture(),state,hasSave:true});
  app.mount();browser.click('continue-game');
  browser.click('contracts');
  assert.match(browser.roots['modal-root'].innerHTML,/data-action="dispatch-bay"/);
  browser.click('dispatch-bay');
  assert.match(browser.roots.app.innerHTML,/返回委托/);
  browser.click('contracts');
  assert.match(browser.roots['modal-root'].innerHTML,/港口委托/);
  browser.click('close-modal');browser.click('service-return');browser.click('nav',{page:'hangar'});
  assert.doesNotMatch(browser.roots.app.innerHTML,/返回委托/);
  app.destroy();
});

test('one dismiss button clears both arrival shortcuts without collecting or entering a rift',()=>{
  const browser=browserFixture(),state=createGame(8,{ruleset:'open'});
  assert.ok(setDocked(state,false).ok);
  const id=getInstances(state)[0].entry.nodeId;
  assert.ok(moveTo(state,id).ok);
  const app=createGameApplication({...browser,...serviceFixture(),state,hasSave:true});
  app.mount();browser.click('continue-game');
  const html=()=>browser.roots.app.innerHTML;
  assert.match(html(),/chart-shortcut[^]*采集[^]*临时航路/);
  assert.equal(html().match(/data-action="map-dismiss"/g)?.length,1);
  const before=structuredClone(state);
  browser.click('map-dismiss');
  assert.doesNotMatch(html(),/data-chart-menu/);
  assert.equal(browser.roots['modal-root'].innerHTML,'');
  browser.click('map-center');
  assert.match(html(),/chart-menu node-menu[^]*data-action="investigate"[^]*data-action="instance-prompt"/);
  assert.deepEqual(state,before);
  app.destroy();
});

test('chart opens with a local shortcut, supports disclosure and returns to the ship from either level',()=>{
  const browser=browserFixture(),state=createGame(17);
  const app=createGameApplication({...browser,...serviceFixture(),state,hasSave:true});
  app.mount();browser.click('continue-game');
  const html=()=>browser.roots.app.innerHTML;
  browser.click('depart-port');
  assert.match(html(),/chart-shortcut[^]*进入星港/);
  assert.match(html(),/chart-shortcut[^]*data-action="map-dismiss" aria-label="收起地点菜单"/);
  assert.doesNotMatch(html(),/map-detail|data-action="travel"/);
  browser.click('map-dismiss');
  assert.doesNotMatch(html(),/data-chart-menu/);
  browser.click('map-center');
  assert.match(html(),/chart-menu node-menu[^]*特产供应[^]*高价收购[^]*进入星港/);
  browser.click('map-info');
  assert.match(browser.roots['modal-root'].innerHTML,/地点情报[^]*特产供应/);
  browser.click('close-modal');browser.click('map-dismiss');
  assert.doesNotMatch(html(),/data-chart-menu/);
  browser.click('map-view',{view:'sectors'});
  assert.match(html(),/sector-overview-layout/);
  browser.click('nav',{page:'hangar'});
  assert.match(html(),/返回航行地图/);
  browser.click('nav',{page:'fleet'});
  assert.match(html(),/page-hangar/);
  browser.click('service-return');
  assert.match(html(),/sector-overview-layout/);
  const gate=state.map.nodes.find(n=>n.type==='gate');
  browser.click('locate-gate',{nodeId:gate.id});
  assert.match(html(),/data-chart-menu[^]*深入内圈[^]*data-action="travel"/);
  const departure=html().match(/自动航行 · \d+ 周|启程前往/)[0];
  for(const action of ['map-info','route-detail']){
    browser.click(action);
    const preview=browser.roots['modal-root'].innerHTML;
    assert.match(preview,/chart-dialog-actions[^]*data-action="travel"/);
    assert.ok(preview.includes(departure));
    browser.click('close-modal');
  }
  browser.click('map-center');
  assert.match(html(),/data-chart-menu[^]*进入星港/);
  browser.click('voyage-log');
  assert.match(browser.roots['modal-root'].innerHTML,/journal-modal/);
  app.destroy();
});

test('promotion saves the original rolls and preserves workbench scroll only for the selected item',()=>{
  const browser=browserFixture(),state=createGame(42),content={scrollTop:0,scrollLeft:0};
  const first=createOwnedItem(state,'cannon',null,null,0,{affixes:{power:.5,rate:.25}}),second=state.items.find(i=>i.x==null);
  state.items.push(first);
  const {costs}=getRefitInfo(state,first.id).promotion;
  const materials=costs;
  for(const cost of materials)state.items.push(createOwnedItem(state,cost.type,null,null,0,{quantity:cost.count}));
  assert.ok(autoArrangeCargo(state).ok);
  const services=serviceFixture();
  const app=createGameApplication({...browser,...services,state,hasSave:true});
  let html='';
  browser.document.querySelectorAll=selector=>selector==='.refit-layout' && html.includes('page-refit')?[content]:[];
  Object.defineProperty(browser.roots.app,'innerHTML',{get(){return html;},set(value){html=value;content.scrollTop=0;}});
  app.mount();browser.click('continue-game');browser.click('nav',{page:'refit'});
  browser.click('refit-select',{moduleId:first.id});
  const totals=()=>[...html.matchAll(/class="refit-material-row[^]*?<b>([\d,]+)<\/b>/g)]
    .map(match=>Number(match[1].replaceAll(',',''))).reduce((sum,count)=>sum+count,0);
  assert.equal(totals(),materials.reduce((sum,cost)=>sum+cost.count,0));
  const writes=services.calls.saves;
  content.scrollTop=215;
  browser.click('refit-promote',{moduleId:first.id});
  assert.equal(first.refit.promoted,true);
  assert.deepEqual(first.affixes,{power:.5,rate:.25});
  assert.match(html,/蓝色 · 武装[^]*已升品[^]*威力 \+17\.5%[^]*射速 \+6\.25%/);
  assert.doesNotMatch(html,/总强度|重铸范围|装备已经逼近该品质的强化上限/);
  assert.match(html,/每件装备只能升品一次/);
  assert.equal(services.calls.saves,writes+1);
  assert.equal(totals(),0);
  assert.equal(content.scrollTop,215);
  browser.click('refit-select',{moduleId:second.id});
  assert.equal(content.scrollTop,0);
  app.destroy();
});

test('overlimit confirmation binds to the reviewed affix, rechecks funds and permanently locks the item',()=>{
  const browser=browserFixture(),services=serviceFixture(),state=createGame(42),{click}=browser;
  const item=createOwnedItem(state,'cannon',null,null,0,{affixes:{power:1,rate:1}});
  state.items.push(item);
  const {costs}=getRefitInfo(state,item.id).overlimits[0];
  for(const {type,count} of costs){
    if(type==='credits')state.credits=count;
    else state.items.push(createOwnedItem(state,type,null,null,0,{quantity:count}));
  }
  assert.ok(autoArrangeCargo(state).ok);
  const app=createGameApplication({...browser,...services,state,hasSave:true});
  const html=()=>browser.roots.app.innerHTML,modal=()=>browser.roots['modal-root'].innerHTML;
  app.mount();click('continue-game');click('nav',{page:'refit'});
  const target={moduleId:item.id,key:'power'};
  click('refit-select',target);
  assert.equal(html().match(/data-action="refit-overlimit"/g).length,2);
  const writes=services.calls.saves,before=structuredClone(state);
  click('refit-overlimit-confirm',target);
  click('refit-overlimit',target);
  assert.match(modal(),/refit-overlimit-modal[^]*超限后 · <span class="refit-effect-gain">威力 \+42%/);
  assert.match(modal(),/奇点晶核/);
  assert.doesNotMatch(modal(),/稳态晶核/);
  assert.doesNotMatch(modal(),/总强度|词条强度|1\.00 →|2\.00 →/);
  assert.match(modal(),/装备品质不变[^]*不可撤销[^]*refit-overlimit-confirm/);
  click('refit-overlimit-confirm',{...target,key:'rate'});
  click('close-modal');
  click('refit-overlimit-confirm',target);
  assert.deepEqual(state,before);
  click('refit-overlimit',target);
  state.credits--;
  click('refit-overlimit-confirm',target);
  state.credits++;
  assert.equal(modal(),'');
  assert.deepEqual(state,before);
  assert.equal(services.calls.saves,writes);
  click('refit-overlimit',target);
  click('refit-overlimit-confirm',target);
  assert.equal(modal(),'');
  assert.deepEqual(item.affixes,{power:1.2,rate:1});
  assert.equal(item.refit.overlimit,'power');
  assert.equal(state.credits,0);
  assert.match(html(),/威力 \+42%<\/strong><span>超限<\/span>[^]*无法再次改造/);
  assert.doesNotMatch(html(),/总强度|重铸范围|装备已经逼近该品质的强化上限/);
  assert.doesNotMatch(html(),/data-action="refit-(reroll|promote|overlimit)"/);
  click('refit-overlimit-confirm',target);
  assert.equal(services.calls.saves,writes+1);
  app.destroy();
});

test('independent launchers open one full-screen tool and shortcuts keep the original facility',()=>{
  const browser=browserFixture(),services=serviceFixture(),state=createGame(42);
  const app=createGameApplication({...browser,...services,state,hasSave:true,eventCatalog:[]});
  const html=()=>browser.roots.app.innerHTML;
  app.mount();browser.click('continue-game');
  assert.match(html(),/星港全图/);
  assert.match(html(),/data-action="depart-port"[^]*出港/);
  assert.match(html(),/class="world-backdrop" data-scene="overview"/);
  assert.doesNotMatch(html(),/class="statusbar"/);
  const menu=html().match(/<nav[\s\S]*?<\/nav>/)[0];
  assert.deepEqual([...menu.matchAll(/data-page="(\w+)"/g)].map(m=>m[1]),['map','hangar','fleet','refit']);
  assert.equal((menu.match(/aria-haspopup="dialog"/g)||[]).length,4);
  assert.doesNotMatch(menu,/aria-current|game-nav|星港/);
  assert.ok(html().includes('aria-label="辅助功能"'));
  assert.ok(html().includes('aria-label="图鉴"'));
  browser.click('visit-facility',{facility:'yard'});
  assert.ok(html().includes('编队与购舰'));
  assert.ok(html().includes('舰体升级'));
  browser.click('nav',{page:'fleet'});
  assert.match(html(),/page-fleet/);
  assert.match(html(),/data-scene="yard"[^]*yard\.webp[^]*class="content tool-window"/);
  assert.match(html(),/返回船坞/);
  assert.doesNotMatch(html(),/aria-label="舰船管理"/);
  assert.ok(!html().includes('npc-talk'));
  assert.match(html(),/role="dialog" aria-label="编队"/);
  assert.doesNotMatch(html(),/tool-launchers/);
  browser.click('nav',{page:'hangar'});
  assert.match(html(),/page-fleet/);
  browser.click('fleet-upgrades',{shipId:state.ship.id});
  for(const page of ['upgrade','hangar']){
    browser.click('nav',{page});
    assert.ok(html().includes('page-'+page));
    assert.ok(html().includes('aria-label="舰船管理"'));
    assert.ok(html().includes('data-page="'+page+'" aria-pressed="true"'));
    assert.match(html(),/role="dialog" aria-label="舰船"/);
    assert.doesNotMatch(html(),/data-page="refit"/);
    assert.ok(html().includes('返回船坞'));
    assert.doesNotMatch(html(),/返回星图/);
  }
  browser.click('nav',{page:'refit'});
  assert.match(html(),/page-hangar/);
  browser.click('service-return');
  assert.match(html(),/scene-yard/);
  browser.click('nav',{page:'refit'});
  assert.match(html(),/role="dialog" aria-label="装备改造"/);
  assert.doesNotMatch(html(),/ship-tools|tool-launchers/);
  browser.click('refit-hangar');
  assert.match(html(),/page-hangar[^]*返回船坞/);
  browser.click('service-return');
  assert.match(html(),/scene-yard/);
  browser.click('nav',{page:'commercial'});
  browser.click('visit-facility',{facility:'market'});
  const people=getCommercialNpcs(state);
  for(const npc of people) assert.equal(html().includes(`data-npc="${npc.id}"`),npc.kind==='traveler');
  browser.click('npc-talk',{npc:people.find(n=>n.kind==='standard').id});
  assert.equal(browser.roots['modal-root'].innerHTML,'','the shopkeeper cannot be contacted in the market');
  browser.click('nav',{page:'map'});
  assert.match(html(),/page-map[^]*chart-readonly[^]*返回自由集市/);
  assert.match(html(),/data-scene="market"[^]*market\.webp[^]*class="content tool-window"/);
  browser.click('service-return');
  assert.match(html(),/scene-market/);
  browser.click('nav',{page:'hangar'});
  assert.match(html(),/返回自由集市/);
  browser.click('service-return');
  assert.match(html(),/scene-market/);
  app.destroy();
});

test('a marked destination opens in preview and becomes navigable only after leaving the hub',()=>{
  const browser=browserFixture(),state=createGame(42),{click}=browser;
  const app=createGameApplication({...browser,...serviceFixture(),state,hasSave:true,eventCatalog:[]});
  const html=()=>browser.roots.app.innerHTML;
  const destination=state.map.nodes.find(n=>n.type==='station'&&n.id!==state.map.currentId);
  const {day,map:{currentId}}=state,steps=worldSteps(state);
  app.mount();click('continue-game');
  assert.match(html(),/已入港/);
  click('visit-facility',{facility:'shop'});
  click('depart-port');
  assert.match(html(),/scene-shop/);
  click('nav',{page:'hangar'});
  click('locate-market',{nodeId:destination.id});
  click('nav',{page:'map'});
  assert.match(html(),/page-hangar[^]*返回商店街/);
  click('service-return');
  click('nav',{page:'map'});
  assert.match(html(),/page-map[^]*chart-readonly[^]*返回商店街/);
  assert.match(html(),/data-scene="shop"[^]*market\.webp[^]*class="content tool-window"/);
  assert.ok(html().includes('aria-label="'+destination.name+'操作"'));
  assert.doesNotMatch(html(),/data-action="travel"/);
  click('travel');
  assert.equal(state.docked,true);
  click('service-return');
  assert.match(html(),/scene-shop/);
  click('nav',{page:'commercial'});
  click('depart-port');
  assert.match(html(),/航行中/);
  assert.match(html(),/data-scene="flight"[^]*class="starmap-backdrop"/);
  assert.doesNotMatch(html(),/facility-art|tool-window/);
  assert.doesNotMatch(html(),/chart-readonly|data-action="service-return"/);
  assert.match(html(),/chart-menu node-menu[^]*data-action="travel"/);
  assert.ok(html().includes('aria-label="'+destination.name+'操作"'));
  assert.equal(state.docked,false);
  assert.equal(state.map.currentId,currentId);
  assert.equal(state.day,day);
  assert.equal(worldSteps(state),steps);
  click('nav',{page:'upgrade'});
  assert.match(html(),/需进入星港/);
  click('service-return');
  assert.ok(html().includes('aria-label="'+destination.name+'操作"'));
  click('main-menu');click('continue-game');
  assert.match(html(),/进入星港/);
  click('nav',{page:'commercial'});
  assert.equal(state.docked,true);
  click('nav',{page:'fleet'});
  assert.match(html(),/返回星港/);
  click('main-menu');click('continue-game');
  assert.match(html(),/星港全图/);
  assert.doesNotMatch(html(),/返回星图|data-action="service-return"/);
  app.destroy();
});

test('a docked chart allows both map levels, intel and route details without changing the voyage',()=>{
  const browser=browserFixture(),services=serviceFixture(),state=createGame(12),{click}=browser;
  const app=createGameApplication({...browser,...services,state,hasSave:true,eventCatalog:[]});
  const html=()=>browser.roots.app.innerHTML;
  app.mount();click('continue-game');
  const before=structuredClone(state),saves=services.calls.saves;
  const noMovement=markup=>assert.doesNotMatch(markup,/data-action="(?:travel|sector|depart-port|investigate|visit-facility|npc-talk|deliver-contract|survey-site)"/);
  click('nav',{page:'map'});
  assert.match(html(),/role="dialog" aria-label="只读星图"[^]*chart-readonly[^]*返回星港/);
  click('map-center');
  assert.match(html(),/当前位置/);
  noMovement(html());
  click('map-view',{view:'sectors'});
  assert.match(html(),/只读[^]*返回星港[^]*sector-overview-layout[^]*data-sector-select="2"/);
  noMovement(html());
  click('sector');
  const gate=state.map.nodes.find(n=>n.type==='gate');
  click('locate-gate',{nodeId:gate.id});
  assert.match(html(),/深入内圈/);
  assert.match(html(),/chart-route[^]*航线详情[^]*route-itinerary/);
  assert.doesNotMatch(html(),/data-action="route-detail"/);
  noMovement(html());
  click('route-detail');
  assert.equal(browser.roots['modal-root'].innerHTML,'');
  click('map-info');
  const preview=browser.roots['modal-root'].innerHTML;
  assert.match(preview,/chart-dialog-actions/);
  assert.ok(preview.includes(gate.name));
  noMovement(preview);
  click('travel');
  assert.equal(browser.roots['modal-root'].innerHTML,preview);
  click('close-modal');
  for(const action of ['travel','sector','depart-port'])click(action);
  click('nav',{page:'map'});
  assert.match(html(),/返回星港[^]*深入内圈/);
  click('service-return');
  assert.match(html(),/星港全图/);
  assert.equal(services.calls.saves,saves);
  assert.deepEqual(state,before);
  click('depart-port');
  click('service-return');
  assert.match(html(),/page-map[^]*进入星港/);
  assert.doesNotMatch(html(),/service-return|chart-readonly|深入内圈/);
  app.destroy();
});

test('the flight map and the viewer have independent selections and navigation permissions',()=>{
  const browser=browserFixture(),state=createGame(42),{click}=browser,services=serviceFixture();
  const app=createGameApplication({...browser,...services,state,hasSave:true,eventCatalog:[]});
  const html=()=>browser.roots.app.innerHTML;
  app.mount();click('continue-game');click('depart-port');
  const gate=state.map.nodes.find(n=>n.type==='gate');
  click('locate-gate',{nodeId:gate.id});
  assert.match(html(),/chart-flight[^]*data-action="travel"/);
  const before=structuredClone(state),saves=services.calls.saves;
  click('nav',{page:'map'});
  assert.match(html(),/chart-readonly[^]*返回航行地图[^]*chart-route/);
  assert.doesNotMatch(html(),/tool-launchers|data-action="(?:route-detail|travel|sector|npc-talk|visit-facility|depart-port)"/);
  for(const action of ['travel','route-detail','sector','depart-port'])click(action);
  click('nav',{page:'commercial'});click('nav',{page:'fleet'});
  assert.equal(browser.roots['modal-root'].innerHTML,'');
  assert.match(html(),/chart-readonly/);
  click('map-info');
  assert.doesNotMatch(browser.roots['modal-root'].innerHTML,/data-action="travel"/);
  click('close-modal');
  click('map-view',{view:'sectors'});
  click('nav',{page:'catalog'});click('catalog-tab',{tab:'enemies'});
  assert.match(html(),/返回只读星图/);
  click('catalog-return');
  assert.match(html(),/返回航行地图[^]*sector-overview-layout/);
  click('service-return');
  assert.ok(html().includes('aria-label="'+gate.name+'操作"'));
  assert.match(html(),/tool-launchers[^]*chart-flight[^]*data-action="travel"/);
  assert.doesNotMatch(html(),/chart-readonly|service-return|sector-overview-layout/);
  assert.deepEqual(state,before);
  assert.equal(services.calls.saves,saves);
  app.destroy();
});

test('opening a viewer during a hop pauses travel, retaining the plan without moving the ship',async()=>{
  const browser=browserFixture(),state=createGame(42),{click}=browser;
  const app=createGameApplication({...browser,...serviceFixture(),state,hasSave:true,eventCatalog:[]});
  const html=()=>browser.roots.app.innerHTML;
  app.mount();click('continue-game');click('depart-port');
  const before=structuredClone(state),gate=state.map.nodes.find(n=>n.type==='gate');
  click('locate-gate',{nodeId:gate.id});
  click('travel');
  assert.match(html(),/data-action="cancel-travel"/);
  click('nav',{page:'map'});
  await Promise.resolve();
  assert.match(html(),/chart-readonly[^]*chart-route/);
  click('service-return');
  assert.ok(html().includes('aria-label="'+gate.name+'操作"'));
  assert.match(html(),/chart-flight[^]*data-action="travel"/);
  assert.doesNotMatch(html(),/data-action="cancel-travel"/);
  assert.deepEqual(state,before);
  app.destroy();
});

test('arena opponent and scroll survive a round trip through fleet, ship shortcuts and the catalog',()=>{
  const browser=browserFixture(),state=createGame(42),{click}=browser;
  const app=createGameApplication({...browser,...serviceFixture(),state,hasSave:true,eventCatalog:[]});
  const list={scrollTop:0,scrollLeft:0};
  let html='';
  browser.document.querySelectorAll=selector=>selector==='.contact-list'&&html.includes('contact-list')?[list]:[];
  Object.defineProperty(browser.roots.app,'innerHTML',{get:()=>html,set(value){html=value;list.scrollTop=0;list.scrollLeft=0;}});
  app.mount();click('continue-game');
  click('visit-facility',{facility:'arena'});click('arena-select',{opponent:'prism'});
  list.scrollTop=132;list.scrollLeft=320;
  click('nav',{page:'fleet'});click('fleet-outfit',{shipId:state.ship.id});
  const moduleId=state.items.find(item=>item.x===null).id;
  click('refit-open',{moduleId});
  click('nav',{page:'map'});
  assert.match(html,/page-refit/);
  click('nav',{page:'catalog'});
  const escape=()=>browser.document.emit('keydown',{key:'Escape',target:{matches:()=>false}});
  escape();

  assert.match(html,/page-refit[^]*返回竞技场/);
  escape();
  assert.match(html,/data-action="arena-start" data-opponent="prism"/);
  assert.equal(list.scrollTop,132);
  assert.equal(list.scrollLeft,320);
  assert.equal(browser.roots['modal-root'].innerHTML,'');
  app.destroy();
});

test('reopening the arena and rotating the screen reveal the selected challenger within the list',()=>{
  const browser=browserFixture(),state=createGame(42),{click}=browser;
  const find=browser.document.querySelector;
  let horizontal=false;
  const list={
    scrollTop:0,scrollLeft:0,
    getBoundingClientRect:()=>({top:100,bottom:300,left:10,right:350}),
    querySelector:selector=>selector==='button[aria-pressed="true"]'?{
      getBoundingClientRect:()=>horizontal
        ?{top:100,bottom:160,left:500,right:666}
        :{top:420,bottom:480,left:10,right:210},
    }:null,
  };
  browser.document.querySelector=selector=>selector==='.arena-lobby .contact-list'&&
    browser.roots.app.innerHTML.includes('data-opponent="sovereign" aria-pressed="true"')?list:find(selector);
  const app=createGameApplication({...browser,...serviceFixture(),state,hasSave:true,eventCatalog:[]});
  app.mount();click('continue-game');click('visit-facility',{facility:'arena'});
  click('arena-select',{opponent:'sovereign'});click('nav',{page:'commercial'});
  list.scrollTop=0;
  click('visit-facility',{facility:'arena'});
  assert.equal(list.scrollTop,180);
  horizontal=true;browser.window.emit('resize',{});
  assert.equal(list.scrollLeft,316);
  app.destroy();
});

test('return to the same trade keeps bids and inspection, dropping only unavailable cargo',()=>{
  const browser=browserFixture(),state=createGame(42),{click}=browser;
  const app=createGameApplication({...browser,...serviceFixture(),state,hasSave:true,eventCatalog:[]});
  const html=()=>browser.roots.app.innerHTML;
  const npc=getCommercialNpcs(state)[0],offer=getShop(state,npc.id)[0];
  const loose=state.items.filter(item=>item.x===null);
  const cargo=loose.find(item=>suggestedPlacement(state,item.id,item.rotation));
  const other=loose.find(item=>item!==cargo);
  app.mount();click('continue-game');
  click('visit-facility',{facility:'shop'});click('npc-trade',{npc:npc.id});
  stageTrade(browser,offer.id,'buy');stageTrade(browser,cargo.id,'sell');stageTrade(browser,other.id,'sell');
  const inspected=state.items.find(item=>item.x!==null);
  click('trade-inspect',{moduleId:inspected.id});
  click('nav',{page:'map'});click('nav',{page:'fleet'});
  assert.match(html(),/只读[^]*返回交易/);
  click('service-return');
  assert.ok(html().includes(`data-module-id="${inspected.id}" aria-pressed="true"`));
  assert.match(html(),/购入 1[^]*出售 2/);
  click('nav',{page:'catalog'});click('catalog-return');click('nav',{page:'hangar'});
  assert.match(html(),/返回交易/);
  click('discard',{moduleId:cargo.id});click('discard-confirm');
  assert.equal(browser.roots['modal-root'].innerHTML,'');
  assert.ok(state.items.includes(cargo),'obsolete discard actions must do nothing');
  const {x,y,rotation}=suggestedPlacement(state,cargo.id,cargo.rotation);
  assert.ok(placeItem(state,cargo.id,x,y,rotation).ok);
  click('service-return');
  assert.ok(html().includes('与'+npc.name+'交易'));
  assert.ok(html().includes(`data-action="unload-equipped" data-ship-id="${state.ship.id}" data-module-id="${inspected.id}"`));
  assert.match(html(),/购入 1[^]*出售 1/);
  assert.ok(html().includes('data-trade-id="'+other.id+'"'));
  click('leave-trade');
  assert.match(html(),/scene-shop/);
  app.destroy();
});

test('officer calls leave previews and the current voyage in place, including an underlying dialog',()=>{
  const browser=browserFixture(),services=serviceFixture(),state=createGame(42,undefined,{hullType:'spinal'});
  const app=createGameApplication({...browser,...services,state,hasSave:true});
  const {roots,click}=browser,story=roots['story-root'];
  app.mount();click('new-invasion');
  const setup=roots['title-root'].innerHTML;
  click('officer',{officer:'energy'});
  assert.ok(story.open);
  assert.match(story.innerHTML,/data-speaker="energy"/);
  assert.equal(roots['modal-root'].innerHTML,'');
  click('story-next');click('story-choice',{choice:'0'});
  assert.match(story.innerHTML,/assets\/ships\/energy.webp/);
  click('story-skip');
  assert.equal(roots['title-root'].innerHTML,setup);
  click('continue-game');click('nav',{page:'map'});
  const before=roots.app.innerHTML,saves=services.calls.saves;
  click('officer');
  assert.match(story.innerHTML,/data-speaker="spinal"/);
  assert.match(story.innerHTML,/旗舰通讯/);
  click('nav',{page:'fleet'});
  assert.equal(roots.app.innerHTML,before,'no background click through');
  click('story-skip');
  assert.equal(services.calls.saves,saves);
  click('settings');
  const settings=roots['modal-root'].innerHTML;
  assert.ok(settings);
  app.playStory({lines:[{text:'中断测试。'}]});
  assert.ok(story.open);
  browser.document.emit('keydown',{key:'Escape'});
  assert.equal(story.open,false);
  assert.equal(roots['modal-root'].innerHTML,settings);
  assert.ok(roots.app.inert);
  click('close-modal');
  assert.equal(roots.app.inert,false);
  app.destroy();
});

test('registration keeps the chosen flagship and fleet browsing never replaces it',()=>{
  const browser=browserFixture(),services=serviceFixture(),state=createGame(42);
  const app=createGameApplication({...browser,...services,state,hasSave:true});
  const modal=()=>browser.roots['modal-root'].innerHTML,html=()=>browser.roots.app.innerHTML;
  app.mount();browser.click('new-invasion');
  browser.click('new-ship-hull',{hullType:'assault'});
  assert.doesNotMatch(browser.roots['title-root'].innerHTML,/构型|new-ship-configuration/);
  browser.click('start-new-game');
  assert.match(modal(),/officers\/thumbs\/assault\.webp/);
  assert.match(modal(),/确认航程[^]*副官教程/);
  assert.match(modal(),/突击舰 · 青绿涂装/);
  assert.doesNotMatch(modal(),/构型/);
  browser.click('confirm-new-game');
  assert.equal(modal(),'');
  assert.match(browser.roots['story-root'].innerHTML,/data-speaker="assault"/);
  assert.match(browser.roots['story-root'].innerHTML,/航路接管警报/);
  browser.click('story-skip');
  assert.equal(browser.roots['story-root'].innerHTML,'');
  assert.match(html(),/星港全图/);
  browser.click('nav',{page:'upgrade'});
  assert.match(html(),/data-hull-model="assault"/);
  assert.doesNotMatch(html(),/构型|ship-configuration/);
  assert.match(html(),/舰队货仓 <b>8 × 8/);
  assert.doesNotMatch(html(),/data-action="fleet"|data-ship-picker/);
  browser.click('service-return');browser.click('nav',{page:'fleet'});
  assert.equal(modal(),'');
  assert.match(html(),/data-member="0" data-ship-id="ship-1"/);
  assert.match(html(),/data-hull-model="assault"/);
  const saves=services.calls.saves;
  browser.click('fleet-offer',{hullType:'guardian'});
  assert.match(html(),/绝对防御/);
  assert.match(html(),/data-action="fleet-buy"[^>]*disabled/);
  browser.click('fleet');
  assert.match(html(),/data-hull-model="assault"/);
  assert.equal(services.calls.saves,saves);
  browser.click('fleet-outfit',{shipId:'ship-1'});
  assert.equal(modal(),'');
  assert.match(html(),/突击舰 · 过载冲撞/);
  app.destroy();
});

test('fleet actions buy and manage a specific ship, stay on the formation page and persist every command once',()=>{
  const browser=browserFixture(),services=serviceFixture(),state=createGame(43);
  state.credits=34000;state.scrap=500;state.fleet.parts.phase=12;
  const app=createGameApplication({...browser,...services,state,hasSave:true});
  const modal=()=>browser.roots['modal-root'].innerHTML,html=()=>browser.roots.app.innerHTML;
  app.mount();browser.click('continue-game');browser.click('nav',{page:'upgrade'});
  const saves=services.calls.saves, former=state.ship.id;
  browser.click('fleet-buy',{hullType:'phase'});
  assert.equal(state.fleet.ships.length,0,'commands require the formation page');
  browser.click('service-return');browser.click('nav',{page:'fleet'});browser.click('fleet-offer',{hullType:'phase'});
  browser.click('fleet-buy',{hullType:'phase'});
  const entry=state.fleet.ships[0],shipId=entry.ship.id;
  assert.equal(modal(),'');
  assert.ok(html().includes('data-action="fleet-escort" data-ship-id="'+shipId+'"'));
  browser.click('fleet-escort',{shipId});
  assert.deepEqual(state.fleet.wingIds,[shipId]);
  assert.match(html(),/撤下僚舰/);
  entry.hull=1;
  browser.click('fleet',{shipId});
  assert.match(html(),/data-action="fleet-repair"/);
  browser.click('fleet-repair',{shipId});
  assert.equal(entry.hull,120);
  browser.click('fleet-pilot',{shipId});
  assert.equal(state.ship.id,shipId);
  assert.ok(html().includes('data-member="0" data-ship-id="'+shipId+'"'));
  assert.match(html(),/data-hull-model="phase"/);
  assert.deepEqual(state.fleet.wingIds,[former]);
  browser.click('fleet',{shipId:former});browser.click('fleet-escort',{shipId:former});
  assert.deepEqual(state.fleet.wingIds,[]);
  assert.equal(services.calls.saves,saves+5);
  browser.click('fleet',{shipId});browser.click('fleet-upgrades',{shipId});
  assert.equal(modal(),'');
  assert.match(browser.roots.app.innerHTML,/data-hull-model="phase"/);
  browser.click('upgrade',{key:'grid'});
  assert.match(modal(),/主格仓扩容/);
  assert.match(modal(),/data-action="buy-upgrade"[^>]+disabled/);
  browser.click('select-expansion',{index:'2'});
  browser.click('buy-upgrade',{key:'grid',shipId,index:'2',level:'0'});
  assert.deepEqual(state.ship.expandedCells,[2]);
  assert.match(modal(),/29 格/);
  assert.equal(state.fleet.ships[0].ship.upgrades.grid,0);
  app.destroy();
});

test('main bay toggles a set of cells, reprices cancellations and commits only the current selection once',()=>{
  const browser=browserFixture(),services=serviceFixture(),state=createGame(42);
  const app=createGameApplication({...browser,...services,state,hasSave:true});
  const modal=()=>browser.roots['modal-root'].innerHTML;
  const toggle=index=>browser.click('select-expansion',{index:String(index)});
  const confirm=index=>browser.click('buy-upgrade',{key:'grid',shipId:state.ship.id,index,level:'0'});
  app.mount();browser.click('continue-game');browser.click('nav',{page:'hangar'});
  const saves=services.calls.saves,credits=state.credits;
  browser.click('upgrade',{key:'grid'});
  toggle(32);toggle(32);
  assert.match(modal(),/已选 0 格/);
  assert.match(modal(),/data-action="buy-upgrade"[^>]*disabled/);
  toggle(32);toggle(33);toggle(59);
  assert.match(modal(),/已选 3 格 · 单价 60 → 80/);
  assert.match(modal(),/本次费用 [^]*?210<\/b>/);
  toggle(33);
  assert.equal(modal().match(/aria-pressed="true"/g).length,2);
  assert.match(modal(),/已选 2 格 · 单价 60 → 70/);
  assert.match(modal(),/本次费用 [^]*?130<\/b>/);
  assert.match(modal(),/data-action="buy-upgrade"[^>]*data-index="32,59"/);
  confirm('32,33,59');confirm('32,33');
  assert.equal(state.credits,credits);
  assert.equal(services.calls.saves,saves);
  confirm('32,59');confirm('32,59');
  assert.deepEqual(state.ship.expandedCells,[32,59]);
  assert.equal(state.credits,credits-130);
  assert.equal(services.calls.saves,saves+1);
  assert.match(modal(),/已选 0 格 · 下一格 80/);
  app.destroy();
});

test('a cargo row is charged once per confirmed quote, only while the dockside dialog is open',()=>{
  const browser=browserFixture(),services=serviceFixture(),state=createGame(42);
  const app=createGameApplication({...browser,...services,state,hasSave:true});
  const modal=()=>browser.roots['modal-root'].innerHTML;
  app.mount();browser.click('continue-game');browser.click('nav',{page:'hangar'});
  const saves=services.calls.saves,credits=state.credits;
  const quote={key:'cargo',shipId:state.ship.id,index:'8',level:'0'};
  browser.click('upgrade',{key:'cargo'});
  assert.match(modal(),/舰队货仓扩容/);
  browser.click('buy-upgrade',quote);
  assert.match(modal(),/增加第 10 排/);
  assert.match(browser.roots.app.innerHTML,/id="cargo-grid"[^>]*data-rows="9"/);
  browser.click('buy-upgrade',quote);
  browser.click('close-modal');
  browser.click('buy-upgrade',{...quote,index:'9',level:'1'});
  assert.equal(state.cargo.height,9);
  assert.equal(state.credits,credits-400);
  assert.equal(services.calls.saves,saves+1);
  app.destroy();
});

// The first item fits over the second in one case, and cannot fit in the other.
for(const [firstType,secondType] of [['ai_basic','reactor'],['beam','battery']]){
  test(`storing a module (${firstType}) allows inspecting and storing ${secondType} without swapping`,()=>{
    const browser=browserFixture(),services=serviceFixture(),state=createGame(42);
    const app=createGameApplication({...browser,...services,state,hasSave:true});
    const first=state.items.find(item=>item.type===firstType),second=state.items.find(item=>item.type===secondType);
    const grid={id:'ship-grid',dataset:{grid:'ship'}};
    const inspect=module=>{
      const target={dataset:{item:module.id},closest:q=>q==='[data-item]'?target:q==='#ship-grid'?grid:null};
      browser.document.emit('click',{target});
    };
    app.mount();
    try{
      browser.click('continue-game');browser.click('nav',{page:'hangar'});
      inspect(first);
      browser.click('store',{moduleId:first.id});
      assert.equal(first.x,null);
      assert.ok(browser.roots.app.innerHTML.includes('data-action="refit-open" data-module-id="'+first.id+'"'));
      const saves=services.calls.saves,before=structuredClone(state.items);
      inspect(second);
      assert.equal(services.calls.saves,saves,'inspection must not save a replacement');
      assert.deepEqual(state.items,before);
      assert.ok(browser.roots.app.innerHTML.includes('data-action="store" data-module-id="'+second.id+'"'));
      browser.click('store',{moduleId:second.id});
      assert.equal(services.calls.saves,saves+1);
      assert.deepEqual([first.x,first.y,second.x,second.y],[null,null,null,null]);
    }finally{app.destroy();}
  });
}

test('the ship selector targets the correct bay, bindings, repairs and upgrade without changing the formation',()=>{
  const browser=browserFixture(),services=serviceFixture(),state=createGame(44);
  state.credits=45000;state.scrap=500;state.fleet.parts.guardian=12;state.fleet.parts.phase=12;
  const flagship=state.ship, shipId=buyShip(state,'guardian').shipId, standby=buyShip(state,'phase').shipId;
  toggleEscort(state,shipId);
  const [wing,reserve]=state.fleet.ships;
  wing.hull=58;
  const app=createGameApplication({...browser,...services,state,hasSave:true});
  const html=()=>browser.roots.app.innerHTML,modal=()=>browser.roots['modal-root'].innerHTML;
  app.mount();browser.click('continue-game');browser.click('nav',{page:'hangar'});
  const saves=services.calls.saves;
  assert.ok(html().includes('aria-label="下一艘"')&&html().includes('aria-label="上一艘"'));
  assert.ok(html().includes('value="'+standby+'"'));
  browser.document.emit('change',{target:{dataset:{},matches:q=>q==='select[data-ship-picker]',value:shipId}});
  assert.ok(html().includes('value="'+shipId+'" selected'));
  assert.match(html(),/data-hull-model="guardian"/);
  const beam=wing.items.find(i=>i.type==='beam');
  const inBay=id=>html().includes('data-item="'+id+'"');
  assert.ok(inBay(beam.id)&&!inBay(state.items.find(i=>i.type==='beam').id));
  const item={dataset:{item:beam.id},closest:q=>q==='[data-item]'?item:null};
  browser.document.emit('click',{target:item});
  assert.equal(services.calls.saves,saves);
  assert.match(html(),/data-action="store"/);
  browser.click('module-mode',{moduleId:beam.id,mode:'off'});
  assert.equal(beam.mode,'off');
  browser.click('bind-weapon',{moduleId:beam.id,slot:'q'});
  assert.equal(wing.weaponBindings.q,beam.id);
  assert.equal(state.weaponBindings.q,null);
  browser.click('store',{moduleId:beam.id});
  assert.equal(modal(),'','moving a module between holds is not an income event');
  assert.ok(!wing.items.includes(beam)&&state.items.includes(beam)&&beam.x===null);
  browser.click('select-ship',{shipId:standby});
  assert.match(html(),/data-hull-model="phase"/);
  assert.ok(html().includes('data-action="refit-open" data-module-id="'+beam.id+'"'),'the shared item stays selected');
  browser.click('select-ship',{shipId});
  browser.click('nav',{page:'upgrade'});
  assert.ok(html().includes('value="'+shipId+'" selected'));
  browser.click('nav',{page:'hangar'});
  assert.ok(html().includes('data-action="refit-open" data-module-id="'+beam.id+'"'),'changing tabs keeps the selected cargo module');
  browser.click('nav',{page:'upgrade'});
  browser.click('repair');
  assert.equal(wing.hull,120);
  browser.click('upgrade',{key:'grid'});
  assert.ok(modal().includes(wing.ship.name)&&modal().includes('data-ship-id="'+shipId+'"'));
  browser.click('select-expansion',{index:'9'});
  browser.click('buy-upgrade',{key:'grid',shipId:flagship.id,index:'9',level:'0'});
  assert.match(modal(),/确认开格/);
  browser.click('buy-upgrade',{key:'grid',shipId,index:'9',level:'0'});
  browser.click('close-modal');
  assert.deepEqual(wing.ship.expandedCells,[9]);
  assert.equal(flagship.upgrades.grid,0);
  assert.equal(reserve.ship.upgrades.grid,0);
  assert.equal(services.calls.saves,saves+5);
  browser.click('service-return');browser.click('nav',{page:'fleet'});
  browser.click('fleet',{shipId:standby});
  assert.ok(html().includes('data-action="fleet-outfit" data-ship-id="'+standby+'"'));
  browser.click('fleet-outfit',{shipId:standby});
  assert.match(html(),/data-hull-model="phase"/);
  assert.equal(state.ship,flagship);
  assert.deepEqual(state.fleet.wingIds,[shipId]);
  browser.click('service-return');browser.click('nav',{page:'hangar'});
  assert.ok(html().includes('value="'+flagship.id+'" selected'));
  app.destroy();
});

test('AI training spends shared logs on the quoted ship and plays that officer once per confirmed level',()=>{
  const browser=browserFixture(),services=serviceFixture(),state=createGame(44);
  state.credits=45000;state.scrap=500;state.fleet.parts.phase=12;
  const shipId=buyShip(state,'phase').shipId,ship=state.fleet.ships[0].ship;
  const flagship=state.ship,story=browser.roots['story-root'];
  state.credits=0;state.fleet.parts.phase=0;
  services.files.readTutorials=()=>false;
  const app=createGameApplication({...browser,...services,state,hasSave:true});
  const html=()=>browser.roots.app.innerHTML,modal=()=>browser.roots['modal-root'].innerHTML;
  const quote=()=>browser.click('upgrade',{key:'ability'});
  const confirm=(level,id=shipId)=>browser.click('buy-upgrade',{key:'ability',shipId:id,level:String(level)});
  app.mount();browser.click('continue-game');browser.click('nav',{page:'upgrade'});
  browser.click('select-ship',{shipId});
  const saves=services.calls.saves;
  assert.match(html(),/舰载 AI 训练 · 弥生[^]*相位投影[^]*Lv\.0 → Lv\.1[^]*50% → <b>54%/);
  quote();
  assert.ok(modal().includes(ship.name+'号')&&modal().includes('20 份运行日志'));
  assert.doesNotMatch(modal(),/信用点|零件|成功率/);
  confirm(0,flagship.id);confirm(1);
  assert.match(modal(),/确认训练/);
  browser.click('close-modal');
  assert.equal(story.open,false);
  assert.equal(state.scrap,500);
  assert.equal(services.calls.saves,saves);

  for(const [level,balance] of [480,440,360,220,0].entries()){
    quote();
    assert.ok(modal().includes(`data-ship-id="${shipId}" data-level="${level}"`));
    if(level===2)assert.match(modal(),/单次充能从 12 秒缩短至 11 秒/);
    if(level===4)assert.match(modal(),/储备上限从 2 次增至 3 次/);
    if(level)confirm(level-1);
    confirm(level);
    assert.equal(modal(),'');
    assert.equal(story.open,true);
    assert.match(story.innerHTML,/data-speaker="phase"[^]*弥生[^]*谢/);
    if(level===4)assert.match(story.innerHTML,/四个我/);
    browser.click('story-skip');
    assert.equal(ship.upgrades.ability,level+1);
    assert.equal(state.scrap,balance);
    assert.equal(services.calls.saves,saves+level+1);
    assert.equal(state.ship,flagship);
    assert.equal(flagship.upgrades.ability,0);
    assert.deepEqual(state.fleet.wingIds,[]);
  }
  assert.match(html(),/已完成全部训练[^]*data-key="ability" disabled/);
  assert.doesNotMatch(html(),/Lv\.6|undefined|NaN/);
  browser.click('select-ship',{shipId:flagship.id});
  assert.match(html(),/data-key="ability" disabled[^]*日志不足/);
  quote();confirm(0,flagship.id);
  assert.equal(story.open,false);
  assert.equal(services.calls.saves,saves+5);
  app.destroy();
});

test('preflight lists only deployed ships, and the briefing still describes the flagship',()=>{
  const browser=browserFixture(),state=createGame(42);
  state.credits=45000;state.scrap=500;state.fleet.parts.guardian=12;state.fleet.parts.phase=12;
  const wing=buyShip(state,'guardian').shipId,standby=buyShip(state,'phase').shipId;
  toggleEscort(state,wing);
  moveTo(state,'n2');
  const app=createGameApplication({...browser,...serviceFixture(),state,hasSave:true});
  const html=()=>browser.roots.app.innerHTML,modal=()=>browser.roots['modal-root'].innerHTML;
  app.mount();browser.click('continue-game');
  const intro=modal();
  browser.click('encounter-loadout');
  assert.doesNotMatch(html(),/tool-launchers|data-page="fleet"/);
  assert.ok(!html().includes('value="'+standby+'"'));
  browser.click('select-ship',{shipId:wing});
  browser.click('select-ship',{shipId:standby});
  assert.ok(html().includes('value="'+wing+'" selected'));
  browser.click('service-return');
  assert.equal(modal(),intro);
  app.destroy();
});

test('a market trade closes to the original contact list and scroll position without reopening dialogue',()=>{
  const browser=browserFixture(),state=createGame(42),{click}=browser;
  const app=createGameApplication({...browser,...serviceFixture(),state,hasSave:true,eventCatalog:[]});
  const list={scrollTop:0,scrollLeft:0},quotes=[{scrollTop:0,scrollLeft:0},{scrollTop:0,scrollLeft:0}];
  let html='';
  browser.document.querySelectorAll=selector=>{
    if(!html.includes('scene-market'))return [];
    if(selector==='.price-group>div')return quotes;
    return selector==='.contact-list'?[list]:[];
  };
  Object.defineProperty(browser.roots.app,'innerHTML',{get:()=>html,set(value){
    html=value;list.scrollTop=0;
    for(const panel of quotes)panel.scrollTop=0;
  }});
  app.mount();click('continue-game');click('visit-facility',{facility:'market'});
  list.scrollTop=94;
  quotes[1].scrollTop=36;
  const npc=getCommercialNpcs(state).find(n=>n.kind==='traveler').id;
  click('npc-talk',{npc});
  assert.match(browser.roots['modal-root'].innerHTML,/npc-trade/);
  click('npc-trade',{npc});
  assert.match(html,/window-close" data-action="leave-trade" aria-label="关闭，返回自由集市"/);
  assert.match(html,/class="world-backdrop" data-scene="market"/);
  assert.equal(browser.roots['modal-root'].innerHTML,'');
  click('npc-talk',{npc});
  click('leave-trade');
  assert.match(html,/page-trade/);
  click('close-modal');
  browser.document.emit('keydown',{key:'Escape',target:{matches:()=>false}});
  assert.equal(browser.roots['modal-root'].innerHTML,'');
  assert.match(html,/class="facility-layout scene-market"/);
  assert.match(html,/class="btn port-return" data-action="nav" data-page="commercial"[^]*返回星港/);
  assert.equal(list.scrollTop,94);
  assert.deepEqual(quotes.map(panel=>panel.scrollTop),[0,36]);
  app.destroy();
});

test('field radio and single-level gate trades return to their actual point of origin',()=>{
  for(const gate of [false,true]){
    const browser=browserFixture(),services=serviceFixture(),state=createGame(42);
    const node=state.map.nodes.find(n=>{
      if(gate?n.type!=='gate':['station','gate'].includes(n.type))return false;
      state.map.currentId=n.id;
      return getCommercialNpcs(state).length>0;
    });
    assert.ok(node);
    const npc=getCommercialNpcs(state)[0];
    const app=createGameApplication({...browser,...services,state,hasSave:true});
    const html=()=>browser.roots.app.innerHTML;
    app.mount();browser.click('continue-game');
    assert.ok(html().includes('chart-contacts'));
    assert.ok(!html().includes('进入星港'));
    browser.click('visit-facility',{facility:'shop'});
    assert.ok(html().includes('page-map'));
    if(gate){
      browser.click('visit-facility',{facility:'gate'});
      assert.ok(html().includes('gate-terminal'));
      assert.ok(!html().includes('星港全图'));
    }
    browser.click('npc-talk',{npc:npc.id});
    assert.ok(browser.roots['modal-root'].innerHTML.includes('npc-trade'));
    browser.click('npc-trade',{npc:npc.id});
    assert.ok(html().includes(gate?'关闭，返回跃迁站':'关闭，返回航行地图'));
    browser.click('nav',{page:'map'});
    browser.click('map-view',{view:'sectors'});
    assert.match(html(),/sector-overview-layout/);
    browser.click('service-return');
    browser.click('nav',{page:'fleet'});
    assert.match(html(),/返回交易/);
    browser.click('service-return');
    assert.ok(html().includes('与'+npc.name+'交易'));
    browser.click('leave-trade');
    assert.equal(browser.roots['modal-root'].innerHTML,'');
    assert.doesNotMatch(html(),/sector-overview-layout/);
    assert.ok(html().includes(gate?'gate-terminal':'chart-contacts'));
    assert.ok(html().includes(`data-npc="${npc.id}"`));
    if(gate){
      browser.click('sector');
      assert.equal(state.sector,2);
      assert.ok(html().includes('page-map'));
      assert.ok(!html().includes('gate-terminal'));
    }
    app.destroy();
  }
});

test('only a deliberate local search opens choices, receipts or an ambush briefing',()=>{
  for(const [seed,site] of [[40,'n1'],[42,'n3']]){
    const browser=browserFixture(),services=serviceFixture(),state=createGame(seed);
    moveTo(state,site);
    const app=createGameApplication({...browser,...services,state,hasSave:true});
    app.mount();browser.click('continue-game');
    const modal=()=>browser.roots['modal-root'].innerHTML;
    assert.equal(modal(),'');
    assert.ok(browser.roots.app.innerHTML.includes('data-action="investigate"'));
    assert.ok(!browser.roots.app.innerHTML.includes('燃料'));
    browser.click('investigate',{site});
    if(site==='n1'){
      assert.ok(modal().includes('失压货舱'));
      browser.click('close-modal');
      assert.equal(modal(),'');
      browser.click('investigate',{site});
      browser.click('event-choice',{choice:'hold'});
      assert.ok(modal().includes('income-modal'));
      assert.ok(modal().includes('运行日志'));
      browser.click('close-modal');
      assert.ok(browser.roots.app.innerHTML.includes('3 周后可采集'));
      assert.equal(modal(),'');
    }else{
      assert.ok(modal().includes('遭遇伏击'));
      assert.ok(modal().includes('encounter-loadout'));
    }
    app.destroy();
  }
});

test('explicit location entry and NPC chat reuse the event modal without triggering on ordinary renders',()=>{
  const browser=browserFixture(),services=serviceFixture(),state=createGame(42);
  const eventCatalog=[
    {id:'arrival',trigger:'location-enter',facility:'shop',title:'入店抽签',description:'可领取一次。',choices:()=>[{id:'take',label:'收下',credits:15}]},
    {id:'contact',trigger:'npc-dialogue',npcKind:'standard',title:'故人来信',description:'一封代转的信。',choices:()=>[{id:'read',label:'拆信',scrap:3}]},
  ];
  const app=createGameApplication({...browser,...services,state,hasSave:true,eventCatalog});
  const modal=()=>browser.roots['modal-root'].innerHTML;
  const npc=getCommercialNpcs(state)[0].id, {credits,scrap}=state;
  app.mount();browser.click('continue-game');
  browser.click('nav',{page:'commercial'});
  assert.equal(modal(),'');
  browser.click('visit-facility',{facility:'shop'});
  assert.ok(modal().includes('入店抽签')&&modal().includes('event-modal'));
  browser.click('close-modal');
  assert.equal(modal(),'');
  browser.click('event-choice',{choice:'take'});
  assert.equal(state.credits,credits);
  browser.click('nav',{page:'commercial'});
  browser.click('visit-facility',{facility:'shop'});
  browser.click('event-choice',{choice:'take'});
  assert.ok(modal().includes('income-modal'));
  assert.equal(state.credits,credits+15);
  browser.click('close-modal');
  browser.click('npc-talk',{npc});
  assert.ok(modal().includes('npc-chat'));
  browser.click('npc-chat',{npc});
  assert.ok(modal().includes('故人来信')&&modal().includes('event-modal'));
  browser.click('event-choice',{choice:'read'});
  assert.ok(modal().includes('income-modal'));
  assert.equal(state.scrap,scrap+3);
  browser.click('close-modal');
  browser.click('nav',{page:'commercial'});
  browser.click('visit-facility',{facility:'shop'});
  assert.equal(modal(),'');
  browser.click('npc-talk',{npc});
  browser.click('npc-chat',{npc});
  assert.ok(modal().includes('npc-dialogue-modal'));
  app.destroy();
});

test('choosing a fight from an event leads directly into preparation, with no premature loot window',()=>{
  const browser=browserFixture(),services=serviceFixture(),state=createGame(3);
  moveTo(state,'n3');
  const app=createGameApplication({...browser,...services,state,hasSave:true});
  const modal=()=>browser.roots['modal-root'].innerHTML;
  app.mount();browser.click('continue-game');
  browser.click('investigate',{site:'n3'});
  assert.ok(modal().includes('重复的呼救'));
  browser.click('event-choice',{choice:'answer'});
  assert.ok(modal().includes('主动迎战') && modal().includes('encounter-loadout'));
  assert.equal(state.pendingLoot.length,0);
  app.destroy();
});

function mockLootLayout(browser){
  const find=browser.document.querySelector;
  const grid={parentElement:{},dataset:{},addEventListener(){},removeEventListener(){},
    querySelector:()=>({getBoundingClientRect:()=>({left:0,top:0,right:32,bottom:32,width:32,height:32})})};
  const elements={'.loot-layout':{},'.loot-choices':{},'#loot-cargo-grid':grid};
  browser.document.querySelector=selector=>elements[selector]||find(selector);
}

test('single recovery deposits new stacks, merges matching stacks and returns directly to the workshop',()=>{
  for(const initial of [0,4]){
    const browser=browserFixture(),state=createGame(42),{click}=browser,services=serviceFixture();
    const [first,second]=state.items.filter(item=>item.x===null);
    if(initial){
      state.items.push(createOwnedItem(state,'refit_weave',null,null,0,{quantity:initial}));
      assert.ok(autoArrangeCargo(state).ok);
    }
    const app=createGameApplication({...browser,...services,state,hasSave:true});
    const html=()=>browser.roots.app.innerHTML,modal=()=>browser.roots['modal-root'].innerHTML;
    app.mount();click('continue-game');click('nav',{page:'refit'});
    const writes=services.calls.saves,serial=state.nextId;
    for(const item of [first,second]){
      const action={moduleId:item.id};
      click('refit-select',action);click('refit-dismantle',action);
      assert.match(modal(),/回收材料自动放入专用收纳/);
      click('refit-dismantle-confirm',action);
      assert.equal(modal(),'');
      assert.match(html(),/id="refit-cargo-grid"/);
      assert.deepEqual(state.pendingLoot,[]);
      assert.ok(!state.items.includes(item));
      assert.deepEqual(state.storedMaterials.filter(i=>i.type==='refit_weave').map(i=>i.quantity),[initial+2]);
      assert.equal(state.nextId,serial+(initial?0:1));
    }
    assert.equal(services.calls.saves,writes+2);
    assert.match(state.log[0].message,/未回收/);
    app.destroy();
  }
});

test('batch recovery toggles physical cargo, reviews one combined yield, and deposits it only once',()=>{
  const browser=browserFixture(),state=createGame(42),{click}=browser,services=serviceFixture();
  const [first,second]=state.items.filter(item=>item.x===null);
  const installed=state.items.find(item=>item.x!==null);
  const protectedItem=createOwnedItem(state,'cannon',null,null,0,{protected:true});
  const material=createOwnedItem(state,'refit_core',null,null,0,{quantity:3});
  state.items.push(protectedItem,material);
  assert.ok(autoArrangeCargo(state).ok);
  const app=createGameApplication({...browser,...services,state,hasSave:true});
  const html=()=>browser.roots.app.innerHTML,modal=()=>browser.roots['modal-root'].innerHTML;
  const toggle=item=>click('refit-batch-toggle',{moduleId:item.id});
  const selected=()=>html().match(/class="cargo-batch-check"/g)?.length||0;
  app.mount();click('continue-game');click('nav',{page:'refit'});
  click('refit-select',{moduleId:first.id});
  const before=structuredClone(state),writes=services.calls.saves;
  click('refit-batch-start');
  assert.match(html(),/id="refit-cargo-grid"[^>]*cargo-batch-grid/);
  assert.match(html(),/data-action="cargo-arrange"/);
  assert.doesNotMatch(html(),/data-action="(?:refit-reroll|refit-promote|refit-overlimit|refit-dismantle|unload-equipped)"/);
  assert.match(html(),/data-action="refit-batch-review"[^>]*disabled/);
  for(const item of [installed,protectedItem,material])toggle(item);
  assert.equal(selected(),0);
  toggle(first);toggle(second);toggle(first);
  assert.equal(selected(),1);
  click('refit-batch-cancel');
  assert.match(html(),/refit-selected-header/);
  click('refit-batch-start');toggle(first);toggle(second);
  assert.equal(selected(),2);
  const expected=getBatchDismantleInfo(state,[first.id,second.id]).yields;
  click('refit-batch-confirm');
  assert.equal(modal(),'');
  click('refit-batch-review');
  assert.match(modal(),/拆解 2 件装备？[^]*钢质装甲板[^]*高爆导弹发射器[^]*回收材料[^]*复合纤维[^]*×2/);
  assert.match(modal(),/自动放入专用收纳/);
  toggle(second);
  click('close-modal');
  assert.equal(selected(),2);
  assert.deepEqual(state,before);
  assert.equal(services.calls.saves,writes);
  click('cargo-arrange');
  assert.equal(selected(),2);
  click('refit-batch-review');click('refit-batch-confirm');
  assert.equal(modal(),'');
  assert.equal(state.pendingLoot.length,0);
  assert.deepEqual(state.storedMaterials.filter(i=>i.type==='refit_weave').map(({type,quantity:count})=>({type,count})),expected);
  assert.ok(!state.items.some(i=>[first.id,second.id].includes(i.id)));
  assert.match(html(),/复合纤维<\/span><b>2<\/b>/);
  assert.match(html(),/data-action="cargo-arrange"/);
  assert.doesNotMatch(html(),/cargo-batch-grid/);
  const after=structuredClone(state);
  click('refit-batch-confirm');
  assert.equal(services.calls.saves,writes+2);
  assert.deepEqual(state,after);
  app.destroy();
});

test('closing the workshop abandons its batch without consuming cargo',()=>{
  const browser=browserFixture(),state=createGame(42),{click}=browser;
  const app=createGameApplication({...browser,...serviceFixture(),state,hasSave:true});
  app.mount();click('continue-game');click('nav',{page:'refit'});
  const before=structuredClone(state);
  click('refit-batch-start');
  click('refit-batch-toggle',{moduleId:state.items.find(item=>item.x===null).id});
  click('nav',{page:'catalog'});click('catalog-return');
  assert.match(browser.roots.app.innerHTML,/已选 1 件/);
  click('service-return');click('nav',{page:'refit'});
  assert.doesNotMatch(browser.roots.app.innerHTML,/cargo-batch-grid/);
  assert.deepEqual(state,before);
  app.destroy();
});

test('auto collection respects a manual cargo choice until the player arranges the hold',()=>{
  const browser=browserFixture(),state=createGame(42),{click}=browser,services=serviceFixture();
  const parts=createOwnedItem(state,'hull_part_guardian',null,null,0,{quantity:3});
  const cores=[4,2].map(quantity=>createOwnedItem(state,'refit_core',null,null,0,{quantity}));
  const gun=createOwnedItem(state,'beam');
  state.pendingLoot=[parts,...cores,gun];
  mockLootLayout(browser);
  const app=createGameApplication({...browser,...services,state,hasSave:true});
  app.mount();click('continue-game');
  services.calls.sounds.length=0;
  click('loot-collect',{moduleId:parts.id,destination:'cargo'});
  click('loot-collect',{moduleId:cores[0].id,destination:'special'});
  assert.equal(state.storedMaterials[0].quantity,4);
  click('loot-collect-all');
  assert.deepEqual(services.calls.sounds,['recovery','recovery','recovery'],'one cue per accepted action, no extra button sound');
  click('loot-collect-all');
  assert.equal(services.calls.sounds.filter(sound=>sound==='recovery').length,3,'failed collection stays out of the pickup mix');
  assert.equal(state.storedMaterials[0].quantity,6);
  assert.equal(state.pendingLoot.length,0);
  assert.equal(state.fleet.parts.guardian,0);
  assert.ok(state.items.includes(parts));
  click('cargo-arrange');
  assert.equal(state.fleet.parts.guardian,3);
  assert.ok(!state.items.includes(parts));
  assert.ok(state.items.includes(gun));
  app.destroy();
});

test('only confirmed leftovers in the loot buffer can be discarded, even after continuing a save',()=>{
  const browser=browserFixture(),state=createGame(42),{click}=browser;
  const keep=createOwnedItem(state,'refit_core',null,null,0,{quantity:3});
  const leave=createOwnedItem(state,'refit_conductor',null,null,0,{quantity:2});
  state.pendingLoot=[keep,leave];
  mockLootLayout(browser);
  const app=createGameApplication({...browser,...serviceFixture(),state,hasSave:true});
  const modal=()=>browser.roots['modal-root'].innerHTML;
  app.mount();click('continue-game');
  assert.match(modal(),/存入专用[^]*普通货仓/);
  assert.doesNotMatch(modal(),/data-action="(?:discard|loot-discard-rest)"/);
  click('loot-discard-rest');
  assert.deepEqual(state.pendingLoot,[keep,leave]);
  click('loot-finish');
  assert.match(modal(),/丢弃暂存区的 5 件物品/);
  click('loot-open');
  assert.deepEqual(state.pendingLoot,[keep,leave]);
  click('loot-collect',{moduleId:keep.id});
  assert.ok(state.items.some(item=>item.id===keep.id&&item.quantity===3));
  const stored=structuredClone(state.items);
  click('loot-finish');
  assert.match(modal(),/丢弃暂存区的 2 件物品/);
  click('loot-discard-rest');
  assert.deepEqual(state.pendingLoot,[]);
  assert.deepEqual(state.items,stored);
  click('loot-open');
  assert.equal(modal(),'');
  app.destroy();
});

test('no global port tab or cross-tool navigation can bypass the originating facility',()=>{
  const browser=browserFixture(),state=createGame(42),{click}=browser;
  const app=createGameApplication({...browser,...serviceFixture(),state,hasSave:true,eventCatalog:[]});
  const html=()=>browser.roots.app.innerHTML;
  const nav=page=>click('nav',{page});
  const escape=()=>browser.document.emit('keydown',{key:'Escape',target:{matches:()=>false}});
  app.mount();click('continue-game');
  click('visit-facility',{facility:'arena'});
  nav('map');nav('catalog');
  assert.match(html(),/window-close[^]*返回只读星图/);
  assert.doesNotMatch(html(),/tool-launchers|data-page="commercial"/);
  click('catalog-return');click('service-return');
  assert.match(html(),/arena-start/);
  escape();
  assert.match(html(),/星港全图/);
  click('visit-facility',{facility:'shop'});
  nav('fleet');nav('map');
  assert.match(html(),/page-fleet[^]*返回商店街/);
  nav('commercial');
  assert.match(html(),/page-fleet/);
  click('service-return');
  assert.match(html(),/scene-shop/);
  nav('commercial');
  assert.match(html(),/星港全图/);
  click('depart-port');
  assert.doesNotMatch(html().match(/<nav[^]*?<\/nav>/)[0],/data-page="commercial"/);
  app.destroy();
});

test('unloading from a trade or refit keeps the other ship, order and physical item intact',()=>{
  const browser=browserFixture(),state=createGame(42),{click}=browser;
  state.credits=20000;state.scrap=500;state.fleet.parts.guardian=10;
  const shipId=buyShip(state,'guardian').shipId;
  const record=state.fleet.ships.find(entry=>entry.ship.id===shipId);
  const [first,second]=record.items;
  const app=createGameApplication({...browser,...serviceFixture(),state,hasSave:true,eventCatalog:[]});
  const html=()=>browser.roots.app.innerHTML;
  const npc=getCommercialNpcs(state)[0],offer=getShop(state,npc.id)[0];
  app.mount();click('continue-game');
  click('visit-facility',{facility:'shop'});click('npc-trade',{npc:npc.id});
  stageTrade(browser,offer.id,'buy');
  click('select-ship',{shipId});
  click('trade-inspect',{moduleId:first.id});
  assert.match(html(),/data-action="unload-equipped"[^]*卸入货仓/);
  click('unload-equipped',{shipId:state.ship.id,moduleId:first.id});
  assert.ok(record.items.includes(first));
  click('unload-equipped',{shipId,moduleId:first.id});
  assert.equal(first.x,null);assert.ok(state.items.includes(first));assert.ok(!record.items.includes(first));
  assert.match(html(),/购入 1/);
  click('nav',{page:'refit'});click('select-ship',{shipId});
  assert.match(html(),/refit-equipped-list/);
  click('unload-equipped',{shipId,moduleId:second.id});
  assert.ok(state.items.includes(second));assert.equal(second.x,null);
  assert.match(html(),/refit-selected-header/);
  click('service-return');
  assert.match(html(),/购入 1/);
  app.destroy();
});

test('merging material stacks in the hangar never increases a staged sale on return',()=>{
  const browser=browserFixture(),state=createGame(42),{click}=browser;
  const [one,six]=[1,6].map(quantity=>createOwnedItem(state,'refit_conductor',null,null,0,{quantity}));
  state.items.push({...one,cargoX:6,cargoY:7},{...six,cargoX:7,cargoY:7});
  const app=createGameApplication({...browser,...serviceFixture(),state,hasSave:true,eventCatalog:[]});
  const html=()=>browser.roots.app.innerHTML;
  const npc=getCommercialNpcs(state)[0];
  app.mount();click('continue-game');
  click('visit-facility',{facility:'shop'});click('npc-trade',{npc:npc.id});
  stageTrade(browser,one.id,'sell');
  assert.match(html(),/出售 1/);
  click('nav',{page:'hangar'});click('cargo-arrange');click('service-return');
  assert.match(html(),/出售 0/);
  assert.equal(state.storedMaterials.find(i=>i.id===one.id).quantity,7);
  stageTrade(browser,one.id,'sell');
  assert.match(html(),/出售 1[^]*持有 7 件[^]*售后剩余 6 件/);
  click('nav',{page:'catalog'});click('catalog-return');
  assert.match(html(),/出售 1[^]*持有 7 件[^]*售后剩余 6 件/);
  app.destroy();
});

test('the yard repairs the selected ship or the entire fleet without changing the pilot',()=>{
  const browser=browserFixture(),services=serviceFixture(),state=createGame(42),{click}=browser;
  state.credits=20000;state.scrap=500;
  state.fleet.parts.guardian=3;state.fleet.parts.phase=3;
  const flagship=state.ship,wing=buyShip(state,'guardian').shipId,standby=buyShip(state,'phase').shipId;
  toggleEscort(state,wing);
  state.hull=119;
  state.fleet.ships[0].hull=118;
  state.fleet.ships[1].hull=117;
  const app=createGameApplication({...browser,...services,state,hasSave:true,eventCatalog:[]});
  const html=()=>browser.roots.app.innerHTML;
  app.mount();click('continue-game');click('visit-facility',{facility:'yard'});
  const credits=state.credits,saves=services.calls.saves;
  click('select-ship',{shipId:wing});
  assert.match(html(),/维修本舰<small>3 信用点/);
  browser.document.emit('change',{target:{matches:q=>q==='select[data-ship-picker]',dataset:{},value:standby}});
  assert.match(html(),/维修本舰<small>4 信用点/);
  assert.match(html(),/一键全修<small>9 信用点/);
  click('nav',{page:'upgrade'});
  assert.ok(html().includes(`value="${standby}" selected`));
  click('select-ship',{shipId:wing});click('service-return');
  assert.ok(html().includes(`value="${standby}" selected`));
  click('repair',{shipId:wing});
  assert.equal(state.credits,credits);
  click('repair',{shipId:standby});
  assert.equal(state.fleet.ships[1].hull,120);
  assert.equal(state.fleet.ships[0].hull,118);
  assert.equal(state.hull,119);
  assert.match(html(),/一键全修<small>5 信用点/);
  click('repair-all');click('repair-all');
  assert.equal(state.hull,120);
  assert.equal(state.fleet.ships[0].hull,120);
  assert.match(html(),/data-action="repair-all"[^>]*disabled/);
  assert.equal(state.credits,credits-9);
  assert.equal(state.ship,flagship);
  assert.deepEqual(state.fleet.wingIds,[wing]);
  assert.equal(services.calls.saves,saves+2);
  app.destroy();
});

test('briefing formation edits can be discarded or committed once before returning to the encounter',()=>{
  const browser=browserFixture(),services=serviceFixture(),state=createGame(42);
  state.credits=25000;
  for(const type of ['carrier','guardian']){
    state.fleet.parts[type]=3;
    assert.ok(toggleEscort(state,buyShip(state,type).shipId).ok);
  }
  moveTo(state,'n2');
  const encounter=structuredClone(state.encounter);
  const app=createGameApplication({...browser,...services,state,hasSave:true});
  const {click}=browser,modal=()=>browser.roots['modal-root'].innerHTML;
  app.mount();click('continue-game');
  const saves=services.calls.saves;
  assert.match(modal(),/data-action="fleet-tactics"/);
  click('fleet-tactics');
  assert.equal((modal().match(/data-action="formation-cell"/g)||[]).length,9);
  assert.equal((modal().match(/data-action="formation-policy"/g)||[]).length,3);
  assert.match(modal(),/data-policy="follow" aria-pressed="true"/);
  click('formation-guard');
  assert.match(modal(),/僚舰 2 掩护 <strong>旗舰、僚舰 1/);
  click('formation-policy',{policy:'free'});
  assert.match(modal(),/手操 · 僚舰 2 不执行掩护/);
  click('close-modal');
  assert.equal(state.fleet.orders,undefined);
  assert.equal(state.fleet.manualEscortPolicy,undefined);
  assert.equal(services.calls.saves,saves);
  click('fleet-tactics');click('formation-guard');
  click('formation-policy',{policy:'independent'});
  assert.match(modal(),/手操 · 僚舰 2 掩护 僚舰 1/);
  click('formation-mode',{mode:'manual'});
  click('formation-cell',{cell:'0'}); // move the guard
  click('formation-cell',{cell:'4'}); // select the other escort
  click('formation-cell',{cell:'5'}); // leave a gap
  click('formation-tactic',{tactic:'focus'});
  assert.match(modal(),/僚舰 2 掩护 <strong>旗舰<\/strong>/);
  assert.match(modal(),/手操 · 僚舰 2 不执行掩护/);
  assert.match(modal(),/data-policy="independent" aria-pressed="true"/);
  click('formation-save');click('formation-save');
  assert.equal(services.calls.saves,saves+1);
  assert.equal(state.fleet.manualEscortPolicy,'independent');
  assert.deepEqual(state.fleet.orders[state.fleet.wingIds[1]],{cell:0,tactic:'guard',abilityMode:'manual'});
  assert.deepEqual(state.fleet.orders[state.fleet.wingIds[0]],{cell:5,tactic:'focus',abilityMode:'auto'});
  assert.deepEqual(state.encounter,encounter);
  assert.match(modal(),/战前情报/);
  app.destroy();
});

test('fleet board and roster share the selected ship and save only changed orders, once per action',()=>{
  const browser=browserFixture(),services=serviceFixture(),state=createGame(42);
  state.credits=25000;
  for(const type of ['carrier','guardian']){
    state.fleet.parts[type]=3;
    assert.ok(toggleEscort(state,buyShip(state,type).shipId).ok);
  }
  const [carrier,guardian]=state.fleet.wingIds;
  const app=createGameApplication({...browser,...services,state,hasSave:true});
  const {click}=browser,html=()=>browser.roots.app.innerHTML;
  app.mount();click('continue-game');click('nav',{page:'fleet'});
  const saves=services.calls.saves;
  assert.equal((html().match(/data-action="formation-cell"/g)||[]).length,9);
  assert.equal((html().match(/data-action="formation-policy"/g)||[]).length,3);
  assert.doesNotMatch(html(),/data-action="(fleet-tactics|formation-save)"/);
  click('fleet-tactics');
  assert.equal(browser.roots['modal-root'].innerHTML,'');
  click('fleet',{shipId:carrier});
  assert.match(html(),/data-member="1"[^>]*aria-pressed="true"/);
  click('formation-cell',{cell:'5'});
  assert.ok(html().includes('data-action="fleet-outfit" data-ship-id="'+guardian+'"'));
  click('formation-tactic',{tactic:'free'});
  click('formation-save');
  assert.equal(services.calls.saves,saves);
  assert.equal(state.fleet.orders,undefined);
  click('formation-guard');
  assert.match(html(),/僚舰 2 掩护 <strong>旗舰、僚舰 1/);
  click('formation-policy',{policy:'independent'});
  assert.match(html(),/手操 · 僚舰 2 掩护 僚舰 1/);
  click('formation-mode',{mode:'manual'});
  click('formation-cell',{cell:'0'});
  click('formation-cell',{cell:'4'});
  click('formation-cell',{cell:'5'});
  click('formation-tactic',{tactic:'focus'});
  assert.match(html(),/僚舰 2 掩护 <strong>旗舰<\/strong>/);
  assert.match(html(),/手操 · 僚舰 2 不执行掩护/);
  assert.deepEqual(state.fleet.orders[guardian],{cell:0,tactic:'guard',abilityMode:'manual'});
  assert.deepEqual(state.fleet.orders[carrier],{cell:5,tactic:'focus',abilityMode:'auto'});
  assert.equal(state.fleet.manualEscortPolicy,'independent');
  assert.equal(services.calls.saves,saves+6);
  click('formation-free');click('formation-free');
  assert.deepEqual(state.fleet.orders[guardian],{cell:0,tactic:'free',abilityMode:'manual'});
  assert.equal(services.calls.saves,saves+7);
  assert.equal(browser.roots['modal-root'].innerHTML,'');
  assert.equal(browser.roots['toast-root'].innerHTML,'');
  app.destroy();
});

test('a selected reserve joins directly in an empty cell and the ship shop cannot issue formation orders',()=>{
  const browser=browserFixture(),services=serviceFixture(),state=createGame(44);
  state.credits=25000;state.fleet.parts.carrier=3;
  const shipId=buyShip(state,'carrier').shipId;
  const app=createGameApplication({...browser,...services,state,hasSave:true});
  const {click}=browser,html=()=>browser.roots.app.innerHTML;
  app.mount();click('continue-game');click('nav',{page:'fleet'});
  const saves=services.calls.saves;
  click('fleet',{shipId});
  assert.doesNotMatch(html(),/data-action="formation-(tactic|mode)"/);
  click('formation-tactic',{tactic:'guard'});
  click('formation-mode',{mode:'manual'});
  click('fleet-offer',{hullType:'guardian'});
  assert.doesNotMatch(html(),/data-action="formation-cell"/);
  click('formation-cell',{cell:'0'});
  click('formation-policy',{policy:'free'});
  assert.deepEqual(state.fleet.wingIds,[]);
  assert.equal(services.calls.saves,saves);
  click('fleet',{shipId});
  click('formation-cell',{cell:'0'});
  assert.deepEqual(state.fleet.wingIds,[shipId]);
  assert.deepEqual(state.fleet.orders[shipId],{cell:0,tactic:'free',abilityMode:'auto'});
  assert.match(html(),/data-cell="0" data-member="1"[^>]*aria-pressed="true"/);
  assert.match(html(),/data-action="formation-mode"/);
  assert.equal(services.calls.saves,saves+1);
  click('formation-mode',{mode:'manual'});
  assert.equal(state.fleet.orders[shipId].abilityMode,'manual');
  assert.equal(services.calls.saves,saves+2);
  app.destroy();
});

test('editing the embedded board keeps its scroll positions and keyboard focus across renders',()=>{
  const browser=browserFixture(),state=createGame(42),{click,document}=browser;
  const app=createGameApplication({...browser,...serviceFixture(),state,hasSave:true});
  app.mount();click('continue-game');click('nav',{page:'fleet'});
  const panels=['.fleet-roster','.page-fleet .content','.fleet-detail','.fleet-deploy','.fleet-select'];
  const scroll=Object.fromEntries(panels.map((key,i)=>[key,{scrollTop:16+i,scrollLeft:52+i}]));
  const before=structuredClone(scroll);
  const find=document.querySelector;
  let focused;
  document.querySelector=selector=>{
    if(selector.startsWith('.page-fleet [')||selector.startsWith('.fleet-roster [')){
      return {focus(options){focused=selector;assert.ok(options.preventScroll);}};
    }
    return find(selector);
  };
  document.querySelectorAll=selector=>scroll[selector]?[scroll[selector]]:[];
  Object.defineProperty(browser.roots.app,'innerHTML',{set(){
    for(const panel of Object.values(scroll))panel.scrollTop=panel.scrollLeft=0;
  }});
  click('fleet',{shipId:state.ship.id});
  assert.equal(focused,'.fleet-roster [aria-pressed="true"]');
  click('formation-cell',{cell:'1'});
  assert.equal(focused,'.page-fleet [data-member="0"]');
  click('formation-tactic',{tactic:'hold'});
  assert.equal(focused,'.page-fleet [data-tactic="hold"]');
  click('formation-policy',{policy:'free'});
  assert.equal(focused,'.page-fleet [data-policy="free"]');
  assert.deepEqual(scroll,before);
  app.destroy();
});
