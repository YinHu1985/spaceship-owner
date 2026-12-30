import { createGame } from '../../voyage.js';
import { validateState } from '../../save-state.js';
import { computeStats } from '../../ship-stats.js';
import { hullDimensions } from '../../ship-config.js';
import { SHIP_COLORS, normalizeShipIdentity, randomShipName } from '../../ship-identity.js';
import { CAMPAIGN_STARTS, DEFAULT_CAMPAIGN_CONFIG, normalizeCampaignConfig } from '../../campaign.js';
import { HULL_TYPES } from '../../hull-types.js';
import { renderHullPreview } from '../views/hull-selector.js';
import { campaignSummary, renderCampaignStarts, renderDifficultyPreview, renderPressureSettings, renderLandscapeHint } from '../../main-menu.js';
import { campaignIntro } from '../views/officer.js';
import { renderNewGameConfirm, renderSettings } from '../views/dialogs.js';
import { resetGameSelection, returnToShipPosition } from '../model.js';
import { createEventScope } from '../lifecycle.js';

/** Title/new-game/settings/file workflows. Host services are injected and replaceable. */
export function createMenuController({session,getUI,document,window,files,audio,flightSettings,battle,map,host,playIntro,persist,render,notify}) {
  const $=selector=>document.querySelector(selector),events=createEventScope();
  let mounted=false,disposed=false,importRevision=0;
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
    map.stop('menu');battle.pause();if(session.hasSave())persist();host.close();getUI().screen='menu';render();window.scrollTo(0,0);
  }
  function continueGame() {
    if(!session.hasSave())return;
    host.close();getUI().screen='game';
    if(battle.isActive()){
      $('#title-root').hidden=true;$('#app').hidden=false;$('#app').inert=false;
      audio.setScene('battle');battle.setQuality(getUI().quality);battle.refreshAfterMenu();return;
    }
    returnToShipPosition(getUI(), session.getState());
    persist();render();
  }
  function newGame() {
    const ui=getUI(),config=normalizeCampaignConfig(ui.newConfig);if(!config)return;
    importRevision++;
    map.stop('new-game');battle.destroy();
    const state=createGame(undefined,config,ui.newShip);session.replace(state);host.close();resetGameSelection(ui,state);
    ui.autoPreferred=true;ui.battleSpeed=1;persist();render();window.scrollTo(0,0);
    playIntro(campaignIntro(state));
  }
  function readPressureConfig() {
    const current=getUI().newConfig.pressure,preset=$('#voyage-pressure-preset')?.value??current?.preset??'standard';
    return preset==='custom'?{preset,graceSteps:Number($('#voyage-pressure-grace')?.value??current?.graceSteps),intervalSteps:Number($('#voyage-pressure-interval')?.value??current?.intervalSteps),restSteps:Number($('#voyage-pressure-rest')?.value??current?.restSteps??3)}:{preset};
  }
  function beginNewGame() {
    const ui=getUI(),count=$('#voyage-count');if(count&&!count.reportValidity())return;
    if(['#voyage-pressure-grace','#voyage-pressure-interval','#voyage-pressure-rest'].some(selector=>{const input=$(selector);return input&&!input.reportValidity();}))return;
    const config=normalizeCampaignConfig({...ui.newConfig,pressure:readPressureConfig(),sectorCount:ui.newConfig.mode==='single'?1:Number(count?.value??ui.newConfig.sectorCount),sectorSize:Number($('#voyage-size')?.value??ui.newConfig.sectorSize)});
    if(!config)return notify('请选择有效的地图规模、星区数量与主线推进频率。',true);
    ui.newConfig=config;ui.newShip=normalizeShipIdentity({...ui.newShip,name:$('#voyage-ship-name-input')?.value??ui.newShip.name});
    if(session.hasSave())return host.show(renderNewGameConfirm({ui,config}),'new-game-confirm');
    newGame();
  }
  function settings() {
    battle.pause();
    host.show(renderSettings({ui:getUI(),audioSettings:audio.getSettings(),testAutopilot:flightSettings.getSettings().testAutopilot,battleActive:battle.isActive(),hasSave:session.hasSave()}),'settings-modal');
  }
  function showToggle(button,enabled) {
    button.setAttribute('aria-pressed',String(enabled));
    button.querySelector('.flight-setting-state').textContent=enabled?'已开启':'已关闭';
  }
  function input(event) {
    const ui=getUI(),target=event.target;
    if(target.id==='voyage-ship-name-input'){
      if(event.isComposing)return;
      const limited=Array.from(target.value).slice(0,16).join('');if(limited!==target.value)target.value=limited;
      ui.newShip.name=limited;refreshShipPreview();return;
    }
    if(['voyage-count','voyage-size','voyage-pressure-preset','voyage-pressure-grace','voyage-pressure-interval','voyage-pressure-rest'].includes(target.id)){
      const count=$('#voyage-count'),size=$('#voyage-size');
      const config=normalizeCampaignConfig({...ui.newConfig,pressure:readPressureConfig(),sectorCount:ui.newConfig.mode==='single'?1:Number(count?.value),sectorSize:Number(size?.value)});
      if(config){ui.newConfig=config;$('#voyage-difficulty-preview').innerHTML=renderDifficultyPreview(config);$('#voyage-summary').textContent=campaignSummary(config);
        $('.voyage-starts').outerHTML=renderCampaignStarts(config);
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
    if(!['save-import','menu-save-import'].includes(target.id)||!target.files?.[0])return;
    const revision=++importRevision;
    try {
      const imported=await files.readSave(target.files[0]);
      if(disposed||revision!==importRevision)return;
      if(!validateState(imported))throw new Error('无效存档');
      computeStats(imported);
      map.stop('import');battle.destroy();session.replace(imported);host.close();resetGameSelection(getUI(),imported);
      persist();render();notify('存档已恢复');
    } catch {
      if(!disposed&&revision===importRevision)notify('导入失败：请使用本游戏导出的有效 JSON 存档。',true);
    }
  }
  const actions={
    'main-menu':returnToMenu,'continue-game':continueGame,
    'new-game'(){map.stop('menu');battle.pause();host.close();getUI().screen='new';render();window.scrollTo(0,0);},
    'campaign-start'(button){
      const ui=getUI(),start=button.dataset.start;
      if(ui.screen!=='new'||!Object.hasOwn(CAMPAIGN_STARTS,start))return;
      ui.newConfig=normalizeCampaignConfig({...ui.newConfig,start,pressure:undefined});
      render();
      $(`[data-action="campaign-start"][data-start="${start}"]`)?.focus({preventScroll:true});
    },
    'campaign-mode'(button){
      const ui=getUI(),{start,pressure}=ui.newConfig;
      const world=button.dataset.mode==='single'?{mode:'single',sectorCount:1,sectorSize:80}:DEFAULT_CAMPAIGN_CONFIG;
      ui.newConfig=normalizeCampaignConfig({...world,start,pressure});render();
    },
    'new-ship-hull'(button){if(Object.hasOwn(HULL_TYPES,button.dataset.hullType)){getUI().newShip.hullType=button.dataset.hullType;refreshShipPreview();}},
    'new-ship-color'(button){if(Object.hasOwn(SHIP_COLORS,button.dataset.color)){getUI().newShip.color=button.dataset.color;refreshShipPreview();}},
    'random-ship-name'(){const ui=getUI();ui.newShip.name=randomShipName(Math.random,normalizeShipIdentity(ui.newShip).name);$('#voyage-ship-name-input').value=ui.newShip.name;refreshShipPreview();},
    'start-new-game':beginNewGame,'confirm-new-game':newGame,settings,
    'toggle-tutorials'(button){
      const ui=getUI();
      if(ui.modal!=='settings-modal')return;
      ui.tutorials=!ui.tutorials;
      files.writeTutorials?.(ui.tutorials);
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
    export(){files.exportSave(session.getState());notify('存档已导出');},
    import(){($('#modal-root #save-import')||$('#menu-save-import'))?.click();},
  };
  return {
    actions,settings,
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
