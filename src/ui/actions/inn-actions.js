import { awakenInvasion, canAwakenInvasion, canVisitInn, hearRumor, restAtInn } from '../../inn.js';
import { isDocked } from '../../location-access.js';
import { returnToShipPosition } from '../model.js';
import { renderInn, renderInnWait, renderWakeSignal } from '../views/inn.js';

export function createInnActions({getState,getUI,act,host,render}) {
  let waiting;
  const atInn = () => getUI().page==='commercial' && !getUI().facility && canVisitInn(getState());
  function show() {
    if(!atInn())return;
    waiting=null;
    host.show(renderInn(getState()),'inn-modal');
  }
  function confirm(kind,command) {
    const state=getState(), ui=getUI();
    if(!atInn() || ui.modal!==kind)return;
    if(!act(command(state)))return;
    waiting=null;
    host.close();
    if(!isDocked(state))returnToShipPosition(ui,state);
    render();
  }
  return {
    inn:show,
    'inn-news'() {
      if(!atInn()||getUI().modal!=='inn-modal')return;
      if(act(hearRumor(getState()),{quiet:true})){ show();render(); }
    },
    'inn-wait'(control) {
      const weeks=Number(control.dataset.weeks);
      if(!atInn() || getUI().modal!=='inn-modal' || ![1,3,6,12].includes(weeks))return;
      waiting=weeks;
      host.show(renderInnWait(getState(),weeks),'inn-stay-modal');
    },
    'inn-confirm-wait'() { confirm('inn-stay-modal',state=>restAtInn(state,waiting)); },
    'inn-signal'() {
      if(atInn() && getUI().modal==='inn-modal' && canAwakenInvasion(getState()))
        host.show(renderWakeSignal(getState()),'inn-signal-modal');
    },
    'inn-confirm-signal'() { confirm('inn-signal-modal',awakenInvasion); },
  };
}
