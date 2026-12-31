import test from 'node:test';
import assert from 'node:assert/strict';
import { getChartRules, normalizeCampaignConfig } from '../src/campaign.js';
import { renderNewGame } from '../src/main-menu.js';
import { validateState } from '../src/save-state.js';
import { createGame } from '../src/voyage.js';
import { createMenuController } from '../src/ui/controllers/menu-controller.js';
import { createUIState } from '../src/ui/model.js';
import { computeStats } from '../src/ship-stats.js';
import { getScanRange } from '../src/intel.js';
import { renderUpgradePage } from '../src/ui/views/commerce.js';
import { renderUpgrade } from '../src/ui/views/dialogs.js';
import { renderJournalContent } from '../src/ui/views/voyage-log.js';
import { campaignIntro } from '../src/ui/views/officer.js';

const invasion={fullExploration:true,fogOfWar:false};
const open={fullExploration:false,fogOfWar:true};
const controls={fullExploration:'voyage-full-exploration',fogOfWar:'voyage-no-fog'};
function checked(html,id){
  const input=html.match(new RegExp(`<input type="checkbox" id="${id}"[^>]*>`))?.[0];
  assert.ok(input,`Missing checkbox ${id}`);
  return input.includes(' checked');
}

test('open-world briefings and journal scans respect the two chart settings independently',()=>{
  for(const fullExploration of [true,false])for(const fogOfWar of [true,false]){
    const state=createGame(18,{ruleset:'open',fullExploration,fogOfWar});
    const intel=renderJournalContent(state,'rumors'), intro=campaignIntro(state).lines.map(line=>line.text).join('');
    assert.equal(intro.includes('航路传闻'),!fullExploration);
    assert.equal(intel.includes('扫描范围'),fogOfWar);
    assert.equal(intro.includes('抵达后再补全'),!fullExploration);
    assert.equal(intro.includes('飞出扫描范围'),fogOfWar);
  }
});

test('legacy voyages retain their chart defaults and reject malformed overrides',()=>{
  assert.deepEqual(getChartRules(),invasion);
  for(const [ruleset,defaults] of Object.entries({invasion,open})){
    const legacy=normalizeCampaignConfig({ruleset});
    assert.deepEqual(getChartRules(legacy),defaults);
    assert.deepEqual(normalizeCampaignConfig({ruleset,...defaults}),legacy);
    for(const key of Object.keys(controls)){
      assert.ok(!Object.hasOwn(legacy,key));
      for(const value of [1,0,'false',null,[],{}])
        assert.equal(normalizeCampaignConfig({ruleset,[key]:value}),null);
      const corrupt=createGame(18,legacy);
      corrupt.campaign.config[key]=1;
      assert.equal(validateState(corrupt),false);
    }
  }
});

test('every combination of chart knowledge and fog survives the setup form and a save round trip',()=>{
  for(const ruleset of ['invasion','open'])for(const fullExploration of [false,true])for(const fogOfWar of [false,true]){
    const rules={fullExploration,fogOfWar};
    const config=normalizeCampaignConfig({ruleset,...rules});
    assert.deepEqual(getChartRules(config),rules);
    const html=renderNewGame(config);
    assert.equal(checked(html,controls.fullExploration),fullExploration);
    assert.equal(checked(html,controls.fogOfWar),!fogOfWar);
    const saved=JSON.parse(JSON.stringify(createGame(42,config)));
    assert.ok(validateState(saved));
    assert.deepEqual(saved.campaign.config,config);
    assert.deepEqual(getChartRules(saved.campaign),rules);
    assert.deepEqual(getChartRules(saved),rules);
  }
});

test('each main menu entry retains its own chart settings through layout, starting funds and launch',()=>{
  let state=createGame(19),confirmation;
  const ui=createUIState(state),fields={},listeners=new Map();
  function render(){
    if(ui.screen!=='new')return;
    const html=renderNewGame(ui.newConfig);
    for(const id of Object.values(controls))fields['#'+id]={id,checked:checked(html,id)};
  }
  const menu=createMenuController({
    getUI:()=>ui,render,document:{querySelector:key=>fields[key],addEventListener:(key,fn)=>listeners.set(key,fn),
      removeEventListener:key=>listeners.delete(key)},window:{scrollTo(){}},
    session:{hasSave:()=>true,replace:next=>{state=next;}},host:{close(){},show(html,id){ui.modal=id;confirmation=html;}},
    map:{stop(){}},battle:{destroy(){},pause(){}},playIntro(){},persist(){},notify:msg=>assert.fail(msg),
  });
  menu.mount();
  const toggle=key=>{
    const target=fields['#'+controls[key]];
    target.checked=!target.checked;
    listeners.get('input')({target});
  };
  const choose=ruleset=>{
    if(ui.screen==='new')menu.actions['main-menu']();
    menu.actions['new-'+ruleset]();
    assert.equal(ui.screen,'new');
  };
  choose('invasion');
  assert.deepEqual(getChartRules(ui.newConfig),invasion);
  toggle('fogOfWar');
  menu.actions['campaign-mode']({dataset:{mode:'single'}});
  assert.deepEqual(getChartRules(ui.newConfig),{fullExploration:true,fogOfWar:true});
  choose('open');
  assert.deepEqual(getChartRules(ui.newConfig),open);
  toggle('fogOfWar');
  choose('invasion');
  assert.equal(ui.newConfig.mode,'single');
  assert.deepEqual(getChartRules(ui.newConfig),{fullExploration:true,fogOfWar:true});
  choose('open');
  assert.deepEqual(getChartRules(ui.newConfig),{fullExploration:false,fogOfWar:false});
  toggle('fullExploration');
  menu.actions['campaign-start']({dataset:{start:'salvage'}});
  menu.actions['start-new-game']();
  const summary=confirmation.replace(/<[^>]*>/g,' ');
  assert.match(summary,/开局全探索\s*已开启/);
  assert.match(summary,/无战争迷雾\s*已开启/);
  assert.match(summary,/贫穷/);
  assert.match(summary,/620/);
  assert.deepEqual(getChartRules(ui.newConfig),{fullExploration:true,fogOfWar:false});
  assert.equal(state.campaign.config.ruleset,undefined);
  menu.actions['confirm-new-game']();
  assert.deepEqual(getChartRules(state),{fullExploration:true,fogOfWar:false});
  assert.equal(state.campaign.config.ruleset,'open');
  assert.equal(state.campaign.config.start,'salvage');
  menu.destroy();
});

test('navigation upgrade card and quote follow the actual fog option in both modes',()=>{
  for(const ruleset of ['invasion','open'])for(const fogOfWar of [true,false]) {
    const state=createGame(18,{ruleset,fogOfWar});
    const range=getScanRange(state);
    state.ship.upgrades.scanner=2;
    assert.equal(getScanRange(state),range+1);
    const page=renderUpgradePage({state,stats:computeStats(state),ui:{page:'upgrade'}});
    for(const view of [page,renderUpgrade({state,key:'scanner'})]) {
      assert.match(view,/每级逃离概率 \+4%/);
      assert.equal(view.includes('每两级星图扫描范围 +1 跳'),fogOfWar);
    }
  }
});
