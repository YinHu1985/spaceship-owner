import test from 'node:test';
import assert from 'node:assert/strict';
import { CHART_SHAPES, getChartShape, normalizeCampaignConfig } from '../src/campaign.js';
import { renderNewGame } from '../src/main-menu.js';
import { createGame } from '../src/voyage.js';
import { createMenuController } from '../src/ui/controllers/menu-controller.js';
import { createUIState } from '../src/ui/model.js';

test('only open worlds offer the larger primary chart sizes and still default to 80',()=>{
  const sizeMenu=config=>renderNewGame(config).match(/<select id="voyage-size">(.+?)<\/select>/)[1];
  const sizes=config=>Array.from(sizeMenu(config).matchAll(/value="(\d+)"/g),match=>Number(match[1]));
  const open={ruleset:'open'};
  assert.deepEqual(sizes(open),[50,80,120,150,200]);
  assert.deepEqual(sizes({mode:'sectors'}),[15,30,50,80]);
  assert.deepEqual(sizes({mode:'single'}),[50,80,120]);
  assert.match(sizeMenu(open),/value="80" selected/);
  for(const sectorSize of sizes(open)){
    const options=sizeMenu({...open,sectorSize});
    assert.ok(options.includes(`value="${sectorSize}" selected`));
    assert.doesNotMatch(options,/undefined/);
  }
});

test('shape controls depend on chart size and leave multi-sector count editable',()=>{
  for(const sectorSize of [15,30]) {
    const html=renderNewGame({sectorSize});
    assert.doesNotMatch(html,/data-action="campaign-shape"/);
    assert.match(html,/每区 50 个地点起可选形状/);
  }
  const open=renderNewGame({ruleset:'open'});
  assert.match(open,/主星区形状/);
  assert.match(open,/双悬臂/);
  assert.match(open,/三悬臂/);
  assert.match(open,/四悬臂/);
  for(const config of [{ruleset:'open'},{mode:'single'},{sectorSize:50},{sectorSize:80}]) {
    const defaultHtml=renderNewGame(config);
    assert.match(defaultHtml,/data-shape="disk" aria-pressed="true"/);
    if(config.sectorSize)assert.match(defaultHtml,/id="voyage-count"/);
    for(const [chartShape,name] of Object.entries(CHART_SHAPES)){
      const html=renderNewGame({...config,chartShape});
      assert.equal((html.match(/data-action="campaign-shape"/g)||[]).length,6);
      assert.equal((html.match(/data-shape="\w+" aria-pressed="true"/g)||[]).length,1);
      assert.ok(html.includes(`data-shape="${chartShape}" aria-pressed="true"`));
      assert.ok(html.includes(name));
    }
  }
});

function setup(){
  let state=createGame(43),confirmation;
  const ui=createUIState(state);
  ui.screen='new';
  const fields={},buttons=Object.keys(CHART_SHAPES).map(shape=>({
    dataset:{shape},setAttribute(name,value){this[name]=value;},
  }));
  for(const id of ['#voyage-summary','#voyage-difficulty-preview','.voyage-starts','#voyage-pressure-config'])fields[id]={};
  const listeners={};
  const menu=createMenuController({
    getUI:()=>ui,window:{scrollTo(){}},render(){},playIntro(){},persist(){},
    document:{querySelector:key=>fields[key],querySelectorAll:()=>buttons,
      addEventListener:(event,listener)=>listeners[event]=listener},
    session:{hasSave:()=>true,replace:s=>state=s},
    host:{show(html,id){ui.modal=id;confirmation=html;},close(){}},map:{stop(){}},battle:{destroy(){},pause(){}},
    notify:msg=>assert.fail(msg),
  });
  menu.mount();
  const {actions}=menu;
  return {
    ui,fields,buttons,actions,
    resize:sectorSize=>{
      const target=fields['#voyage-size']={id:'voyage-size',value:String(sectorSize),dataset:{}};
      listeners.input({target});
    },
    mode:mode=>actions['campaign-mode']({dataset:{mode}}),
    rules:ruleset=>{
      actions['main-menu']();
      actions['new-'+ruleset]();
    },
    select:shape=>actions['campaign-shape']({dataset:{shape}}),
    confirmation:()=>confirmation,state:()=>state,
  };
}

test('each layout remembers its shape without passing it to small charts',()=>{
  const {ui,buttons,mode,rules,select}=setup();
  select('square');
  assert.equal(ui.newConfig.chartShape,undefined);
  mode('single');
  select('spiral3');
  assert.deepEqual(buttons.filter(b=>b['aria-pressed']==='true').map(b=>b.dataset.shape),['spiral3']);
  mode('sectors');
  assert.equal(ui.newConfig.chartShape,undefined);
  rules('open');
  assert.equal(getChartShape(1,ui.newConfig),'disk');
  select('ring');
  mode('single');
  assert.equal(ui.newConfig.mode,'sectors');
  rules('invasion');
  assert.equal(ui.newConfig.chartShape,undefined);
  mode('single');
  assert.equal(ui.newConfig.chartShape,'spiral3');
  rules('open');
  assert.equal(ui.newConfig.chartShape,'ring');
  select('__proto__');
  assert.equal(ui.newConfig.chartShape,'ring');
  select('disk');
  assert.equal(ui.newConfig.chartShape,undefined);
});

test('resizing multi-sector maps updates shape choices without losing other setup fields',()=>{
  const {ui,fields,resize,mode,select,actions,state}=setup();
  const pressure={preset:'custom',graceSteps:76,intervalSteps:3,restSteps:9};
  ui.newConfig=normalizeCampaignConfig({sectorCount:12,sectorSize:30,start:'salvage',fogOfWar:true,pressure});
  fields['#voyage-count']={value:'12',reportValidity:()=>true};
  const choices=fields['#voyage-multi-shape']={};
  resize(50);
  assert.match(choices.innerHTML,/data-shape="disk" aria-pressed="true"/);
  select('ring');
  resize(80);
  assert.match(choices.innerHTML,/data-shape="ring" aria-pressed="true"/);
  const worlds=ui.newConfig;
  mode('single');
  assert.equal(ui.newConfig.chartShape,undefined);
  select('spiral4');
  assert.equal(ui.newConfig.chartShape,'spiral4');
  mode('sectors');
  assert.deepEqual(ui.newConfig,worlds);
  resize(30);
  assert.equal(choices.innerHTML,'');
  assert.equal(ui.newConfig.chartShape,undefined);
  assert.equal(ui.newConfig.sectorCount,12);
  assert.equal(ui.newConfig.start,'salvage');
  assert.deepEqual(ui.newConfig.pressure,pressure);
  assert.equal(ui.newConfig.fogOfWar,true);
  resize(50);
  assert.match(choices.innerHTML,/data-shape="disk" aria-pressed="true"/);
  select('ring');
  actions['start-new-game']();
  actions['confirm-new-game']();
  assert.equal(getChartShape(1,state()),'ring');
  assert.equal(getChartShape(12,state()),'ring');
});

test('large open chart sizes retain the chosen shape across main menu visits and launch',()=>{
  const {ui,fields,resize,rules,select,actions,confirmation,state}=setup();
  rules('open');
  for(const id of ['#voyage-summary','#voyage-difficulty-preview','#voyage-pressure-config'])delete fields[id];
  select('spiral3');
  for(const size of [120,150,200]){
    resize(size);
    assert.equal(ui.newConfig.sectorSize,size);
    assert.equal(ui.newConfig.chartShape,'spiral3');
  }
  rules('invasion');
  assert.equal(ui.newConfig.sectorSize,15);
  rules('open');
  assert.equal(ui.newConfig.sectorSize,200);
  actions['start-new-game']();
  const summary=confirmation().replace(/<[^>]*>/g,' ');
  assert.match(summary,/主星区(?:规模)?\s*200\s*个地点/);
  assert.match(summary,/小星区(?:规模)?\s*3\s*×\s*30\s*个地点/);
  assert.match(summary,/三悬臂/);
  assert.equal(ui.newConfig.chartShape,'spiral3');
  actions['confirm-new-game']();
  assert.equal(state().map.nodes.length,200);
  assert.equal(getChartShape(1,state()),'spiral3');
  assert.equal(getChartShape(2,state()),'disk');
});

test('the selected shape survives size and start changes, confirmation and launch',()=>{
  for(const open of [true,false]){
    const {ui,fields,select,actions,confirmation,state}=setup();
    ui.newConfig=normalizeCampaignConfig(open?{ruleset:'open'}:{mode:'single'});
    const shape=open?'spiral4':'spiral2';
    select(shape);
    fields['#voyage-size']={value:open?'50':'120'};
    actions['campaign-start']({dataset:{start:'salvage'}});
    actions['start-new-game']();
    assert.match(confirmation(),open?/开放世界/:/逃亡模式/);
    assert.match(confirmation(),open?/四悬臂/:/双悬臂/);
    assert.equal(ui.newConfig.chartShape,shape);
    assert.equal(state().campaign.config.chartShape,undefined);
    actions['confirm-new-game']();
    assert.equal(getChartShape(1,state()),shape);
    if(open)assert.equal(getChartShape(2,state()),'disk');
    assert.equal(state().campaign.config.sectorSize,open?50:120);
    assert.equal(state().campaign.config.start,'salvage');
  }
});
