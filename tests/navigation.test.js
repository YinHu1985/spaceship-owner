import { worldSteps } from '../src/world-clock.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { findRoute, createRouteNavigator } from '../src/navigation.js';
import { renderStarMap, animateMapHop, centerStarMapNode } from '../src/star-map.js';
import * as G from '../src/game.js';

const tick=()=>new Promise(resolve=>setTimeout(resolve,0));

test('map camera centers the visible marker using chart offsets, borders and existing scroll',()=>{
  const view={scrollLeft:160,scrollTop:90,clientLeft:1,clientTop:1,clientWidth:600,clientHeight:400,scrollWidth:1500,scrollHeight:1100,getBoundingClientRect:()=>({left:20,top:100})};
  const node={getBoundingClientRect:()=>({left:20+1+650-view.scrollLeft-17,top:100+1+460-view.scrollTop-17,width:34,height:34})};
  centerStarMapNode(view,node);
  assert.equal(view.scrollLeft,350);assert.equal(view.scrollTop,260);
  centerStarMapNode(view,node);
  assert.equal(view.scrollLeft,350);assert.equal(view.scrollTop,260);
});

test('map camera respects chart edges and leaves fully visible charts centered by their layout',()=>{
  const view={scrollLeft:0,scrollTop:0,clientLeft:0,clientTop:0,clientWidth:800,clientHeight:500,scrollWidth:900,scrollHeight:648,getBoundingClientRect:()=>({left:0,top:0})};
  centerStarMapNode(view,{getBoundingClientRect:()=>({left:40,top:0,width:34,height:34})});
  assert.equal(view.scrollLeft,0);assert.equal(view.scrollTop,0);
  centerStarMapNode(view,{getBoundingClientRect:()=>({left:870,top:600,width:34,height:34})});
  assert.equal(view.scrollLeft,100);assert.equal(view.scrollTop,148);
  view.scrollWidth=view.clientWidth;view.scrollHeight=view.clientHeight;
  centerStarMapNode(view,{getBoundingClientRect:()=>({left:100,top:100,width:34,height:34})});
  assert.equal(view.scrollLeft,0);assert.equal(view.scrollTop,0);
});

function chart(){return {currentId:'a',nodes:['a','b','c','d'].map((id,i)=>({id,type:'combat',name:id,x:10+i*20,y:20+i*10})),edges:[['a','b'],['b','c'],['c','d']]};}
function harness({state={map:chart(),encounter:null,pendingLoot:[]},move,result,beforeStep,delay=0}={}){
  let current=state;const flights=[],moves=[],changes=[],stops=[];
  const navigator=createRouteNavigator({getState:()=>current,delay,beforeStep,
    animateStep:step=>new Promise(resolve=>flights.push({...step,resolve})),
    moveStep:id=>{moves.push(id);current.map.currentId=id;move?.(current,id);return result?.(current,id)||{ok:true,income:{credits:0,scrap:0,fuel:0}};},
    onChange:change=>changes.push(change),onStop:stop=>stops.push(stop),
  });
  return {navigator,flights,moves,changes,stops,state,replace:s=>{current=s;}};
}

test('shortest routes are undirected, deterministic under edge ordering, and never mutate the chart',()=>{
  const map=chart();map.edges.push(['a','c'],['b','d'],['a','c'],['no-such-node','a']);
  const before=JSON.stringify(map);
  assert.deepEqual(findRoute(map,'d'),['a','b','d']);
  assert.deepEqual(findRoute({...map,edges:[...map.edges].reverse()},'d'),['a','b','d']);
  assert.deepEqual(findRoute(map,'a','d'),['d','b','a']);
  assert.deepEqual(findRoute(map,'a'),['a']);
  assert.equal(findRoute(map,'missing'),null);
  assert.equal(findRoute({...map,edges:[]},'d'),null);
  assert.equal(findRoute(null,'d'),null);
  assert.equal(JSON.stringify(map),before);
});

test('a new route warning pauses before the next animation or movement and explicit resumption can proceed',async()=>{
  const checks=[],h=harness({beforeStep:step=>{checks.push(step);return step.step>1?{reason:'occupation-warning',nodeId:step.toId}:null;}});
  const first=h.navigator.start('d');h.flights[0].resolve(true);
  const paused=await first.finished;
  assert.equal(paused.reason,'occupation-warning');assert.equal(paused.result.nodeId,'c');
  assert.deepEqual(h.moves,['b']);assert.equal(h.flights.length,1);assert.equal(h.state.map.currentId,'b');
  assert.equal(checks[1].state,h.state);assert.deepEqual(checks[1].routeIds,['a','b','c','d']);
  const resumed=h.navigator.start('c');h.flights[1].resolve(true);
  assert.equal((await resumed.finished).reason,'arrived');assert.deepEqual(h.moves,['b','c']);
});

test('automatic navigation animates and commits one adjacent hop at a time',async()=>{
  const h=harness(),started=h.navigator.start('d');
  assert.equal(started.ok,true);assert.equal(h.navigator.start('c').reason,'busy');
  assert.equal(h.flights.length,1);assert.deepEqual(h.moves,[]);assert.equal(h.state.map.currentId,'a');
  assert.deepEqual(h.navigator.snapshot().routeIds,['a','b','c','d']);
  h.flights[0].resolve(true);await tick();
  assert.deepEqual(h.moves,['b']);assert.equal(h.flights.length,2);
  h.flights[1].resolve(true);await tick();
  assert.deepEqual(h.moves,['b','c']);assert.equal(h.flights.length,3);
  h.flights[2].resolve(true);const done=await started.finished;
  assert.equal(done.reason,'arrived');assert.equal(done.completed,3);assert.equal(h.state.map.currentId,'d');
  assert.equal(h.navigator.isActive(),false);assert.equal(h.changes.at(-1).active,false);assert.equal(h.stops.length,1);
});

test('any-key cancellation finishes only the in-flight hop and cancels remaining hops',async()=>{
  const h=harness(),started=h.navigator.start('d');
  h.navigator.cancel();assert.equal(h.navigator.snapshot().cancelRequested,true);
  assert.equal(h.flights[0].signal.aborted,false);assert.equal(h.state.map.currentId,'a');
  h.flights[0].resolve(true);const done=await started.finished;
  assert.equal(done.reason,'cancelled');assert.deepEqual(h.moves,['b']);assert.equal(h.flights.length,1);
  assert.equal(h.navigator.cancel(),false);
});

test('cancelling between hops stops immediately and no delayed callback starts another hop',async()=>{
  const h=harness({delay:15}),started=h.navigator.start('d');
  h.flights[0].resolve(true);await tick();assert.equal(h.navigator.snapshot().hopping,false);
  h.navigator.cancel('keyboard');const done=await started.finished;
  await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal(done.reason,'keyboard');assert.deepEqual(h.moves,['b']);assert.equal(h.flights.length,1);
});

test('hard cancellation aborts animation and cannot commit stale work into a replacement journey',async()=>{
  const h=harness(),first=h.navigator.start('d');
  h.navigator.cancel('hidden',{abortCurrent:true});assert.equal(h.flights[0].signal.aborted,true);
  assert.equal((await first.finished).reason,'hidden');
  const second=h.navigator.start('b');h.flights[0].resolve(true);await tick();
  assert.deepEqual(h.moves,[]);assert.equal(h.navigator.isActive(),true);
  h.flights[1].resolve(true);await second.finished;assert.deepEqual(h.moves,['b']);
  const third=h.navigator.start('d');h.navigator.destroy();h.flights[2].resolve(true);await third.finished;await tick();
  assert.deepEqual(h.moves,['b']);assert.equal(h.navigator.start('d').reason,'destroyed');
});

test('replaced state, changed maps, and externally changed positions prevent stale movement',async()=>{
  for(const change of [h=>h.replace(structuredClone(h.state)),h=>h.state.map=structuredClone(h.state.map),h=>h.state.map.currentId='c']){
    const h=harness(),started=h.navigator.start('d');change(h);h.flights[0].resolve(true);
    assert.equal((await started.finished).reason,'state-changed');assert.deepEqual(h.moves,[]);
  }
});

test('encounters, campaign notices, actual income and pending loot interrupt a route at the arrived node',async()=>{
  const cases=[
    ['encounter',s=>{s.encounter={seed:1};}],
    ['loot',s=>{s.pendingLoot=[{id:'reward'}];}],
    ['campaign-notice',undefined,()=>({ok:true,campaignNotice:{}})],
    ...['credits','scrap'].map(key=>['income',undefined,()=>({ok:true,income:{[key]:1}})]),
  ];
  for(const [reason,move,result]of cases){
    const h=harness({move,result}),started=h.navigator.start('d');h.flights[0].resolve(true);
    assert.equal((await started.finished).reason,reason);assert.deepEqual(h.moves,['b']);assert.equal(h.flights.length,1);
  }
});

test('invalid starts, failed game actions and cancelled animations do not advance routes',async()=>{
  const h=harness();assert.equal(h.navigator.start('a').reason,'current');assert.equal(h.navigator.start('missing').reason,'unreachable');
  h.state.encounter={};assert.equal(h.navigator.start('d').reason,'encounter');h.state.encounter=null;
  h.state.pendingLoot=[{}];assert.equal(h.navigator.start('d').reason,'loot');h.state.pendingLoot=[];
  const run=h.navigator.start('d');h.flights[0].resolve(false);assert.equal((await run.finished).reason,'interrupted');assert.deepEqual(h.moves,[]);
  const fail=harness({result:()=>({ok:false,message:'blocked'})}),failed=fail.navigator.start('d');fail.flights[0].resolve(true);
  assert.equal((await failed.finished).reason,'failed');assert.equal(fail.flights.length,1);
});

test('animation commits each hop through a wreck to the destination port without collecting income',async()=>{
  const state=G.createGame(43),before={fuel:state.fuel,day:state.day,credits:state.credits,scrap:state.scrap};
  let finish;
  const moves=[];
  const navigator=createRouteNavigator({getState:()=>state,animateStep:()=>finish?true:new Promise(resolve=>{finish=resolve;}),
    moveStep:id=>{moves.push(id);return G.moveTo(state,id);},delay:0});
  const run=navigator.start('n4');
  assert.equal(state.map.currentId,'n0');assert.equal(state.day,before.day);
  finish(true);assert.equal((await run.finished).reason,'arrived');
  assert.deepEqual(moves,['n1','n4']);
  assert.equal(state.day,before.day+moves.length);assert.equal(state.fuel,before.fuel);
  assert.equal(state.credits,before.credits);assert.equal(state.scrap,before.scrap);
  assert.equal(state.pendingLoot.length,0);assert.equal(G.validateState(state),true);
});

test('a route crosses a port, a wreck and a signal without stopping or spending dormant fuel',async()=>{
  const state=G.createGame(42);
  state.map.edges=[['n0','n1'],['n1','n4'],['n4','n3'],['n3','n2']];
  state.fuel=0;
  const moves=[];
  const navigator=createRouteNavigator({getState:()=>state,animateStep:()=>true,
    moveStep:id=>{moves.push(id);return G.moveTo(state,id);},delay:0});
  const done=await navigator.start('n2').finished;
  assert.equal(done.reason,'encounter');
  assert.deepEqual(moves,['n1','n4','n3','n2']);
  assert.equal(state.day,5);assert.equal(worldSteps(state),4);assert.equal(state.fuel,0);
  assert.equal(state.pendingLoot.length,0);assert.equal(state.credits,1240);
});

test('map route preview highlights the full route and draws travel at the source without moving the saved position',()=>{
  const state={seed:1,sector:1,map:chart()},before=JSON.stringify(state);
  const html=renderStarMap(state,'d',{routeIds:['a','b','c','d'],travel:{fromId:'a',toId:'b'}});
  assert.equal((html.match(/class="starmap-route [^"]*chosen/g)||[]).length,3);
  assert.ok(html.includes('class="starmap-traveler"'));assert.ok(html.includes('data-from="a" data-to="b" style="left:10%;top:20%"'));
  assert.match(html,/a，[^，]+，敌对巡逻，难度 1，当前位置/);assert.equal(JSON.stringify(state),before);
});

function animationStage(){
  const animations=[],classes=new Set(),ship={style:{},remove(){this.removed=true;},animate(frames,options){const animation={frames,options,cancel(){this.cancelled=true;this.oncancel?.();}};animations.push(animation);return animation;}};
  const stage={isConnected:true,querySelector:()=>ship,classList:{add:c=>classes.add(c),remove:c=>classes.delete(c)},getBoundingClientRect:()=>({width:800,height:500})};
  return {stage,ship,animations,classes};
}
test('map animation remains separate from state and releases its animation on finish or hard cancellation',async()=>{
  const map=chart(),view=animationStage(),before=JSON.stringify(map);
  const finished=animateMapHop(view.stage,map,'a','b');assert.equal(view.animations[0].options.duration,650);assert.equal(view.ship.style.left,'10%');
  view.animations[0].onfinish();assert.equal(await finished,true);assert.equal(view.ship.style.left,'30%');assert.equal(view.animations[0].cancelled,true);
  assert.equal(JSON.stringify(map),before);
  const aborted=animationStage(),controller=new AbortController(),promise=animateMapHop(aborted.stage,map,'a','b',{signal:controller.signal});
  controller.abort();assert.equal(await promise,false);assert.equal(aborted.ship.removed,true);assert.equal(aborted.classes.has('is-traveling'),false);assert.equal(aborted.animations[0].cancelled,true);
  assert.equal(await animateMapHop(null,map,'a','b'),false);
});

test('zoomed flight tracks the visible traveler until a manual gesture or cancellation',async t=>{
  let frame;
  const raf=globalThis.requestAnimationFrame,caf=globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame=fn=>{frame=fn;return 1;};
  globalThis.cancelAnimationFrame=()=>{frame=null;};
  t.after(()=>{
    if(raf)globalThis.requestAnimationFrame=raf;else delete globalThis.requestAnimationFrame;
    if(caf)globalThis.cancelAnimationFrame=caf;else delete globalThis.cancelAnimationFrame;
  });
  const {stage,ship,animations}=animationStage();
  const view=Object.assign(new EventTarget(),{scrollLeft:45,scrollTop:70,clientLeft:0,clientTop:0,
    scrollWidth:2400,scrollHeight:1600,clientWidth:400,clientHeight:300,getBoundingClientRect:()=>({left:0,top:0})});
  stage.closest=()=>view;
  ship.getBoundingClientRect=()=>({left:700-view.scrollLeft,top:500-view.scrollTop,width:20,height:30});
  const first=animateMapHop(stage,chart(),'a','b');
  frame();
  assert.deepEqual([view.scrollLeft,view.scrollTop],[510,365]);
  view.dispatchEvent(new Event('pointerdown'));
  view.scrollLeft=300;frame();
  assert.equal(view.scrollLeft,300);
  animations[0].onfinish();assert.ok(await first);
  const controller=new AbortController(),second=animateMapHop(stage,chart(),'b','c',{signal:controller.signal});
  assert.equal(typeof frame,'function');
  controller.abort();assert.equal(await second,false);assert.equal(frame,null);
});
