import { renderSaveSlots, renderSlotConfirm } from '../views/save-slots.js';

/** Keep destructive actions bound to the exact record shown in the confirmation. */
export function createSlotActions({library,session,getUI,document,host,battle,notify,load}) {
  let mode, pending;
  const available=()=>getUI().screen!=='game'||!battle.isActive();
  const canSave=()=>getUI().screen==='game'&&available();
  const inList=()=>getUI().modal==='save-slots-modal'&&available();
  const name=()=>document.querySelector('#save-name')?.value.trim()||'';
  function show(next,draft='') {
    if(!available()||next==='save'&&!canSave())return;
    pending=null;
    mode=next;
    const slots=library?.list()??[];
    const activeId=getUI().screen==='game'?session.activeSlot()?.id:null;
    host.show(renderSaveSlots({slots,mode,activeId,unavailable:!library||library.unavailable()}),'save-slots-modal');
    const field=document.querySelector('#save-name');
    if(field&&draft)field.value=draft;
  }
  function saveManual(label,slot) {
    if(!canSave()||mode!=='save')return;
    const saved=library?.write(session.getState(),{kind:'manual',name:label||slot?.name||'',id:slot?.id});
    if(!saved){
      show(mode,label);
      return notify('未能保存，请检查本地存储空间或导出存档。',true);
    }
    show(mode);
    notify('已保存手动存档');
  }
  function confirm(button,action) {
    if(!inList())return;
    const slot=library?.read(button.dataset.slot);
    if(!slot)return show(mode,name());
    if(action==='overwrite'&&(mode!=='save'||slot.kind!=='manual'||slot.status!=='loaded'))return;
    pending={slot,action,draft:name()};
    host.show(renderSlotConfirm({slot,action,mode}),'save-slot-confirm');
  }
  function commit() {
    if(!pending||getUI().modal!=='save-slot-confirm'||!available())return;
    const {slot,action,draft}=pending;
    pending=null;
    const current=library.read(slot.id);
    if(!current||current.savedAt!==slot.savedAt||current.status!==slot.status){
      show(mode,draft);
      return notify('存档已变化，请重新选择。',true);
    }
    if(action==='overwrite')return saveManual(draft,slot);
    if(library.remove(slot.id)){
      if(session.activeSlot()?.id===slot.id&&battle.isActive())battle.destroy();
      session.detach(slot.id);
      notify('存档已删除');
    }else notify('无法删除存档。',true);
    show(mode,draft);
  }
  return {
    'load-game':()=>show('load'),
    'save-game':()=>show('save'),
    'load-slot'(button) {
      if(!inList()||mode!=='load')return;
      const slot=library?.read(button.dataset.slot);
      if(slot?.status!=='loaded'){
        show(mode);
        return notify('存档不存在、损坏或版本不兼容。',true);
      }
      load(slot.state,slot);
    },
    'create-slot'(){if(inList())saveManual(name());},
    'overwrite-slot':button=>confirm(button,'overwrite'),
    'delete-slot':button=>confirm(button,'delete'),
    'confirm-slot':commit,
    'cancel-slot'(){if(pending&&getUI().modal==='save-slot-confirm')show(mode,pending.draft);},
  };
}
