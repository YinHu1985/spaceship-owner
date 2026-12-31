import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, moveTo, escapeEncounter, computeStats, ARENA_OPPONENTS, validateState, buyShip, toggleEscort, getBattleEscorts } from '../src/domain.js';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { deployedShips, getBattleFormation, setBattleFormation } from '../src/fleet-formation.js';
import { createBattleController } from '../src/ui/controllers/battle-controller.js';
import { createMenuController } from '../src/ui/controllers/menu-controller.js';
import { createBattleActions } from '../src/ui/actions/battle-actions.js';
import { renderBattlePage, renderFlightOptions } from '../src/ui/views/battle.js';

// Exercise the UI/runtime/domain boundary with real battle rules. Only the
// browser surface and wall clock are replaced; equipment and settlement are real.
function fixture({ escaped = null, launch = true, startError = false, arena = false, formation = [] } = {}) {
  const state = createGame(42);
  for(const type of formation){
    state.fleet.parts[type]=3;state.credits+=3800;state.scrap+=30;
    const {shipId}=buyShip(state,type);
    assert.ok(toggleEscort(state,shipId).ok);
  }
  if (!arena) {
    moveTo(state, 'n2');
    assert.ok(state.encounter);
  }
  if (escaped !== null) {
    for (let seed = 1; ; seed++) {
      state.encounter.seed = seed;
      if (escapeEncounter(structuredClone(state)).escaped === escaped) break;
    }
  }
  const ui = { screen: 'game', page: 'map', quality: 'high', autoPreferred: true, battleSpeed: 1, modal: null };
  const calls = { renders: 0, saves: [], dialogs: [], notices: [], runtimes: [], lessons: [], sounds: [], scenes: [] };
  const bay = { scrollTop: 0, outerHTML: '' }, canvas = { focus() {} }, retreat = { disabled: false, textContent: '' };
  const pauseControl = { dataset: { action: 'pause' }, innerHTML: '' };
  const app = { hidden: false, inert: false }, title = { hidden: true };
  const document = {
    querySelector: selector => ({ '#combat-canvas': canvas, '#battle-bay': bay, '#battle-pause-control': pauseControl, '[data-action="retreat"]': retreat, '#app': app, '#title-root': title }[selector] || null),
    querySelectorAll: () => [],
  };
  const audio = {
    setPaused(paused) { calls.paused = paused; },
    setScene(scene) { calls.scenes.push(scene); },
    combatEvent() {},
    play(sound) { calls.sounds.push({sound, page: calls.renderedPage}); },
  };
  const render = () => { calls.renders++; calls.renderedPage = ui.page; app.hidden = ui.screen !== 'game'; title.hidden = ui.screen === 'game'; };
  const persist = () => calls.saves.push(structuredClone(state));
  const closeModal = () => { ui.modal = null; };
  const controller = createBattleController({
    getState: () => state, getUI: () => ui, document, audio,
    flightSettings: { getSettings: () => ({ testAutopilot: false }) },
    render, persist,
    notify: (message, bad) => calls.notices.push({ message, bad }),
    showModal: (body, kind) => { ui.modal = kind || 'dialog'; calls.dialogs.push({ body, kind }); },
    afterBattle: (topic,context) => calls.lessons.push({topic,context,modal:ui.modal}),
    closeModal, act: result => result.ok, clearToast() {},
    startCombat(_canvas, options) {
      if(startError)throw new Error('Canvas unavailable');
      const simulation = createCombatSimulation(options);
      const runtime = { ...simulation, callbacks: options, destroyed: 0, setQuality() {},
        destroy() { this.destroyed++; simulation.destroy(); },
      };
      calls.runtimes.push(runtime);
      options.onUpdate(runtime.snapshot());
      return runtime;
    },
  });
  const menu = createMenuController({
    session: { getState: () => state, hasSave: () => true }, getUI: () => ui, document,
    window: { scrollTo() {} }, files: {}, audio, flightSettings: {}, battle: controller,
    map: { stop() {} }, host: { close: closeModal }, persist, render, notify() {},
  });
  if(arena)Object.assign(ui,{page:'commercial',facility:'arena'});
  else if(launch)controller.launch();
  return { state, ui, calls, controller, runtime: calls.runtimes[0], retreat, menu, app, title, pauseControl, bay, document };
}

test('the flagship launches with the roster and AI meters keep their slot after an escort is disabled',()=>{
  const {state,ui,controller,calls,document}=fixture({formation:['carrier','energy'],launch:false});
  ui.autoPreferred=false;
  const elements={}, lookup=document.querySelector;
  document.querySelector=selector=>lookup(selector) || (elements[selector]??={
    classList:{toggle(){}},style:{},setAttribute(){},querySelector:()=>({style:{}}),
  });
  const expected=getBattleEscorts(state);
  assert.equal(controller.launch(),true);
  const runtime=calls.runtimes[0];
  assert.deepEqual(runtime.callbacks.escorts,expected);
  const page=renderBattlePage({state,ui,stats:computeStats(state)});
  assert.match(page,/flagship-readout[\s\S]*id="battle-escorts"/);
  const panel=elements['#battle-escorts'];
  assert.equal(panel.hidden,false);
  assert.match(panel.innerHTML,/AI 僚舰 1[\s\S]*AI 僚舰 2/);
  assert.match(panel.innerHTML,/escort-shield/);
  assert.match(panel.innerHTML,/data-action="escort-ability" data-escort-index="0" aria-keyshortcuts="1"/);
  assert.match(panel.innerHTML,/data-action="escort-ability-mode" data-escort-index="1"/);
  assert.doesNotMatch(panel.innerHTML,/\btitle=/);
  const update=runtime.snapshot();
  update.escorts[0].disabled=true;
  const remaining=update.escorts[1];
  remaining.ship.name='A<&';
  remaining.hull=remaining.maxHull/2;
  runtime.callbacks.onUpdate(update);
  assert.match(panel.innerHTML,/失能[\s\S]*AI 僚舰 2 · A&lt;&amp;号[\s\S]*escort-hull" style="width:50%/);
  assert.equal(ui.autoPreferred,false);
  controller.destroy();
});

test('escort commands use saved defaults, keep the live buttons stable and last for one sortie',()=>{
  const {state,ui,controller,calls,document}=fixture({formation:['guardian','energy'],launch:false});
  const formation=deployedShips(state).map(({id},i)=>({shipId:id,cell:[3,0,4][i],
    tactic:i===1?'guard':'hold',abilityMode:i===1?'manual':'auto'}));
  assert.ok(setBattleFormation(state,formation).ok);
  const defaults=getBattleFormation(state);
  const rows=formation.slice(1).map(({shipId})=>{
    const label={},button={classList:{toggle(){}},querySelector:()=>label};
    const elements={'.escort-ability':button,'.escort-mode':{dataset:{},setAttribute(){}},'.escort-meters':{}};
    return {dataset:{escortId:shipId},querySelector:selector=>elements[selector],button,mode:elements['.escort-mode'],label};
  });
  const elements={'#battle-escorts':{children:rows}},lookup=document.querySelector;
  document.querySelector=selector=>lookup(selector)||(elements[selector]??={
    classList:{toggle(){}},style:{},setAttribute(){},querySelector:()=>({style:{}}),
  });
  const actions=createBattleActions({battle:controller,getUI:()=>ui});
  assert.equal(controller.launch(),true);
  const runtime=calls.runtimes[0];
  assert.deepEqual(runtime.callbacks.formation,defaults);
  assert.equal(rows[0].mode.textContent,'手动');
  assert.equal(rows[1].mode.textContent,'自动');
  const fire=index=>actions['escort-ability']({dataset:{escortIndex:String(index)}});
  const toggle=index=>actions['escort-ability-mode']({dataset:{escortIndex:String(index),mode:rows[index].mode.dataset.mode}});
  runtime.pause();
  assert.equal(rows[0].button.disabled,true);
  assert.equal(rows[0].mode.disabled,false);
  assert.ok(toggle(0).ok);
  assert.equal(rows[0].mode.textContent,'自动');
  runtime.resume();
  assert.equal(rows[0].button.disabled,false);
  ui.modal='settings';
  assert.equal(fire(0),undefined);
  assert.equal(toggle(1),undefined);
  ui.modal=null;
  assert.ok(fire(0).ok);
  assert.equal(rows[0].button.disabled,true);
  assert.equal(rows[0].label.textContent,'余 4.0s');
  assert.equal(rows[1].button.disabled,false);
  const hud=runtime.snapshot();
  hud.escorts[0].covering=2;
  hud.escorts[1].disabled=true;
  runtime.callbacks.onUpdate(hud);
  assert.match(rows[0].querySelector('.escort-meters').innerHTML,/掩护僚舰 2 · 掩护范围 旗舰、僚舰 2/);
  assert.equal(rows[1].button.disabled,true);
  assert.equal(rows[1].mode.disabled,true);
  assert.equal(elements['#battle-escorts'].innerHTML,undefined,'meter updates never replace controls');
  assert.deepEqual(getBattleFormation(state),defaults);
  assert.deepEqual(calls.saves,[]);
  controller.destroy();
});

test('changing fire readiness updates in-game hints without reintroducing browser tooltips',()=>{
  const {controller,runtime,document}=fixture();
  const update=runtime.snapshot(),weapon=update.weaponStatus[0];
  const makeButton=(inline=false)=>({
    dataset:{moduleId:weapon.id,slot:'q',fireLabel:'发射一次'},
    classList:{toggle(){},contains(key){return inline&&key==='bay-inline-fire';}},querySelector:()=>({style:{}}),
  });
  const fire=makeButton(),inline=makeButton(true),hotkey=makeButton();
  document.querySelector=()=>({classList:{toggle(){}},style:{},setAttribute(){},querySelector:()=>({style:{}})});
  document.querySelectorAll=selector=>selector==='[data-action="fire-weapon"]'?[fire,inline]:selector==='[data-action="hotkey-fire"]'?[hotkey]:[];
  Object.assign(weapon,{mode:'manual',canFire:true,energyCost:3});
  runtime.callbacks.onUpdate(update);
  assert.equal(fire.dataset.hint,'发射一次 · 消耗 3 电能');
  assert.equal(hotkey.dataset.hint,'Q 发射');
  assert.equal(inline.dataset.hint,undefined);
  Object.assign(weapon,{canFire:false,blockedReason:'能量不足'});
  runtime.callbacks.onUpdate(update);
  for(const button of [fire,hotkey]){
    assert.equal(button.dataset.hint,'能量不足');
    assert.equal(button.title,undefined);
  }
  assert.equal(inline.dataset.hint,undefined);
  assert.equal(inline.title,undefined);
  controller.destroy();
});

test('weapon tiles keep their content and update their shared hint only when telemetry changes',()=>{
  const {controller,runtime,document}=fixture();
  const update=runtime.snapshot(),weapon=update.weaponStatus[0];
  let value,writes=0;
  const tile={dataset:{weaponStatus:weapon.id,bayLabel:'红激光炮',
    get hint(){return value;},set hint(text){value=text;writes++;}},
    textContent:'发射'};
  const panel={dataset:{weaponStatus:weapon.id}};
  document.querySelector=()=>({classList:{toggle(){}},style:{},setAttribute(){},querySelector:()=>({style:{}})});
  document.querySelectorAll=selector=>selector==='[data-weapon-status]'?[tile,panel]:[];
  Object.assign(weapon,{mode:'manual',activeRemaining:0,cooldownRemaining:1.2});
  runtime.callbacks.onUpdate(update);
  assert.equal(value,'红激光炮 · 冷却 1.2s');
  assert.equal(panel.textContent,'冷却 1.2s');
  runtime.callbacks.onUpdate(update);
  assert.equal(writes,1);
  Object.assign(weapon,{canFire:true,cooldownRemaining:0,shots:2});
  runtime.callbacks.onUpdate(update);
  assert.equal(value,'红激光炮 · 就绪 · 已发 2 次');
  assert.equal(panel.textContent,'就绪 · 已发 2 次');
  assert.equal(writes,2);
  assert.equal(tile.textContent,'发射');
  controller.destroy();
});

test('arena excludes the campaign formation from the runtime and HUD',()=>{
  const {state,ui,controller,calls}=fixture({formation:['guardian'],arena:true});
  assert.equal(controller.challenge(ARENA_OPPONENTS[0].id),true);
  assert.deepEqual(calls.runtimes[0].callbacks.escorts,[]);
  assert.equal(calls.runtimes[0].callbacks.formation,undefined);
  assert.doesNotMatch(renderBattlePage({state,ui,stats:computeStats(state)}),/flagship-readout|battle-escorts|manual-escort-policy/);
  controller.destroy();
});

test('arena flight choices survive changing opponents and apply when the paid duel starts', () => {
  for(const auto of [true,false]){
    const {state,ui,calls,controller}=fixture({arena:true});
    const actions=createBattleActions({battle:controller,getUI:()=>ui});
    const entry=ARENA_OPPONENTS[1], choice={dataset:{opponent:entry.id}};
    const credits=state.credits;
    actions['flight-mode']({dataset:{mode:'manual'}});
    actions['flight-mode']({dataset:{mode:'auto'}});
    actions['flight-speed']({dataset:{speed:'4'}});
    assert.equal(ui.battleSpeed,4);
    if(!auto){
      actions['flight-mode']({dataset:{mode:'manual'}});
      assert.equal(ui.battleSpeed,1);
      actions['flight-speed']({dataset:{speed:'4'}});
      assert.equal(ui.battleSpeed,1,'manual flight ignores speed changes');
    }
    actions['arena-select'](choice);
    assert.equal(ui.arenaOpponentId,entry.id);
    assert.equal(state.credits,credits);
    assert.equal(calls.runtimes.length,0);
    assert.equal(actions['arena-start'](choice),true);
    assert.equal(state.credits,credits-entry.fee);
    const snapshot=calls.runtimes[0].snapshot();
    assert.equal(snapshot.autopilot,auto);
    assert.equal(snapshot.speedMultiplier,auto?4:1);
    controller.destroy();
  }
});

test('a paid duel uses a full simulation ship, resumes from the menu and settles only once', () => {
  const {state,ui,calls,controller,menu}=fixture({arena:true});
  const actions=createBattleActions({battle:controller}), entry=ARENA_OPPONENTS[0];
  const choice={dataset:{opponent:entry.id}};
  state.hull=13;
  const before=structuredClone(state);
  actions['arena-select'](choice);
  assert.equal(actions['arena-start'](choice),true);
  assert.equal(actions['arena-start'](choice),false);
  const runtime=calls.runtimes[0];
  assert.equal(runtime.snapshot().hull,computeStats(state).maxHull);
  assert.equal(state.credits,before.credits-entry.fee);
  assert.equal(calls.saves.length,1);
  assert.ok(validateState(structuredClone(calls.saves[0])));
  const html=renderBattlePage({state,ui,stats:computeStats(state)});
  assert.match(html,/认输退赛/);
  assert.doesNotMatch(html,/救援|撤离概率|航道清理/);
  runtime.step(20);
  menu.actions['main-menu']();
  assert.equal(runtime.step(20),0);
  menu.actions['continue-game']();
  assert.equal(state.credits,before.credits-entry.fee);
  controller.resume();
  runtime.step(5400);
  assert.equal(state.credits,before.credits-entry.fee+entry.prize);
  assert.deepEqual({...state,log:before.log,credits:before.credits},before);
  assert.equal(ui.page,'commercial');
  assert.equal(ui.facility,'arena');
  assert.equal(ui.arenaOpponentId,entry.id);
  assert.match(calls.dialogs.at(-1).body,/对战获胜[\s\S]*净收益[\s\S]*实舰未受损/);
  assert.deepEqual(calls.lessons,[{topic:'arenaAfter',context:{outcome:'victory'},modal:'result-modal'}]);
  assert.equal(controller.openReport('result').outcome,'arena-victory');
  controller.closeReport();
  assert.equal(calls.dialogs.at(-1).kind,'result-modal');
  const credits=state.credits;
  runtime.callbacks.onComplete({victory:true});
  assert.equal(state.credits,credits);
  assert.equal(calls.dialogs.filter(d=>d.kind==='result-modal').length,2);
  assert.deepEqual(calls.sounds,[{sound:'victory',page:'commercial'}]);
});

test('arena loss and concession never touch real ship modes, bindings, location, hull or loot', () => {
  for(const forfeit of [true,false]){
    const {state,ui,calls,controller}=fixture({arena:true});
    const entry=ARENA_OPPONENTS.at(-1);
    state.hull=22;
    const before=structuredClone(state);
    controller.selectOpponent(entry.id);
    assert.equal(controller.challenge(entry.id),true);
    const runtime=calls.runtimes[0], weapon=state.items.find(item=>item.type==='beam');
    runtime.step(60);
    controller.changeModuleMode(state.items.find(item=>item.type==='shield').id,'off');
    controller.changeWeaponBinding('e',weapon.id);
    assert.equal(runtime.snapshot().weaponStatus.find(w=>w.id===weapon.id).mode,'manual');
    assert.equal(runtime.snapshot().maxShield,0);
    controller.confirmRescue();
    assert.equal(controller.isActive(),true);
    if(forfeit){controller.pause();controller.retreat();}
    else runtime.step(5400);
    assert.equal(ui.lastBattleReport.outcome,forfeit?'arena-forfeit':'arena-defeat');
    assert.deepEqual(calls.sounds,[{sound:'defeat',page:'commercial'}]);
    assert.match(calls.dialogs.at(-1).body,forfeit?/已认输/:/对战失利/);
    for(const saved of [...calls.saves,state]){
      assert.equal(saved.credits,before.credits-entry.fee);
      assert.deepEqual({...saved,credits:before.credits,log:before.log},before);
      assert.ok(validateState(structuredClone(saved)));
    }
  }
});

test('cancelled arena initialization returns the fee and leaves the lobby usable',()=>{
  const {state,ui,calls,controller}=fixture({arena:true,startError:true});
  const before=structuredClone(state);
  assert.equal(controller.challenge(ARENA_OPPONENTS[0].id),false);
  assert.deepEqual(state,before);
  assert.equal(ui.page,'commercial');
  assert.equal(controller.isActive(),false);
  assert.match(calls.notices.at(-1).message,/退还/);
});

test('the same battle side button resumes, including after keyboard pauses, but never through a modal', () => {
  const { state, ui, controller, runtime, pauseControl, calls } = fixture();
  const page = renderBattlePage({ state, ui, stats: computeStats(state) });
  assert.match(page, /data-action="pause" id="battle-pause-control"/);
  assert.match(page, /id="battle-pause"[\s\S]*data-action="resume"/);
  const actions = createBattleActions({ battle: controller });
  const press = () => actions[pauseControl.dataset.action]();
  const renders = calls.renders;
  press();
  assert.equal(runtime.step(1), 0);
  assert.equal(pauseControl.dataset.action, 'resume');
  assert.match(pauseControl.innerHTML, /继续战斗/);
  press();
  assert.equal(runtime.step(1), 1);
  assert.match(pauseControl.innerHTML, /暂停战斗/);
  runtime.pause();
  assert.equal(pauseControl.dataset.action, 'resume');
  controller.openReport();
  press();
  assert.equal(runtime.step(1), 0);
  controller.closeReport();
  press();
  assert.equal(runtime.step(1), 1);
  assert.equal(pauseControl.dataset.action, 'pause');
  assert.equal(calls.renders, renders);
  controller.destroy();
});

test('the pause panel can change flagship power priority without advancing or reloading a battle',()=>{
  const {state,ui,controller,runtime}=fixture();
  const page=renderBattlePage({state,ui,stats:computeStats(state)});
  assert.equal((page.match(/data-action="power-priority"/g)||[]).length,4);
  assert.match(page,/data-priority="balanced"[^>]*aria-pressed="true"/);
  assert.doesNotMatch(page,/manual-escort-policy/);
  const choose=priority=>createBattleActions({battle:controller})['power-priority']({dataset:{priority}});
  choose('drive');
  assert.equal(controller.getHud().powerPriority,'balanced');
  controller.pause();
  const energy=runtime.snapshot().energy;
  choose('drive');
  assert.equal(controller.getHud().powerPriority,'drive');
  controller.openReport();
  choose('defense');
  controller.closeReport();
  assert.equal(runtime.step(30),0);
  assert.equal(runtime.snapshot().energy,energy);
  controller.resume();
  assert.equal(runtime.snapshot().powerPriority,'drive');
  controller.destroy();
});

test('pause policy changes are local to one sortie and apply only while piloting manually',()=>{
  const {state,ui,controller,document,calls}=fixture({launch:false,formation:['guardian']});
  const orders=deployedShips(state).map(({id},i)=>({shipId:id,cell:i?0:3,tactic:i?'guard':'hold',abilityMode:'auto'}));
  assert.ok(setBattleFormation(state,orders,'independent').ok);
  ui.autoPreferred=false;
  controller.launch();
  const runtime=calls.runtimes[0],note={},lookup=document.querySelector;
  assert.equal(runtime.callbacks.manualEscortPolicy,'independent');
  const page=renderBattlePage({state,ui,stats:computeStats(state)});
  const buttons=[...page.matchAll(/data-action="manual-escort-policy" data-policy="([^"]+)" data-hint="([^"]+)" aria-pressed="([^"]+)"/g)]
    .map(([,policy,hint,pressed])=>({dataset:{policy,hint},pressed,setAttribute(name,value){this.pressed=value;}}));
  document.querySelectorAll=selector=>selector==='[data-action="manual-escort-policy"]'?buttons:[];
  document.querySelector=selector=>selector==='#manual-escort-note'?note:lookup(selector);
  const active=()=>buttons.filter(button=>button.pressed==='true').map(button=>button.dataset.policy);
  const choose=policy=>createBattleActions({battle:controller})['manual-escort-policy'](buttons.find(button=>button.dataset.policy===policy));
  const escort=()=>controller.getHud().escorts[0];
  assert.equal(buttons.length,3);
  assert.deepEqual(active(),['independent']);
  assert.deepEqual(escort().guardTargets,[]);
  assert.equal(choose('free'),undefined,'no live battle commands outside pause');
  controller.pause();
  assert.ok(choose('follow').ok);
  assert.deepEqual(active(),['follow']);
  assert.deepEqual(escort().guardTargets,[0]);
  assert.equal(note.textContent,buttons.find(b=>b.dataset.policy==='follow').dataset.hint);
  assert.ok(choose('free').ok);
  assert.deepEqual(active(),['free']);
  assert.equal(escort().tactic,'free');
  assert.equal(runtime.step(30),0);
  ui.modal='settings';
  assert.equal(choose('follow'),undefined);
  ui.modal=null;
  controller.resume();
  controller.toggleAutopilot();
  assert.equal(escort().tactic,'guard');
  assert.deepEqual(escort().guardTargets,[0]);
  controller.toggleAutopilot();
  assert.equal(escort().tactic,'free');
  assert.equal(state.fleet.manualEscortPolicy,'independent');
  assert.deepEqual(calls.saves,[]);
  controller.destroy();
});

test('opening the landscape bay keeps one live canvas, the original pause state and module controls',()=>{
  const {controller,document,state,ui,calls}=fixture({launch:false,formation:['guardian']});
  const pad={},label={textContent:'格仓'},toggle={
    expanded:'false',getAttribute(){return this.expanded;},
    setAttribute(key,value){assert.equal(key,'aria-expanded');this.expanded=value;},
    querySelector:()=>label,focus(){},
  };
  const lookup=document.querySelector;
  document.querySelector=q=>q==='#battle-bay-toggle'?toggle:q==='#flight-pad'?pad:lookup(q);
  controller.launch();
  const actions=createBattleActions({battle:controller}),runtime=calls.runtimes[0];
  const renders=calls.renders;
  const page=renderBattlePage({state,ui,stats:computeStats(state)});
  for(const id of ['flight-pad','combat-canvas','battle-bay','battle-bay-toggle','weapon-hotbar']){
    assert.equal(page.split('id="'+id+'"').length,2,id);
  }
  assert.equal(runtime.callbacks.flightPad,pad);
  actions['battle-bay']();
  assert.equal(toggle.expanded,'true');
  assert.equal(label.textContent,'收起格仓');
  assert.equal(runtime.step(1),1);
  controller.pause();
  const weapon=state.items.find(i=>i.type==='beam');
  actions['module-mode']({dataset:{moduleId:weapon.id,mode:'manual'}});
  assert.equal(weapon.mode,'manual');
  assert.equal(toggle.expanded,'true');
  actions['battle-bay']();
  assert.equal(toggle.expanded,'false');
  assert.equal(runtime.step(1),0);
  assert.equal(calls.renders,renders);
  assert.equal(calls.runtimes.length,1);
  controller.destroy();
});

test('briefing help precedes flight choices and manual flight still disables all speeds', () => {
  const { state, ui } = fixture({ launch:false });
  const options = () => renderFlightOptions({ ui, stats:computeStats(state) });
  const actions = createBattleActions({ getUI:() => ui, dialogs:{ openEncounter() {} } });
  actions['flight-speed']({ dataset:{ speed:'4' } });
  assert.match(options(), /驾驶说明[\s\S]*data-action="flight-mode"[\s\S]*data-speed="4" aria-pressed="true"/);
  actions['flight-mode']({ dataset:{ mode:'manual' } });
  assert.equal(ui.battleSpeed, 1);
  assert.equal(options().match(/data-action="flight-speed"[^>]*disabled/g).length, 3);
});

test('pause, main menu and continue retain one frozen battlefield until explicit resume', () => {
  const { state, ui, calls, controller, runtime, menu, app, title } = fixture();
  runtime.step(120);
  controller.pause();
  const paused = runtime.snapshot(), campaign = structuredClone(state);
  menu.actions['main-menu']();
  assert.equal(ui.screen, 'menu');
  assert.equal(app.hidden, true);
  assert.equal(runtime.step(600), 0);
  assert.deepEqual(runtime.snapshot(), paused);
  const renders = calls.renders;
  menu.actions['continue-game']();
  assert.equal(ui.screen, 'game');
  assert.equal(app.hidden, false);
  assert.equal(title.hidden, true);
  assert.equal(app.inert, false);
  assert.equal(calls.renders, renders, 'continuing must reveal the existing canvas instead of rebuilding it');
  assert.deepEqual(calls.scenes,['battle']);
  assert.equal(calls.paused,true);
  assert.equal(calls.runtimes.length, 1);
  assert.equal(runtime.destroyed, 0);
  assert.deepEqual(state, campaign);
  assert.deepEqual(runtime.snapshot(), paused);
  assert.equal(runtime.step(600), 0, 'continue preserves the pause overlay');
  controller.resume();
  assert.equal(calls.paused,false);
  assert.equal(runtime.step(1), 1);
  assert.equal(runtime.snapshot().simTick, paused.simTick + 1);
  controller.destroy();
});

test('successful paused retreat preserves current hull and disposes the battle without settlement rewards', () => {
  const { state, ui, calls, controller, runtime } = fixture({ escaped: true });
  runtime.updateLoadout({ ...computeStats(state), maxHull: 93 });
  runtime.step(120);
  controller.pause();
  const before = runtime.snapshot(), credits = state.credits, items = structuredClone(state.items);
  assert.equal(controller.retreat().escaped, true);
  assert.deepEqual(calls.lessons,[{topic:'retreat',context:undefined,modal:null}]);
  assert.equal(state.hull, before.hull);
  assert.equal(state.encounter, null);
  assert.equal(state.credits, credits);
  assert.deepEqual(state.items, items);
  assert.equal(ui.page, 'map');
  assert.equal(runtime.destroyed, 1);
  assert.equal(controller.isActive(), false);
  assert.equal(runtime.step(120), 0);
  assert.equal(calls.dialogs.length, 0);
  assert.equal(calls.saves.at(-1).hull, before.hull);
});

test('failed retreat resumes the existing battlefield and locks further escape attempts', () => {
  const { state, calls, controller, runtime, retreat } = fixture({ escaped: false });
  runtime.step(120);
  controller.pause();
  const before = runtime.snapshot();
  assert.equal(controller.retreat().escaped, false);
  assert.equal(state.encounter.escapeAttempted, true);
  assert.equal(retreat.disabled, true);
  assert.equal(runtime.snapshot().paused, false);
  assert.equal(runtime.snapshot().simTick, before.simTick);
  assert.equal(runtime.step(1), 1);
  assert.equal(runtime.snapshot().simTick, before.simTick + 1);
  assert.equal(calls.runtimes.length, 1);
  assert.equal(runtime.destroyed, 0);
  controller.destroy();
});

test('callbacks from a retreated runtime cannot modify the next battle or settle it', () => {
  const { state, calls, controller, runtime } = fixture({ escaped: true });
  const encounter = structuredClone(state.encounter);
  controller.pause();
  controller.retreat();
  state.encounter = { ...encounter, seed: encounter.seed + 1 };
  controller.launch();
  const active = calls.runtimes.at(-1), campaign = structuredClone(state), hud = structuredClone(controller.getHud());
  runtime.callbacks.onUpdate({ hull: 1, paused: false, weaponStatus: [] });
  runtime.callbacks.onComplete({ victory: false, hull: 0, kills: 99, bosses: 2 });
  assert.deepEqual(state, campaign);
  assert.deepEqual(controller.getHud(), hud);
  assert.equal(controller.isActive(), true);
  assert.equal(active.destroyed, 0);
  assert.equal(active.step(1), 1);
  assert.equal(calls.dialogs.length, 0);
  controller.destroy();
});

test('real simulation victory with rejected settlement preserves the encounter and campaign', () => {
  const { state, ui, calls, controller, runtime } = fixture();
  const stats = computeStats(state);
  runtime.updateLoadout({ ...stats, maxHull: 1e6, shield: 1e6, energy: 1e6, regen: 1e6,
    weapons: stats.weapons.map(weapon => ({ ...weapon, damage: 1e6, mode: 'auto', energyCost: 0, interval: .02 })),
  });
  state.nextId = Number.MAX_SAFE_INTEGER;
  const campaign = structuredClone(state);
  runtime.step(12000);
  assert.equal(runtime.snapshot().progress, 1, 'the real battle reached victory');
  assert.equal(runtime.destroyed, 1);
  assert.equal(controller.isActive(), false);
  campaign.encounter.phase='preparation';
  assert.deepEqual(state, campaign);
  assert.equal(ui.page, 'map');
  assert.equal(calls.dialogs.length, 0);
  assert.equal(calls.saves.length, 0);
  assert.equal(calls.notices.at(-1).bad, true);
  assert.equal(calls.lessons.length,0);
  assert.deepEqual(calls.sounds,[]);
});

test('launch uses the latest prepared equipment and locks its positions before entering the simulation',()=>{
  const {state,controller,calls,ui}=fixture({launch:false});
  const missile=state.items.find(item=>item.type==='missile');
  const originalWeapons=computeStats(state).weapons.length;
  // The starter missile is in cargo; occupy a verified free 2x2 area.
  missile.x=0;missile.y=4;missile.cargoX=null;missile.cargoY=null;
  ui.preparingEncounter=true;
  assert.equal(controller.launch(),true);
  assert.equal(state.encounter.phase,'combat');assert.equal(ui.preparingEncounter,false);
  assert.equal(controller.getStats().weapons.length,originalWeapons+1);
  assert.ok(calls.runtimes[0].snapshot().weaponStatus.some(weapon=>weapon.id===missile.id));
  assert.equal(controller.launch(),false,'a second click cannot start another battlefield');
  assert.equal(calls.runtimes.length,1);
  controller.destroy();
});

test('a failed battle adapter initialization returns to preparation without trapping the loadout',()=>{
  const {state,controller,calls,ui}=fixture({launch:false,startError:true});
  const before=structuredClone(state);
  assert.equal(controller.launch(),false);
  assert.equal(controller.isActive(),false);
  assert.equal(ui.page,'hangar');
  assert.equal(state.encounter.phase,'preparation');
  assert.deepEqual(state,before);
  assert.equal(calls.notices.at(-1).bad,true);
});

test('rescue crossing the first occupation deadline queues the warning behind the result', () => {
  const {state, ui, controller, calls} = fixture();
  state.campaign.config.pressure = {preset:'custom', graceSteps:2, intervalSteps:1, restSteps:0};
  controller.requestRescue();
  assert.match(calls.dialogs.at(-1).body, /耗时 1 周/);
  const result = controller.confirmRescue();
  assert.equal(ui.modal, 'result-modal');
  assert.equal(result.campaignNotice.key, 'aiAwakened');
  assert.equal(ui.campaignNotice, result.campaignNotice);
  assert.equal(calls.saves.at(-1).campaign.storyFlags.aiAwakened, true);
  assert.ok(validateState(state));
});

test('rescue settles once, preserves equipment and prevents the abandoned runtime from advancing', () => {
  const { state, ui, calls, controller, runtime } = fixture();
  runtime.step(120);
  controller.pause();
  const items = structuredClone(state.items), credits = state.credits;
  controller.requestRescue();
  assert.equal(runtime.snapshot().paused, true);
  assert.ok(ui.modal);
  const result = controller.confirmRescue();
  assert.equal(result.defeat, true);
  assert.equal(state.credits, credits - Math.min(credits, Math.floor(credits * .12) + 40));
  assert.equal(state.hull, Math.ceil(computeStats(state).maxHull * .55));
  assert.equal(state.fuel, 0);
  assert.equal(state.map.nodes.find(node => node.id === state.map.currentId).type, 'station');
  assert.deepEqual(state.items, items);
  assert.equal(state.encounter, null);
  assert.equal(runtime.destroyed, 1);
  assert.equal(runtime.step(120), 0);
  assert.equal(ui.page, 'commercial');
  assert.equal(state.docked, true);
  assert.equal(ui.node, state.map.currentId);
  assert.equal(calls.dialogs.at(-1).kind, 'result-modal');
  const settled = structuredClone(state), saved = calls.saves.length;
  controller.confirmRescue();
  assert.deepEqual(state, settled);
  assert.equal(calls.saves.length, saved);
});

test('weapon bindings stay next to mode controls and retain focus on the chosen key', () => {
  const { state, controller, document, bay } = fixture();
  const id = state.items.find(item => item.type === 'beam').id;
  controller.selectModule(id);
  assert.match(bay.outerHTML, /class="bay-mode-controls"[\s\S]*class="weapon-binding-controls"[\s\S]*class="gear-stats\b/);
  const buttons = ['q','e','r','t'].map(slot => ({
    dataset: { action:'bind-weapon', moduleId:id, slot },
    focus() { document.activeElement = this; },
  }));
  document.activeElement = { dataset:{ ...buttons[2].dataset } };
  document.querySelectorAll = selector => selector === '#battle-bay [data-action]' ? buttons : [];
  controller.changeWeaponBinding('r',id);
  assert.equal(document.activeElement, buttons[2]);
  controller.destroy();
});

test('battle module and shortcut changes retain simulation, cooldowns and physical item positions', () => {
  const { state, calls, controller, runtime } = fixture();
  const beam = state.items.find(item => item.type === 'beam'), battery = state.items.find(item => item.type === 'battery');
  const positions = state.items.map(({ id, x, y, rotation, cargoX, cargoY }) => ({ id, x, y, rotation, cargoX, cargoY }));
  for(let i=0; i<500 && !runtime.snapshot().weaponStatus.find(w=>w.id===beam.id).cooldownRemaining; i++)runtime.step(1);
  const before = runtime.snapshot(), renders = calls.renders;
  assert.ok(before.weaponStatus.find(w=>w.id===beam.id).cooldownRemaining>0);
  controller.changeWeaponBinding('e', beam.id);
  assert.equal(state.weaponBindings.e, beam.id);
  assert.equal(runtime.snapshot().weaponStatus.find(weapon => weapon.id === beam.id).mode, 'manual');
  assert.equal(controller.fireBoundWeapon('e').ok, false, 'binding a firing weapon cannot reset its cooldown');
  controller.changeModuleMode(beam.id, 'off');
  controller.changeModuleMode(beam.id, 'manual');
  const switched = runtime.snapshot();
  assert.equal(switched.simTick, before.simTick);
  assert.deepEqual(switched.projectiles, before.projectiles);
  assert.equal(switched.energy, before.energy);
  assert.deepEqual(switched.shotsFired, before.shotsFired);
  assert.equal(switched.weaponStatus.find(weapon => weapon.id === beam.id).cooldownRemaining,
    before.weaponStatus.find(weapon => weapon.id === beam.id).cooldownRemaining);
  controller.changeModuleMode(battery.id, 'off');
  controller.changeModuleMode(battery.id, 'on');
  assert.equal(runtime.snapshot().energy, 0, 'restoring battery capacity does not refill it');
  assert.deepEqual(state.items.map(({ id, x, y, rotation, cargoX, cargoY }) => ({ id, x, y, rotation, cargoX, cargoY })), positions);
  assert.equal(calls.renders, renders, 'the battle canvas must not be replaced by equipment controls');
  assert.equal(calls.runtimes.length, 1);
  assert.equal(runtime.destroyed, 0);
  controller.destroy();
});

test('viewing active statistics freezes one battlefield and cannot resume while the report is open', () => {
  const { controller, runtime, ui, calls } = fixture();
  runtime.step(120);
  const report = controller.openReport();
  assert.equal(report.outcome, 'active');
  assert.ok(report.totals.shots > 0);
  assert.equal(ui.modal, 'combat-report-modal');
  assert.equal(calls.dialogs.at(-1).kind, 'combat-report-modal');
  const before = runtime.snapshot();
  controller.resume(); runtime.step(120);
  assert.deepEqual(runtime.snapshot(), before);
  controller.closeReport();
  assert.equal(ui.modal, null);
  assert.equal(runtime.snapshot().paused, true);
  controller.resume(); assert.equal(runtime.step(1), 1);
  controller.destroy();
});

test('successful retreat keeps its immutable report available while a failed attempt does not replace the previous one', () => {
  const success = fixture({ escaped: true });
  success.runtime.step(120); success.controller.pause();
  const report = success.runtime.snapshot().report;
  success.controller.retreat();
  assert.equal(success.ui.lastBattleReport.outcome, 'escaped');
  assert.deepEqual(success.ui.lastBattleReport.totals, report.totals);
  const copy = structuredClone(success.ui.lastBattleReport);
  success.controller.openReport();
  assert.deepEqual(success.ui.lastBattleReport, copy);
  assert.equal(success.calls.dialogs.at(-1).kind, 'combat-report-modal');
  success.controller.destroy();

  const failed = fixture({ escaped: false });
  failed.ui.lastBattleReport = copy;
  failed.controller.retreat();
  assert.deepEqual(failed.ui.lastBattleReport, copy);
  failed.controller.destroy();
});

test('victory and rescue reports survive runtime disposal and the return button preserves unclaimed loot', () => {
  for (const rescue of [false, true]) {
    const { state, ui, calls, controller, runtime } = fixture();
    runtime.step(180);
    const report = runtime.snapshot().report;
    if (rescue) controller.confirmRescue();
    else runtime.callbacks.onComplete({ victory: true, hull: 100, kills: 4, bosses: 1, report });
    assert.equal(ui.lastBattleReport.outcome, rescue ? 'defeat' : 'victory');
    assert.deepEqual(calls.sounds, rescue ? [{sound:'defeat',page:'commercial'}] : [{sound:'victory',page:'map'}]);
    assert.deepEqual(ui.lastBattleReport.totals, report.totals);
    assert.equal(runtime.destroyed, 1);
    assert.match(calls.dialogs.at(-1).body, /data-report-source="result"/);
    const resultMarkup = calls.dialogs.at(-1).body, loot = structuredClone(state.pendingLoot);
    controller.openReport('result');
    assert.match(calls.dialogs.at(-1).body, /data-action="battle-report-back"/);
    controller.closeReport();
    assert.equal(ui.modal, 'result-modal');
    assert.equal(calls.dialogs.at(-1).body, resultMarkup);
    assert.deepEqual(calls.lessons,[{topic:'battleAfter',context:{victory:!rescue},modal:'result-modal'}]);
    assert.deepEqual(state.pendingLoot, loot);
    assert.equal(state.lastBattleReport, undefined);
    controller.destroy();
  }
});

test('actual formation victory records the names, recovered parts and both escort results exactly once',()=>{
  const {state,runtime,ui,calls}=fixture({formation:['guardian','carrier']});
  const parts={...state.fleet.parts};
  runtime.step(6000);
  assert.equal(ui.lastBattleReport.outcome,'victory');
  const result=calls.dialogs.at(-1).body;
  assert.match(result,/回收零件/);
  for(const {ship} of state.fleet.ships){
    assert.ok(result.includes(ship.name+'号'));
    assert.ok(ui.lastBattleReport.weapons.some(w=>w.name.startsWith(ship.name+'号 · ')));
  }
  for(const [key,count] of Object.entries(runtime.snapshot().hullParts)){
    assert.equal(state.fleet.parts[key],parts[key]);
    assert.equal(state.pendingLoot.find(item=>item.type==='hull_part_'+key)?.quantity,count);
  }
  assert.ok(validateState(structuredClone(state)));
});
