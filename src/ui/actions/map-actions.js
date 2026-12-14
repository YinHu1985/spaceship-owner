import { newSector } from '../../voyage.js';
import { returnToShipPosition } from '../model.js';

export function createMapActions({getState,getUI,map,host,act,render}) {
  return {
    'map-info': () => map.showNodeIntel(),
    'map-dismiss': () => map.dismissMenu({restoreFocus:true}),
    'voyage-log': () => map.showLog(),
    travel() {
      if (['chart-intel-modal','route-detail-modal'].includes(getUI().modal)) host.close();
      return map.begin();
    },
    'route-detail': () => map.showRouteDetails(),
    'cancel-travel': () => map.cancel(),
    sector() {
      const state=getState(),ui=getUI();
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
