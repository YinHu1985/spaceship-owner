import { presentScene, reveal } from './services/scene-motion.js';
import { createHullInspector } from './controllers/hull-inspector.js';
import { computeStats } from '../ship-stats.js';
import { canVisit, localContact } from './locations.js';
import { isDocked } from '../location-access.js';
import { localPreferenceKey } from './map-display.js';
import { getCargoItems } from '../cargo.js';
import { renderMainMenu, renderNewGame } from '../main-menu.js';
import { createSession } from './session.js';
import { createUIState, emptyOffer, returnToShipPosition } from './model.js';
import { createActionRouter } from './action-router.js';
import { createModalHost } from './services/modal-host.js';
import { createNotifications } from './services/notifications.js';
import { createSaveStatus } from './services/save-status.js';
import { createInventoryController } from './controllers/inventory-controller.js';
import { createMapController } from './controllers/map-controller.js';
import { createBattleController } from './controllers/battle-controller.js';
import { createDialogController } from './controllers/dialog-controller.js';
import { createEventController } from './controllers/event-controller.js';
import { createMenuController } from './controllers/menu-controller.js';
import { createCatalogController } from './controllers/catalog-controller.js';
import { createPageController } from './controllers/page-controller.js';
import { createInputController } from './controllers/input-controller.js';
import { createStoryController } from './controllers/story-controller.js';
import { createTutorialController } from './controllers/tutorial-controller.js';
import { createInventoryActions } from './actions/inventory-actions.js';
import { createShipActions } from './actions/ship-actions.js';
import { createFormationController } from './actions/formation-actions.js';
import { selectedLoadout } from './ship-context.js';
import { createCommerceActions } from './actions/commerce-actions.js';
import { createContractActions } from './actions/contract-actions.js';
import { createInnActions } from './actions/inn-actions.js';
import { createMapActions } from './actions/map-actions.js';
import { createBattleActions } from './actions/battle-actions.js';
import { createTestActions } from './actions/test-actions.js';
import { renderShell } from './views/shell.js';
import { renderPage } from './views/pages.js';
import { renderCampaignNotice } from './views/dialogs.js';
import { officerDialogue } from './views/officer.js';
import { currentNode } from './view-helpers.js';

/** Composition root. Feature internals are private; only host services cross this boundary. */
export function createGameApplication({document,window,state,hasSave,library,repository,files,audio,flightSettings,mapPreferences,eventCatalog}) {
  const session=createSession({state,hasSave,library,repository}),getState=session.getState;
  const ui=createUIState(state,files.readQuality(),files.readTestMode?.(),files.readTutorials?.()),getUI=()=>ui,$=selector=>document.querySelector(selector);
  const notifications=createNotifications({document,audio,schedule:window.setTimeout.bind(window),cancel:window.clearTimeout.bind(window)});
  const notify=notifications.notify;
  const saveStatus=createSaveStatus({document,window,session,audio});
  let mounted=false,destroyed=false;
  let lastDetail=null;
  const host=createModalHost({
    document,getUI,beforeOpen:()=>map.stop('dialog'),
    beforeReplace(){
      inventory.beforeRender();
      if(ui.modal==='unsaved-confirm')menu.cancelReplacement();
    },
    afterOpen(){
      if(ui.modal==='unsaved-confirm')notifications.clear();
      tutorials.schedule();
    },
  });
  const inventory=createInventoryController({getState,getUI,document,window,isCombatActive:()=>battle.isActive(),act,render,notify,openLootDialog:()=>dialogs.openLootDialog()});
  const map=createMapController({getState,getUI,document,window,preferences:mapPreferences,audio,act,render,notify,showModal:host.show,isBattleActive:()=>battle.isActive()});
  const battle=createBattleController({getState,getUI,document,audio,flightSettings,render,notify,persist,showModal:host.show,closeModal:host.close,act,clearToast:notifications.clear,
    afterBattle:(topic,context)=>tutorials.afterBattle(topic,context)});
  const events=createEventController({getState,getUI,map,host,act,render,catalog:eventCatalog});
  const dialogs=createDialogController({events,getState,getUI,document,host,inventory,audio,battle,flightSettings,notify,render,act});
  const story=createStoryController({document,window,getUI,map,battle,inventory,audio});
  const tutorials=createTutorialController({getState,getUI,story,map,battle,persist});
  const menu=createMenuController({session,library,getUI,document,window,files,audio,flightSettings,battle,map,host,playIntro:tutorials.playIntro,persist,render,notify});
  const catalog=createCatalogController({getState,getUI,document,dialogs,render});
  const inspector=createHullInspector({document,window});
  const {navigate,rememberPage,actions:pageActions}=createPageController({getState,getUI,window,act,map,battle,events,render,notify,readScroll});
  const formation=createFormationController({getState,getUI,dialogs,host,act,render,document});
  const router=createActionRouter(
    menu.actions,catalog.actions,events.actions,pageActions,formation.actions,
    createTestActions({getState,getUI,act,render}),
    createInnActions({getState,getUI,act,host,render,notify}),
    createContractActions({getState,getUI,host,act,render,navigate,closeJournal:dialogs.requestClose}),
    createInventoryActions({getState,getUI,inventory,dialogs,host,act,persist,render,notify}),
    createShipActions({getState,getUI,dialogs,host,act,render,navigate,document,story}),
    createCommerceActions({getState,getUI,dialogs,host,act,persist,render,notify,navigate,rememberPage,scrollTop:()=>window.scrollTo(0,0)}),
    createMapActions({getState,getUI,map,host,act,render}),createBattleActions({getUI,battle,dialogs}),
    {
      'acknowledge-save':saveStatus.acknowledge,
      'retry-save'(){
        if(!session.unsaved()||ui.modal)return;
        battle.pause();
        const saved=persist();
        notify(saved?'已保存当前进度。':'保存仍然失败，请导出存档或清理本地空间。',!saved);
      },
      'inspect-hull':inspector.open,
      officer(button) {
        const preview=button.dataset.officer;
        const state=getState();
        notifications.clear();
        story.play(preview ? officerDialogue(preview,null,null,Number(button.dataset.level))
          : officerDialogue(state.ship.hullType,state.ship,currentNode(state)));
      },
      help:()=>dialogs.help(),'context-help':button=>dialogs.help(button.dataset.topic),
      'item-info':button=>dialogs.itemHelp(button.dataset.moduleId),
      'close-modal':()=>battle.isActive()?host.close():dialogs.requestClose(),
    },
  );
  const input=createInputController({getState,getUI,document,window,inventory,battle,map,dialogs,host,audio,router,render,notify});

  function updateSaveStatus() {
    // An action can run while the browser is still acquiring the slot.
    // Retry the latest state once, without flashing a storage failure.
    saveStatus.update(session.unsaved() && library?.retryWhenReady?.(persist));
  }
  function persist() { const saved=session.persist();updateSaveStatus();return saved; }
  function act(result,{quiet=false,showIncome=true,sound}={}) {
    const accepted=session.accept(result);
    if(result.ok&&sound)audio.play(sound);
    if(showIncome&&accepted.receipt)ui.income=accepted.receipt;
    if(result.ok&&result.campaignNotice)ui.campaignNotice=result.campaignNotice;
    updateSaveStatus();
    if(!result.ok||(!quiet&&!ui.income))notify(result.message||(result.ok?'操作完成':'操作失败'),!result.ok);
    return result.ok;
  }
  const scrollAreas={
    commercial:['.page-commercial .content','.contact-list','.price-group>div','.yard-services','.arena-loadout','.arena-match'],
    trade:['.page-trade .content','.page-trade .offer-panel','.exchange-grid-wrap','.offer-drop','.slot-grid-scroll'],
    map:['.starmap-viewport','.sector-map-viewport','.contact-list'],
    catalog:['.catalog-table-wrap','.catalog-categories','#enemy-catalog'],
    fleet:['.fleet-roster','.page-fleet .content','.fleet-detail','.fleet-deploy','.fleet-select'],
    hangar:['.equipment-panel','.slot-grid-scroll'],
    upgrade:['.ship-inspector','.hull-services'],
    refit:['.refit-cargo-panel','.slot-grid-scroll','.refit-equipped-list'],
  };
  const detailItem=()=>ui.page==='hangar'?ui.selected:ui.page==='refit'&&!ui.refitBatch?ui.refitSelected:null;
  // Scroll only the roster, including when a phone rotates to a horizontal list.
  function revealRosterSelection() {
    if(ui.screen!=='game')return;
    const list=ui.page==='fleet'?$('.fleet-roster'):
      ui.page==='commercial'&&ui.facility==='arena'?$('.arena-lobby .contact-list'):null;
    const active=list?.querySelector('button[aria-pressed="true"]');
    if(!active)return;
    const box=list.getBoundingClientRect(),row=active.getBoundingClientRect();
    list.scrollTop+=Math.min(0,row.top-box.top)+Math.max(0,row.bottom-box.bottom);
    list.scrollLeft+=Math.min(0,row.left-box.left)+Math.max(0,row.right-box.right);
  }
  function readScroll(returning=false) {
    const areas=new Set(scrollAreas[ui.page]);
    if(returning)areas.add('.page-'+ui.page+' .content');
    if(ui.page==='refit'&&ui.refitBatch){
      areas.add('.refit-layout');
      areas.add('.refit-batch-summary');
    }
    // Preserve repeated actions on one module, but start a new detail view at its heading.
    const id=detailItem();
    if(returning || (id && lastDetail?.page===ui.page && lastDetail.id===id)){
      if(ui.page==='hangar')areas.add('.ship-inspector');
      if(ui.page==='refit'){areas.add('.refit-layout');areas.add('.refit-selected');}
    }
    const positions={};
    for(const selector of areas){
      positions[selector]=[...document.querySelectorAll(selector)].map(node=>({top:node.scrollTop,left:node.scrollLeft}));
    }
    return positions;
  }
  function render(origin) {
    if(destroyed)return;
    updateSaveStatus();
    const state=getState();
    if(ui.storageSelection?.mode!==(ui.modal==='loot-modal'?'loot':ui.page))ui.storageSelection=null;
    ui.compactStorage=!!window.matchMedia?.('(orientation:landscape) and (max-width:1024px) and (max-height:540px), (orientation:landscape) and (max-height:620px) and (pointer:coarse)')?.matches;
    if(!state.encounter)ui.preparingEncounter=false;
    if(ui.screen!=='game'){
      map.disposeView();inventory.beforeRender();catalog.destroy();
      const title=$('#title-root');
      const switched=title.hidden||!title.querySelector(ui.screen==='new'?'.setup-screen':'.menu-screen');
      $('#app').hidden=true;$('#app').inert=true;title.hidden=false;
      const setupPanels=['.voyage-world-setup','.voyage-ship-setup'];
      const setupScroll=setupPanels.map(selector=>$(selector)?.scrollTop);
      if(ui.screen==='new')title.innerHTML=renderNewGame(ui.newConfig,ui.newShip);
      else {
        const resume=menu.resumeInfo();
        title.innerHTML=renderMainMenu(resume.state,resume);
      }
      if(switched)reveal(title.firstElementChild,window,210);
      if(ui.screen==='new')setupPanels.forEach((selector,i)=>{if(setupScroll[i])$(selector).scrollTop=setupScroll[i];});
      audio.setScene('ambient');audio.setPaused(false);return;
    }
    const entering=$('#app').hidden;
    $('#title-root').hidden=true;$('#app').hidden=false;$('#app').inert=!!ui.modal;
    map.disposeView();inventory.beforeRender();catalog.destroy();
    if(ui.page==='trade'&&!localContact(state,ui,ui.npcId)){
      ui.page=(ui.facility||isDocked(state))?'commercial':'map';
      Object.assign(ui,{npcId:null,tradeInspection:null,...emptyOffer()});
    }
    if(ui.page==='commercial'&&!canVisit(state,ui.facility))returnToShipPosition(ui,state);
    if(!['hangar','catalog','map'].includes(ui.page))ui.hangarInspect=null;
    if(ui.page==='refit'&&!getCargoItems(state).some(item=>item.id===ui.refitSelected))ui.refitSelected=null;
    const scrollPositions=origin?.scroll||readScroll();
    const detailId=detailItem();
    const newRefitSelection=ui.page==='refit'&&detailId&&detailId!==lastDetail?.id&&!origin;
    lastDetail=detailId?{page:ui.page,id:detailId}:null;
    const inspected=selectedLoadout(state,ui);
    const stats=computeStats(inspected),inBattle=ui.page==='battle';
    // Tools and charts keep the music of the ship's location. An arena
    // match takes precedence even though the campaign ship stays docked.
    audio.setScene(inBattle?'battle':isDocked(state)?'port':'ambient');
    if(!inBattle)audio.setPaused(false);
    const content=renderPage({state:inspected,campaign:state,ui,stats,travelState:map.getTravel(),mapPreferences:{local:mapPreferences.get(localPreferenceKey(state)),sectors:mapPreferences.get('sectors')}});
    presentScene($('#app'),renderShell({state,ui,content}),window,entering);
    if(ui.page==='map')map.bind();
    if(ui.page==='fleet')formation.bind();
    for(const [selector,positions] of Object.entries(scrollPositions)){
      document.querySelectorAll(selector).forEach((node,index)=>{
        node.scrollTop=positions[index]?.top||0;
        node.scrollLeft=positions[index]?.left||0;
      });
    }
    if(ui.page==='fleet'||!scrollPositions['.contact-list']?.length)revealRosterSelection();
    if(ui.page==='map') {
      const local=ui.mapView==='local';
      const viewport=local?'.starmap-viewport':'.sector-map-viewport';
      if(!scrollPositions[viewport]?.length)map.center(local?ui.node:ui.sector);
    }
    if(origin)window.scrollTo(origin.left,origin.top);
    // In the single-column layout the selected item's upgrades are below both inventories.
    if(newRefitSelection){
      const heading=$('.refit-selected-header');
      if(heading?.getBoundingClientRect().top>window.innerHeight*.65)heading.scrollIntoView({block:'start'});
    }
    map.refreshAnnotations();
    if(ui.page==='hangar')inventory.bindGrid();if(ui.page==='catalog')catalog.bind();
    if(!battle.isActive()&&!ui.modal){
      if(ui.income)dialogs.openIncome();
      else if(ui.campaignNotice){
        const notice=ui.campaignNotice;ui.campaignNotice=null;
        // The first lesson is the warning. Resume the normal encounter/loot
        // priority after it, including when the player skips the dialogue.
        if(notice.key==='aiAwakened'&&tutorials.invasion(()=>render()))return;
        host.show(renderCampaignNotice(notice,state),'campaign-notice-modal');
      }
      else if(state.encounter&&ui.page!=='battle'&&!ui.preparingEncounter)dialogs.openEncounter();
      else if(!state.encounter&&state.pendingLoot?.length)dialogs.openLootDialog();
    }
    tutorials.schedule();
  }
  return {
    playStory:story.play,
    mount(){
      if(destroyed)throw new Error('Create a new application after destroy.');
      if(mounted)return;mounted=true;
      window.addEventListener('resize',revealRosterSelection);
      inventory.mount();menu.mount();input.mount();render();
    },
    destroy(){
      if(destroyed)return;destroyed=true;
      window.removeEventListener('resize',revealRosterSelection);
      tutorials.destroy();story.destroy();inspector.destroy();input.destroy();menu.destroy();inventory.destroy();catalog.destroy();map.destroy();battle.destroy();
      saveStatus.destroy();library?.activate?.(null);
      notifications.destroy();host.destroy();audio.destroy();files.destroy();
    },
  };
}
