import { createHullInspector } from './controllers/hull-inspector.js';
import { computeStats } from '../ship-stats.js';
import { canVisit, localContact } from './locations.js';
import { getCargoItems } from '../cargo.js';
import { renderMainMenu, renderNewGame } from '../main-menu.js';
import { createSession } from './session.js';
import { createUIState } from './model.js';
import { createActionRouter } from './action-router.js';
import { createModalHost } from './services/modal-host.js';
import { createNotifications } from './services/notifications.js';
import { createInventoryController } from './controllers/inventory-controller.js';
import { createMapController } from './controllers/map-controller.js';
import { createBattleController } from './controllers/battle-controller.js';
import { createDialogController } from './controllers/dialog-controller.js';
import { createEventController } from './controllers/event-controller.js';
import { createMenuController } from './controllers/menu-controller.js';
import { createCatalogController } from './controllers/catalog-controller.js';
import { createInputController } from './controllers/input-controller.js';
import { createInventoryActions } from './actions/inventory-actions.js';
import { createShipActions } from './actions/ship-actions.js';
import { selectedLoadout } from './ship-context.js';
import { createCommerceActions } from './actions/commerce-actions.js';
import { createContractActions } from './actions/contract-actions.js';
import { createMapActions } from './actions/map-actions.js';
import { createBattleActions } from './actions/battle-actions.js';
import { renderShell } from './views/shell.js';
import { renderPage, isPage } from './views/pages.js';
import { renderCampaignNotice } from './views/dialogs.js';
import { renderOfficerProfile } from './views/officer.js';
import { currentNode } from './view-helpers.js';

/** Composition root. Feature internals are private; only host services cross this boundary. */
export function createGameApplication({document,window,state,hasSave,repository,files,audio,flightSettings,mapPreferences,eventCatalog}) {
  const session=createSession({state,hasSave,repository}),getState=session.getState;
  const ui=createUIState(state,files.readQuality()),getUI=()=>ui,$=selector=>document.querySelector(selector);
  const notifications=createNotifications({document,audio,schedule:window.setTimeout.bind(window),cancel:window.clearTimeout.bind(window)});
  const notify=notifications.notify;
  let mounted=false,destroyed=false,saveNotice=true;
  let lastDetail=null;
  const host=createModalHost({document,getUI,beforeOpen:()=>map.stop('dialog'),beforeReplace:()=>inventory.beforeRender()});
  const inventory=createInventoryController({getState,getUI,document,window,isCombatActive:()=>battle.isActive(),act,render,notify,openLootDialog:()=>dialogs.openLootDialog()});
  const map=createMapController({getState,getUI,document,window,preferences:mapPreferences,audio,act,render,notify,showModal:host.show,isBattleActive:()=>battle.isActive()});
  const battle=createBattleController({getState,getUI,document,audio,flightSettings,render,notify,persist,showModal:host.show,closeModal:host.close,act,clearToast:notifications.clear});
  const events=createEventController({getState,getUI,map,host,act,render,catalog:eventCatalog});
  const dialogs=createDialogController({events,getState,getUI,document,host,inventory,audio,battle,flightSettings,notify,render});
  const menu=createMenuController({session,getUI,document,window,files,audio,flightSettings,battle,map,host,persist,render,notify});
  const catalog=createCatalogController({getState,getUI,document,dialogs,render});
  const inspector=createHullInspector({document,window});
  const router=createActionRouter(
    menu.actions,catalog.actions,events.actions,
    createContractActions({getState,getUI,host,act,render,navigate}),
    createInventoryActions({getState,getUI,inventory,dialogs,host,act,persist,render,notify}),
    createShipActions({getState,getUI,dialogs,host,act,render,navigate,document}),
    createCommerceActions({getState,getUI,dialogs,host,act,persist,render,notify,navigate,scrollTop:()=>window.scrollTo(0,0)}),
    createMapActions({getState,getUI,map,host,act,render}),createBattleActions({getUI,battle,dialogs}),
    {
      nav(button,event){event.preventDefault();navigate(button.dataset.page);},
      'catalog-return':closeCatalog,
      'inspect-hull':inspector.open,
      officer(button) {
        if(ui.modal || (ui.screen==='game' && ui.page==='battle'))return;
        const preview=button.dataset.officer;
        const state=getState();
        const profile=preview ? renderOfficerProfile(preview)
          : renderOfficerProfile(state.ship.hullType,state.ship,currentNode(state));
        notifications.clear();
        host.show(profile,'officer-modal');
      },
      help:()=>dialogs.help(),'context-help':button=>dialogs.help(button.dataset.topic),
      'item-info':button=>dialogs.itemHelp(button.dataset.moduleId),
      'close-modal':()=>battle.isActive()?host.close():dialogs.requestClose(),
    },
  );
  const input=createInputController({getUI,document,window,inventory,battle,map,dialogs,host,audio,router,render,notify});

  function saveFeedback(saved) {
    if(saved!==false)return;
    if(saveNotice)notify('浏览器存储不可用，请在设置中导出存档。',true);
    saveNotice=false;
  }
  function persist() { const saved=session.persist();saveFeedback(saved);return saved; }
  function act(result,{quiet=false,showIncome=true}={}) {
    const accepted=session.accept(result);
    if(showIncome&&accepted.receipt)ui.income=accepted.receipt;
    if(result.ok&&result.campaignNotice)ui.campaignNotice=result.campaignNotice;
    saveFeedback(accepted.saved);
    if(!result.ok||(!quiet&&!ui.income))notify(result.message||(result.ok?'操作完成':'操作失败'),!result.ok);
    return result.ok;
  }
  function closeCatalog() {
    if(ui.page!=='catalog')return;
    ui.page=ui.catalogOrigin||'map';
    ui.catalogOrigin=null;
    render();
  }
  function navigate(page, destinationId, { fromContracts=false } = {}) {
    if(battle.isActive())return notify('战斗进行中，请先完成战斗或从暂停菜单撤离。',true);
    if(!isPage(page)||['battle','trade'].includes(page))return;
    if(getState().encounter&&!['hangar','map','catalog'].includes(page))return notify('遭遇尚未解决，暂时只能调整舱室或查看星图、图鉴。',true);
    if(page==='commercial'&&(!canVisit(getState(),destinationId)||map.isActive()))return notify('当前无法进入该地点。',true);
    if(getState().encounter)ui.preparingEncounter=true;
    map.stop('navigation');
    // Reading the reference does not discard an unfinished trade or selection.
    if(page==='catalog'){
      if(ui.page==='catalog')return closeCatalog();
      ui.catalogOrigin=ui.page;ui.page=page;render();return;
    }
    ui.catalogOrigin=null;
    ui.contractPort=fromContracts && canVisit(getState(),'shop') ? getState().map.currentId : null;
    if(page==='map'||page==='commercial')ui.shipId=null;
    ui.fleetOffer=null;
    const entering=page==='commercial' && ui.page!=='trade' &&
      (ui.page!=='commercial'||ui.facility!==(destinationId||null));
    if(page==='commercial')ui.facility=destinationId||null;
    else if(page==='map'||ui.facility!=='yard')ui.facility=null;
    ui.page=page;ui.npcId=null;
    if(page==='map' && destinationId) { ui.mapView='local'; ui.node=destinationId; ui.mapMenu='expanded'; }
    ui.selected=null;ui.buy=[];ui.sell=[];render();
    if(entering)events.visit('location-enter');
    if(page==='map'&&destinationId)map.center(destinationId);
    window.scrollTo(0,0);
  }
  function render() {
    if(destroyed)return;
    const state=getState();
    if(!state.encounter)ui.preparingEncounter=false;
    if(ui.screen!=='game'){
      map.disposeView();inventory.beforeRender();catalog.destroy();
      $('#app').hidden=true;$('#app').inert=true;$('#title-root').hidden=false;
      const setupPanels=['.voyage-world-setup','.voyage-ship-setup'];
      const setupScroll=setupPanels.map(selector=>$(selector)?.scrollTop);
      $('#title-root').innerHTML=ui.screen==='new'?renderNewGame(ui.newConfig,ui.newShip):renderMainMenu(session.hasSave()?state:null,{battlePaused:battle.isActive()});
      if(ui.screen==='new')setupPanels.forEach((selector,i)=>{if(setupScroll[i])$(selector).scrollTop=setupScroll[i];});
      audio.setScene('ambient');audio.setPaused(false);return;
    }
    $('#title-root').hidden=true;$('#app').hidden=false;$('#app').inert=!!ui.modal;
    map.disposeView();inventory.beforeRender();catalog.destroy();
    if(ui.page==='trade'&&!localContact(state,ui,ui.npcId)){
      ui.page=ui.facility?'commercial':'map';ui.npcId=null;ui.buy=[];ui.sell=[];
    }
    if(ui.page==='commercial'&&!canVisit(state,ui.facility)){ui.page='map';ui.facility=null;}
    if(ui.page!=='hangar')ui.hangarInspect=null;
    if(ui.page==='refit'&&!getCargoItems(state).some(item=>item.id===ui.refitSelected))ui.refitSelected=null;
    const scrollAreas=['.equipment-panel','.exchange-grid-wrap','.offer-drop','.slot-grid-scroll','.starmap-viewport','.sector-map-viewport'];
    if(ui.page==='trade')scrollAreas.push('.page-trade .content','.page-trade .offer-panel');
    if(ui.page==='refit')scrollAreas.push('.refit-cargo-panel');
    if(ui.page==='commercial')scrollAreas.push('.contact-list','.arena-list');
    if(ui.page==='fleet')scrollAreas.push('.fleet-roster','.page-fleet .content');
    // Preserve repeated actions on one module, but start a new detail view at its heading.
    const detailId=ui.page==='hangar'?ui.selected:ui.page==='refit'?ui.refitSelected:null;
    if(detailId && lastDetail?.page===ui.page && lastDetail.id===detailId){
      scrollAreas.push(ui.page==='hangar'?'.hangar-layout>.right-stack':'.page-refit .content');
      if(ui.page==='refit')scrollAreas.push('.refit-selected');
    }
    lastDetail=detailId?{page:ui.page,id:detailId}:null;
    const scrollPositions=scrollAreas.map(selector=>({selector,positions:[...document.querySelectorAll(selector)].map(node=>({top:node.scrollTop,left:node.scrollLeft}))}));
    const inspected=selectedLoadout(state,ui);
    const stats=computeStats(inspected),inBattle=ui.page==='battle';
    audio.setScene(inBattle?'battle':'ambient');if(!inBattle)audio.setPaused(false);
    const content=renderPage({state:inspected,campaign:state,ui,stats,travelState:map.getTravel(),mapPreferences:{local:mapPreferences.get('local'),sectors:mapPreferences.get('sectors')}});
    $('#app').innerHTML=renderShell({state,ui,content});
    if(ui.page==='map')map.bind();
    for(const {selector,positions} of scrollPositions)document.querySelectorAll(selector).forEach((node,index)=>{node.scrollTop=positions[index]?.top||0;node.scrollLeft=positions[index]?.left||0;});
    if(ui.page==='fleet'){
      const list=$('.fleet-roster'),active=list?.querySelector('button[aria-pressed="true"]');
      if(active){
        const box=list.getBoundingClientRect(),row=active.getBoundingClientRect();
        list.scrollTop+=Math.min(0,row.top-box.top)+Math.max(0,row.bottom-box.bottom);
        list.scrollLeft+=Math.min(0,row.left-box.left)+Math.max(0,row.right-box.right);
      }
    }
    if(ui.page==='map') {
      const local=ui.mapView==='local';
      const viewport=local?'.starmap-viewport':'.sector-map-viewport';
      if(!scrollPositions.find(s=>s.selector===viewport).positions.length)map.center(local?ui.node:ui.sector);
    }
    map.refreshAnnotations();
    if(ui.page==='hangar')inventory.bindGrid();if(ui.page==='catalog')catalog.bind();
    if(!battle.isActive()&&!ui.modal){
      if(ui.income)dialogs.openIncome();
      else if(ui.campaignNotice){const notice=ui.campaignNotice;ui.campaignNotice=null;host.show(renderCampaignNotice(notice,state),'campaign-notice-modal');}
      else if(state.encounter&&ui.page!=='battle'&&!ui.preparingEncounter)dialogs.openEncounter();
      else if(state.pendingLoot?.length)dialogs.openLootDialog();
    }
  }
  return {
    mount(){
      if(destroyed)throw new Error('Create a new application after destroy.');
      if(mounted)return;mounted=true;
      inventory.mount();menu.mount();input.mount();render();
    },
    destroy(){
      if(destroyed)return;destroyed=true;
      inspector.destroy();input.destroy();menu.destroy();inventory.destroy();catalog.destroy();map.destroy();battle.destroy();
      notifications.destroy();host.destroy();audio.destroy();files.destroy();
    },
  };
}
