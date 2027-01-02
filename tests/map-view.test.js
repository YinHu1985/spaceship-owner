import test from 'node:test';
import assert from 'node:assert/strict';
import { createMapPreferences, MAP_VIEW_STORAGE_KEY, DEFAULT_MAP_PREFERENCES, DEFAULT_SECTOR_PREFERENCES, MAP_DISPLAY_PRESETS, normalizeMapPreferences, renderMapControls, setupMapViewport, nearestMapNode } from '../src/map-view.js';
import { createMapController } from '../src/ui/controllers/map-controller.js';

function storage(value){const values=new Map(value===undefined?[]:[[MAP_VIEW_STORAGE_KEY,value]]);return {values,getItem:key=>values.get(key),setItem:(key,next)=>values.set(key,next)};}
function cameraHarness({width=600,height=400,chartWidth=1000,chartHeight=700,zoom=1,autoFit=false,nodes=[],onSelectNode,onSelectSpace,kind,measureAnnotations=false}={}){
  const listeners=new Map(),changes=[],classes=new Set(),captures=[],annotationReads=[];let left=0,top=0;
  const stage={dataset:{mapWidth:String(chartWidth),mapHeight:String(chartHeight)},style:{},querySelectorAll:()=>nodes};
  const surface={style:{},querySelector:()=>stage,getBoundingClientRect:()=>({left:21+Math.max(0,(view.clientWidth-parseFloat(surface.style.width))/2)-view.scrollLeft,top:101+Math.max(0,(view.clientHeight-parseFloat(surface.style.height))/2)-view.scrollTop})};
  const view={dataset:{mapViewport:kind},clientWidth:width,clientHeight:height,clientLeft:1,clientTop:1,style:{setProperty(){}},classList:{add:className=>classes.add(className),remove:className=>classes.delete(className)},querySelector:()=>surface,getBoundingClientRect:()=>({left:20,top:100}),setPointerCapture(id){captures.push(id);},
    addEventListener(type,handler){listeners.set(type,handler);},removeEventListener(type){listeners.delete(type);},
    get scrollLeft(){return left;},set scrollLeft(value){left=Math.max(0,Math.min(Math.max(0,parseFloat(surface.style.width)-view.clientWidth),value));},
    get scrollTop(){return top;},set scrollTop(value){top=Math.max(0,Math.min(Math.max(0,parseFloat(surface.style.height)-view.clientHeight),value));},
  };
  if(measureAnnotations){
    stage.addEventListener=()=>{};stage.removeEventListener=()=>{};stage.closest=()=>view;
    stage.getBoundingClientRect=()=>{annotationReads.push({left:view.scrollLeft,top:view.scrollTop,transform:stage.style.transform});return {...surface.getBoundingClientRect(),width:parseFloat(surface.style.width),height:parseFloat(surface.style.height)};};
  }
  const controller=setupMapViewport(view,{zoom,autoFit,onZoom:(scale,options)=>changes.push({scale,...options}),onSelectNode,onSelectSpace});
  const fire=(type,properties={})=>{const event={type,detail:1,button:0,pointerId:1,pointerType:'mouse',clientX:0,clientY:0,target:{closest:()=>null},preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;},...properties};listeners.get(type)?.(event);return event;};
  return {view,surface,stage,controller,changes,listeners,classes,captures,annotationReads,fire};
}

test('annotations measure the completed zoom anchor and the final resize frame exactly once',t=>{
  const original=globalThis.ResizeObserver;let resized;
  globalThis.ResizeObserver=class{constructor(callback){resized=callback;}observe(){}disconnect(){}};
  t.after(()=>{if(original===undefined)delete globalThis.ResizeObserver;else globalThis.ResizeObserver=original;});
  const h=cameraHarness({measureAnnotations:true});
  assert.equal(h.annotationReads.length,1);resized();assert.equal(h.annotationReads.length,1,'initial observer notification must not duplicate layout');
  h.view.scrollLeft=140;h.view.scrollTop=80;h.fire('scroll');h.annotationReads.length=0;
  h.controller.setZoom(1.6,{anchor:{x:301,y:281}});
  assert.deepEqual(h.annotationReads,[{left:h.view.scrollLeft,top:h.view.scrollTop,transform:'scale(1.6)'}]);
  assert.notEqual(h.view.scrollLeft,140);
  h.annotationReads.length=0;h.view.clientWidth=500;h.view.clientHeight=300;resized();
  assert.deepEqual(h.annotationReads,[{left:h.view.scrollLeft,top:h.view.scrollTop,transform:'scale(1.6)'}]);
  h.controller.destroy();
  const fit=cameraHarness({autoFit:true,width:1024,height:900,measureAnnotations:true});
  assert.equal(fit.controller.getZoom(),1);fit.annotationReads.length=0;
  fit.view.clientHeight=800;resized();
  assert.equal(fit.controller.getZoom(),1);assert.equal(fit.annotationReads.length,1,'same-scale fit still reclamps labels after the frame changes');
  fit.controller.destroy();
});

test('pan and pinch defer annotation measurements until the last pointer is released',()=>{
  const h=cameraHarness({measureAnnotations:true});h.annotationReads.length=0;
  h.fire('pointerdown',{clientX:250,clientY:300});h.fire('pointermove',{clientX:210,clientY:280});h.fire('pointermove',{clientX:180,clientY:260});
  assert.equal(h.annotationReads.length,0);h.fire('pointerup');
  assert.equal(h.annotationReads.length,1);h.fire('lostpointercapture');assert.equal(h.annotationReads.length,1);
  h.annotationReads.length=0;
  h.fire('pointerdown',{pointerType:'touch',pointerId:1,clientX:200,clientY:300});h.fire('pointerdown',{pointerType:'touch',pointerId:2,clientX:400,clientY:300});
  h.fire('pointermove',{pointerType:'touch',pointerId:2,clientX:450,clientY:300});h.fire('pointermove',{pointerType:'touch',pointerId:2,clientX:500,clientY:300});
  assert.equal(h.annotationReads.length,0);h.fire('pointerup',{pointerType:'touch',pointerId:1});assert.equal(h.annotationReads.length,0);
  h.fire('pointerup',{pointerType:'touch',pointerId:2});
  assert.deepEqual(h.annotationReads,[{left:h.view.scrollLeft,top:h.view.scrollTop,transform:h.stage.style.transform}]);
  h.fire('lostpointercapture',{pointerType:'touch',pointerId:2});assert.equal(h.annotationReads.length,1);
});

test('native scroll settles once while zoom scroll events, explicit refresh and destroyed cameras do not duplicate work',async()=>{
  const wait=()=>new Promise(resolve=>setTimeout(resolve,105));
  const h=cameraHarness({measureAnnotations:true});h.annotationReads.length=0;
  h.view.scrollLeft=30;h.fire('scroll');h.view.scrollLeft=80;h.fire('scroll');h.view.scrollTop=60;h.fire('scroll');
  assert.equal(h.annotationReads.length,0);await wait();
  assert.deepEqual(h.annotationReads,[{left:80,top:60,transform:'scale(1)'}]);
  h.annotationReads.length=0;h.controller.setZoom(1.4);h.fire('scroll');await wait();
  assert.equal(h.annotationReads.length,1,'native scroll events from a completed zoom use its existing measurement');
  h.annotationReads.length=0;h.view.scrollLeft+=30;h.fire('scroll');h.controller.refreshAnnotations();await wait();
  assert.equal(h.annotationReads.length,1,'an explicit refresh cancels the pending settle');
  h.annotationReads.length=0;h.view.scrollTop+=30;h.fire('scroll');h.controller.destroy();await wait();
  assert.equal(h.annotationReads.length,0,'destroy cancels queued annotation reads');
});

test('scroll settling waits for an active pan to finish',async()=>{
  const h=cameraHarness({measureAnnotations:true});h.annotationReads.length=0;
  h.fire('pointerdown',{clientX:250,clientY:300});h.fire('pointermove',{clientX:200,clientY:250});h.fire('scroll');
  await new Promise(resolve=>setTimeout(resolve,105));assert.equal(h.annotationReads.length,0);
  h.fire('pointerup');assert.equal(h.annotationReads.length,1);h.controller.destroy();
});

function mapNode(id,left,top,{width=40,height=40,disabled=false,sector=false}={}){
  return {dataset:sector?{sectorSelect:id}:{node:id},disabled,matches:selector=>selector==='[data-node],[data-sector-select]',getBoundingClientRect:()=>({left,top,width,height})};
}

test('overlapping node hit boxes pick the nearest screen center independent of DOM ordering',()=>{
  const first=mapNode('n1',100,200),second=mapNode('n2',120,200),disabled=mapNode('n0',107,200,{disabled:true});
  assert.equal(nearestMapNode([second,disabled,first],{x:128,y:220}),first);
  assert.equal(nearestMapNode([first,second,disabled],{x:136,y:220}),second);
  assert.equal(nearestMapNode([second,first],{x:130,y:220}),first);
  assert.equal(nearestMapNode([first,second],{x:130,y:220}),first);
  assert.equal(nearestMapNode([first,second],{x:99,y:220}),null,'proximity outside actual hit boxes must not select anything');
  assert.equal(nearestMapNode([disabled],{x:127,y:220}),null);
  assert.equal(nearestMapNode([mapNode('1',10,10,{sector:true})],{x:30,y:30}).dataset.sectorSelect,'1');
});

test('pointer selection redirects overlapping map nodes once while keyboard and UI buttons retain native handlers',()=>{
  const first=mapNode('n1',100,200),second=mapNode('n2',120,200),selections=[];
  const h=cameraHarness({nodes:[second,first],onSelectNode:node=>selections.push(node)});
  const click=h.fire('click',{clientX:128,clientY:220,target:{closest:()=>second}});
  assert.deepEqual(selections,[first]);assert.equal(click.prevented,true);assert.equal(click.stopped,true);
  assert.equal(h.fire('click',{detail:0,clientX:128,clientY:220,target:{closest:()=>second}}).prevented,undefined);
  assert.equal(h.fire('click',{clientX:128,clientY:220,target:{closest:()=>({tagName:'BUTTON'})}}).prevented,undefined);
  assert.equal(h.fire('click',{clientX:80,clientY:180}).prevented,undefined);
  assert.deepEqual(selections,[first]);
  const native=cameraHarness({nodes:[first]});
  assert.equal(native.fire('click',{clientX:120,clientY:220,target:{closest:()=>first}}).prevented,undefined);
});

test('mouse and touch drags can start on map nodes and retain a fixed seven-pixel screen threshold',()=>{
  for(const pointerType of ['mouse','touch'])for(const zoom of [.15,2.4]){
    const node=mapNode('n1',100,200),selections=[],h=cameraHarness({zoom,nodes:[node],onSelectNode:selected=>selections.push(selected)}),target={closest:()=>node};
    h.fire('pointerdown',{pointerType,clientX:120,clientY:220,target});assert.equal(h.captures.length,0);
    h.fire('pointermove',{pointerType,clientX:123,clientY:224,target});assert.equal(h.captures.length,0);
    h.fire('pointerup',{pointerType});h.fire('click',{clientX:123,clientY:224,target});assert.deepEqual(selections,[node]);
    h.fire('pointerdown',{pointerType,clientX:120,clientY:220,target});
    h.fire('pointermove',{pointerType,clientX:128,clientY:220,target});assert.equal(h.captures.length,1);
    h.fire('pointerup',{pointerType});assert.equal(h.fire('click',{clientX:128,clientY:220,target}).prevented,true);
    assert.deepEqual(selections,[node]);
  }
});

test('the viewport takes over implicit touch capture without dropping the rest of a pan',()=>{
  for(const kind of ['local','sectors']){
    const h=cameraHarness({kind,zoom:1.6,measureAnnotations:true});
    const touch={pointerType:'touch',pointerId:7,clientX:250,clientY:290};
    h.view.scrollLeft=100;h.view.scrollTop=100;h.annotationReads.length=0;
    h.view.hasPointerCapture=id=>h.captures.includes(id);
    h.fire('pointerdown',touch);
    h.fire('pointermove',{...touch,clientX:235,clientY:275});
    // Browsers implicitly capture on the child, then bubble its loss to the new owner.
    h.fire('lostpointercapture',{...touch,target:h.stage});
    h.fire('pointermove',{...touch,clientX:110,clientY:150,target:h.view});
    assert.deepEqual([h.view.scrollLeft,h.view.scrollTop],[240,240]);
    assert.equal(h.classes.has('is-panning'),true);assert.equal(h.annotationReads.length,0);
    h.view.hasPointerCapture=()=>false;
    h.fire('lostpointercapture',{...touch,target:h.view});
    h.fire('pointermove',{...touch,clientX:70,clientY:110});
    assert.deepEqual([h.view.scrollLeft,h.view.scrollTop],[240,240]);
    assert.equal(h.classes.has('is-panning'),false);assert.equal(h.annotationReads.length,1);
    h.controller.destroy();
  }
});

test('a fresh primary touch recovers a pan if the browser interrupted the previous gesture',()=>{
  const h=cameraHarness(),touch={pointerType:'touch',isPrimary:true,clientX:250,clientY:290};
  h.fire('pointerdown',touch);h.fire('pointermove',{...touch,clientX:200});
  // The page lost the last pointerup. The new primary finger is the only active touch.
  h.fire('pointerdown',{...touch,pointerId:2});
  h.fire('pointermove',{...touch,pointerId:2,clientX:210});
  assert.equal(h.controller.getZoom(),1);assert.equal(h.view.scrollLeft,90);
  h.fire('pointercancel',{...touch,pointerId:2});
  assert.equal(h.classes.has('is-panning'),false);
  h.controller.destroy();
});

test('a pan reverses immediately at the chart edge without unwinding overshoot',()=>{
  const h=cameraHarness(),touch={pointerType:'touch',clientX:250,clientY:290};
  h.view.scrollLeft=15;h.view.scrollTop=285;
  h.fire('pointerdown',touch);
  h.fire('pointermove',{...touch,clientX:350,clientY:190});
  assert.deepEqual([h.view.scrollLeft,h.view.scrollTop],[0,300]);
  h.fire('pointermove',{...touch,clientX:345,clientY:195});
  assert.deepEqual([h.view.scrollLeft,h.view.scrollTop],[5,295]);
  h.fire('pointerup',touch);h.controller.destroy();
});

test('map display and zoom preferences are bounded and persist separately for both charts',()=>{
  const source=storage();source.values.set('frontier-drifter-save','keep voyage');
  const preferences=createMapPreferences(source);
  assert.deepEqual(preferences.get('local'),DEFAULT_MAP_PREFERENCES);
  preferences.update('local',{zoom:8,autoFit:false,...MAP_DISPLAY_PRESETS.clean});
  assert.equal(preferences.get('local').zoom,2.4);assert.equal(preferences.get('local').autoFit,false);
  assert.deepEqual(preferences.get('sectors'),DEFAULT_SECTOR_PREFERENCES);
  preferences.update('sectors',{zoom:-2,names:'all'});
  assert.equal(preferences.get('sectors').zoom,.15);
  const read=preferences.get('local');read.markers=true;assert.equal(preferences.get('local').markers,false);
  assert.deepEqual(createMapPreferences(source).get('local'),preferences.get('local'));
  assert.equal(source.values.get('frontier-drifter-save'),'keep voyage');
});

test('both maps upgrade legacy defaults and persist individual layer switches across presets',()=>{
  const old=JSON.stringify({instance:{names:'none',zoom:1.4,resources:false},local:{names:'focus'},sectors:{resources:false}});
  const source=storage(old),prefs=createMapPreferences(source);
  assert.equal(source.getItem(MAP_VIEW_STORAGE_KEY),old);
  assert.equal(prefs.get('instance').resources,false);
  assert.equal(prefs.get('instance').names,'none');
  assert.equal(prefs.get('local').names,'all');
  for(const kind of ['local','instance']){
    for(const key of ['ports','gates','surveys','resources','rifts']){
      const before=prefs.get(kind);
      assert.deepEqual(prefs.update(kind,{[key]:false}),{...before,[key]:false});
      for(const preset of Object.values(MAP_DISPLAY_PRESETS))prefs.update(kind,preset);
      prefs.update(kind,{zoom:.5,autoFit:false,names:'focus'});
      assert.equal(prefs.get(kind)[key],false);
      assert.deepEqual(createMapPreferences(source).get(kind),prefs.get(kind));
    }
  }
  assert.deepEqual(prefs.update('sectors',{resources:true}),DEFAULT_SECTOR_PREFERENCES);
  assert.equal(createMapPreferences(storage('{"instance":{"resources":"false"}}')).get('instance').resources,true);
});

test('the resource key updates the live stage without moving the flight or read-only camera',()=>{
  const prefs=createMapPreferences(null);
  prefs.update('local',{zoom:1.4,autoFit:false,routes:false});
  const state={campaign:{config:{ruleset:'open'}},map:{currentId:'n0'},day:10};
  const ui={page:'map',mapView:'local',node:'n3',serviceOrigin:{page:'map',viewerZoom:{local:{zoom:.85,autoFit:false}}}};
  const button=Object.assign(new EventTarget(),{dataset:{mapAction:'resources'},setAttribute(key,value){this[key]=value;}});
  const h=cameraHarness({kind:'local',measureAnnotations:true});
  h.controller.destroy();
  h.stage.setAttribute=(key,value)=>{h.stage[key]=value;};
  h.view.closest=()=>null;
  h.view.querySelector=selector=>({'[data-map-stage]':h.stage,'[data-map-surface]':h.surface}[selector]);
  const elements={'[data-map-viewport="local"]':h.view,'[data-map-action="resources"]':button};
  const controller=createMapController({
    getState:()=>state,getUI:()=>ui,preferences:prefs,
    document:{querySelector:key=>elements[key],querySelectorAll:key=>key==='[data-map-action]'?[button]:[]},
    render:()=>assert.fail('the resource toggle must preserve the mounted chart'),
  });
  try {
    const before=structuredClone({state,ui});
    controller.bind();
    assert.equal(button['aria-pressed'],'true');
    h.view.scrollLeft=85;h.view.scrollTop=75;
    h.annotationReads.length=0;
    button.dispatchEvent(new Event('click'));
    assert.equal(button['aria-pressed'],'false');
    assert.equal(h.stage['data-map-resources'],'false');
    assert.deepEqual(h.annotationReads,[{left:85,top:75,transform:'scale(0.85)'}]);
    assert.deepEqual({state,ui},before);
    assert.equal(prefs.get('local').zoom,1.4);
    assert.equal(prefs.get('local').routes,false);
    ui.serviceOrigin=null;
    controller.bind();
    assert.equal(h.stage['data-map-resources'],'false');
    button.dispatchEvent(new Event('click'));
    assert.equal(h.stage['data-map-resources'],'true');
    assert.equal(button['aria-pressed'],'true');
    assert.equal(h.stage.style.transform,'scale(1.4)');
    // A different campaign uses the same legend and display settings.
    state.campaign.config={ruleset:'invasion',fogOfWar:true};
    controller.bind();
    assert.equal(h.stage.style.transform,'scale(1.4)');
    assert.equal(h.stage['data-map-routes'],'false');
    button.dispatchEvent(new Event('click'));
    assert.equal(h.stage['data-map-resources'],'false');
    assert.equal(prefs.get('local').resources,false);
    assert.equal(prefs.get('instance').resources,true);
    // An obsolete control cannot change preferences on an unrelated chart.
    for(const type of ['sectors','instance']){
      ui.mapView=type==='sectors'?'sectors':'local';
      state.map=type==='instance'?{instanceId:'instance:1'}:{};
      state.campaign.config.ruleset='open';
      delete h.stage['data-map-resources'];
      controller.bind();
      button.dispatchEvent(new Event('click'));
      assert.equal(h.stage['data-map-resources'],undefined);
      assert.equal(prefs.get('instance').resources,true);
      assert.equal(prefs.get('local').resources,false);
    }
  } finally {controller.destroy();}
});

test('invalid or unavailable settings retain safe display defaults without writing during reads',()=>{
  for(const value of ['broken','null','[]','true','{"local":{"zoom":"2","names":"bad","markers":1,"autoFit":"false"}}']){
    const source=storage(value),preferences=createMapPreferences(source);
    assert.deepEqual(preferences.get('local'),DEFAULT_MAP_PREFERENCES);assert.equal(source.values.get(MAP_VIEW_STORAGE_KEY),value);
  }
  const unavailable={getItem(){throw new Error('blocked');},setItem(){throw new Error('full');}};
  const preferences=createMapPreferences({storage:unavailable});
  assert.equal(preferences.update('local',{names:'none'}).names,'none');
  assert.deepEqual(normalizeMapPreferences({zoom:Infinity}),DEFAULT_MAP_PREFERENCES);
});

test('map controls expose zoom, fit and independent overlays for each chart',()=>{
  for(const kind of ['local','sectors']){
    const html=renderMapControls(kind,{...DEFAULT_MAP_PREFERENCES,...MAP_DISPLAY_PRESETS.clean});
    for(const action of ['zoom-out','zoom-reset','zoom-in','fit','preset'])assert.match(html,new RegExp(`data-map-action="${action}"`));
    for(const option of ['names','markers','difficulty','routes','regions'])assert.match(html,new RegExp(`data-map-option="${option}"`));
    assert.match(html,new RegExp(`data-map-controls="${kind}"`));
    assert.match(html,/value="none" selected/);assert.doesNotMatch(html,/ checked/);assert.doesNotMatch(html,/data-action=/);
  }
});

test('zoom keeps the world point under its anchor while accounting for viewport borders and scroll',()=>{
  const h=cameraHarness();h.view.scrollLeft=140;h.view.scrollTop=80;
  const anchor={x:301,y:281},before=h.surface.getBoundingClientRect();
  const world={x:anchor.x-before.left,y:anchor.y-before.top};
  h.controller.setZoom(1.6,{anchor});
  const after=h.surface.getBoundingClientRect();
  assert.ok(Math.abs(after.left+world.x*1.6-anchor.x)<.001);
  assert.ok(Math.abs(after.top+world.y*1.6-anchor.y)<.001);
  assert.deepEqual(h.changes,[{scale:1.6,autoFit:false}]);
  assert.equal(h.stage.style.transform,'scale(1.6)');
});

test('fit fills both narrow and wide viewports and manual zoom releases automatic fit',()=>{
  const h=cameraHarness({autoFit:true,width:372,height:465,chartWidth:1315,chartHeight:947});
  assert.equal(h.controller.getZoom(),.265);assert.equal(h.controller.getAutoFit(),true);assert.equal(h.changes.length,0);
  assert.ok(parseFloat(h.surface.style.width)<=h.view.clientWidth);
  h.controller.setZoom(h.controller.getZoom());assert.equal(h.controller.getAutoFit(),false);assert.deepEqual(h.changes.at(-1),{scale:.265,autoFit:false});
  h.view.clientWidth=1569;h.view.clientHeight=774;
  h.controller.fit();assert.equal(h.controller.getZoom(),.792);assert.equal(h.controller.getAutoFit(),true);
  const exact=cameraHarness({width:1024,height:724});
  exact.controller.fit();assert.deepEqual(exact.changes,[{scale:1,autoFit:true}],'fit persists even when its scale already matches');
});

test('resize keeps manually zoomed world center while an automatic fit follows its new frame',t=>{
  const original=globalThis.ResizeObserver;let resized,disconnected=false;
  globalThis.ResizeObserver=class{constructor(callback){resized=callback;}observe(){}disconnect(){disconnected=true;}};
  t.after(()=>{if(original===undefined)delete globalThis.ResizeObserver;else globalThis.ResizeObserver=original;});
  const h=cameraHarness();h.view.scrollLeft=140;h.view.scrollTop=80;h.fire('scroll');
  h.view.clientWidth=500;h.view.clientHeight=300;resized();
  assert.equal(h.view.scrollLeft,190);assert.equal(h.view.scrollTop,130);
  h.controller.fit();h.view.clientWidth=900;h.view.clientHeight=650;resized();
  assert.equal(h.controller.getZoom(),.876);assert.equal(h.controller.getAutoFit(),true);
  h.controller.destroy();assert.equal(disconnected,true);assert.equal(h.listeners.size,0);
});

test('resize transitions from centered margins into scrolling without losing the chart center',t=>{
  const original=globalThis.ResizeObserver;let resized;
  globalThis.ResizeObserver=class{constructor(callback){resized=callback;}observe(){}disconnect(){}};
  t.after(()=>{if(original===undefined)delete globalThis.ResizeObserver;else globalThis.ResizeObserver=original;});
  const h=cameraHarness({width:1200,height:900});
  h.view.clientWidth=600;h.view.clientHeight=400;resized();
  assert.equal(h.view.scrollLeft,200);assert.equal(h.view.scrollTop,150);
  h.view.scrollLeft=400;h.view.scrollTop=300;h.fire('scroll');
  h.view.clientWidth=800;h.view.clientHeight=600;
  // Browsers clamp native scrolling immediately after the frame grows.
  h.view.scrollLeft=h.view.scrollLeft;h.view.scrollTop=h.view.scrollTop;h.fire('scroll');resized();
  assert.equal(h.view.scrollLeft,200);assert.equal(h.view.scrollTop,100);
  h.view.clientWidth=1200;h.view.clientHeight=900;resized();
  assert.equal(h.view.scrollLeft,0);assert.equal(h.view.scrollTop,0);
  h.controller.destroy();
});

test('initial resize observation preserves restored or programmatically centered scrolling',t=>{
  const original=globalThis.ResizeObserver;let resized;
  globalThis.ResizeObserver=class{constructor(callback){resized=callback;}observe(){}disconnect(){}};
  t.after(()=>{if(original===undefined)delete globalThis.ResizeObserver;else globalThis.ResizeObserver=original;});
  const h=cameraHarness({zoom:.97});
  // Main restores navigation focus after setup, before the browser delivers a scroll event.
  h.view.scrollLeft=100;h.view.scrollTop=200;resized();
  assert.equal(h.view.scrollLeft,100);assert.equal(h.view.scrollTop,200);
  h.view.clientWidth=500;h.view.clientHeight=300;resized();
  assert.equal(h.view.scrollLeft,150);assert.equal(h.view.scrollTop,250);
  h.controller.destroy();
});

test('a resize before the first scroll event preserves the programmatically centered location',t=>{
  const original=globalThis.ResizeObserver;let resized;
  globalThis.ResizeObserver=class{constructor(callback){resized=callback;}observe(){}disconnect(){}};
  t.after(()=>{if(original===undefined)delete globalThis.ResizeObserver;else globalThis.ResizeObserver=original;});
  const h=cameraHarness({kind:'local',chartWidth:2000,chartHeight:1440,width:780,height:420,zoom:1.5});
  h.view.scrollLeft=parseFloat(h.surface.style.width)*.65-390;
  h.view.scrollTop=parseFloat(h.surface.style.height)*.55-210;
  h.controller.refreshAnnotations();
  h.view.clientWidth=770;h.view.clientHeight=410;resized();
  assert.ok(Math.abs(h.view.scrollLeft+385-parseFloat(h.surface.style.width)*.65)<.01);
  assert.ok(Math.abs(h.view.scrollTop+205-parseFloat(h.surface.style.height)*.55)<.01);
  h.controller.destroy();
});

test('dragging blank chart space pans without clicking a node while simple taps remain intact',()=>{
  const h=cameraHarness();h.view.scrollLeft=100;h.view.scrollTop=100;
  h.fire('pointerdown',{clientX:200,clientY:220});h.fire('pointermove',{clientX:170,clientY:200});
  assert.equal(h.view.scrollLeft,130);assert.equal(h.view.scrollTop,120);assert.equal(h.classes.has('is-panning'),true);
  h.fire('pointerup');assert.equal(h.classes.has('is-panning'),false);
  const afterDrag=h.fire('click');assert.equal(afterDrag.prevented,true);assert.equal(afterDrag.stopped,true);
  h.fire('pointerdown',{clientX:200,clientY:220});h.fire('pointerup');assert.equal(h.fire('click').prevented,undefined);
  const left=h.view.scrollLeft;
  h.fire('pointerdown',{clientX:200,clientY:220,target:{closest:()=>({tagName:'BUTTON'})}});h.fire('pointermove',{clientX:140,clientY:180});
  assert.equal(h.view.scrollLeft,left);
});

test('a drag released outside the chart cannot consume the next deliberate destination click',()=>{
  const h=cameraHarness();
  h.fire('pointerdown',{clientX:200,clientY:220});h.fire('pointermove',{clientX:170,clientY:200});h.fire('pointerup');
  // No click was dispatched for that release. The next node pointerdown starts a new gesture.
  h.fire('pointerdown',{clientX:220,clientY:240,target:{closest:()=>({tagName:'BUTTON'})}});h.fire('pointerup');
  assert.equal(h.fire('click').prevented,undefined);
});

test('two touch points pinch zoom without accidentally activating a destination',()=>{
  const node=mapNode('n1',180,280),selected=[],h=cameraHarness({nodes:[node],onSelectNode:item=>selected.push(item)});
  h.fire('pointerdown',{pointerType:'touch',pointerId:1,clientX:200,clientY:300,target:{closest:()=>node}});
  h.fire('pointerdown',{pointerType:'touch',pointerId:2,clientX:400,clientY:300});
  h.fire('pointermove',{pointerType:'touch',pointerId:2,clientX:500,clientY:300});
  assert.equal(h.controller.getZoom(),1.5);
  h.fire('pointerup',{pointerType:'touch',pointerId:1});h.fire('pointerup',{pointerType:'touch',pointerId:2});
  assert.equal(h.fire('click',{clientX:200,clientY:300,target:{closest:()=>node}}).prevented,true);assert.deepEqual(selected,[]);
});

test('pinch continues with the remaining pair after a third finger joins and one finger lifts',()=>{
  const h=cameraHarness();
  h.fire('pointerdown',{pointerType:'touch',pointerId:1,clientX:200,clientY:300});
  h.fire('pointerdown',{pointerType:'touch',pointerId:2,clientX:400,clientY:300});
  h.fire('pointerdown',{pointerType:'touch',pointerId:3,clientX:500,clientY:300});
  h.fire('pointerup',{pointerType:'touch',pointerId:1});
  h.fire('lostpointercapture',{pointerType:'touch',pointerId:1});
  h.fire('pointermove',{pointerType:'touch',pointerId:3,clientX:550,clientY:300});
  assert.equal(h.controller.getZoom(),1.5);
  h.fire('pointerup',{pointerType:'touch',pointerId:2});h.fire('pointerup',{pointerType:'touch',pointerId:3});
  h.controller.destroy();
});

test('reentering after a mouse release outside the chart does not start a phantom drag',()=>{
  const node=mapNode('n1',100,200),h=cameraHarness({nodes:[node]});
  h.view.scrollLeft=100;h.view.scrollTop=100;
  h.fire('pointerdown',{clientX:120,clientY:220,target:{closest:()=>node},buttons:1});
  // A node press has not captured the pointer yet; release outside never reaches the viewport.
  h.fire('pointermove',{clientX:180,clientY:280,buttons:0});
  assert.equal(h.view.scrollLeft,100);assert.equal(h.view.scrollTop,100);
  assert.equal(h.classes.has('is-panning'),false);
  h.controller.destroy();
});

test('fit includes the largest 120-system chart on a narrow phone viewport',()=>{
  const chartWidth=Math.ceil(Math.sqrt(120)*135),chartHeight=Math.round(chartWidth*.72);
  for(const width of [350,288]){
    const h=cameraHarness({autoFit:true,width,height:440,chartWidth,chartHeight});
    assert.ok(parseFloat(h.surface.style.width)<=width,`${width}px viewport must contain the whole chart`);
    assert.ok(parseFloat(h.surface.style.height)<=440);
    assert.equal(h.controller.getAutoFit(),true);h.controller.destroy();
  }
});

test('local fit covers the available aspect without stretching the spiral overview',()=>{
  const options={width:1100,height:520,autoFit:true};
  const local=cameraHarness({...options,kind:'local'}),galaxy=cameraHarness({...options,kind:'sectors'});
  const aspect=h=>parseFloat(h.stage.style.width)/parseFloat(h.stage.style.height);
  assert.ok(Math.abs(aspect(local)-options.width/options.height)<0.01);
  assert.equal(aspect(galaxy),1000/700);
  assert.ok(parseFloat(local.surface.style.width)>1000);
  local.controller.destroy();galaxy.controller.destroy();
});

test('an intentional click on empty space closes the menu, while panning and keyboard clicks leave it open',()=>{
  let dismissed=0;
  const h=cameraHarness({onSelectNode(){},onSelectSpace(){dismissed++;}});
  h.fire('pointerdown',{clientX:300,clientY:240});
  h.fire('pointermove',{clientX:210,clientY:204});h.fire('pointerup');
  h.fire('click');h.fire('click',{detail:0});assert.equal(dismissed,0);
  h.fire('click',{target:{closest:()=>({tagName:'BUTTON'})}});assert.equal(dismissed,0);
  h.fire('click');assert.equal(dismissed,1);
  h.controller.destroy();
});
