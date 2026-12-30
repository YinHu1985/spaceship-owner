import * as G from '../../domain.js';
import { inShipyard, serviceShips, serviceShipId } from '../ship-context.js';
import { trainingDialogue } from '../views/officer.js';

/** An inspection target is local UI state. Only explicit formation commands
 * change who flies, and an upgrade always goes to the ship in its quote. */
export function createShipActions({getState,getUI,dialogs,host,act,render,navigate,document,story}) {
  const onRoster=()=>getUI().page==='fleet'&&!getUI().modal;
  let expansion=null;
  function showExpansion(key,cells=[],focusIndex) {
    const state=getState(),shipId=serviceShipId(state,getUI()),view=G.getShipLoadout(state,shipId);
    if(!view||!G.isDocked(state))return;
    const {level}=G.getUpgradeInfo(view,key);
    expansion={key,shipId,level,selection:key==='cargo'?state.cargo.height:cells};
    dialogs.showUpgrade(key,expansion.selection,focusIndex);
  }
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
  function renderRoster() {
    render();
    document.querySelector('.fleet-roster [aria-pressed="true"]')?.focus({preventScroll:true});
  }
  function rosterCommand(command,id) {
    if(!onRoster())return;
    const ui=getUI();
    if(command===G.buyShip ? id!==ui.fleetOffer : !!ui.fleetOffer)return;
    const result=command(getState(),id);
    if(!act(result))return;
    select(result.shipId||id);
    renderRoster();
  }
  function openService(button,page) {
    if(!onRoster()||getUI().fleetOffer)return;
    if(select(button.dataset.shipId))navigate(page);
  }
  return {
    'select-ship'(control) {
      const ui=getUI();
      if(ui.modal||(!inShipyard(ui)&&!['hangar','upgrade','trade','refit'].includes(ui.page)))return;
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
      if(select(button.dataset.shipId||serviceShipId(getState(),getUI())))renderRoster();
    },
    'fleet-offer'(button) {
      if(!onRoster())return;
      const state=getState(),ui=getUI();
      const hullType=button.dataset.hullType||G.getShipLoadout(state,serviceShipId(state,ui))?.ship.hullType;
      if(!Object.hasOwn(G.HULL_TYPES,hullType))return;
      ui.fleetOffer=hullType;renderRoster();
    },
    'fleet-buy':button=>rosterCommand(G.buyShip,button.dataset.hullType),
    'fleet-pilot':button=>rosterCommand(G.pilotShip,button.dataset.shipId),
    'fleet-escort':button=>rosterCommand(G.toggleEscort,button.dataset.shipId),
    'fleet-repair':button=>rosterCommand(G.repairShip,button.dataset.shipId),
    'fleet-outfit':button=>openService(button,'hangar'),
    'fleet-upgrades':button=>openService(button,'upgrade'),
    repair(button) {
      const state=getState(),ui=getUI(),id=serviceShipId(state,ui);
      if(ui.modal||(!inShipyard(ui)&&ui.page!=='upgrade'))return;
      if(button.dataset.shipId&&button.dataset.shipId!==id)return;
      act(G.repairShip(state,id));render();
    },
    'repair-all'() {
      const ui=getUI();
      if(ui.modal||!inShipyard(ui))return;
      act(G.repairAllShips(getState()));render();
    },
    upgrade(button) {
      const ui=getUI(),key=button.dataset.key;
      if(ui.modal||!['upgrade','hangar'].includes(ui.page))return;
      if(key==='grid'||key==='cargo')return showExpansion(key);
      if(ui.page==='upgrade'&&Object.hasOwn(G.UPGRADES,key))dialogs.showUpgrade(key);
    },
    'select-expansion'(button) {
      const state=getState(),ui=getUI(),index=Number(button.dataset.index);
      if(ui.modal!=='expansion-modal'||expansion?.key!=='grid'||expansion.shipId!==serviceShipId(state,ui))return;
      const view=G.getShipLoadout(state,expansion.shipId);
      if(!view||!G.canExpandCell(view.ship,index))return;
      const cells=expansion.selection;
      showExpansion('grid',cells.includes(index)?cells.filter(cell=>cell!==index):[...cells,index],index);
    },
    'buy-upgrade'(button) {
      const state=getState(),ui=getUI();
      const {key,shipId}=button.dataset;
      if(shipId!==serviceShipId(state,ui))return;
      if(ui.modal==='expansion-modal'){
        if(!expansion||expansion.key!==key||expansion.shipId!==shipId||!button.dataset.index||
          String(expansion.selection)!==button.dataset.index||expansion.level!==Number(button.dataset.level))return;
        const view=G.getShipLoadout(state,shipId);
        if(!view||G.getUpgradeInfo(view,key).level!==expansion.level)return;
        if(!act(G.runShipCommand(state,shipId,G.upgrade,key,expansion.selection),{quiet:true}))return;
        render();
        return showExpansion(key);
      }
      if(ui.page!=='upgrade'||ui.modal!=='upgrade-modal'||!Object.hasOwn(G.UPGRADES,key))return;
      const training=key==='ability';
      const ship=training?G.getShipLoadout(state,shipId)?.ship:null;
      if(training&&(!ship||String(ship.upgrades.ability??0)!==button.dataset.level))return;
      const bought=act(G.runShipCommand(state,shipId,G.upgrade,key),{quiet:training});
      host.close();render();
      if(bought&&training)story.play(trainingDialogue(ship));
    },
  };
}
