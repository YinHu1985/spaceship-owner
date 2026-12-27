import * as G from '../../domain.js';
import { serviceShips, serviceShipId } from '../ship-context.js';

/** An inspection target is local UI state. Only explicit formation commands
 * change who flies, and an upgrade always goes to the ship in its quote. */
export function createShipActions({getState,getUI,dialogs,host,act,render,navigate,document}) {
  const onRoster=()=>getUI().page==='fleet'&&!getUI().modal;
  function select(id) {
    const state=getState(),ui=getUI();
    if(!serviceShips(state).some(ship=>ship.id===id))return false;
    if(ui.page==='trade'){
      const inspection=ui.tradeInspection;
      if(!inspection||inspection.shipId===id)return false;
      inspection.shipId=id;
      inspection.pinned=null;
      return true;
    }
    // Keep a loose module in hand when switching to its destination ship.
    if(!G.getCargoItems(state).some(i=>i.id===ui.selected)){
      Object.assign(ui,{selected:null,grab:null,rotation:0});
    }
    ui.shipId=id;
    ui.fleetOffer=null;
    return true;
  }
  function rosterCommand(command,id) {
    if(!onRoster())return;
    const ui=getUI();
    if(command===G.buyShip ? id!==ui.fleetOffer : !!ui.fleetOffer)return;
    const result=command(getState(),id);
    if(!act(result))return;
    select(result.shipId||id);
    render();
  }
  function openService(button,page) {
    if(!onRoster()||getUI().fleetOffer)return;
    if(select(button.dataset.shipId))navigate(page);
  }
  return {
    'select-ship'(control) {
      const ui=getUI();
      if(!['hangar','upgrade','trade'].includes(ui.page)||ui.modal)return;
      const id=control.dataset.shipId||control.value;
      if(!select(id))return;
      const focus=control.dataset.shipId
        ? (control.matches?.(':first-child')?'button:first-child':'button:last-child')
        : 'select';
      render();
      document.querySelector('.ship-picker '+focus)?.focus({preventScroll:true});
    },
    fleet(button) {
      if(!onRoster())return;
      if(select(button.dataset.shipId||serviceShipId(getState(),getUI())))render();
    },
    'fleet-offer'(button) {
      if(!onRoster())return;
      const state=getState(),ui=getUI();
      const hullType=button.dataset.hullType||G.getShipLoadout(state,serviceShipId(state,ui))?.ship.hullType;
      if(!Object.hasOwn(G.HULL_TYPES,hullType))return;
      ui.fleetOffer=hullType;render();
    },
    'fleet-buy':button=>rosterCommand(G.buyShip,button.dataset.hullType),
    'fleet-pilot':button=>rosterCommand(G.pilotShip,button.dataset.shipId),
    'fleet-escort':button=>rosterCommand(G.toggleEscort,button.dataset.shipId),
    'fleet-repair':button=>rosterCommand(G.repairShip,button.dataset.shipId),
    'fleet-outfit':button=>openService(button,'hangar'),
    'fleet-upgrades':button=>openService(button,'upgrade'),
    repair() {
      const state=getState();
      act(G.repairShip(state,serviceShipId(state,getUI())));render();
    },
    upgrade(button) {
      if(getUI().page==='upgrade'&&!getUI().modal)dialogs.showUpgrade(button.dataset.key);
    },
    'buy-upgrade'(button) {
      const state=getState(),ui=getUI();
      if(ui.page!=='upgrade'||ui.modal!=='upgrade-modal'||button.dataset.shipId!==serviceShipId(state,ui))return;
      act(G.runShipCommand(state,button.dataset.shipId,G.upgrade,button.dataset.key));
      host.close();render();
    },
  };
}
