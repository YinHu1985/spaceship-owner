import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,moveTo} from '../src/voyage.js';
import {createGameApplication} from '../src/ui/application.js';
import {getCommercialNpcs, getNpcRecord} from '../src/npcs.js';
import {getShop, getTradePrice} from '../src/commerce.js';
import {getActiveContract, getContractBoard} from '../src/contracts.js';
import {createOwnedItem} from '../src/item-instances.js';
import {getRefitInfo} from '../src/refit.js';
import {autoArrangeCargo} from '../src/inventory.js';

/** Minimal host surface: no HTML parser or fake inventory implementation. */
function browserFixture(){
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
  const roots=Object.fromEntries(['app','title-root','toast-root','modal-root'].map(id=>[id,{
    id,innerHTML:'',className:'',hidden:false,inert:false,
    querySelector:selector=>id==='modal-root'&&selector==='button'?closeButton:null,
    querySelectorAll:()=>[],
  }]));
  const heading={};
  document.querySelector=selector=>selector==='#modal-root h2'?heading:roots[selector.replace(/^#/,'')]||null;
  document.querySelectorAll=()=>[];
  document.getElementById=id=>roots[id]||null;
  const timers=new Map();let nextTimer=0;
  const window={
    ...eventSurface(),performance:{now:()=>0},CSS:{escape:value=>value},
    setTimeout(callback){const id=++nextTimer;timers.set(id,callback);return id;},
    clearTimeout:id=>timers.delete(id),scrollTo(){},matchMedia:()=>({matches:false}),
  };
  function click(action,dataset={}){
    const button={
      dataset:{action,...dataset},disabled:false,getAttribute:()=>null,
      closest(selector){return ['button,[role="button"]','[data-action]'].includes(selector)?this:null;},
    };
    document.emit('click',{target:button});
  }
  return {document,window,roots,timers,click};
}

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

  browser.click('new-game');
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

function stageTrade(browser,id,side) {
  const item={dataset:{tradeId:id,side},getAttribute:()=>null};
  browser.document.emit('click',{target:{...item,closest:selector=>selector==='[data-trade-id]'?item:null}});
}

test('shop street allows a batch order and switches back to the equipment counter without a dialog',()=>{
  const browser=browserFixture(),state=createGame(42);
  state.credits=500000;
  const [equipment,goods]=getCommercialNpcs(state).filter(n=>n.kind==='standard');
  const app=createGameApplication({...browser,...serviceFixture(),state,hasSave:true});
  const html=()=>browser.roots.app.innerHTML;
  app.mount();browser.click('continue-game');
  browser.click('nav',{page:'commercial'});
  browser.click('visit-facility',{facility:'shop'});
  assert.ok(html().includes('商店街')&&html().includes('装备商')&&html().includes('货物商'));
  assert.equal((html().match(/data-action="npc-talk"/g)||[]).length,2);
  browser.click('npc-talk',{npc:equipment.id});
  browser.click('npc-trade',{npc:equipment.id});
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
  browser.click('task-journal');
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
  app.destroy();
});

test('completed purchases and sales update balances without interrupting the trade screen',()=>{
  const browser=browserFixture(),services=serviceFixture(),state=createGame(42);
  const npc=getCommercialNpcs(state)[0],offer=getShop(state,npc.id).find(item=>item.type==='beam');
  const app=createGameApplication({...browser,...services,state,hasSave:true});
  app.mount();browser.click('continue-game');
  assert.ok(browser.roots.app.innerHTML.includes('进入星港'));
  browser.click('nav',{page:'commercial'});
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
  browser.click('trade-hold',{hold:'installed'});
  assert.match(browser.roots.app.innerHTML,/同类舰装/);
  const original = state.items.find(item=>item.type==='beam');
  browser.click('trade-inspect',{moduleId:original.id});
  assert.match(browser.roots.app.innerHTML,/已锁定/);
  browser.click('confirm-trade');
  const bought=state.items.find(item=>!ids.has(item.id));
  assert.ok(bought);
  assert.equal(state.credits,credits-buyPrice);
  assert.equal(state.credits+getNpcRecord(state,npc.id).credits,total);
  assert.equal(browser.roots['modal-root'].innerHTML,'');
  assert.match(browser.roots['toast-root'].innerHTML,/交易完成：买入 1 件/);
  assert.match(browser.roots.app.innerHTML,/与.*交易/);
  assert.match(browser.roots.app.innerHTML,/待选装备/);
  browser.click('trade-hold',{hold:'cargo'});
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
  for(const page of ['commercial','trade','upgrade','refit']){
    browser.click('nav',{page});
    assert.match(browser.roots.app.innerHTML,/page-hangar/);
    assert.equal(browser.roots['modal-root'].innerHTML,'');
  }
  browser.click('nav',{page:'map'});
  assert.ok(browser.roots.app.innerHTML.includes('返回战斗准备'));
  assert.ok(!/data-action="(?:npc-talk|travel|visit-facility)"/.test(browser.roots.app.innerHTML));
  browser.click('encounter-open');
  assert.match(browser.roots['modal-root'].innerHTML,/战前情报/);
  assert.deepEqual(state.encounter,encounter);
  browser.click('close-modal');
  assert.equal(browser.roots['modal-root'].innerHTML,'','the X button also returns to loadout');
  assert.match(browser.roots.app.innerHTML,/返回战斗准备/);
  app.destroy();
});

test('escort journal follows the survey and delivery stops with or without a normal investigation',()=>{
  for(const seed of [2,15]){
    const state=createGame(seed),browser=browserFixture();
    const job=getContractBoard(state).offers.find(j=>j.kind==='escort');
    const ref={contract:job.id}, {click}=browser;
    const modal=()=>browser.roots['modal-root'].innerHTML,html=()=>browser.roots.app.innerHTML;
    const app=createGameApplication({...browser,...serviceFixture(),state,hasSave:true,eventCatalog:[]});
    app.mount();click('continue-game');
    assert.match(html(),/aria-label="任务追踪"/);
    click('task-journal');
    assert.match(modal(),/暂无进行中的委托/);
    click('contracts');click('accept-contract',ref);
    assert.ok(modal().includes(job.site.name)&&modal().includes(job.destination.name));
    click('task-journal',{section:'story'});assert.match(modal(),/暂无主线任务/);
    click('task-journal',{section:'rumors'});assert.match(modal(),/暂无传闻/);
    click('task-journal',{section:'contracts'});assert.match(modal(),/还有 1 跳/);
    click('track-contract');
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
  app.mount();browser.click('continue-game');browser.click('nav',{page:'commercial'});
  browser.click('contracts');
  assert.match(browser.roots['modal-root'].innerHTML,/data-action="dispatch-bay"/);
  browser.click('dispatch-bay');
  assert.match(browser.roots.app.innerHTML,/返回委托/);
  browser.click('contracts');
  assert.match(browser.roots['modal-root'].innerHTML,/港口委托/);
  browser.click('close-modal');browser.click('nav',{page:'map'});browser.click('nav',{page:'hangar'});
  assert.doesNotMatch(browser.roots.app.innerHTML,/返回委托/);
  app.destroy();
});

test('chart opens with a local shortcut, supports disclosure and returns to the ship from either level',()=>{
  const browser=browserFixture(),state=createGame(17);
  const app=createGameApplication({...browser,...serviceFixture(),state,hasSave:true});
  app.mount();browser.click('continue-game');
  const html=()=>browser.roots.app.innerHTML;
  assert.match(html(),/chart-shortcut[^]*进入星港/);
  assert.doesNotMatch(html(),/map-detail|data-action="travel"/);
  browser.click('map-center');
  assert.match(html(),/chart-menu node-menu[^]*特产供应[^]*高价收购[^]*进入星港/);
  browser.click('map-info');
  assert.match(browser.roots['modal-root'].innerHTML,/地点情报[^]*特产供应/);
  browser.click('close-modal');browser.click('map-dismiss');
  assert.doesNotMatch(html(),/data-chart-menu/);
  browser.click('map-view',{view:'sectors'});
  assert.match(html(),/sector-overview-layout/);
  const gate=state.map.nodes.find(n=>n.type==='gate');
  browser.click('locate-gate',{nodeId:gate.id});
  assert.match(html(),/data-chart-menu[^]*深入内圈[^]*data-action="travel"/);
  const departure=html().match(/自动航行 · \d+ 跳|启程前往/)[0];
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
  assert.match(browser.roots['modal-root'].innerHTML,/voyage-log-modal/);
  app.destroy();
});

test('enhancing preserves the workbench scroll only for the selected item',()=>{
  const browser=browserFixture(),state=createGame(42),content={scrollTop:0,scrollLeft:0};
  const first=createOwnedItem(state,'cannon'),second=state.items.find(i=>i.x==null);
  state.items.push(first);
  const {costs}=getRefitInfo(state,first.id).tracks.find(option=>option.id==='power');
  for(const cost of costs)for(let i=0;i<cost.count;i++)state.items.push(createOwnedItem(state,cost.type));
  assert.ok(autoArrangeCargo(state).ok);
  const app=createGameApplication({...browser,...serviceFixture(),state,hasSave:true});
  let html='';
  browser.document.querySelectorAll=selector=>selector==='.page-refit .content' && html.includes('page-refit')?[content]:[];
  Object.defineProperty(browser.roots.app,'innerHTML',{get(){return html;},set(value){html=value;content.scrollTop=0;}});
  app.mount();browser.click('continue-game');browser.click('nav',{page:'refit'});
  browser.click('refit-select',{moduleId:first.id});
  content.scrollTop=215;
  browser.click('refit-enhance',{moduleId:first.id,track:'power'});
  assert.equal(first.enhancements.power,1);
  assert.equal(content.scrollTop,215);
  browser.click('refit-select',{moduleId:second.id});
  assert.equal(content.scrollTop,0);
  app.destroy();
});

test('star chart and ship management are primary actions, the reference stays with help',()=>{
  const browser=browserFixture(),services=serviceFixture(),state=createGame(42);
  const app=createGameApplication({...browser,...services,state,hasSave:true});
  const html=()=>browser.roots.app.innerHTML;
  app.mount();browser.click('continue-game');
  assert.ok(html().includes('page-map'));
  const menu=html().match(/<nav[\s\S]*?<\/nav>/)[0];
  assert.deepEqual([...menu.matchAll(/data-page="(\w+)"/g)].map(m=>m[1]),['map','hangar']);
  assert.ok(html().includes('aria-label="辅助功能"'));
  assert.ok(html().includes('aria-label="图鉴"'));
  browser.click('nav',{page:'commercial'});
  browser.click('visit-facility',{facility:'yard'});
  assert.ok(html().includes('舰体升级与构型'));
  assert.ok(!html().includes('npc-talk'));
  for(const page of ['upgrade','hangar','refit']){
    browser.click('nav',{page});
    assert.ok(html().includes('page-'+page));
    assert.ok(html().includes('aria-label="舰船管理"'));
    assert.ok(html().includes('返回船坞'));
  }
  browser.click('visit-facility',{facility:'yard'});
  browser.click('nav',{page:'commercial'});
  browser.click('visit-facility',{facility:'market'});
  const people=getCommercialNpcs(state);
  for(const npc of people) assert.equal(html().includes(`data-npc="${npc.id}"`),npc.kind==='traveler');
  browser.click('npc-talk',{npc:people.find(n=>n.kind==='standard').id});
  assert.equal(browser.roots['modal-root'].innerHTML,'','the shopkeeper cannot be contacted in the market');
  browser.click('nav',{page:'map'});
  browser.click('nav',{page:'hangar'});
  assert.ok(!html().includes('返回船坞'));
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
    assert.ok(html().includes(gate?'返回跃迁站':'返回星图'));
    browser.click('leave-trade');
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
      assert.ok(modal().includes('合金'));
      browser.click('close-modal');
      assert.ok(browser.roots.app.innerHTML.includes('3 日后可调查'));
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
