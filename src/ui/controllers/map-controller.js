import { bindChartOverlay } from './chart-overlay.js';
import { renderNodeIntel } from '../views/map-menu.js';
import { renderVoyageLog } from '../views/voyage-log.js';
import { moveTo } from '../../voyage.js';
import { createRouteNavigator } from '../../navigation.js';
import { animateMapHop, centerStarMapNode } from '../../star-map.js';
import { setupMapViewport, updateMapControls, MAP_DISPLAY_PRESETS, MAP_ZOOM_LIMITS } from '../../map-view.js';
import { createEventScope } from '../lifecycle.js';
import { renderRouteDetails, renderTravelStatus } from '../views/navigation-status.js';
import { getOccupationInfo } from '../../campaign-pressure.js';
import { isReadonlyChart } from '../chart-mode.js';
import { isDocked } from '../../location-access.js';
import { emptyOffer } from '../model.js';

/** Owns map camera and one navigation run. Models are supplied by the application. */
export function createMapController({
  getState, getUI, document, window, preferences, audio,
  act, render, notify, showModal, isBattleActive = () => false,
  animateStep = animateMapHop, createViewport = setupMapViewport,
}) {
  const $ = selector => document.querySelector(selector);
  const viewEvents = createEventScope();
  let camera = null, overlay = null, destroyed = false;
  let travel = { active:false, routeIds:[], hopping:false };
  const navigator = createRouteNavigator({
    getState,
    beforeStep: ({state,toId,step}) => {
      if(isReadonlyChart(state,getUI()))return {reason:'state-changed'};
      // An explicit departure accepts the first hop. Later threatened hops pause
      // before animation so a long route cannot silently cross the AI front.
      if(step===1)return null;
      const node=state.map.nodes.find(n=>n.id===toId),intel=getOccupationInfo(state,node,state.sector,{steps:(state.npcs?.steps||0)+1});
      if(intel.protectedPassage||(!intel.occupied&&!intel.warning))return null;
      const alert=intel.occupied?`预计抵达时已沦陷，将遭遇 ${intel.difficulty} 级守军`:`已进入失守预警，抵达 ${intel.remainingSteps} 周后失守`;
      return {reason:'occupation-warning',nodeId:toId,message:`${node.name}${alert}。自动航行已暂停。`};
    },
    animateStep: ({fromId,toId,map,signal}) => {
      audio.play('travel');
      return animateStep($('#galaxy'),map,fromId,toId,{duration:700,signal});
    },
    moveStep: id => {
      // Docking can change during the animation without replacing the map.
      const state=getState();
      if(isReadonlyChart(state,getUI()))return {ok:false,reason:'state-changed'};
      const result=moveTo(state,id);
      // The navigator stops at an encounter. Carry its destination in the
      // saved briefing, even if the player looks around the chart meanwhile.
      if(result.ok&&state.encounter&&travel.destinationId!==id&&!travel.cancelRequested){
        state.encounter.routeDestination=travel.destinationId;
      }
      act(result,{quiet:true});
      Object.assign(getUI(),emptyOffer());
      return result;
    },
    onChange: snapshot => {
      const sameHop=travel.hopping&&snapshot.hopping&&travel.fromId===snapshot.fromId&&travel.toId===snapshot.toId;
      const stopped = travel.active && !snapshot.active;
      travel=snapshot;
      if(destroyed)return;
      if(sameHop){updateTravelStatus();return;}
      if(stopped) Object.assign(getUI(),{node:getState().map.currentId,mapMenu:'arrival'});
      render();
      if(travel.active || stopped)center(travel.toId||getState().map.currentId);
    },
    onStop: ({reason,result}) => {
      if(destroyed)return;
      if(reason==='cancelled')notify('自动航行已取消。');
      else if(reason==='occupation-warning'){Object.assign(getUI(),{node:result.nodeId,mapMenu:'expanded'});render();center(result.nodeId);notify(result.message,true);}
      else if(['error','interrupted','state-changed'].includes(reason))notify('航行已中断，请重新选择目的地。',true);
      else if(result?.ok&&!getUI().modal)notify(result.message);
    },
  });

  function disposeView(){
    viewEvents.clear();
    overlay?.destroy();overlay=null;
    camera?.destroy();camera=null;
  }
  function dismissMenu({restoreFocus=false}={}){
    const ui=getUI();
    if(ui.modal || travel.active || ui.mapMenu==='hidden')return;
    const previous=$('[data-map-viewport] .selected')?.dataset;
    ui.mapMenu='hidden';
    if(ui.mapView==='sectors')ui.sector=getState().sector;
    else ui.node=getState().map.currentId;
    render();
    if(restoreFocus && previous){
      const nodes=document.querySelectorAll('[data-map-viewport] [data-node],[data-map-viewport] [data-sector-select]');
      [...nodes].find(node=>(node.dataset.node??node.dataset.sectorSelect)===(previous.node??previous.sectorSelect))?.focus({preventScroll:true});
    }
  }
  function selectNode(node,event){
    const ui=getUI();
    if(travel.active)return;
    if(node.dataset.node)ui.node=node.dataset.node;
    else if(node.dataset.sectorSelect)ui.sector=Number(node.dataset.sectorSelect);
    else return;
    const neighbor=node.classList?.contains('chart-neighbor');
    ui.mapMenu='expanded';
    render();
    if(neighbor)center(ui.sector);
    if(event?.detail===0){
      const action=$('[data-chart-menu] .primary:not(:disabled)')||$('[data-chart-menu] [data-action="map-info"]');
      action?.focus({preventScroll:true});
    }
  }
  function bind(){
    if(destroyed)return;
    disposeView();
    const ui=getUI(),kind=ui.mapView==='sectors'?'sectors':'local',view=$(`[data-map-viewport="${kind}"]`);
    // A second chart over the flight map can zoom independently. The
    // underlying scroll coordinates only make sense at their original scale.
    const viewerZoom=ui.serviceOrigin&&!isDocked(getState())?(ui.serviceOrigin.viewerZoom??={}):null;
    const settings=()=>({...preferences.get(kind),...viewerZoom?.[kind]});
    const prefs=settings();
    function changeDisplay(patch){
      preferences.update(kind,patch);
      const next=settings();
      applyDisplay(kind,next);
      updateMapControls(document,kind,{...next,zoom:camera.getZoom()});
    }
    applyDisplay(kind,prefs);
    camera=createViewport(view,{zoom:prefs.zoom,autoFit:prefs.autoFit,onSelectNode:selectNode,onSelectSpace:dismissMenu,onZoom:(zoom,{autoFit}={})=>{
      overlay?.requestUpdate();
      const patch={zoom,autoFit:!!autoFit};
      if(viewerZoom)viewerZoom[kind]=patch;
      else preferences.update(kind,patch);
      updateMapControls(document,kind,settings());
    }});
    updateMapControls(document,kind,{...prefs,zoom:camera.getZoom()});
    overlay=bindChartOverlay(view,window);
    viewEvents.listen(document,'keydown',event=>{
      if(event.key!=='Escape'||getUI().modal||event.defaultPrevented)return;
      const display=$('.map-display-menu[open]');
      if(display){display.open=false;return;}
      if(overlay){event.preventDefault();dismissMenu({restoreFocus:true});}
    });
    document.querySelectorAll('[data-node]').forEach(node=>{
      node.disabled=travel.active;viewEvents.listen(node,'click',event=>selectNode(node,event));
    });
    document.querySelectorAll('[data-sector-select]').forEach(node=>viewEvents.listen(node,'click',event=>selectNode(node,event)));
    document.querySelectorAll('[data-map-action]').forEach(button=>viewEvents.listen(button,'click',()=>{
      const action=button.dataset.mapAction;
      if(action==='zoom-in'||action==='zoom-out')camera.setZoom(camera.getZoom()+(action==='zoom-in'?1:-1)*MAP_ZOOM_LIMITS.step);
      else if(action==='zoom-reset')camera.setZoom(1);
      else if(action==='fit')camera.fit();
      else if(action==='preset')changeDisplay(MAP_DISPLAY_PRESETS[button.dataset.mapPreset]||{});
    }));
    document.querySelectorAll('[data-map-option]').forEach(input=>viewEvents.listen(input,'change',()=>{
      changeDisplay({[input.dataset.mapOption]:input.dataset.mapOption==='names'?input.value:input.checked});
    }));
  }
  function applyDisplay(kind,prefs){
    const view=$(`[data-map-viewport="${kind}"]`),stage=view?.querySelector('[data-map-stage]');if(!stage)return;
    for(const key of ['names','markers','difficulty','routes','regions'])stage.setAttribute(`data-map-${key}`,String(prefs[key]));
    const legend=view.closest('.galaxy-panel')?.querySelector('.starmap-legend,.sector-map-legend');
    if(legend)legend.hidden=!prefs.markers&&!prefs.routes;
    refreshAnnotations();
  }
  function refreshAnnotations(){camera?.refreshAnnotations();overlay?.update();}
  function updateTravelStatus(){
    const status=$('[data-travel-status]');if(status)status.innerHTML=renderTravelStatus({state:getState(),travel});
    document.querySelectorAll('[data-action="cancel-travel"]').forEach(node=>{
      node.disabled=!!travel.cancelRequested;if(travel.cancelRequested)node.textContent='本段到站后停止';
    });
  }
  function stop(reason='navigation'){if(navigator.isActive())navigator.cancel(reason,{abortCurrent:true});}
  function center(id=getState().map.currentId){
    const sectors=getUI().mapView==='sectors';
    const view=$(sectors?'.sector-map-viewport':'.starmap-viewport');
    const node=[...(view?.querySelectorAll(sectors?'[data-sector-select]':'[data-node]')||[])]
      .find(node=>(node.dataset.node??node.dataset.sectorSelect)===String(id));
    centerStarMapNode(view,node);refreshAnnotations();
  }
  function begin(){
    if(destroyed||getUI().modal||isBattleActive()||document.hidden||isReadonlyChart(getState(),getUI()))return;
    const result=navigator.start(getUI().node);
    if(result.ok&&window.matchMedia('(max-width:650px)').matches){
      // A fully visible landscape chart already follows the first hop.
      // Centering the entire scaled stage would undo that camera position.
      const bounds=$('.galaxy-panel')?.getBoundingClientRect();
      if(window.innerWidth<=window.innerHeight||!bounds||bounds.top<0||bounds.bottom>window.innerHeight)
        $('#galaxy')?.scrollIntoView({block:'center',behavior:'auto'});
    }
    if(!result.ok)notify({busy:'舰船已在航行中。',encounter:'请先处理当前遭遇。',loot:'请先整理待收取物品。',unreachable:'没有连通目的地的航路。',current:'已经抵达这个星系。'}[result.reason]||'当前无法启程。',true);
    return result;
  }
  return {
    bind,disposeView,stop,center,begin,
    cancel:()=>navigator.cancel('cancelled'),
    getTravel:()=>({...travel,routeIds:[...travel.routeIds]}),
    isActive:()=>navigator.isActive(),
    refreshAnnotations,dismissMenu,
    showNodeIntel:()=>showModal(renderNodeIntel({state:getState(),ui:getUI()}),'chart-intel-modal'),
    showLog:()=>showModal(renderVoyageLog(getState()),'voyage-log-modal'),
    showRouteDetails(){
      const state=getState(),ui=getUI();
      if(isReadonlyChart(state,ui))return;
      return showModal(renderRouteDetails({state,ui}),'route-detail-modal');
    },
    destroy(){destroyed=true;navigator.destroy();disposeView();},
  };
}
