import { enterInstance, leaveInstance } from '../../instances.js';
import { renderInstancePrompt, entrancesAt } from '../views/instances.js';
import { newSector } from '../../voyage.js';
import { isReadonlyChart } from '../chart-mode.js';
import { returnToShipPosition } from '../model.js';

export function createMapActions({getState,getUI,map,host,act,render}) {
  function switchChart(button,leave) {
    const ui=getUI(),state=getState();
    if(ui.modal!=='instance-modal'||ui.page!=='map'||map.isActive()||isReadonlyChart(state,ui))return;
    const result=leave?leaveInstance(state):enterInstance(state,button.dataset.instance);
    if (!act(result))return;
    host.close();returnToShipPosition(ui,state);render();map.center();
  }
  return {
    'instance-prompt'(){
      const ui=getUI(),state=getState();
      const here=state.map.nodes.find(n=>n.id===state.map.currentId);
      if(ui.page!=='map'||ui.modal||map.isActive()||isReadonlyChart(state,ui)||state.encounter||
         (!state.map.instanceId&&!entrancesAt(state,here).length))return;
      host.show(renderInstancePrompt(state,here),'instance-modal');
    },
    'enter-instance':button=>switchChart(button,false),
    'exit-instance':button=>switchChart(button,true),
    'map-info': () => map.showNodeIntel(),
    'map-dismiss': () => map.dismissMenu({restoreFocus:true}),
    travel() {
      const ui=getUI();
      if(ui.page!=='map'||ui.mapView!=='local'||isReadonlyChart(getState(),ui))return;
      if (['chart-intel-modal','route-detail-modal'].includes(ui.modal)) host.close();
      return map.begin();
    },
    'route-detail': () => map.showRouteDetails(),
    'cancel-travel': () => map.cancel(),
    sector() {
      const state=getState(),ui=getUI();
      const atGate=ui.page==='commercial' && ui.facility==='gate';
      const onChart=ui.page==='map' && ui.mapView==='local';
      if(isReadonlyChart(state,ui)||(!atGate&&!onChart)||ui.modal||map.isActive())return;
      if(act(newSector(state)))returnToShipPosition(ui,state);
      render();map.center();
    },
    'map-center'() { const ui=getUI();ui.mapView='local';ui.node=getState().map.currentId;ui.mapMenu='expanded';render();map.center(); },
    'map-view'(button) {
      const ui=getUI(),state=getState();
      map.stop('navigation');
      ui.mapView=!state.map.instanceId&&button.dataset.view==='sectors'?'sectors':'local';
      ui.mapMenu='arrival';
      ui.sector=state.sector;
      ui.node=state.map.currentId;
      render();
      map.center(ui.mapView==='sectors'?ui.sector:ui.node);
    },
    'locate-gate'(button) { const ui=getUI();ui.node=button.dataset.nodeId;ui.mapMenu='expanded';ui.mapView='local';render();map.center(ui.node); },
  };
}
