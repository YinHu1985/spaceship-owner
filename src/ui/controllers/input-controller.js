import { weaponKey } from '../../weapon-controls.js';
import { createEventScope } from '../lifecycle.js';
import { editSaleQuantity } from './trade-quantity.js';

/** Browser input routing only. Feature actions and runtime state remain with their owners. */
export function createInputController({getState,getUI,document,window,inventory,battle,map,dialogs,host,audio,router,render,notify}) {
  const events=createEventScope();let mounted=false;
  // A second thumb may never generate a click while the pilot is dragging.
  // Dispatch the weapon on contact and consume only that touch's follow-up click.
  const touchShots=new WeakSet();
  function touchFire(event){
    if(!battle.isActive()||getUI().modal||getUI().screen!=='game')return;
    const action=event.target.closest('[data-action]');
    if(!action||!['activate-ability','escort-ability','escort-ability-mode','hotkey-fire'].includes(action.dataset.action))return;
    if(event.pointerType!=='touch'){touchShots.delete(action);return;}
    event.preventDefault();
    touchShots.add(action);
    if(!action.disabled)router.dispatch(action.dataset.action,action,event);
  }
  function click(event) {
    const action=event.target.closest('[data-action]');
    if(action&&event.detail!==0&&touchShots.delete(action)){event.preventDefault();return;}
    const control=event.target.closest('button,[role="button"]');
    const hasOwnSound=['fire-weapon','hotkey-fire','loot-collect','loot-collect-all'].includes(control?.dataset.action);
    if(control&&!control.disabled&&control.getAttribute('aria-disabled')!=='true'&&!hasOwnSound)audio.play('click');
    if(inventory.hasDrag()&&action?.dataset.action!=='rotate-drag'){event.preventDefault();return;}
    const module=action?null:event.target.closest('[data-item]');
    if(module&&!battle.isActive())return inventory.clickModule(module,event);
    if(control?.dataset?.saleAdjust)return editSaleQuantity(getState(),getUI(),control);
    const trade=event.target.closest('[data-trade-id]');
    if(trade){
      if(trade.getAttribute('aria-disabled')==='true')return notify('特殊物品不可出售。',true);
      const ui=getUI(),side=trade.dataset.side,id=trade.dataset.tradeId;
      if(ui.page!=='trade'||ui.modal||!['buy','sell'].includes(side))return;
      const adding=!ui[side].includes(id);
      ui[side]=adding?[...ui[side],id]:ui[side].filter(value=>value!==id);
      ui.storageSelection=null;
      if(side==='sell')delete ui.sellQuantities?.[id];
      render();
      if(adding&&side==='sell'){
        const offers=document.getElementById('offer-drop');
        if(offers)offers.scrollTop=0;
      }
      return;
    }
    if(action&&!action.disabled)router.dispatch(action.dataset.action,action,event);
  }
  function keydown(event) {
    const ui=getUI();
    if(ui.screen!=='game')event.stopPropagation();
    if(battle.isActive()&&ui.screen==='game'&&!ui.modal){const key=weaponKey(event);if(key){event.preventDefault();event.stopPropagation();battle.fireBoundWeapon(key);return;}}
    if(event.repeat&&(event.key==='Enter'||event.key===' ')&&event.target.closest('[data-action="fire-weapon"]')){event.preventDefault();return;}
    if(host.trapFocus(event))return;
    if(event.target.dataset?.saleQuantity!==undefined&&['Enter','Escape'].includes(event.key)){
      event.preventDefault();event.target.blur();return;
    }
    if(!ui.modal && ui.screen==='game' && event.key==='Escape' && !inventory.hasDrag() && !event.target.matches('input,textarea,select')){
      // The chart handles its own popovers before leaving the preview.
      if(ui.page==='map' && (ui.mapMenu==='expanded'||document.querySelector('.map-display-menu[open]')))return;
      if(ui.page==='catalog'){event.preventDefault();router.dispatch('catalog-return');return;}
      if(ui.serviceOrigin||ui.page==='hangar'){event.preventDefault();router.dispatch('service-return');return;}
      if(ui.page==='trade'){event.preventDefault();router.dispatch('leave-trade');return;}
      if(ui.page==='commercial'&&ui.facility){
        event.preventDefault();
        router.dispatch(ui.facility==='gate'?'return-flight':'nav',{dataset:{page:'commercial'}},event);
        return;
      }
    }
    if(ui.modal&&battle.isActive()){if(event.key==='Escape'){event.preventDefault();host.close();}event.stopPropagation();return;}
    if(event.target.matches?.('input,textarea')&&event.key!=='Escape')return;
    if(event.key.toLowerCase()==='r'&&inventory.inventoryOpen()&&(inventory.selectedItem()||inventory.hasStartedDrag())){event.preventDefault();inventory.rotateSelection();}
    if(event.key==='Escape'&&ui.modal){event.preventDefault();dialogs.requestClose();}
    if((event.key==='Enter'||event.key===' ')&&event.target.matches('.grid-item')){event.preventDefault();event.target.click();}
  }
  return {
    mount(){
      if(mounted)return;mounted=true;
      // User activation starts on mouse press, but on release for touch and pen.
      events.listen(document,'pointerdown',event=>{if(event.pointerType==='mouse')void audio.unlock();},{capture:true});
      events.listen(document,'pointerup',event=>{if(event.pointerType!=='mouse')void audio.unlock();},{capture:true});
      events.listen(document,'pointerdown',touchFire,{passive:false});
      events.listen(document,'keydown',event=>{void audio.unlock();if(map.isActive()){map.cancel();event.preventDefault();event.stopImmediatePropagation();}},{capture:true});
      events.listen(document,'click',click);events.listen(document,'keydown',keydown);
      events.listen(document,'input',({target})=>{
        if(target.id==='rest-weeks')router.dispatch('inn-preview',target);
        if(target.dataset?.saleQuantity!==undefined)editSaleQuantity(getState(),getUI(),target);
      });
      events.listen(document,'focusout',({target})=>{
        if(target.dataset?.saleQuantity!==undefined&&!target.validity.valid)editSaleQuantity(getState(),getUI(),target,true);
      });
      events.listen(document,'change',event=>{
        if(event.target.matches?.('select[data-ship-picker]')&&!inventory.hasDrag()){
          router.dispatch('select-ship',event.target,event);
        }
      });
      events.listen(document,'visibilitychange',()=>{audio.setHidden(document.hidden);if(document.hidden)map.stop('hidden');});
      events.listen(window,'pagehide',()=>{map.stop('pagehide');audio.setHidden(true);});
      events.listen(window,'pageshow',()=>audio.setHidden(document.hidden));
    },
    destroy(){mounted=false;events.clear();},
  };
}
