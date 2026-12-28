import { newSector } from '../../voyage.js';
import { isReadonlyChart } from '../chart-mode.js';
import { returnToShipPosition } from '../model.js';

export function createMapActions({getState,getUI,map,host,act,render}) {
  return {
    'map-info': () => map.showNodeIntel(),
    'map-dismiss': () => map.dismissMenu({restoreFocus:true}),
    'voyage-log': () => map.showLog(),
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
      ui.mapView=button.dataset.view==='sectors'?'sectors':'local';
      ui.mapMenu='arrival';
      ui.sector=state.sector;
      ui.node=state.map.currentId;
      render();
      map.center(ui.mapView==='sectors'?ui.sector:ui.node);
    },
    'locate-gate'(button) { const ui=getUI();ui.node=button.dataset.nodeId;ui.mapMenu='expanded';ui.mapView='local';render();map.center(ui.node); },
  };
}
