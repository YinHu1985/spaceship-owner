import { awakenInvasion, canAwakenInvasion, canRestAtPort, getInnPreview, restAtInn } from '../../inn.js';
import { isDocked } from '../../location-access.js';
import { returnToShipPosition } from '../model.js';
import { renderInn, renderRestReport, renderWakeSignal } from '../views/inn.js';

export function createInnActions({getState,getUI,act,host,render}) {
  let waiting;
  const atPort = () => getUI().page==='commercial' && !getUI().facility && canRestAtPort(getState());
  function confirm(kind,command) {
    const state=getState(), ui=getUI();
    if(!atPort() || ui.modal!==kind)return;
    if(!act(command(state)))return;
    waiting=null;
    host.close();
    if(!isDocked(state))returnToShipPosition(ui,state);
    render();
  }
  return {
    inn() {
      if(!atPort())return;
      waiting=1;
      host.show(renderInn(getState()),'inn-modal');
    },
    'inn-preview'(slider) {
      if(!atPort() || getUI().modal!=='inn-modal')return;
      const weeks=Number(slider.value);
      const preview=getInnPreview(getState(),weeks);
      if(!preview.ok)return;
      // Leave the range element in place so a drag never loses pointer capture.
      const modal=slider.closest('.inn-modal');
      if(!modal)return;
      waiting=weeks;
      slider.setAttribute('aria-valuetext',weeks+' 周');
      slider.style.setProperty('--fill',100*(weeks-1)/(slider.max-1)+'%');
      modal.querySelector('output').value=weeks+' 周';
      modal.querySelector('#rest-wake').textContent='第 '+preview.toDay+' 周';
      modal.querySelector('#rest-report').innerHTML=renderRestReport(preview);
      const apply=modal.querySelector('[data-action="inn-confirm-wait"]');
      apply.textContent='确认休息 '+preview.duration+' 周';
      apply.classList.toggle('danger',!!preview.warnings.length);
      apply.classList.toggle('primary',!preview.warnings.length);
    },
    'inn-confirm-wait'() { confirm('inn-modal',state=>restAtInn(state,waiting)); },
    'inn-signal'() {
      if(atPort() && getUI().modal==='inn-modal' && canAwakenInvasion(getState()))
        host.show(renderWakeSignal(getState()),'inn-signal-modal');
    },
    'inn-confirm-signal'() { confirm('inn-signal-modal',awakenInvasion); },
  };
}
