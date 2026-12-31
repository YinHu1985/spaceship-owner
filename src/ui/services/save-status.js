import { renderSaveStatus } from '../views/save-slots.js';

// A save warning survives scene changes and ordinary action notifications.
// Register the browser's leave guard only while a checkpoint is at risk.
export function createSaveStatus({document,window,session,audio}) {
  const root=document.querySelector('#save-status');
  let status='',acknowledged=null;
  function guard(event) {
    event.preventDefault();
    event.returnValue=true;
  }
  function show(next) {
    if(status===next)return;
    if(status==='unsaved'||status==='pending')window.removeEventListener('beforeunload',guard);
    if(next==='unsaved'||next==='pending')window.addEventListener('beforeunload',guard);
    if(next==='unsaved')audio.play('error');
    status=next;
    if(root){
      root.className=next;
      root.innerHTML=renderSaveStatus(next);
    }
  }
  function update(waiting=false) {
    if(!session.forked())acknowledged=null;
    if(waiting)return show('pending');
    const fork=session.forked() && session.activeSlot()?.id!==acknowledged;
    show(session.unsaved()?'unsaved':fork?'forked':'');
  }
  return {
    update,
    acknowledge(){
      if(status!=='forked')return;
      acknowledged=session.activeSlot()?.id;
      update();
    },
    destroy:()=>show(''),
  };
}
