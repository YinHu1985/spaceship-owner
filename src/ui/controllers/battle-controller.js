import { effectiveReduction } from '../../combat-damage.js';
import * as G from '../../domain.js';
import { returnToShipPosition, returnFromEncounter } from '../model.js';
import { selectedLoadout, serviceShipId } from '../ship-context.js';
import { startCombat as startBrowserCombat } from '../../combat.js';
import { renderBattleBay } from '../../battle-bay.js';
import { renderWeaponHotbar } from '../../weapon-controls.js';
import { AI_NAMES, itemDisplayName } from '../../item-presentation.js';
import { fmt, pct, precise, installed } from '../view-helpers.js';
import { escortAbilityLabel, renderEscortMeters, renderEscortStatus, renderPauseLabel } from '../views/battle.js';
import { renderBattleOutcome, renderRescueRequest, renderBossIntel } from '../views/battle-outcome.js';
import { renderBattleReport } from '../views/battle-report.js';
import { renderArenaResult, renderRivalIntel } from '../views/arena-result.js';

/** Owns the browser battle runtime and HUD; it never owns the campaign or modal stack. */
export function createBattleController({
  getState, getUI, document, audio, flightSettings,
  render, notify, persist, showModal, closeModal, act, clearToast,
  startCombat = startBrowserCombat, afterBattle = () => {},
}) {
  const $ = selector => document.querySelector(selector);
  let combat = null, battleHud = null, combatStats = null, generation = 0;
  let lastResultMarkup = null;
  let match = null;
  let escortMeters = [];
  const combatShip = () => match?.player ?? getState();

  function describeReport(report, outcome) {
    if (!report) return null;
    const state = getState();
    function describeModule(row){
      const [shipId,itemId]=String(row.id).split('/');
      const escort=itemId&&state.fleet?.ships.find(s=>s.ship.id===shipId);
      const item=(escort||state).items.find(item=>item.id===(escort?itemId:row.id));
      const label=item?itemDisplayName(item):row.type;
      return { ...row, name:escort?escort.ship.name+'号 · '+label:label };
    }
    return { ...report, outcome,
      location: match ? '竞技场 · '+match.opponent.name+'号' : state.map.nodes.find(node => node.id === state.map.currentId)?.name || '',
      weapons: (report.weapons || []).map(describeModule),
      pointDefenses:(report.pointDefenses||[]).map(describeModule),
    };
  }
  function openReport(source) {
    const ui = getUI();
    if (combat) combat.pause();
    const report = combat ? describeReport(combat.snapshot().report, 'active') : ui.lastBattleReport;
    if (!report) return notify('暂无战斗统计。', true);
    showModal(renderBattleReport(report, { returnToResult: source === 'result' && !!lastResultMarkup }), 'combat-report-modal');
    return report;
  }

  function stopRuntime() {
    generation++;
    const previous = combat;combat = null;
    previous?.destroy();
  }
  function inLobby() {
    const ui=getUI();
    return !combat && !match && !ui.modal && ui.screen==='game' && ui.page==='commercial' && ui.facility==='arena';
  }
  function selectOpponent(id) {
    if(!inLobby()||!G.getArenaOpponents(getUI().testMode).some(entry=>entry.id===id))return;
    getUI().arenaOpponentId=id;
    render();
  }
  function refreshArenaControls(action) {
    if(!inLobby())return;
    render();
    $(`.arena-flight [data-action="${action}"][aria-pressed="true"]`)?.focus({preventScroll:true});
  }
  function challenge(id) {
    const ui=getUI();
    const opponents=G.getArenaOpponents(ui.testMode);
    const selected=opponents.find(entry=>entry.id===ui.arenaOpponentId)||opponents[0];
    if(!inLobby() || id!==selected.id)return false;
    const entry=G.beginArenaMatch(getState(),id,{testMode:ui.testMode});
    if(!entry.ok){notify(entry.message,true);return false;}
    match=entry.match;
    ui.arenaOpponentId=id;
    return launch();
  }
  function launch() {
    const state=combatShip(),ui=getUI();
    if(combat||!state.encounter)return false;
    clearToast();closeModal();
    combatStats=G.computeStats(state);
    state.encounter.phase='combat';ui.preparingEncounter=false;
    ui.battleSelected=(combatStats.weapons.find(w=>w.mode==='manual')||combatStats.weapons[0]||state.items.find(installed))?.id||null;
    ui.page='battle';
    const token=++generation;
    let runtime;
    try {
      render();
      runtime=startCombat($('#combat-canvas'),{
      flightPad:$('#flight-pad'),
      ...(match?{arena:match.arena}:{formation:G.getBattleFormation(state),manualEscortPolicy:G.getManualEscortPolicy(state)}),
      escorts:match?[]:G.getBattleEscorts(state),
      stats:combatStats,hull:state.hull,encounter:state.encounter,autopilot:ui.autoPreferred,
      shipAppearance:state.ship,testAutopilot:flightSettings.getSettings().testAutopilot,simulationSpeed:ui.battleSpeed,
      isInputBlocked:()=>!!getUI().modal||getUI().screen!=='game',
      onUpdate:data=>{if(token===generation)updateHud(data);},
      onComplete:result=>{if(token===generation)finishBattle(result);},
      onSound:event=>{if(token===generation)audio.combatEvent(event);},
    });} catch {
      if(token===generation){
        generation++;combatStats=null;battleHud=null;
        if(match){
          match.settle('cancelled');match=null;
          ui.page='commercial';ui.battleSelected=null;render();
          notify('对战启动失败，门票已退还。',true);
          return false;
        }
        if(state.encounter)state.encounter.phase='preparation';
        ui.page='hangar';ui.preparingEncounter=false;render();
        notify('战场初始化失败，已返回战斗准备。请重试。',true);
      }
      return false;
    }
    if(token!==generation){runtime.destroy();return false;}
    combat=runtime;combat.setQuality(ui.quality);$('#combat-canvas').focus();
    if(match)persist();
    return true;
  }
  function updateEscorts({escorts=[],paused}) {
    const panel=$('#battle-escorts');
    if(!panel)return;
    const meters=escorts.map(renderEscortMeters);
    // Only a new roster replaces the controls. A press, focus or hover may
    // span many HUD ticks at 4× speed.
    if(panel.children?.length!==escorts.length||escorts.some((e,i)=>panel.children[i].dataset.escortId!==e.ship.id)){
      panel.innerHTML=renderEscortStatus(escorts,meters);
      escortMeters=meters;
    }
    panel.hidden=!escorts.length;
    Array.from(panel.children||[]).forEach((row,i)=>{
      const escort=escorts[i], {ability,disabled,abilityMode,canSetAbilityMode}=escort;
      if(escortMeters[i]!==meters[i])row.querySelector('.escort-meters').innerHTML=meters[i];
      const control=row.querySelector('.escort-ability');
      const ready=!disabled&&!paused&&!!ability?.canUse;
      control.disabled=!ready;
      control.classList.toggle('engaged',!disabled&&!!ability?.active);
      const label=escortAbilityLabel(escort,paused),status=control.querySelector('.escort-ability-state');
      if(status.textContent!==label)status.textContent=label;
      const mode=row.querySelector('.escort-mode'),auto=abilityMode!=='manual';
      mode.disabled=disabled||!canSetAbilityMode;
      const next=auto?'manual':'auto';
      if(mode.dataset.mode!==next){
        mode.dataset.mode=next;
        mode.setAttribute('aria-pressed',String(auto));
        mode.textContent=auto?'自动':'手动';
        mode.dataset.hint=`本场切换为${auto?'手动':'自动'}释放能力，僚舰继续自动驾驶和开火。`;
      }
    });
    escortMeters=meters;
  }
  function updateHud(data){
   const state=getState(),ui=getUI();
    audio.setPaused(ui.screen==='game'&&!!data.paused);
    // The keyboard, focus changes and dialogs can also pause the simulation.
    if (battleHud?.paused !== data.paused) {
      const control = $('#battle-pause-control');
      if (control) {
        control.dataset.action = data.paused ? 'resume' : 'pause';
        control.innerHTML = renderPauseLabel(data.paused);
      }
    }
    if(data.paused&&data.escorts?.length&&(!battleHud?.paused||battleHud.manualEscortPolicy!==data.manualEscortPolicy)){
      const note=$('#manual-escort-note');
      const available=data.escorts.some(escort=>escort.canSetAbilityMode);
      document.querySelectorAll('[data-action="manual-escort-policy"]').forEach(button=>{
        const selected=button.dataset.policy===data.manualEscortPolicy;
        button.disabled=!available;
        button.setAttribute('aria-pressed',String(selected));
        if(selected&&note)note.textContent=button.dataset.hint;
      });
    }
    battleHud=data;if(!$('#hud-hull'))return;
    if(data.paused)document.querySelectorAll('[data-action="power-priority"]').forEach(button=>{
      button.setAttribute('aria-pressed',String(button.dataset.priority===(data.powerPriority||'balanced')));
    });
    updateEscorts(data);
    const st=data.liveStats||combatStats||G.computeStats(state);
    for(const key of ['hull','shield','energy']){$(`#hud-${key}`).textContent=fmt(data[key]);$(`#bar-${key}`).style.width=`${Math.max(0,data[key]/(key==='hull'?st.maxHull:st[key]||1)*100)}%`;}
    $('#hud-kills').textContent=data.arena?data.arena.seconds+' 秒':data.kills;
    $('#battle-scene').textContent=data.scene?.name||'纵向突围';
    if(!match)$('#escape-probability').textContent=pct(st.escapeChance)+'%';
    $('#hud-shield-reduction').textContent=precise(effectiveReduction(st,'beam',data.shield>0));
    $('#hud-armor-reduction').textContent=precise(effectiveReduction(st,'kinetic',data.shield>0));$('#hud-antiair-reduction').textContent=precise(st.antiAirReduction);
    $('#hud-ai-level').textContent=st.aiLevel?AI_NAMES[st.aiLevel]:'OFF';
    $('#hud-time').textContent=`${String(Math.floor(data.elapsed/60)).padStart(2,'0')}:${String(Math.floor(data.elapsed%60)).padStart(2,'0')}`;
    $('#battle-wave').textContent=typeof data.wave==='string'?data.wave:`第 ${data.wave||1} 波`;
    $('#bar-progress').style.width=`${Math.min(100,data.progress>1?data.progress:data.progress*100)}%`;
    $('#battle-pause').hidden=!data.paused;
    $('#boss-intel').innerHTML=data.arena?renderRivalIntel(data.arena):renderBossIntel(data);
    ui.autoPreferred=!!data.autopilot;ui.battleSpeed=data.speedMultiplier||1;
    const toggle=$('#auto-toggle');toggle.disabled=false;toggle.classList.toggle('primary',!!data.autopilot);toggle.classList.toggle('subtle',!data.autopilot);toggle.setAttribute('aria-pressed',String(!!data.autopilot));toggle.querySelector('span').textContent=data.autopilot?'自动驾驶中 · 手动接管':'开启自动驾驶';
    document.querySelectorAll('[data-action="battle-speed"]').forEach(button=>{button.disabled=!data.autopilot;button.setAttribute('aria-pressed',String(Number(button.dataset.speed)===(data.speedMultiplier||1)));});
    $('#ai-status').textContent=data.autopilot?`${data.testAutopilot?'测试驾驶 · ':''}${AI_NAMES[st.aiLevel]}`:'手动驾驶';
    const guardStatus=data.withdrawing?'前卫后撤避险':data.covering!=null?'掩护僚舰 '+data.covering:'';
    $('#ai-decision').textContent=data.autopilot?[guardStatus,data.aiDecision||'扫描并规划航迹'].filter(Boolean).join(' · '):'等待手动操纵';
    $('#arena-mode').textContent=data.autopilot?`${data.testAutopilot?'测试驾驶':'AUTOPILOT'} / ${['','ASSIST','TACTICAL','PREDICTIVE'][st.aiLevel]}`:'MANUAL / PILOT CONTROL';
    $('#arena-mode').classList.toggle('test-pilot-active',!!data.autopilot&&!!data.testAutopilot);
    $('#arena-speed').textContent=`${data.speedMultiplier||1}× / ${data.paused?'PAUSED':'LIVE'}`;
    updateBattleBayStatus(data);
  }

  function updateBattleBayStatus(data){
   updateWeaponHotbar(data);
   const status=new Map((data.weaponStatus||[]).map(w=>[w.id,w]));
   for(const el of document.querySelectorAll('[data-weapon-status]')){
    const w=status.get(el.dataset.weaponStatus);if(!w)continue;
    const label=w.mode==='off'?'已关闭':data.paused?'战斗暂停中':w.activeRemaining>0?`照射中 ${w.activeRemaining.toFixed(1)}s`:w.cooldownRemaining>0?`冷却 ${w.cooldownRemaining.toFixed(1)}s`:w.mode==='manual'?(w.canFire?`就绪 · 已发 ${w.shots} 次`:w.blockedReason):`自动发射 · 已发 ${w.shots} 次`;
    if(el.dataset.bayLabel){
     const hint=`${el.dataset.bayLabel} · ${label}`;
     if(el.dataset.hint!==hint)el.dataset.hint=hint;
    }else if(el.textContent!==label)el.textContent=label;
   }
   for(const el of document.querySelectorAll('[data-weapon-cooldown]')){
    const w=status.get(el.dataset.weaponCooldown),spec=combatStats?.weapons.find(v=>v.id===w?.id);if(!w||!spec)continue;
    const ready=w.mode==='off'?0:Math.max(0,Math.min(100,(1-w.cooldownRemaining/spec.interval)*100));el.style.width=ready+'%';
    el.closest('[role="progressbar"]')?.setAttribute('aria-valuenow',String(Math.round(ready)));
   }
   for(const button of document.querySelectorAll('[data-action="fire-weapon"]')){
    const w=status.get(button.dataset.moduleId);button.disabled=!w?.canFire;
    const inline=button.classList.contains('bay-inline-fire');
    // Grid buttons already expose the bay's live hover status.
    if(!inline){
     const hint=w?.canFire?`发射一次 · 消耗 ${precise(w.energyCost)} 电能`:w?.blockedReason||'等待战斗遥测';
     if(button.dataset.hint!==hint)button.dataset.hint=hint;
    }
    button.querySelector('span').textContent=w?.mode==='manual'&&!w.canFire?(inline?(data.paused?'暂停':w.cooldownRemaining>0?'冷却':w.blockedReason.includes('能量')||w.blockedReason.includes('电池')?'缺能':'等待'):(w.cooldownRemaining>0?`冷却 ${w.cooldownRemaining.toFixed(1)}s`:w.blockedReason)):button.dataset.fireLabel;
   }
  }
  function useAbility(){
    if(!combat||getUI().modal)return;
    const result=combat.activateAbility();
    if(!result.ok)notify(result.message,true);
    $('#combat-canvas')?.focus({preventScroll:true});
    return result;
  }
  function commandEscort(command,...args) {
    if(!combat||match||getUI().modal||getUI().screen!=='game')return;
    const result=combat[command](...args);
    if(!result.ok)notify(result.message,true);
    if(!battleHud?.paused)$('#combat-canvas')?.focus({preventScroll:true});
    return result;
  }
  function updateWeaponHotbar(data){
   const ability=data.ability,control=$('#hull-ability');
   if(ability&&control){
    const {type,active,cooldown,cooldownRemaining,canUse}=ability;
    control.disabled=!canUse;
    control.classList.toggle('ready',canUse);
    control.classList.toggle('engaged',active);
    const label=data.paused?'暂停':ability.charging?'蓄力中':
      type==='phase'&&active?'投影 '+ability.projections.length+' · 余 '+ability.charges:
      type==='interceptor'&&ability.grazeFlash?'擦弹 ×'+ability.grazes:
      active?'生效 '+ability.remaining.toFixed(1)+'s':
      !canUse?(cooldownRemaining>0?cooldownRemaining.toFixed(1)+'s':ability.blockedReason):
      type==='assault'||type==='phase'?'储备 '+ability.charges+' / '+ability.maxCharges:type==='arsenal'?'储备 '+ability.reserve+' 发':'就绪';
    control.querySelector('.hotkey-state').textContent=label;
    control.querySelector('.hotkey-charge').style.width=(cooldown?100*(1-cooldownRemaining/cooldown):100)+'%';
   }
   const statuses=new Map((data.weaponStatus||[]).map(w=>[w.id,w]));
   for(const button of document.querySelectorAll('[data-action="hotkey-fire"]')){
    const w=statuses.get(button.dataset.moduleId),spec=combatStats?.weapons.find(v=>v.id===w?.id);button.disabled=!w?.canFire;button.classList.toggle('ready',!!w?.canFire);
    if(!w)continue;
    const label=w.mode==='off'?'已关闭':data.paused?'暂停':w.activeRemaining>0?`照射 ${w.activeRemaining.toFixed(1)}s`:w.mode!=='manual'?'自动模式':w.cooldownRemaining>0?`${w.cooldownRemaining.toFixed(1)}s`:w.canFire?'就绪':w.blockedReason;
    button.querySelector('.hotkey-state').textContent=label;
    const hint=w.canFire?`${button.dataset.slot.toUpperCase()} 发射`:w.blockedReason||label;
    if(button.dataset.hint!==hint)button.dataset.hint=hint;
    button.querySelector('.hotkey-charge').style.width=(w.mode==='off'?0:Math.max(0,Math.min(100,(1-w.cooldownRemaining/(spec?.interval||1))*100)))+'%';
   }
  }
  function fireBoundWeapon(key){
   const state=combatShip(),ui=getUI();
   if(!combat||ui.modal)return;
   const id=state.weaponBindings?.[key];if(!id)return;
   return manualFire(id);
  }
  function editModule(command,...args){
   if(combat)return command(combatShip(),...args);
   const state=getState();
   return G.runShipCommand(state,serviceShipId(state,getUI()),command,...args);
  }
  function changeWeaponBinding(key,id){
   const state=combat?combatShip():selectedLoadout(getState(),getUI());
   const result=editModule(G.bindWeapon,key,state.weaponBindings?.[key]===id?null:id);if(!result.ok)return notify(result.message,true);
   if(combat){combatStats=G.computeStats(state);combat.updateLoadout(combatStats);refreshBattleBay();if(!match)persist();}
   else{persist();render();}
  }
  // Switch panels without replacing the live canvas or changing pause state.
  function toggleBay(){
    const button=$('#battle-bay-toggle');
    if(!button||!combat||getUI().modal)return;
    const open=button.getAttribute('aria-expanded')!=='true';
    button.setAttribute('aria-expanded',String(open));
    button.querySelector('span').textContent=open?'收起格仓':'格仓';
    if(open)button.focus({preventScroll:true});
  }
  function refreshBattleBay(){
   const state=combatShip(),ui=getUI();
   const scroll=$('#battle-bay .slot-grid-scroll')?.scrollLeft||0,scrollTop=$('#battle-bay')?.scrollTop||0;
   const {action,moduleId:id,mode,slot}=document.activeElement?.dataset||{};
   $('#battle-bay').outerHTML=renderBattleBay(state,ui.battleSelected);
   $('#battle-bay').scrollTop=scrollTop;
   const viewport=$('#battle-bay .slot-grid-scroll');if(viewport)viewport.scrollLeft=scroll;
   const hotbar=$('#weapon-hotbar');if(hotbar)hotbar.outerHTML=renderWeaponHotbar(state);
   if(battleHud)updateBattleBayStatus(battleHud);
   if(action&&id){
    const replacement=[...document.querySelectorAll('#battle-bay [data-action]')].find(el=>
      el.dataset.action===action&&el.dataset.moduleId===id&&el.dataset.mode===mode&&el.dataset.slot===slot);
    replacement?.focus({preventScroll:true});
   }
  }
  function changeModuleMode(id,mode){
   const state=combatShip(),ui=getUI();
   if(combat)state.hull=combat.snapshot().hull;
   const result=editModule(G.setItemMode,id,mode);if(!result.ok)return notify(result.message,true);
   if(combat){
    combatStats=G.computeStats(state);combat.updateLoadout(combatStats);state.hull=combat.snapshot().hull;ui.battleSelected=id;refreshBattleBay();if(!match)persist();
   }else{persist();render();}
  }

  function manualFire(id){
    if(!combat||getUI().modal)return;
    const result=combat.manualFire(id);if(!result.ok)notify(result.message,true);
    updateBattleBayStatus(combat.snapshot());return result;
  }
  function finishMatch(result){
    const ui=getUI();
    const outcome=result.forfeit?'forfeit':result.draw?'draw':result.victory?'victory':'defeat';
    const report=describeReport(result.report||combat?.snapshot().report,'arena-'+outcome);
    const {opponent,settle}=match;
    stopRuntime();
    match=null;battleHud=null;combatStats=null;
    const receipt=settle(outcome);
    ui.page='commercial';ui.facility='arena';ui.battleSelected=null;
    ui.lastBattleReport=report;
    persist();render();
    audio.play(result.victory?'victory':result.draw?'confirm':'defeat');
    lastResultMarkup=renderArenaResult(opponent,{...result,report},receipt);
    showModal(lastResultMarkup,'result-modal');
    afterBattle('arenaAfter',{outcome});
    return receipt;
  }
  function finishBattle(result){
    if(match)return finishMatch(result);
    const state=getState(),ui=getUI();
    const report=describeReport(result.report||combat?.snapshot().report,result.victory?'victory':'defeat');
    stopRuntime();
    const before={credits:state.credits,scrap:state.scrap,count:state.items.length};
    const encounter=state.encounter;
    const settlement=G.completeBattle(state,result);
    if(!settlement.ok){
      // Keep the unresolved encounter intact; never show a successful reward
      // screen or persist a partial outcome when the domain rejects settlement.
      if(state.encounter)state.encounter.phase='preparation';
      returnToShipPosition(ui,state);render();notify(settlement.message,true);
      return settlement;
    }
    if(report)ui.lastBattleReport=report;
    persist();returnFromEncounter(ui,state,result.victory?encounter:null);render();
    audio.play(result.victory?'victory':'defeat');
    lastResultMarkup=renderBattleOutcome({state,result:{...result,report},settlement,before});
    showModal(lastResultMarkup,'result-modal');
    // A rescue can cross a front deadline. Show the alert after the result closes.
    if(settlement.campaignNotice)ui.campaignNotice=settlement.campaignNotice;
    afterBattle('battleAfter',{victory:result.victory});
    return settlement;
  }
  function escape(){
    if(match)return;
    const state=getState(),encounter=state.encounter;
    const result=G.escapeEncounter(state);act(result);persist();closeModal();
    if(state.encounter)launch();else {returnFromEncounter(getUI(),state,encounter);render();}
    return result;
  }
  // A player can leave before onComplete. Capture the same per-ship damage
  // from the current fixed step, independent of the HUD refresh interval.
  function flightAtExit(snapshot){
    return {hull:snapshot.hull,escorts:snapshot.escorts?.map(e=>({shipId:e.ship.id,hull:e.hull}))};
  }
  function retreat(){
    if(!combat)return;
    if(match)return finishMatch({forfeit:true,arena:{reason:'forfeit',scores:combat.snapshot().arena?.scores}});
    const state=getState(),ui=getUI();
    const snapshot=combat.snapshot();
    const report=describeReport(snapshot.report,'escaped');
    const encounter=state.encounter;
    const result=G.escapeEncounter(state,flightAtExit(snapshot));act(result);persist();
    if(!state.encounter){
      if(report)ui.lastBattleReport=report;
      lastResultMarkup=null;
      stopRuntime();
      persist();returnFromEncounter(ui,state,encounter);render();
      afterBattle('retreat');
    }else{
      const control=$('[data-action="retreat"]');if(control){control.disabled=true;control.textContent='航道已锁定';}
      combat?.resume();
    }
    return result;
  }
  return {
    isActive:()=>!!combat,getHud:()=>battleHud,getStats:()=>combatStats,
    openReport,
    closeReport(){if(!combat&&getUI().lastBattleReport&&lastResultMarkup)showModal(lastResultMarkup,'result-modal');else closeModal();},
    launch,challenge,selectOpponent,refreshArenaControls,updateHud,useAbility,manualFire,fireBoundWeapon,changeWeaponBinding,changeModuleMode,
    useEscortAbility:index=>commandEscort('activateEscortAbility',index),
    setEscortAbilityMode:(index,mode)=>commandEscort('setEscortAbilityMode',index,mode),
    setManualEscortPolicy(value){
      if(battleHud?.paused&&battleHud.escorts?.length)return commandEscort('setManualEscortPolicy',value);
    },
    refreshBay:refreshBattleBay,toggleBay,
    selectModule(id){if(combat){getUI().battleSelected=id;refreshBattleBay();}},
    pause:()=>combat?.pause(),resume:()=>{if(!getUI().modal)combat?.resume();},
    toggleAutopilot:()=>combat?.setAutopilot(!battleHud?.autopilot),
    setPowerPriority:value=>{if(battleHud?.paused&&!getUI().modal)combat?.setPowerPriority(value);},
    setSpeed:value=>combat?.setSpeed(value),setQuality:value=>combat?.setQuality(value),
    setTestAutopilot:value=>combat?.setTestAutopilot(value),
    refreshAfterMenu(){
      if(!combat)return;audio.setScene('battle');combat.setQuality(getUI().quality);updateHud(combat.snapshot());
    },
    escape,retreat,
    requestRescue:()=>{if(!match)showModal(renderRescueRequest(getState()));},
    confirmRescue(){
      if(!combat||match)return;
      const snapshot=combat.snapshot();
      closeModal();return finishBattle({...flightAtExit(snapshot),victory:false,hull:0,kills:snapshot.kills||0,bosses:snapshot.bosses||0});
    },
    destroy(){stopRuntime();match=null;if(getState().encounter)getState().encounter.phase='preparation';battleHud=null;combatStats=null;},
  };
}
