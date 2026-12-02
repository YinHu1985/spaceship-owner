import { moveTo } from '../../voyage.js';
import { createRouteNavigator } from '../../navigation.js';
import { animateMapHop, centerStarMapNode } from '../../star-map.js';
import { setupMapViewport, updateMapControls, MAP_DISPLAY_PRESETS, MAP_ZOOM_LIMITS } from '../../map-view.js';
import { createEventScope } from '../lifecycle.js';
import { renderRouteDetails, renderTravelStatus } from '../views/navigation-status.js';
import { getOccupationInfo } from '../../campaign-pressure.js';

/** Owns map camera and one navigation run. Models are supplied by the application. */
export function createMapController({
  getState, getUI, document, window, preferences, audio,
  act, render, notify, showModal, isBattleActive = () => false,
  animateStep = animateMapHop, createViewport = setupMapViewport,
}) {
  const $ = selector => document.querySelector(selector);
  const viewEvents = createEventScope();
  let camera = null, destroyed = false;
  let travel = { active:false, routeIds:[], hopping:false };
  const navigator = createRouteNavigator({
    getState,
    beforeStep: ({state,toId,step}) => {
      // An explicit departure accepts the first hop. Later threatened hops pause
      // before animation so a long route cannot silently cross the AI front.
      if(step===1)return null;
      const node=state.map.nodes.find(n=>n.id===toId),intel=getOccupationInfo(state,node,state.sector,{steps:(state.npcs?.steps||0)+1});
      return intel.occupied||intel.warning?{reason:'occupation-warning',nodeId:toId,message:`${node.name}${intel.occupied?'预计抵达时已沦陷，将遭遇 10 级守军':'已进入失守预警'}。自动航行已暂停。`}:null;
    },
    animateStep: ({fromId,toId,map,signal}) => {
      audio.play('travel');
      return animateStep($('#galaxy'),map,fromId,toId,{duration:700,signal});
    },
    moveStep: id => {
      const result=moveTo(getState(),id);act(result,{quiet:true});
      const ui=getUI();ui.buy=[];ui.sell=[];
      return result;
    },
    onChange: snapshot => {
      const sameHop=travel.hopping&&snapshot.hopping&&travel.fromId===snapshot.fromId&&travel.toId===snapshot.toId;
      travel=snapshot;
      if(destroyed)return;
      if(sameHop){updateTravelStatus();return;}
      render();if(travel.active)center(travel.toId||getState().map.currentId);
    },
    onStop: ({reason,result}) => {
      if(destroyed)return;
      if(reason==='cancelled')notify('自动航行已取消。');
      else if(reason==='occupation-warning'){getUI().node=result.nodeId;render();notify(result.message,true);}
      else if(['error','interrupted','state-changed'].includes(reason))notify('航行已中断，请重新选择目的地。',true);
      else if(result?.ok&&!getUI().modal)notify(result.message);
    },
  });

  function disposeView(){viewEvents.clear();camera?.destroy();camera=null;}
  function selectNode(node){
    const ui=getUI();
    if(node.dataset.node){if(travel.active)return;ui.node=node.dataset.node;}
    else if(node.dataset.sectorSelect)ui.sector=Number(node.dataset.sectorSelect);
    else return;
    render();
  }
  function bind(){
    if(destroyed)return;
    disposeView();
    const kind=getUI().mapView==='sectors'?'sectors':'local',view=$(`[data-map-viewport="${kind}"]`),prefs=preferences.get(kind);
    applyDisplay(kind,prefs);
    camera=createViewport(view,{zoom:prefs.zoom,autoFit:prefs.autoFit,onSelectNode:selectNode,onZoom:(zoom,{autoFit}={})=>{
      const next=preferences.update(kind,{zoom,autoFit:!!autoFit});updateMapControls(document,kind,next);
    }});
    updateMapControls(document,kind,{...prefs,zoom:camera.getZoom()});
    document.querySelectorAll('[data-node]').forEach(node=>{
      node.disabled=travel.active;viewEvents.listen(node,'click',()=>selectNode(node));
    });
    document.querySelectorAll('[data-sector-select]').forEach(node=>viewEvents.listen(node,'click',()=>selectNode(node)));
    document.querySelectorAll('[data-map-action]').forEach(button=>viewEvents.listen(button,'click',()=>{
      const action=button.dataset.mapAction;
      if(action==='zoom-in'||action==='zoom-out')camera.setZoom(camera.getZoom()+(action==='zoom-in'?1:-1)*MAP_ZOOM_LIMITS.step);
      else if(action==='zoom-reset')camera.setZoom(1);
      else if(action==='fit')camera.fit();
      else if(action==='preset'){
        const next=preferences.update(kind,MAP_DISPLAY_PRESETS[button.dataset.mapPreset]||{});applyDisplay(kind,next);
        updateMapControls(document,kind,{...next,zoom:camera.getZoom()});
      }
    }));
    document.querySelectorAll('[data-map-option]').forEach(input=>viewEvents.listen(input,'change',()=>{
      const next=preferences.update(kind,{[input.dataset.mapOption]:input.dataset.mapOption==='names'?input.value:input.checked});
      applyDisplay(kind,next);updateMapControls(document,kind,{...next,zoom:camera.getZoom()});
    }));
  }
  function applyDisplay(kind,prefs){
    const view=$(`[data-map-viewport="${kind}"]`),stage=view?.querySelector('[data-map-stage]');if(!stage)return;
    for(const key of ['names','markers','difficulty','routes','regions'])stage.setAttribute(`data-map-${key}`,String(prefs[key]));
    const legend=view.closest('.galaxy-panel')?.querySelector('.starmap-legend,.sector-map-legend');
    if(legend)legend.hidden=!prefs.markers&&!prefs.routes;
    camera?.refreshAnnotations();
  }
  function updateTravelStatus(){
    const status=$('[data-travel-status]');if(status)status.innerHTML=renderTravelStatus({state:getState(),travel});
    document.querySelectorAll('[data-action="cancel-travel"]').forEach(node=>{
      node.disabled=!!travel.cancelRequested;if(travel.cancelRequested)node.textContent='本段到站后停止';
    });
  }
  function stop(reason='navigation'){if(navigator.isActive())navigator.cancel(reason,{abortCurrent:true});}
  function center(id=getState().map.currentId){
    const view=$('.starmap-viewport');
    const node=[...(view?.querySelectorAll('[data-node]')||[])].find(node=>node.dataset.node===id);
    centerStarMapNode(view,node);camera?.refreshAnnotations();
  }
  function begin(){
    if(destroyed||getUI().modal||isBattleActive()||document.hidden)return;
    const result=navigator.start(getUI().node);
    if(result.ok&&window.matchMedia('(max-width:650px)').matches)$('#galaxy')?.scrollIntoView({block:'center',behavior:'auto'});
    if(!result.ok)notify({busy:'舰船已在航行中。',encounter:'请先处理当前遭遇。',loot:'请先整理待收取物品。',unreachable:'没有连通目的地的航路。',current:'已经抵达这个星系。'}[result.reason]||'当前无法启程。',true);
    return result;
  }
  return {
    bind,disposeView,stop,center,begin,
    cancel:()=>navigator.cancel('cancelled'),
    getTravel:()=>({...travel,routeIds:[...travel.routeIds]}),
    isActive:()=>navigator.isActive(),
    refreshAnnotations:()=>camera?.refreshAnnotations(),
    showRouteDetails:()=>showModal(renderRouteDetails({state:getState(),ui:getUI()}),'route-detail-modal'),
    destroy(){destroyed=true;navigator.destroy();disposeView();},
  };
}
