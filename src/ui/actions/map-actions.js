import { newSector } from '../../voyage.js';

export function createMapActions({getState,getUI,map,act,render}) {
  return {
    travel: () => map.begin(),
    'route-detail': () => map.showRouteDetails(),
    'cancel-travel': () => map.cancel(),
    sector() {
      const state=getState(),ui=getUI();
      if(act(newSector(state))){ui.node=state.map.currentId;ui.sector=state.sector;ui.mapView='local';ui.buy=[];ui.sell=[];ui.npcId=null;}
      render();map.center();
    },
    'map-center'() { const ui=getUI();ui.mapView='local';ui.node=getState().map.currentId;render();map.center(); },
    'map-view'(button) { const ui=getUI();map.stop('navigation');ui.mapView=button.dataset.view==='sectors'?'sectors':'local';if(ui.mapView==='sectors')ui.sector=getState().sector;render();if(ui.mapView==='local')map.center(); },
    'locate-gate'(button) { const ui=getUI();ui.node=button.dataset.nodeId;ui.mapView='local';render();map.center(ui.node); },
  };
}
