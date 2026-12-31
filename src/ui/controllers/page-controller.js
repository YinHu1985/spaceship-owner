import { getCargoItems } from '../../cargo.js';
import { getStoredMaterials } from '../../special-storage.js';
import { itemQuantity } from '../../material-stacks.js';
import { readShop } from '../../commerce.js';
import { canVisit, isDocked, setDocked } from '../../location-access.js';
import { emptyOffer, returnToShipPosition } from '../model.js';
import { isPage } from '../views/pages.js';
import { isShipPage, windowName } from '../tool-windows.js';
import { isReadonlyChart } from '../chart-mode.js';
import { inShipyard } from '../ship-context.js';

const shipTool = page => isShipPage(page) || page==='fleet' || page==='refit';
const tradeInventory = state => getCargoItems(state).concat(getStoredMaterials(state));

/** Full-screen tools remember the scene beneath them. A shortcut within
 * a tool replaces it, while the top-bar catalog can cover any scene. */
export function createPageController({getState,getUI,window,act,map,battle,events,render,notify,readScroll}) {
  let shipTabScroll={};
  function rememberPage() {
    const ui=getUI(),{page,serviceOrigin,node,mapView,mapMenu,sector}=ui;
    // A radio trade or relay can itself cover the flight map. Keep its
    // selection intact even if a second chart opens over that scene.
    const origin={page,previous:serviceOrigin,left:window.scrollX,top:window.scrollY,scroll:readScroll(true),
      chart:{node,mapView,mapMenu,sector}};
    if(inShipyard(ui))origin.shipId=ui.shipId;
    if(page==='trade'){
      const staged=new Set(getUI().sell);
      origin.sellUnits=new Map(tradeInventory(getState()).filter(item=>staged.has(item.id)).map(item=>[item.id,itemQuantity(item)]));
    }
    return origin;
  }

  function restorePage(origin) {
    const ui=getUI();
    if(ui.page==='refit')ui.refitBatch=null;
    if(shipTool(ui.page))Object.assign(ui,{shipId:null,fleetOffer:null,contractPort:null,selected:null,clickSwapId:null,grab:null,hangarInspect:null});
    Object.assign(ui,{page:origin.page,serviceOrigin:origin.previous},origin.chart);
    if(inShipyard(ui))ui.shipId=origin.shipId;
    if(ui.page==='trade'){
      // A merge can keep the selected ID but change how many units would be sold.
      const cargo=tradeInventory(getState()), stock=readShop(getState(),ui.npcId);
      ui.sell=ui.sell.filter(id=>cargo.some(item=>item.id===id&&itemQuantity(item)===origin.sellUnits?.get(id)));
      for(const id of Object.keys(ui.sellQuantities||{}))if(!ui.sell.includes(id))delete ui.sellQuantities[id];
      ui.buy=ui.buy.filter(id=>stock.some(item=>item.id===id));
    }
    render(origin);
  }

  function closeService() {
    const ui=getUI(),state=getState();
    if(ui.modal||!windowName(state,ui))return;
    if(ui.serviceOrigin)return restorePage(ui.serviceOrigin);
    // The preflight bay is entered from the encounter briefing.
    if(state.encounter&&ui.page==='hangar'){
      ui.preparingEncounter=false;
      ui.page='map';ui.shipId=null;ui.selected=null;ui.grab=null;
      render();
    }
  }

  function openTool(page,fromContracts) {
    const state=getState(),ui=getUI();
    // A catalog is an auxiliary overlay. Its own X returns to the tool
    // underneath, including a read-only chart on top of the flight map.
    // Stopping an in-flight hop resets the selection. Capture the route first
    // so it remains available for manual resumption when the tool closes.
    const origin=page==='catalog'||!windowName(state,ui)?rememberPage():ui.serviceOrigin;
    map.stop('navigation');
    ui.serviceOrigin=origin;
    if(shipTool(page)){
      ui.refitBatch=null;
      shipTabScroll={};
      const contractPort=fromContracts && canVisit(state,'shop') ? state.map.currentId : null;
      Object.assign(ui,{contractPort,fleetOffer:null,selected:null,clickSwapId:null,grab:null,hangarInspect:null});
    }else if(page==='map'){
      const target=isDocked(state)?ui.departureTarget:origin?.chart?.node??ui.node;
      Object.assign(ui,{mapView:'local',sector:state.sector,node:target||state.map.currentId,
        mapMenu:target&&target!==state.map.currentId?'expanded':'arrival'});
    }
    ui.page=page;
    render({scroll:{},left:0,top:0});
  }

  function departPort() {
    const state=getState(),ui=getUI();
    if(ui.page!=='commercial'||ui.facility||ui.modal||!isDocked(state))return;
    const target=ui.departureTarget;
    if(!act(setDocked(state,false),{quiet:true}))return;
    returnToShipPosition(ui,state);
    if(target)Object.assign(ui,{node:target,mapMenu:'expanded'});
    render();
    window.scrollTo(0,0);
  }

  function navigate(page, destinationId, { fromContracts=false, preview=false } = {}) {
    if(battle.isActive())return notify('战斗进行中，请先完成战斗或从暂停菜单撤离。',true);
    if(!isPage(page)||['battle','trade'].includes(page))return;
    const state=getState(),ui=getUI();
    if(state.encounter&&!['hangar','map','catalog'].includes(page))return notify('遭遇尚未解决，暂时只能调整舱室或查看星图、图鉴。',true);
    // The two views share the ship, held module and return destination.
    if(isShipPage(page)&&isShipPage(ui.page)){
      if(ui.page===page)return;
      const current=readScroll(true);
      shipTabScroll[ui.page]={shipId:ui.shipId,scroll:current};
      const saved=shipTabScroll[page];
      const scroll=saved&&saved.shipId===ui.shipId?{...saved.scroll}:{};
      // Both tabs show the same left panel unless item inspection is active.
      if(!ui.selected)scroll['.ship-inspector']=current['.ship-inspector'];
      ui.page=page;
      render({scroll,left:window.scrollX,top:window.scrollY});
      return;
    }
    if(page==='commercial'&&ui.page==='map'&&isReadonlyChart(state,ui))return;
    if(page==='commercial'&&(!canVisit(state,destinationId)||map.isActive()))return notify('当前无法进入该地点。',true);
    if(page==='map'&&ui.page==='map'&&!destinationId&&!preview)return;

    // Contract and price links can select a target, never implicitly undock.
    if(page==='map'&&destinationId&&isReadonlyChart(state,ui)){
      const target=state.map.nodes.find(node=>node.id===destinationId);
      if(!target)return;
      if(isDocked(state))ui.departureTarget=target.id;
      if(ui.page==='map'){
        Object.assign(ui,{mapView:'local',node:target.id,mapMenu:'expanded'});
        render();
        map.center(target.id);
      }
      if(isDocked(state))notify('已标记'+target.name+'。在星港点击「出港」后定位。');
      return;
    }
    if(state.encounter)ui.preparingEncounter=true;
    if(page==='catalog'&&ui.page==='catalog')return closeService();
    if(page==='catalog'||shipTool(page)||(page==='map'&&(preview||isDocked(state))))return openTool(page,fromContracts);

    map.stop('navigation');
    const facility=page==='commercial'?destinationId||null:null;
    const entering=page==='commercial' && ui.page!=='trade' &&
      (ui.page!=='commercial'||ui.facility!==facility);
    const docking=page==='commercial'&&facility!=='gate'&&!isDocked(state);
    if(docking&&!act(setDocked(state,true),{quiet:true}))return;
    Object.assign(ui,{page,serviceOrigin:null,shipId:null,facility,npcId:null,tradeInspection:null,...emptyOffer(),
      contractPort:null,fleetOffer:null,selected:null,grab:null,hangarInspect:null});
    if(page==='map'&&destinationId)Object.assign(ui,{mapView:'local',node:destinationId,mapMenu:'expanded'});
    render();
    if(entering)events.visit('location-enter');
    if(page==='map'&&destinationId)map.center(destinationId);
    window.scrollTo(0,0);
  }

  return {
    navigate,rememberPage,
    actions:{
      'leave-trade'(){
        const ui=getUI();
        if(ui.page!=='trade'||ui.modal)return;
        const origin=ui.tradeInspection.origin;
        Object.assign(ui,{npcId:null,tradeInspection:null,...emptyOffer()});
        restorePage(origin);
      },
      nav(button,event){
        event.preventDefault();
        const ui=getUI(),state=getState(),page=button.dataset.page;
        if(ui.modal)return;
        // Explicit shortcuts replace the current window. Launchers can't bypass it.
        if(windowName(state,ui)&&page!=='catalog'&&!(isShipPage(ui.page)&&isShipPage(page)))return;
        navigate(page,undefined,{preview:page==='map'});
      },
      'refit-hangar'(){
        const ui=getUI();
        if(ui.page==='refit'&&!ui.modal)navigate('hangar');
      },
      'catalog-return':()=>{if(getUI().page==='catalog')closeService();},
      'service-return':closeService,
      'return-flight':()=>{if(getUI().page==='commercial'&&getUI().facility==='gate')navigate('map');},
      'depart-port':departPort,
    },
  };
}
