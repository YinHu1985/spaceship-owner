import test from 'node:test';
import assert from 'node:assert/strict';
import {planMapLabels,createMapAnnotations} from '../src/map-labels.js';

function item(id,x=0,flags={}){
  return {id,x,y:100,labelBox:{x:x+38,y:90,width:110,height:22},markerBox:{x:x+12,y:68,width:22,height:22},difficultyBox:{x:x+12,y:112,width:20,height:20},...flags};
}
const byId=plan=>Object.fromEntries(plan.nodes.map(node=>[node.id,node]));

test('zoom reveals ordinary information progressively while keeping focused names available',()=>{
  const items=[item('selected',0,{selected:true}),item('port',220,{important:true}),item('ordinary',440)];
  const compact=byId(planMapLabels(items,{zoom:.25,names:'all',difficulty:true,regions:true}));
  assert.equal(compact.selected.label,true);assert.equal(compact.selected.marker,true);assert.equal(compact.selected.secondary,false);
  assert.equal(compact.port.label,false);assert.equal(compact.port.marker,false);assert.equal(compact.ordinary.marker,false);
  const middle=byId(planMapLabels(items,{zoom:.7,names:'all',difficulty:true}));
  assert.equal(middle.port.label,true);assert.equal(middle.port.marker,true);assert.equal(middle.ordinary.label,false);assert.equal(middle.ordinary.marker,false);
  const close=byId(planMapLabels(items,{zoom:1.2,names:'all',difficulty:true}));
  for(const node of Object.values(close)){assert.equal(node.label,true);assert.equal(node.marker,true);assert.equal(node.difficulty,true);}
  assert.equal(close.selected.secondary,true);assert.equal(close.ordinary.secondary,false);
});

test('manual display switches remain hard limits even for a selected or hovered destination',()=>{
  const items=[item('selected',0,{selected:true,focused:true,current:true,important:true})];
  for(const zoom of [.25,1,2.4]){
    const plan=planMapLabels(items,{zoom,names:'none',markers:false,difficulty:false,regions:false});
    assert.deepEqual(plan,{nodes:[{id:'selected',label:false,marker:false,difficulty:false,secondary:false}],regions:false});
  }
  const focus=byId(planMapLabels([item('ordinary',0),item('current',220,{current:true})],{zoom:2.4,names:'focus'}));
  assert.equal(focus.ordinary.label,false);assert.equal(focus.current.label,true);
});

test('colliding names resolve by focused, selected, current and important priority without changing inputs',()=>{
  const box={x:0,y:0,width:100,height:24};
  const items=[item('ordinary',0,{labelBox:box}),item('current',0,{current:true,labelBox:box}),item('selected',0,{selected:true,labelBox:box}),item('hovered',0,{focused:true,labelBox:box})];
  const before=structuredClone(items),plan=planMapLabels(items,{zoom:1.4,names:'all',markers:false});
  assert.deepEqual(plan.nodes.filter(node=>node.label).map(node=>node.id),['hovered']);
  assert.deepEqual(items,before);
  assert.deepEqual(byId(planMapLabels([...items].reverse(),{zoom:1.4,names:'all',markers:false})),byId(plan));
  const onlyCurrent=byId(planMapLabels(items.filter(node=>!node.focused&&!node.selected),{zoom:1.4,names:'all',markers:false}));
  assert.equal(onlyCurrent.current.label,true);assert.equal(onlyCurrent.ordinary.label,false);
});

test('annotation collision checks cover markers and difficulty independently, including neighboring bodies',()=>{
  const items=[item('primary',0,{selected:true}),item('other',220,{markerBox:{x:50,y:92,width:22,height:22},difficultyBox:{x:50,y:94,width:20,height:20}})];
  const plan=byId(planMapLabels(items,{zoom:1.5,names:'all',difficulty:true}));
  assert.equal(plan.primary.label,true);assert.equal(plan.other.label,true);assert.equal(plan.other.marker,false);assert.equal(plan.other.difficulty,false);
  const obstacle=item('obstacle',90,{labelBox:{x:350,y:90,width:110,height:22}});
  const blocked=byId(planMapLabels([item('name'),obstacle],{zoom:1.5,names:'all',markers:false}));
  assert.equal(blocked.name.label,false,'ordinary names avoid covering nearby stars');
});

test('equal-priority labels use stable identity and region notes require sufficient magnification',()=>{
  const items=[item('b',0,{labelBox:{x:0,y:0,width:110,height:22}}),item('a',0,{labelBox:{x:0,y:0,width:110,height:22}})];
  const plan=planMapLabels(items,{zoom:1.5,names:'all',markers:false,kind:'sectors'});
  assert.deepEqual(plan.nodes.filter(node=>node.label).map(node=>node.id),['a']);
  assert.equal(planMapLabels([],{zoom:.5,regions:true}).regions,false);
  assert.equal(planMapLabels([],{zoom:1,regions:true}).regions,true);
  assert.doesNotThrow(()=>createMapAnnotations(null).refresh());
  assert.doesNotThrow(()=>createMapAnnotations({}).destroy());
});

function annotationHarness({withSignals=false}={}){
  const listeners=new Map(),bounds={left:0,top:0,right:120,bottom:120,width:120,height:120};
  const makeNode=(id,x,selected=false)=>{
    const label={style:{},getBoundingClientRect:()=>({left:x-95,top:46,width:110,height:24})};
    const body={getBoundingClientRect:()=>({left:x-7,top:53,width:14,height:14})};
    const node={dataset:{node:id},classList:{contains:name=>name==='selected'&&selected},label,
      getBoundingClientRect:()=>({left:x-20,top:40,width:40,height:40}),
      querySelector:selector=>selector.includes('node-label')?label:selector.includes('region-art')?body:null,
      querySelectorAll:()=>withSignals?[{dataset:{},getBoundingClientRect:()=>({left:x+6,top:47,width:16,height:14})}]:[],
      closest:()=>node};
    return node;
  };
  const nodes=[makeNode('n0',10,true),makeNode('n1',35)];
  const stage={dataset:{mapNames:'all',mapMarkers:String(withSignals),mapDifficulty:'false',mapRegions:'true'},
    ownerDocument:{defaultView:{getComputedStyle:()=>({getPropertyValue:()=>'.25'})}},
    querySelectorAll:()=>nodes,getBoundingClientRect:()=>bounds,closest:()=>({getBoundingClientRect:()=>bounds}),
    addEventListener:(type,listener)=>listeners.set(type,listener),removeEventListener:type=>listeners.delete(type)};
  const controller=createMapAnnotations(stage);
  return{stage,nodes,controller,listeners};
}

test('DOM annotations keep edge focus labels inside the chart and use nearest-center hover',()=>{
  const h=annotationHarness();h.controller.refresh({zoom:.25});
  assert.equal(h.nodes[0].dataset.mapLabelVisible,'true');
  assert.equal(h.nodes[0].label.style.translate,'89px 0px','focused edge name moves inside the chart');
  assert.equal(h.nodes[1].dataset.mapLabelVisible,'false');assert.equal(h.stage.dataset.mapRegionsVisible,'false');
  h.listeners.get('pointermove')({pointerType:'mouse',clientX:25,clientY:60,target:h.nodes[0]});
  assert.equal(h.nodes[0].dataset.mapHovered,'false');assert.equal(h.nodes[1].dataset.mapHovered,'true');
  assert.equal(h.nodes[1].dataset.mapLabelVisible,'true','hover chooses the nearest center despite overlapping hit targets');
  assert.equal(h.nodes[0].dataset.mapLabelVisible,'false','the less immediate label yields its overlapping space');
  h.stage.dataset.mapNames='none';h.controller.refresh();
  assert.equal(h.nodes[1].dataset.mapLabelVisible,'false','hover cannot reopen a manually hidden layer');
  h.controller.destroy();assert.equal(h.listeners.size,0);
});

test('survey and fleet signals declutter independently while the current fleet stays visible',()=>{
  const boxes=[{x:62,y:95,width:14,height:12},{x:166,y:95,width:15,height:15}];
  const items=[item('focus',0,{selected:true,signalBoxes:[]}),item('site',175,{signalBoxes:boxes})];
  const plan=opts=>byId(planMapLabels(items,{names:'focus',zoom:.3,...opts})).site;
  assert.deepEqual(plan().signals,[false,true]);
  items[1].current=true;
  assert.deepEqual(plan().signals,[true,true]);
  assert.deepEqual(plan({markers:false}).signals,[false,false]);
});

test('the name of an edge star moves below its fleet when the horizontal label does not fit',()=>{
  const {controller,nodes}=annotationHarness({withSignals:true});
  const plan=controller.refresh({zoom:.3});
  assert.ok(plan.nodes[0].signals[0]);
  assert.ok(plan.nodes[0].label);
  assert.equal(nodes[0].label.style.translate,'89px 23px');
  controller.destroy();
});

test('hover, keyboard focus and selection never change a star name anchor near the viewport edge',()=>{
  const {stage,nodes,controller,listeners}=annotationHarness({withSignals:true});
  stage.getBoundingClientRect=()=>({left:-300,top:-150,right:280,bottom:210});
  const star=nodes[1];
  controller.refresh({zoom:1.3});
  const position=star.label.style.translate;
  listeners.get('pointermove')({pointerType:'mouse',clientX:35,clientY:60,target:star});
  assert.equal(star.dataset.mapHovered,'true');
  assert.equal(star.label.style.translate,position);
  listeners.get('pointerleave')();
  listeners.get('focusin')({target:star});
  assert.equal(star.label.style.translate,position);
  listeners.get('focusout')({relatedTarget:null});
  star.classList.contains=name=>name==='selected';
  controller.refresh();
  assert.equal(star.label.style.translate,position);
  controller.destroy();
});
