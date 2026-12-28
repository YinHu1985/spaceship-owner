import { getCargoItems } from '../../cargo.js';
import { itemQuantity } from '../../material-stacks.js';
import { readShop } from '../../commerce.js';
import { canVisit, isDocked, setDocked } from '../../location-access.js';
import { returnToShipPosition } from '../model.js';
import { isPage } from '../views/pages.js';

const shipTool = page => ['hangar','upgrade','refit','fleet'].includes(page);
const toolGroup = page => shipTool(page) ? 'ships' : page;

/** The chart, ship tools and catalog can cover one another. Keep one return
 * point per tool so switching tabs never creates a loop in the back path. */
export function createPageController({getState,getUI,window,act,map,battle,events,render,notify,readScroll}) {
  function rememberPage() {
    const {page,serviceOrigin}=getUI();
    const origin={page,previous:serviceOrigin,left:window.scrollX,top:window.scrollY,scroll:readScroll(true)};
    if(page==='trade'){
      const staged=new Set(getUI().sell);
      origin.sellUnits=new Map(getCargoItems(getState()).filter(item=>staged.has(item.id)).map(item=>[item.id,itemQuantity(item)]));
    }
    return origin;
  }

  function restorePage(origin) {
    const ui=getUI();
    // Drop ship selections only when leaving the entire ship workspace.
    while(ui.serviceOrigin){
      if(shipTool(ui.page))Object.assign(ui,{shipId:null,fleetOffer:null,contractPort:null,selected:null,grab:null,hangarInspect:null});
      const next=ui.serviceOrigin;
      Object.assign(ui,{page:next.page,serviceOrigin:next.previous});
      if(next===origin)break;
    }
    if(ui.page==='trade'){
      // A merge can keep the selected ID but change how many units would be sold.
      const cargo=getCargoItems(getState()), stock=readShop(getState(),ui.npcId);
      ui.sell=ui.sell.filter(id=>cargo.some(item=>item.id===id&&itemQuantity(item)===origin.sellUnits?.get(id)));
      ui.buy=ui.buy.filter(id=>stock.some(item=>item.id===id));
    }
    render(origin);
  }

  function closeService() {
    const ui=getUI(), origin=ui.serviceOrigin;
    if(ui.modal)return;
    if(origin)return restorePage(origin);
    // Preflight can also open the bay directly from an encounter dialog.
    if(shipTool(ui.page))navigate(isDocked(getState())?'commercial':'map');
  }

  function openTool(page,fromContracts) {
    const state=getState(),ui=getUI();
    const group=toolGroup(page);
    let origin=ui.serviceOrigin;
    while(origin && toolGroup(origin.page)!==group)origin=origin.previous;
    if(origin?.page===page && !fromContracts)return restorePage(origin);

    // Ship tabs replace one another, and opening one from the reference
    // catalog keeps the catalog's original return point.
    const reuseOrigin=group==='ships' && (shipTool(ui.page)||ui.page==='catalog'||state.encounter);
    if(origin)ui.serviceOrigin=origin.previous;
    else if(!reuseOrigin)ui.serviceOrigin=rememberPage();
    if(group==='ships'){
      const contractPort=fromContracts && canVisit(state,'shop') ? state.map.currentId : null;
      Object.assign(ui,{contractPort,fleetOffer:null,selected:null,grab:null});
    }else if(page==='map'){
      Object.assign(ui,{mapView:'local',sector:state.sector,node:ui.departureTarget||state.map.currentId,
        mapMenu:ui.departureTarget?'expanded':'arrival'});
    }
    ui.page=page;
    render();
    window.scrollTo(0,0);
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

  function portHome() {
    const state=getState(),ui=getUI();
    if(!isDocked(state)||ui.modal||battle.isActive()||ui.page==='battle')return;
    if(ui.page==='commercial'&&!ui.facility)return;
    const target=ui.departureTarget;
    returnToShipPosition(ui,state);
    ui.departureTarget=target;
    render();
    window.scrollTo(0,0);
  }

  function navigate(page, destinationId, { fromContracts=false } = {}) {
    if(battle.isActive())return notify('战斗进行中，请先完成战斗或从暂停菜单撤离。',true);
    if(!isPage(page)||['battle','trade'].includes(page))return;
    const state=getState(),ui=getUI();
    if(state.encounter&&!['hangar','map','catalog'].includes(page))return notify('遭遇尚未解决，暂时只能调整舱室或查看星图、图鉴。',true);
    if(page==='commercial'&&ui.page==='map'&&isDocked(state))return;
    if(page==='commercial'&&(!canVisit(state,destinationId)||map.isActive()))return notify('当前无法进入该地点。',true);
    if(page==='map'&&ui.page==='map'&&!destinationId)return;

    // Contract and price links can select a target, never implicitly undock.
    if(page==='map'&&destinationId&&isDocked(state)){
      const target=state.map.nodes.find(node=>node.id===destinationId);
      if(!target)return;
      ui.departureTarget=target.id;
      if(ui.page==='map'){
        Object.assign(ui,{mapView:'local',node:target.id,mapMenu:'expanded'});
        render();
        map.center(target.id);
      }
      return notify('已标记'+target.name+'。在星港点击「出港」后定位。');
    }
    if(state.encounter)ui.preparingEncounter=true;
    map.stop('navigation');
    if(page==='catalog'&&ui.page==='catalog')return closeService();
    if(page==='catalog'||shipTool(page)||(page==='map'&&isDocked(state)))return openTool(page,fromContracts);
    if(page==='map'&&!destinationId&&ui.serviceOrigin?.page==='map')return closeService();

    const facility=page==='commercial'?destinationId||null:null;
    const entering=page==='commercial' && ui.page!=='trade' &&
      (ui.page!=='commercial'||ui.facility!==facility);
    const docking=page==='commercial'&&facility!=='gate'&&!isDocked(state);
    if(docking&&!act(setDocked(state,true),{quiet:true}))return;
    Object.assign(ui,{page,serviceOrigin:null,shipId:null,facility,npcId:null,tradeInspection:null,buy:[],sell:[],
      contractPort:null,fleetOffer:null,selected:null,grab:null,hangarInspect:null});
    if(page==='map'&&destinationId)Object.assign(ui,{mapView:'local',node:destinationId,mapMenu:'expanded'});
    render();
    if(entering)events.visit('location-enter');
    if(page==='map'&&destinationId)map.center(destinationId);
    window.scrollTo(0,0);
  }

  return {
    navigate,
    actions:{
      nav(button,event){
        event.preventDefault();
        if(button.dataset.page==='commercial'&&isDocked(getState()))return portHome();
        navigate(button.dataset.page);
      },
      'catalog-return':()=>{if(getUI().page==='catalog')closeService();},
      'service-return':closeService,
      'depart-port':departPort,
    },
  };
}
