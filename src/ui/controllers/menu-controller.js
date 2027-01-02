import { createGame } from '../../voyage.js';
import { validateState } from '../../save-state.js';
import { computeStats } from '../../ship-stats.js';
import { hullDimensions } from '../../ship-config.js';
import { SHIP_COLORS, normalizeShipIdentity, randomShipName } from '../../ship-identity.js';
import { CAMPAIGN_STARTS, CHART_SHAPES, DEFAULT_CAMPAIGN_CONFIG, OPEN_CHART_SIZES, canChooseChartShape, normalizeCampaignConfig } from '../../campaign.js';
import { HULL_TYPES } from '../../hull-types.js';
import { renderHullPreview } from '../views/hull-selector.js';
import { campaignSummary, renderCampaignStarts, renderChartShapeField, renderDifficultyPreview, renderPressureSettings, renderLandscapeHint } from '../../main-menu.js';
import { campaignIntro } from '../views/officer.js';
import { renderNewGameConfirm, renderSettings } from '../views/dialogs.js';
import { renderUnsavedConfirm } from '../views/save-slots.js';
import { resetGameSelection, returnToShipPosition } from '../model.js';
import { createEventScope } from '../lifecycle.js';
import { createSlotActions } from './save-slots.js';

/** Title/new-game/settings/file workflows. Host services are injected and replaceable. */
export function createMenuController({session,library,getUI,document,window,files,audio,flightSettings,battle,map,host,playIntro,persist,render,notify}) {
  const $=selector=>document.querySelector(selector),events=createEventScope();
  let mounted=false,disposed=false,importRevision=0;
  let pendingVoyage=null, pendingReplacement=null;
  const worldChoices = new Map();
  const invasionLayouts = new Map();
  function suggestLandscape() {
    // Only the initial menu can open this hint. Rotation during play never opens a modal.
    const portrait = window.matchMedia?.('(orientation: portrait) and (max-width: 620px) and (pointer: coarse)');
    if (!portrait?.matches || getUI().modal) return;
    host.show(renderLandscapeHint(), 'landscape-hint');
    events.listen(portrait, 'change', event => {
      if (!event.matches && getUI().modal === 'landscape-hint') host.close();
    }, { once:true });
  }
  function refreshShipPreview() {
    const ui=getUI(),ship=normalizeShipIdentity(ui.newShip),dimensions=hullDimensions(ship.hullType);
    const preview=$('#voyage-ship-preview');if(!preview)return;
    preview.innerHTML=renderHullPreview(ship);$('#voyage-ship-name').textContent=ship.name+'号';
    $('#voyage-ship-capacity').textContent=`主仓 ${dimensions.main.usable} 格 · 舰队货仓 ${dimensions.cargo.width}×${dimensions.cargo.height}`;
    $('#voyage-paint-name').textContent=SHIP_COLORS[ship.color].name;
    document.querySelectorAll('[data-action="new-ship-hull"]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.hullType===ship.hullType)));
    document.querySelectorAll('[data-action="new-ship-color"]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.color===ship.color)));
  }
  function returnToMenu() {
    const ui=getUI();
    map.stop('menu');battle.pause();
    if(ui.screen==='game'&&session.hasSave()&&(!library||battle.isActive()||session.unsaved()))persist();
    host.close();ui.screen='menu';render();window.scrollTo(0,0);
  }
  function configure(ruleset) {
    const ui=getUI(),previous=ui.newConfig.ruleset||'invasion';
    worldChoices.set(previous,ui.newConfig);
    ui.newConfig=worldChoices.get(ruleset)||normalizeCampaignConfig({ruleset});
    importRevision++;
    map.stop('menu');battle.pause?.();host.close();ui.screen='new';render();window.scrollTo(0,0);
  }
  // Re-read the library when the title is shown or Continue is pressed.
  // A deleted record must never come back from the last in-memory session.
  function resumeInfo() {
    if(!library||session.unsaved())return {state:session.hasSave()?session.getState():null,battlePaused:battle.isActive()};
    const slots=library.list(),slot=slots.find(s=>s.status==='loaded');
    const active=session.activeSlot();
    const battlePaused=battle.isActive()&&!!slot&&active?.id===slot.id&&active.savedAt===slot.savedAt;
    return {slot,state:slot?.state??null,battlePaused,invalidSave:!slot&&slots.length>0};
  }
  function replaceVoyage(action,commit) {
    if(!session.unsaved?.())return commit();
    host.show(renderUnsavedConfirm(action),'unsaved-confirm');
    pendingReplacement=commit;
  }
  function load(state,slot) {
    return replaceVoyage(slot?'读取存档':'导入存档',()=>{
      if(slot && session.unsaved?.()){
        // The player may have left the confirmation open in another tab.
        const current=library.read(slot.id);
        if(current?.status!=='loaded'||current.savedAt!==slot.savedAt){
          host.close();render();
          return notify('存档已变化，请重新选择。',true);
        }
      }
      restore(state,slot);
      if(!slot&&!session.unsaved?.())notify('存档已恢复');
    });
  }
  function restore(state,slot) {
    importRevision++;
    map.stop('load');battle.destroy();host.close();
    session.replace(state,slot);
    const ui=getUI();
    resetGameSelection(ui,state);
    ui.autoPreferred=true;ui.battleSpeed=1;
    if(!slot)persist();
    // The previous voyage's map can still be mounted behind the load dialog.
    render({scroll:{},left:0,top:0});
  }
  function continueGame() {
    const {slot,state,battlePaused}=resumeInfo();
    if(!state)return render();
    if(slot&&!battlePaused)return restore(state,slot);
    host.close();getUI().screen='game';
    if(battlePaused){
      $('#title-root').hidden=true;$('#app').hidden=false;$('#app').inert=false;
      battle.refreshAfterMenu();return;
    }
    returnToShipPosition(getUI(), session.getState());
    persist();render({scroll:{},left:0,top:0});
  }
  function setTutorials(enabled) {
    getUI().tutorials=enabled;
    files?.writeTutorials?.(enabled);
  }
  function confirmingVoyage() {
    const ui=getUI();
    return pendingVoyage&&ui.screen==='new'&&ui.modal==='new-game-confirm';
  }
  function newGame() {
    if(!confirmingVoyage())return;
    const {config,ship,tutorials}=pendingVoyage;
    pendingVoyage=null;
    replaceVoyage('开始新航程',()=>launchVoyage(config,ship,tutorials));
  }
  function launchVoyage(config,ship,tutorials) {
    const ui=getUI();
    const state=createGame(undefined,config,ship);
    importRevision++;
    map.stop('new-game');battle.destroy();
    setTutorials(tutorials);
    session.replace(state);host.close();resetGameSelection(ui,state);
    ui.autoPreferred=true;ui.battleSpeed=1;persist();render();window.scrollTo(0,0);
    playIntro(campaignIntro(state));
  }
  function readPressureConfig() {
    const current=getUI().newConfig.pressure,preset=$('#voyage-pressure-preset')?.value??current?.preset??'standard';
    return preset==='custom'?{preset,graceSteps:Number($('#voyage-pressure-grace')?.value??current?.graceSteps),intervalSteps:Number($('#voyage-pressure-interval')?.value??current?.intervalSteps),restSteps:Number($('#voyage-pressure-rest')?.value??current?.restSteps??3)}:{preset};
  }
  function readChartConfig() {
    const draft=getUI().newConfig;
    const noFog=$('#voyage-no-fog');
    return {...draft,
      fullExploration:$('#voyage-full-exploration')?.checked??draft.fullExploration,
      fogOfWar:noFog?!noFog.checked:draft.fogOfWar};
  }
  function readWorldConfig() {
    const draft=readChartConfig();
    const sectorSize=Number($('#voyage-size')?.value??draft.sectorSize);
    if(!canChooseChartShape({ruleset:draft.ruleset,mode:draft.mode,sectorSize}))delete draft.chartShape;
    if(draft.ruleset==='open')return OPEN_CHART_SIZES.includes(sectorSize)
      ? normalizeCampaignConfig({...draft,sectorSize}) : null;
    return normalizeCampaignConfig({...draft,pressure:readPressureConfig(),sectorSize,
      sectorCount:draft.mode==='single'?1:Number($('#voyage-count')?.value??draft.sectorCount)});
  }
  function beginNewGame() {
    const ui=getUI(),count=$('#voyage-count');if(count&&!count.reportValidity())return;
    if(['#voyage-pressure-grace','#voyage-pressure-interval','#voyage-pressure-rest'].some(selector=>{const input=$(selector);return input&&!input.reportValidity();}))return;
    const config=readWorldConfig();
    if(!config)return notify('请选择有效的地图规模、星区数量与主线推进频率。',true);
    ui.newConfig=config;ui.newShip=normalizeShipIdentity({...ui.newShip,name:$('#voyage-ship-name-input')?.value??ui.newShip.name});
    pendingVoyage={config,ship:ui.newShip,tutorials:ui.tutorials};
    host.show(renderNewGameConfirm(pendingVoyage),'new-game-confirm');
  }
  function settings() {
    battle.pause();
    const ui=getUI(),hasSave=ui.screen==='game'||(library?!!resumeInfo().state:session.hasSave());
    host.show(renderSettings({ui,audioSettings:audio.getSettings(),testAutopilot:flightSettings.getSettings().testAutopilot,battleActive:battle.isActive()&&ui.screen==='game',hasSave}),'settings-modal');
  }
  function showToggle(button,enabled) {
    button.setAttribute('aria-pressed',String(enabled));
    button.querySelector('.flight-setting-state').textContent=enabled?'已开启':'已关闭';
  }
  function input(event) {
    const ui=getUI(),target=event.target;
    if(target.id==='voyage-full-exploration'||target.id==='voyage-no-fog'){
      ui.newConfig=normalizeCampaignConfig(readChartConfig());
      return;
    }
    if(target.id==='voyage-ship-name-input'){
      if(event.isComposing)return;
      const limited=Array.from(target.value).slice(0,16).join('');if(limited!==target.value)target.value=limited;
      ui.newShip.name=limited;refreshShipPreview();return;
    }
    if(['voyage-count','voyage-size','voyage-pressure-preset','voyage-pressure-grace','voyage-pressure-interval','voyage-pressure-rest'].includes(target.id)){
      const config=readWorldConfig();
      if(config){
        if(config.sectorSize!==ui.newConfig.sectorSize){
          const shapes=$('#voyage-multi-shape');
          if(shapes)shapes.innerHTML=renderChartShapeField(config);
        }
        ui.newConfig=config;
        $('.voyage-starts').outerHTML=renderCampaignStarts(config);
        if(config.ruleset==='open')return;
        $('#voyage-difficulty-preview').innerHTML=renderDifficultyPreview(config);$('#voyage-summary').textContent=campaignSummary(config);
        if(!['voyage-pressure-grace','voyage-pressure-interval','voyage-pressure-rest'].includes(target.id)) {
          const restoreFocus = target.id === 'voyage-pressure-preset' && document.activeElement === target;
          $('#voyage-pressure-config').outerHTML = renderPressureSettings(config);
          if (restoreFocus) $('#voyage-pressure-preset').focus({preventScroll:true});
        }
      }return;
    }
    const key=target.dataset.audioSetting;if(!['music','effects'].includes(key))return;
    audio.setSettings({[key]:Number(target.value)/100});
    const output=target.parentElement.querySelector('output');if(output)output.textContent=`${target.value}%`;
  }
  async function change(event) {
    const target=event.target;
    if(target.id==='voyage-pressure-preset'||target.id==='voyage-size')input(event);
    if(target.dataset.audioSetting==='effects')audio.play('confirm');
    if(target.id!=='save-import'||!target.files?.[0])return;
    const revision=++importRevision;
    try {
      const file=target.files[0];
      target.value='';
      const imported=await files.readSave(file);
      if(disposed||revision!==importRevision||target.isConnected===false)return;
      if(!validateState(imported))throw new Error('无效存档');
      computeStats(imported);
      load(imported);
    } catch {
      if(!disposed&&revision===importRevision)notify('导入失败，文件无法读取、存档损坏或版本不兼容。请尝试其他 JSON 存档。',true);
    }
  }
  const actions={
    ...createSlotActions({library,session,getUI,document,host,battle,notify,load}),
    'main-menu':returnToMenu,'continue-game':continueGame,
    'new-open':()=>configure('open'),
    'new-invasion':()=>configure('invasion'),
    'campaign-start'(button){
      const ui=getUI(),start=button.dataset.start;
      if(ui.screen!=='new'||!Object.hasOwn(CAMPAIGN_STARTS,start))return;
      ui.newConfig=normalizeCampaignConfig({...ui.newConfig,start,pressure:undefined});
      render();
      $(`[data-action="campaign-start"][data-start="${start}"]`)?.focus({preventScroll:true});
    },
    'campaign-mode'(button){
      const ui=getUI(),next=button.dataset.mode;
      if(ui.newConfig.ruleset==='open'||ui.newConfig.mode===next||!['single','sectors'].includes(next))return;
      const {mode,sectorCount,sectorSize,chartShape,start,pressure,fullExploration,fogOfWar}=ui.newConfig;
      invasionLayouts.set(mode,{mode,sectorCount,sectorSize,chartShape});
      const world=invasionLayouts.get(next)??(next==='single'?{mode:'single'}:DEFAULT_CAMPAIGN_CONFIG);
      ui.newConfig=normalizeCampaignConfig({...world,start,pressure,fullExploration,fogOfWar});render();
    },
    'campaign-shape'(button){
      const ui=getUI(),chartShape=button.dataset.shape;
      if(ui.screen!=='new'||!canChooseChartShape(ui.newConfig)||!Object.hasOwn(CHART_SHAPES,chartShape))return;
      ui.newConfig=normalizeCampaignConfig({...ui.newConfig,chartShape});
      document.querySelectorAll('[data-action="campaign-shape"]').forEach(choice=>{
        choice.setAttribute('aria-pressed',String(choice.dataset.shape===chartShape));
      });
    },
    'new-ship-hull'(button){if(Object.hasOwn(HULL_TYPES,button.dataset.hullType)){getUI().newShip.hullType=button.dataset.hullType;refreshShipPreview();}},
    'new-ship-color'(button){if(Object.hasOwn(SHIP_COLORS,button.dataset.color)){getUI().newShip.color=button.dataset.color;refreshShipPreview();}},
    'random-ship-name'(){const ui=getUI();ui.newShip.name=randomShipName(Math.random,normalizeShipIdentity(ui.newShip).name);$('#voyage-ship-name-input').value=ui.newShip.name;refreshShipPreview();},
    'start-new-game':beginNewGame,
    'toggle-new-tutorials'(button){
      if(!confirmingVoyage())return;
      pendingVoyage.tutorials=!pendingVoyage.tutorials;
      showToggle(button,pendingVoyage.tutorials);
    },
    'confirm-new-game':newGame,
    'discard-unsaved'(){
      if(getUI().modal!=='unsaved-confirm'||!pendingReplacement)return;
      const commit=pendingReplacement;
      pendingReplacement=null;
      commit();
    },
    settings,
    'toggle-tutorials'(button){
      const ui=getUI();
      if(ui.modal!=='settings-modal')return;
      setTutorials(!ui.tutorials);
      showToggle(button,ui.tutorials);
    },
    'test-mode'(button){
      const ui=getUI();
      if(ui.modal!=='settings-modal'||battle.isActive())return;
      ui.testMode=!ui.testMode;
      if(!ui.testMode&&ui.catalogCategory==='hullPart')ui.catalogCategory='all';
      files.writeTestMode?.(ui.testMode);
      showToggle(button,ui.testMode);
    },
    'audio-mute'(button){const muted=!audio.getSettings().muted;audio.setSettings({muted});if(!muted)void audio.unlock();button.setAttribute('aria-pressed',String(muted));button.classList.toggle('primary',!muted);button.classList.toggle('subtle',muted);button.textContent=muted?'已静音 · 开启声音':'声音已开启 · 静音';},
    'test-autopilot'(button){const chosen=flightSettings.setTestAutopilot(!flightSettings.getSettings().testAutopilot);battle.setTestAutopilot(chosen.testAutopilot);showToggle(button,chosen.testAutopilot);},
    quality(button) {
      const quality = button.dataset.quality;
      getUI().quality = quality;
      battle.setQuality(quality);
      files.writeQuality(quality);
      for (const choice of document.querySelectorAll('[data-quality]')) {
        const selected = choice.dataset.quality === quality;
        choice.setAttribute('aria-pressed', String(selected));
        choice.classList.toggle('primary', selected);
        choice.classList.toggle('subtle', !selected);
      }
    },
    export(){
      if(battle.isActive())battle.pause();
      const state=getUI().screen==='game'?session.getState():resumeInfo().state;
      if(!state)return notify('没有可导出的存档。',true);
      try{files.exportSave(state);notify('存档已导出');}
      catch{notify('导出失败，请检查下载权限后重试。',true);}
    },
    import(){$('#modal-root #save-import')?.click();},
  };
  return {
    actions,settings,resumeInfo,
    cancelReplacement(){pendingReplacement=null;},
    mount(){
      if(mounted)return;
      mounted=true;disposed=false;
      events.listen(document,'input',input);
      events.listen(document,'change',change);
      suggestLandscape();
    },
    destroy(){disposed=true;mounted=false;importRevision++;events.clear();},
  };
}
