import * as G from '../../domain.js';
import { readShop } from '../../commerce.js';
import { previewLoadout } from '../../loadout-preview.js';
import { isLoadoutLocked } from '../../encounter-state.js';
import { icon, moduleArt } from '../../art.js';
import { itemDisplayName as itemName, itemRarity as rarityOf, itemRarityStyle, equipmentEffect, ITEM_CATEGORY_LABELS as categoryNames } from '../../item-presentation.js';
import { renderSlotItemContents } from '../../slot-grid.js';
import { gridPoint, pointerToCell, grabOffset, dragPlacement, occupiedCell, rotateGrab } from '../../grid-pointer.js';
import { tradeComparison } from '../views/trade-loadout.js';
import { renderLoadoutPreview } from '../views/hangar.js';
import { esc } from '../view-helpers.js';
import { createEventScope } from '../lifecycle.js';
import { selectedLoadout, serviceShipId } from '../ship-context.js';

/** Browser inventory interactions. Owns pointer state and listener lifetimes, not game state. */
export function createInventoryController({
  getState: getCampaign, getUI, document, window, isCombatActive = () => false,
  act, render, notify, openLootDialog, now = () => window.performance.now(),
}) {
  const events = createEventScope(), gridEvents = createEventScope();
  const getState=()=>selectedLoadout(getCampaign(),getUI());
  let mounted = false;
  let pointerDrag = null, ignoreClickUntil = 0, previewKey = '', suppressedPointer = null, rotationPressPointer = null;
  let suppressDragMenu = false;
  const draggingWithMouse = () => pointerDrag?.started && pointerDrag.inventory && pointerDrag.pointerType==='mouse';
  const $ = selector => document.querySelector(selector);
  const installed = item => Number.isInteger(item.x) && Number.isInteger(item.y);
  const rarityStyle = item => itemRarityStyle(item, { includeItemColor: true });
  const escapeSelector = value => window.CSS.escape(value);
  const inventoryItem = id => getState().items.find(item => item.id === id) || (getState().pendingLoot || []).find(item => item.id === id);
  const selectedItem = () => inventoryItem(getUI().lootSelected || getUI().selected);
  const isLootItem = item => (getState().pendingLoot || []).some(candidate => candidate.id === item?.id);
  const inventoryOpen = () => getUI().modal === 'loot-modal' || (getUI().screen === 'game' && !getUI().modal && getUI().page === 'hangar');

  function updateLoadoutPreview(id,x,y,rotation=0,remove=false){
   const state=getState();
   const key=[id,x,y,rotation,remove].join(':');if(previewKey===key)return;previewKey=key;
   const target=$('#loadout-preview');if(!target)return;
   target.hidden=false;target.innerHTML=renderLoadoutPreview(previewLoadout(state,id,{x,y,rotation,remove}),remove?'卸载效果预览':'装配效果预览');
  }
  function cargoGrid(){
   const ui=getUI();return ui.modal==='loot-modal'?$('#loot-cargo-grid'):$('#cargo-grid');}
  function activeGrids(){
   const ui=getUI();return ui.modal==='loot-modal'?[$('#loot-cargo-grid')].filter(Boolean):[$('#ship-grid'),$('#cargo-grid')].filter(Boolean);}
  function readGridMetrics(grid=getUI().modal==='loot-modal'?cargoGrid():$('#ship-grid')){
   const state=getState();
   if(!grid)return null;
   const first=grid.querySelector('[data-x="0"][data-y="0"]').getBoundingClientRect();
   const next=grid.querySelector('[data-x="1"][data-y="0"]').getBoundingClientRect(),below=grid.querySelector('[data-x="0"][data-y="1"]').getBoundingClientRect();
   return {left:first.left,top:first.top,cellWidth:first.width,cellHeight:first.height,columnGap:Math.max(0,next.left-first.right),rowGap:Math.max(0,below.top-first.bottom),columns:Number(grid.dataset.cols)||state.ship.gridWidth,rows:Number(grid.dataset.rows)||state.ship.gridHeight};
  }
  function defaultGrab(item,rotation=0,metrics=readGridMetrics()){
   const [x,y]=[...G.getShape(item.type,rotation)].sort((a,b)=>a[1]-b[1]||a[0]-b[0])[0]||[0,0];
   return {x:x+(metrics?metrics.cellWidth/(metrics.cellWidth+metrics.columnGap):1)*.5,y:y+(metrics?metrics.cellHeight/(metrics.cellHeight+metrics.rowGap):1)*.5};
  }
  function itemGrab(item,target,clientX,clientY,rotation=item.rotation||0){
   const grid=target.closest('#ship-grid,.cargo-grid'),metrics=readGridMetrics(grid||cargoGrid()),shape=G.getShape(item.type,rotation);
   if(grid){
    const cell=pointerToCell(metrics,clientX,clientY),origin=grid.id==='ship-grid'?item:{x:item.cargoX,y:item.cargoY};
    // An item can also be grabbed at the join between its cells. The rendered
    // hit area excludes empty corners, and grid gaps are still invalid drops.
    if(cell&&!occupiedCell(shape,cell.x-origin.x,cell.y-origin.y))return null;
    return grabOffset(metrics,clientX,clientY,origin);
   }
   const rect=target.getBoundingClientRect(),w=Math.max(...shape.map(c=>c[0]))+1,h=Math.max(...shape.map(c=>c[1]))+1;
   const x=(clientX-rect.left)/rect.width*w,y=(clientY-rect.top)/rect.height*h;
   const nearest=[...shape].sort((a,b)=>Math.hypot(a[0]+.5-x,a[1]+.5-y)-Math.hypot(b[0]+.5-x,b[1]+.5-y))[0];
   const center=defaultGrab(item,rotation,metrics);
   return nearest?{x:nearest[0]+center.x%1,y:nearest[1]+center.y%1}:center;
  }
  function selectedPlacement(cell){
   const ui=getUI();
   const item=selectedItem();if(!item||!cell)return null;
   const grab=ui.grab||defaultGrab(item,ui.rotation);
   return {x:cell.x-Math.floor(grab.x),y:cell.y-Math.floor(grab.y)};
  }
  function clearPlacementPreview(){document.querySelectorAll('.preview-good,.preview-bad,.drag-over').forEach(n=>n.classList.remove('preview-good','preview-bad','drag-over'));}
  function paintPlacement(item,x,y,rotation,grid=$('#ship-grid')){
   const state=getState(),ui=getUI();
   clearPlacementPreview();if(!grid)return false;
   const cargo=grid.dataset.grid==='cargo',good=cargo?G.canPlaceCargo(state,item,x,y,rotation,item.id):!isLootItem(item)&&G.canPlace(state,item,x,y,rotation,item.id);
   if(!ui.modal&&!isLootItem(item)&&!G.CATALOG[item.type]?.cargoOnly)updateLoadoutPreview(item.id,cargo?null:x,cargo?null:y,rotation,cargo);
   for(const [dx,dy]of G.getShape(item.type,rotation))grid.querySelector(`[data-x="${x+dx}"][data-y="${y+dy}"]`)?.classList.add(good?'preview-good':'preview-bad');
   return good;
  }
  function refreshInventory(){
   const ui=getUI();
   if(pointerDrag){const d=pointerDrag;pointerDrag=null;releaseDragCapture(d);clearDragVisuals();}
   if(ui.modal==='loot-modal')openLootDialog();else render();
  }
  function selectModule(item,grab){
   const ui=getUI();
   const rotation=item.rotation||0;
   ui.lootSelected=null;ui.selected=item.id;ui.rotation=rotation;ui.grab=grab||defaultGrab(item,rotation,readGridMetrics(installed(item)?$('#ship-grid'):cargoGrid()));refreshInventory();
  }
  function placeSelection(item,grid,x,y,rotation){
   const state=getCampaign(),cargo=grid.dataset.grid==='cargo';
   if(isLootItem(item))return cargo?G.collectLoot(state,item.id,{x,y,rotation}):{ok:false,message:'请先把战利品装入货仓。'};
   return G.runShipCommand(state,serviceShipId(state,getUI()),cargo?G.placeCargoItem:G.placeItem,item.id,x,y,rotation);
  }
  function bindGrid(){
   const ui=getUI();
   gridEvents.clear();
   for(const grid of activeGrids()){
    const preview=cell=>{const p=selectedPlacement(cell),item=selectedItem();if(p&&item)paintPlacement(item,p.x,p.y,ui.rotation,grid);else clearPlacementPreview();};
    gridEvents.listen(grid,'mousemove',e=>{if(pointerDrag||e.target.closest('[data-action]'))return;if(selectedItem()&&!e.target.closest('[data-item]'))preview(pointerToCell(readGridMetrics(grid),e.clientX,e.clientY));});
    gridEvents.listen(grid,'mouseleave',()=>{if(!pointerDrag)clearPlacementPreview();});
    gridEvents.listen(grid,'focusin',e=>{const cell=e.target.closest('[data-x]');if(cell&&selectedItem())preview({x:Number(cell.dataset.x),y:Number(cell.dataset.y)});});
    gridEvents.listen(grid,'click',e=>{
     if(e.target.closest('[data-item],[data-action]')||!selectedItem()||pointerDrag)return;
     const node=e.target.closest('[data-x]'),cell=e.detail===0&&node?{x:Number(node.dataset.x),y:Number(node.dataset.y)}:pointerToCell(readGridMetrics(grid),e.clientX,e.clientY),p=selectedPlacement(cell);
     if(p&&act(placeSelection(selectedItem(),grid,p.x,p.y,ui.rotation),{quiet:true})){ui.selected=null;ui.lootSelected=null;ui.grab=null;refreshInventory();}
    });
   }
  }
  function rotateSelection(){
   const state=getState(),ui=getUI();
   if(pointerDrag?.started){rotateActiveDrag();return;}
   const item=selectedItem();if(!item)return;
   if(isLoadoutLocked(state))return notify('战斗期间无法旋转装备。',true);
   const grid=installed(item)?$('#ship-grid'):cargoGrid(),next=(ui.rotation+1)%4,grab=rotateGrab(G.getShape(item.type,ui.rotation),ui.grab||defaultGrab(item,ui.rotation),1,readGridMetrics(grid));
   if(!isLootItem(item)){
    const x=installed(item)?item.x:item.cargoX,y=installed(item)?item.y:item.cargoY;
    const fits=installed(item)?G.canPlace(state,item,x,y,next,item.id):G.canPlaceCargo(state,item,x,y,next,item.id);
    if(!fits)return notify('原位旋转空间不足，请先移动物品。',true);
    if(!act(placeSelection(item,grid,x,y,next),{quiet:true}))return;
   }
   ui.rotation=next;ui.grab=grab;refreshInventory();
  }
  function inspectModule(target){
   const state=getState(),ui=getUI();
   const id=target.dataset.item||target.dataset.tradeId;
   const item=state.items.find(i=>i.id===id)||(ui.page==='trade'?readShop(state,ui.npcId).find(i=>i.id===id):null);
   if(!item||ui.modal||isCombatActive()||pointerDrag?.started||ui.selected===id||now()<ignoreClickUntil)return;
   if(ui.page==='trade'&&ui.tradeInspection&&target.dataset.side==='buy'&&!G.CATALOG[item.type].cargoOnly){
    // A hover must not replace either grid, steal focus, or cancel an active drag.
    const pane=$('.trade-comparison');
    if(pane&&ui.tradeInspection.stockId!==id){
     ui.tradeInspection.stockId=id;
     const {html,matchId}=tradeComparison(state,ui.tradeInspection,item);
     pane.innerHTML=html;
     for(const node of document.querySelectorAll('.trade-installed-item')){
      node.toggleAttribute('data-match',node.dataset.moduleId===matchId);
     }
    }
   }
   if(window.innerWidth<721)return;
   const d=G.resolveItem(item);document.getElementById('item-tooltip')?.remove();
   const tip=document.createElement('div');tip.id='item-tooltip';tip.setAttribute('role','tooltip');
   tip.style.cssText=rarityStyle(item.type);
   tip.innerHTML=`<div class="tooltip-title">${moduleArt(item.type)}<div><strong>${esc(itemName(item))}</strong><small>${rarityOf(item.type).label} · ${categoryNames[d.category]} · ${d.cargoOnly?'货仓专用':G.getShape(item.type).length+' 格'}</small></div></div><p class="tooltip-effect">${equipmentEffect(d)}</p><div class="tooltip-synergy">${icon('bolt',14)} ${esc(d.synergy)}</div>`;
   document.body.append(tip);const r=target.getBoundingClientRect();tip.style.left=`${Math.max(12,Math.min(window.innerWidth-300,r.right+12))}px`;tip.style.top=`${Math.max(12,Math.min(window.innerHeight-tip.offsetHeight-16,r.top))}px`;
  }

  function insideRect(x,y,r){return r&&x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom;}
  function clearDragVisuals(){
   document.getElementById('drag-ghost')?.remove();clearPlacementPreview();
   document.querySelectorAll('.drag-source').forEach(n=>n.classList.remove('drag-source'));
   document.querySelectorAll('.component-rotate.grid-rotate,.component-rotate.cargo-rotate').forEach(n=>n.hidden=false);
  }
  function gridContains(metrics,x,y){
   const p=gridPoint(metrics,x,y);if(!p)return false;
   return p.x>=0&&p.y>=0&&p.x<metrics.columns-metrics.columnGap/(metrics.cellWidth+metrics.columnGap)&&p.y<metrics.rows-metrics.rowGap/(metrics.cellHeight+metrics.rowGap);
  }
  function gridAtPoint(x,y){
   const grid=document.elementsFromPoint(x,y).find(n=>!n.closest('#drag-ghost'))?.closest('#ship-grid,.cargo-grid[data-grid="cargo"]');
   return activeGrids().includes(grid)&&gridContains(readGridMetrics(grid),x,y)?grid:null;
  }
  function dragGrid(d){return gridAtPoint(d.clientX,d.clientY)||d.sourceGrid||cargoGrid()||$('#ship-grid');}
  function drawDragGhost(d){
   let ghost=document.getElementById('drag-ghost');
   if(!ghost){ghost=document.createElement('div');ghost.id='drag-ghost';document.body.append(ghost);}
   ghost.className=`rarity-surface${d.inventory?' grid-drag-ghost':''}`;ghost.style.cssText=rarityStyle(d.item.type);
   if(d.inventory){
    const m=readGridMetrics(dragGrid(d)),shape=G.getShape(d.item.type,d.rotation),w=Math.max(...shape.map(c=>c[0]))+1,h=Math.max(...shape.map(c=>c[1]))+1;
    ghost.style.setProperty('--iw',w);ghost.style.setProperty('--ih',h);ghost.style.setProperty('--slot-gap',`${m.columnGap}px`);
    ghost.style.width=`${w*m.cellWidth+(w-1)*m.columnGap}px`;ghost.style.height=`${h*m.cellHeight+(h-1)*m.rowGap}px`;
    ghost.innerHTML=`${renderSlotItemContents(d.item,{rotation:d.rotation})}<button class="component-rotate drag-rotate" data-action="rotate-drag" aria-label="旋转拖动中的组件" title="旋转 90°">${icon('rotate',17)}</button>`;
   }else ghost.innerHTML=`${moduleArt(d.item.type)}<span>${esc(itemName(d.item))}</span>`;
  }
  function updateDragVisual(d){
   const ghost=document.getElementById('drag-ghost');if(!ghost)return;
   clearPlacementPreview();
   if(d.inventory){
    const grid=dragGrid(d),m=readGridMetrics(grid),x=d.clientX-d.grab.x*(m.cellWidth+m.columnGap),y=d.clientY-d.grab.y*(m.cellHeight+m.rowGap),shape=G.getShape(d.item.type,d.rotation),w=Math.max(...shape.map(c=>c[0]))+1,h=Math.max(...shape.map(c=>c[1]))+1;
    ghost.style.width=`${w*m.cellWidth+(w-1)*m.columnGap}px`;ghost.style.height=`${h*m.cellHeight+(h-1)*m.rowGap}px`;ghost.style.setProperty('--slot-gap',`${m.columnGap}px`);
    ghost.style.left=`${x}px`;ghost.style.top=`${y}px`;
    ghost.classList.remove('placement-valid','placement-invalid');
    const destination=gridAtPoint(d.clientX,d.clientY);
    if(destination){const p=dragPlacement(m,d.clientX,d.clientY,d.grab),good=paintPlacement(d.item,p.x,p.y,d.rotation,destination);ghost.classList.add(good?'placement-valid':'placement-invalid');}
    const rotate=ghost.querySelector('.drag-rotate');
    if(rotate){rotate.style.right='auto';rotate.style.top=`${Math.max(8-y,Math.min(ghost.offsetHeight+8,window.innerHeight-52-y))}px`;rotate.style.left=`${Math.max(8-x,Math.min(ghost.offsetWidth-44,window.innerWidth-52-x))}px`;}
   }else{
    ghost.style.left=`${d.clientX-d.cardGrab.x*ghost.offsetWidth}px`;ghost.style.top=`${d.clientY-d.cardGrab.y*ghost.offsetHeight}px`;
    const drop=$('#offer-drop');if(drop&&insideRect(d.clientX,d.clientY,drop.getBoundingClientRect()))drop.classList.add('drag-over');
   }
  }
  function rotateActiveDrag(){
   const state=getState(),ui=getUI();
   const d=pointerDrag;if(!d?.started||!d.inventory||isLoadoutLocked(state))return;
   d.grab=rotateGrab(G.getShape(d.item.type,d.rotation),d.grab,1,readGridMetrics(dragGrid(d)));d.rotation=(d.rotation+1)%4;
   ui.grab=d.grab;ui.rotation=d.rotation;drawDragGhost(d);updateDragVisual(d);
  }
  function releaseDragCapture(d){if(d.target.hasPointerCapture?.(d.pointerId))d.target.releasePointerCapture(d.pointerId);}
  function restoreDragSelection(d){
   const ui=getUI();
   // A view switch, receipt, or replacement save may already have chosen another
   // item. Only roll back the still-current proposal for this physical instance.
   if(!d.inventory||inventoryItem(d.id)!==d.item||(ui.lootSelected||ui.selected)!==d.id||isLootItem(d.item)!==d.pending)return;
   ui.selected=d.pending?null:d.id;ui.lootSelected=d.pending?d.id:null;ui.rotation=d.initialRotation;ui.grab=d.initialGrab;
  }
  function cancelDrag(){
   suppressDragMenu=false;
   const d=pointerDrag;if(!d)return;pointerDrag=null;releaseDragCapture(d);clearDragVisuals();
   if(d.started){restoreDragSelection(d);refreshInventory();}
  }

  /** Call before replacing grids; no repaint or other application callbacks occur here. */
  function beforeRender() {
    gridEvents.clear();
    if (pointerDrag) {
      const drag = pointerDrag;
      pointerDrag = null;
      releaseDragCapture(drag);
      if (drag.started) restoreDragSelection(drag);
    }
    clearDragVisuals();
    previewKey = '';
    document.getElementById('item-tooltip')?.remove();
  }
  function mount() {
    if (mounted) return;
    mounted = true;
    events.listen(document,'dragstart',e=>{if(e.target.closest('[data-item],[data-loot-item],.exchange-item'))e.preventDefault();});
    // Suppress only the click generated by the pointer that just completed a drag.
    events.listen(document,'click',e=>{
     if(rotationPressPointer!==null&&e.pointerId===rotationPressPointer){rotationPressPointer=null;e.preventDefault();e.stopImmediatePropagation();return;}
     if(now()>=ignoreClickUntil)return;
     if(e.detail!==0&&(e.pointerId===undefined||e.pointerId===suppressedPointer)){ignoreClickUntil=0;e.preventDefault();e.stopImmediatePropagation();}
    },true);
    events.listen(document,'pointerover',e=>{const item=e.target.closest('[data-item],.exchange-item');if(item&&!item.contains(e.relatedTarget))inspectModule(item);});
    events.listen(document,'pointerout',e=>{const item=e.target.closest('[data-item],.exchange-item');if(item&&!item.contains(e.relatedTarget))document.getElementById('item-tooltip')?.remove();});
    events.listen(document,'focusin',e=>{const item=e.target.closest('[data-item],.exchange-item');if(item)inspectModule(item);});
    events.listen(document,'focusout',()=>document.getElementById('item-tooltip')?.remove());
    events.listen(document,'scroll',()=>document.getElementById('item-tooltip')?.remove(),true);
    // A second mouse button emits mousedown but not another pointerdown.
    events.listen(document,'mousedown',e=>{
     suppressDragMenu=e.button===2 && (e.buttons&1)!==0 && draggingWithMouse();
     if(!suppressDragMenu)return;
     e.preventDefault();
     rotateActiveDrag();
    });
    events.listen(document,'contextmenu',e=>{
     // Some browsers open the menu on release, after the left-button drop.
     if(suppressDragMenu || draggingWithMouse())e.preventDefault();
     suppressDragMenu=false;
    });
    events.listen(document,'pointerdown',e=>{
     const state=getState(),ui=getUI();
     ignoreClickUntil=0;suppressedPointer=null;rotationPressPointer=null;
     const action=e.target.closest('[data-action]');
     if(action?.dataset.action==='rotate-drag'&&pointerDrag?.started&&e.pointerId!==pointerDrag.pointerId){e.preventDefault();rotationPressPointer=e.pointerId;rotateActiveDrag();return;}
     if(e.button!==0||isCombatActive()||(ui.modal&&ui.modal!=='loot-modal')||pointerDrag)return;
     const rotate=action?.dataset.action==='rotate'&&action.dataset.moduleId,lootAction=action?.dataset.action==='loot-select';
     if(action&&!rotate&&!lootAction)return;
     const scope=ui.modal==='loot-modal'?$('#modal-root'):$('#app');
     const target=rotate?scope.querySelector(`[data-item="${escapeSelector(rotate)}"]`):e.target.closest('[data-item],[data-loot-item],.exchange-item');if(!target)return;
     // On a pannable hold a tap still selects the item. Starting a drag before
     // the browser claims the swipe would repaint the scroller on pointercancel.
     if(e.pointerType==='touch'&&!rotate){
      const touchAction=window.getComputedStyle?.(target)?.touchAction;
      if(touchAction?.includes('pan-x') && touchAction.includes('pan-y'))return;
     }
     const id=target.dataset.item||target.dataset.lootItem||target.dataset.tradeId,side=target.dataset.side,item=inventoryItem(id)||(side==='buy'?readShop(state,ui.npcId).find(i=>i.id===id):null);
     if(!item||target.getAttribute('aria-disabled')==='true')return;
     const pending=isLootItem(item),inventory=inventoryOpen(),rotation=pending&&ui.lootSelected===id?ui.rotation:item.rotation||0;
     const grab=inventory?itemGrab(item,target,e.clientX,e.clientY,rotation):null;if(inventory&&!grab)return;
     const rect=target.getBoundingClientRect();
     pointerDrag={target,id,side,item,inventory,pending,sourceGrid:target.closest('#ship-grid,.cargo-grid[data-grid="cargo"]'),startX:e.clientX,startY:e.clientY,clientX:e.clientX,clientY:e.clientY,pointerId:e.pointerId,pointerType:e.pointerType,rotation,initialRotation:rotation,grab,initialGrab:grab,cardGrab:{x:(e.clientX-rect.left)/rect.width,y:(e.clientY-rect.top)/rect.height},started:false};
    });
    events.listen(document,'pointermove',e=>{
     const ui=getUI();
     const d=pointerDrag;if(!d||e.pointerId!==d.pointerId)return;
     // Releasing left first is a button change, not the final pointerup.
     if(draggingWithMouse() && e.button===0 && (e.buttons&2) && !(e.buttons&1))return finishDrag(e);
     d.clientX=e.clientX;d.clientY=e.clientY;
     if(!d.started&&Math.hypot(e.clientX-d.startX,e.clientY-d.startY)<(d.pointerType==='touch'?9:6))return;
     e.preventDefault();
     if(!d.started){
      d.started=true;document.getElementById('item-tooltip')?.remove();d.target.setPointerCapture?.(d.pointerId);d.target.classList.add('drag-source');
      if(d.inventory){
       ui.selected=d.pending?null:d.id;ui.lootSelected=d.pending?d.id:null;ui.rotation=d.rotation;ui.grab=d.grab;
       document.querySelectorAll('[data-item]').forEach(n=>n.classList.toggle('selected',n.dataset.item===d.id));
       document.querySelectorAll('.component-rotate.grid-rotate,.component-rotate.cargo-rotate').forEach(n=>n.hidden=true);
      }
      drawDragGhost(d);
     }
     updateDragVisual(d);
    },{passive:false});
    function finishDrag(e){
     const ui=getUI();
     const d=pointerDrag;if(!d||e.pointerId!==d.pointerId)return;
     if(draggingWithMouse() && (e.buttons&1))return;
     pointerDrag=null;releaseDragCapture(d);
     if(!d.started)return;
     e.preventDefault();ignoreClickUntil=now()+300;suppressedPointer=e.pointerId;clearDragVisuals();
     if(d.inventory){
      restoreDragSelection(d);const grid=gridAtPoint(e.clientX,e.clientY);
      if(grid){const p=dragPlacement(readGridMetrics(grid),e.clientX,e.clientY,d.grab);if(act(placeSelection(d.item,grid,p.x,p.y,d.rotation),{quiet:true})){ui.rotation=d.rotation;ui.grab=d.grab;if(d.pending){ui.lootSelected=null;ui.selected=d.id;}}}
      refreshInventory();
     }else{
      const drop=$('#offer-drop');if(drop&&insideRect(e.clientX,e.clientY,drop.getBoundingClientRect())&&d.side&&!ui[d.side].includes(d.id))ui[d.side].push(d.id);
      render();
     }
    }
    events.listen(document,'pointerup',finishDrag);
    events.listen(document,'pointercancel',e=>{if(e.pointerId===pointerDrag?.pointerId)cancelDrag();});
    events.listen(document,'lostpointercapture',e=>{const d=pointerDrag;if(d?.started&&e.pointerId===d.pointerId&&!d.target.hasPointerCapture?.(d.pointerId))cancelDrag();});
    events.listen(window,'blur',cancelDrag);
    events.listen(window,'resize',cancelDrag);
  }
  function destroy() {
    events.clear();
    beforeRender();
    mounted = false;
    ignoreClickUntil = 0;
    suppressedPointer = null;
    rotationPressPointer = null;
    suppressDragMenu = false;
  }
  return {
    mount, destroy, beforeRender, bindGrid, refreshInventory, rotateSelection, rotateActiveDrag,
    selectModule, itemGrab, defaultGrab, selectedItem, inventoryItem, isLootItem, inventoryOpen,
    hasDrag: () => !!pointerDrag, hasStartedDrag: () => !!pointerDrag?.started,
    cancelDrag, clearPlacementPreview,
  };
}
