import { icon } from '../../art.js';
import { reveal } from './scene-motion.js';

/** Browser modal surface: focus ownership and inert regions, with no game decisions. */
export function createModalHost({ document, getUI, beforeOpen = () => {}, beforeReplace = () => {}, afterOpen = () => {} }) {
  const $ = selector => document.querySelector(selector);
  const saveStatus = $('#save-status');
  let returnFocus = null;
  function close() {
    beforeReplace();
    const ui = getUI();
    // Release focus and controls immediately. Only the revealed surface
    // brightens, so a closing dialog never covers the next click.
    if(ui.modal)reveal($(ui.screen==='game'?'#app':'#title-root').firstElementChild,document.defaultView,140,0,.65);
    ui.modal = null;
    $('#modal-root').innerHTML = '';
    $('#app').inert = ui.screen !== 'game';
    $('#title-root').inert = false;
    if(saveStatus)saveStatus.inert = false;
    if (returnFocus?.isConnected) returnFocus.focus();
    returnFocus = null;
  }
  function show(body, className = '') {
    beforeOpen();
    beforeReplace();
    const ui = getUI();
    const first=!ui.modal, opening=ui.modal!==(className||'generic');
    if (first) returnFocus = document.activeElement;
    ui.modal = className || 'generic';
    $('#app').inert = true;
    $('#title-root').inert = true;
    if(saveStatus)saveStatus.inert = true;
    $('#modal-root').innerHTML = `<div class="modal-backdrop"><section class="modal ${className}" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><button class="modal-close icon-button" data-action="close-modal" aria-label="关闭">${icon('close',22)}</button>${body}</section></div>`;
    if(first)reveal($('#modal-root .modal-backdrop'),document.defaultView,120);
    if(opening)reveal($('#modal-root .modal'),document.defaultView,155,7);
    const heading = $('#modal-root h2');
    if (heading) heading.id = 'dialog-title';
    $('#modal-root').querySelector('button')?.focus();
    afterOpen();
  }
  function trapFocus(event) {
    if (!getUI().modal || event.key !== 'Tab') return false;
    const focusable = [...$('#modal-root').querySelectorAll('button:enabled,input:enabled:not([type="hidden"]),select:enabled,textarea:enabled,a[href],summary,[tabindex="0"]')].filter(node => node.getClientRects().length);
    const first = focusable[0], last = focusable.at(-1);
    if ((event.shiftKey && document.activeElement === first) || (!event.shiftKey && document.activeElement === last)) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
    return true;
  }
  return { show, close, trapFocus, destroy: close };
}
