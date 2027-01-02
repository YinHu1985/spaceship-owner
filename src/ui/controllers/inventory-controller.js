import * as G from '../../domain.js';
import { readShop } from '../../commerce.js';
import { getStoredMaterials } from '../../special-storage.js';
import { previewLoadout } from '../../loadout-preview.js';
import { isLoadoutLocked } from '../../encounter-state.js';
import { icon, moduleArt } from '../../art.js';
import { itemDisplayName as itemName, itemRarityStyle } from '../../item-presentation.js';
import { renderItemTooltip } from '../views/equipment-stats.js';
import { createTooltips } from './tooltips.js';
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
  const tooltip=createTooltips({document,window});
  const tipTargets='[data-item],.exchange-item,.offer-item,[data-loot-item],[data-action="refit-select"],[data-action="refit-batch-toggle"],[data-gear-preview],[data-hint]';
  let mounted = false;
  let pointerDrag = null, ignoreClickUntil = 0, previewKey = '', suppressedPointer = null, rotationPressPointer = null;
  let suppressDragMenu = false;
  let tradeHold = null;
  const draggingWithMouse = () => pointerDrag?.started && pointerDrag.inventory && pointerDrag.pointerType==='mouse';
  const $ = selector => document.querySelector(selector);
  const installed = item => Number.isInteger(item.x) && Number.isInteger(item.y);
  const rarityStyle = item => itemRarityStyle(item, { includeItemColor: true });
  const escapeSelector = value => window.CSS.escape(value);
  const inventoryItem = id => getState().items.find(item => item.id === id) || (getState().pendingLoot || []).find(item => item.id === id);
  const selectedItem = () => inventoryItem(getUI().lootSelected || getUI().selected);
  const tradeItem = (state,id,side) => side==='buy'
    ? readShop(state,getUI().npcId).find(item=>item.id===id)
    : inventoryItem(id)||getStoredMaterials(state).find(item=>item.id===id);
  const isLootItem = item => (getState().pendingLoot || []).some(candidate => candidate.id === item?.id);
  const inventoryOpen = () => getUI().modal === 'loot-modal' || (getUI().screen === 'game' && !getUI().modal && getUI().page === 'hangar');

  function updateLoadoutPreview(id,x,y,rotation=0,remove=false,replacement=null){
   const state=getState();
   const key=[id,x,y,rotation,remove,replacement?.old?.id,replacement?.message].join(':');if(previewKey===key)return;previewKey=key;
   const target=$('#loadout-preview');if(!target)return;
   const label=replacement?.ok
    ?(replacement.position.x===null?'替换效果预览 · 旧件退回货仓':'交换位置预览')
    :remove?'卸载效果预览':'装配效果预览';
   target.hidden=false;target.innerHTML=renderLoadoutPreview(previewLoadout(state,id,{x,y,rotation,remove,replacement}),label);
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
  function firstTile(shape){
   const [x,y]=[...shape].sort((a,b)=>a[1]-b[1]||a[0]-b[0])[0]||[0,0];
   return {x,y};
  }
  function defaultGrab(item,rotation=0,metrics=readGridMetrics()){
   const {x,y}=firstTile(G.getShape(item.type,rotation));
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
  // Clicks need an occupied tile even when the contact was on a seam.
  // Keyboard picks use the first solid tile, including for irregular shapes.
  function clickOffset(item,rotation,grab){
   const shape=G.getShape(item.type,rotation);
   if(!grab)return firstTile(shape);
   const x=Math.floor(grab.x),y=Math.floor(grab.y);
   return occupiedCell(shape,x,y)?{x,y}:firstTile(shape);
  }
  function selectedPlacement(item,cell){
   if(!item||!cell)return null;
   const ui=getUI(),offset=clickOffset(item,ui.rotation,ui.grab);
   return {x:cell.x-offset.x,y:cell.y-offset.y};
  }
  function clearPlacementPreview(){document.querySelectorAll('.preview-good,.preview-bad,.drag-over,.swap-target').forEach(n=>n.classList.remove('preview-good','preview-bad','drag-over','swap-target'));}
  function paintPlacement(item,x,y,rotation,grid=$('#ship-grid')){
   const state=getState(),ui=getUI();
   clearPlacementPreview();if(!grid)return false;
   const cargo=grid.dataset.grid==='cargo';
   const replacement=!cargo&&!isLootItem(item)&&(pointerDrag?.started||canClickReplace(grid,item))
    ?G.replacementPlan(state,item,x,y,rotation):null;
   if(replacement?.ok){
    const {old,position}=replacement;
    grid.querySelector(`[data-item="${escapeSelector(old.id)}"]`)?.classList.add('swap-target');
    if(position.x!==null)for(const [dx,dy] of G.getShape(old.type,position.rotation)){
     grid.querySelector(`[data-x="${position.x+dx}"][data-y="${position.y+dy}"]`)?.classList.add('preview-good');
    }
   }
   const good=replacement?replacement.ok:cargo?G.canPlaceCargo(state,item,x,y,rotation,item.id):!isLootItem(item)&&G.canPlace(state,item,x,y,rotation,item.id);
   if(!ui.modal&&!isLootItem(item)&&!G.CATALOG[item.type]?.cargoOnly)updateLoadoutPreview(item.id,cargo?null:x,cargo?null:y,rotation,cargo,replacement);
   for(const [dx,dy]of G.getShape(item.type,rotation))grid.querySelector(`[data-x="${x+dx}"][data-y="${y+dy}"]`)?.classList.add(good?'preview-good':'preview-bad');
   return good;
  }
  function refreshInventory(){
   const ui=getUI();
   if(pointerDrag){const d=pointerDrag;pointerDrag=null;releaseDragCapture(d);clearDragVisuals();}
   if(ui.modal==='loot-modal')openLootDialog();else render();
  }
  function selectModule(item,grab,{allowReplace=true}={}){
   const ui=getUI();
   ui.storageSelection=null;
   const rotation=item.rotation||0;
   // Auto-selection after unloading is for inspection. Only an explicit cargo
   // pick or a click swap should let the next click displace an installed item.
   ui.clickSwapId=allowReplace&&!ui.modal&&item.x===null&&!G.CATALOG[item.type].cargoOnly?item.id:null;
   ui.lootSelected=null;ui.selected=item.id;ui.rotation=rotation;ui.grab=grab||defaultGrab(item,rotation,readGridMetrics(installed(item)?$('#ship-grid'):cargoGrid()));refreshInventory();
  }
  function placeSelection(item,grid,x,y,rotation,replace=false){
   const state=getCampaign(),cargo=grid.dataset.grid==='cargo';
   if(isLootItem(item))return cargo?G.collectLoot(state,item.id,{x,y,rotation}):{ok:false,message:'请先把战利品装入货仓。'};
   const command=cargo?G.placeCargoItem:replace?G.dropEquipment:G.placeItem;
   return G.runShipCommand(state,serviceShipId(state,getUI()),command,item.id,x,y,rotation);
  }
  function canClickReplace(grid,item){
   const ui=getUI();
   return grid?.id==='ship-grid'&&ui.page==='hangar'&&!ui.modal&&item?.x===null&&ui.clickSwapId===item.id;
  }
  function moduleCell(item,grid,event){
   const grab=event&&grabOffset(readGridMetrics(grid),event.clientX,event.clientY,item);
   const offset=clickOffset(item,item.rotation,grab);
   return {x:item.x+offset.x,y:item.y+offset.y};
  }
  function clickPlacement(grid,cell){
   const ui=getUI(),item=selectedItem(),p=selectedPlacement(item,cell);
   if(!p)return;
   const result=placeSelection(item,grid,p.x,p.y,ui.rotation,canClickReplace(grid,item));
   if(!act(result,{quiet:true,sound:ui.lootSelected?'recovery':null}))return;
   if(result.replacedId)return selectModule(inventoryItem(result.replacedId));
   ui.selected=null;ui.clickSwapId=null;ui.lootSelected=null;ui.grab=null;refreshInventory();
  }
  function clickModule(module,event){
   const item=inventoryItem(module.dataset.item);if(!item)return;
   const grid=module.closest('#ship-grid');
   if(installed(item)&&canClickReplace(grid,selectedItem()))return clickPlacement(grid,moduleCell(item,grid,event.detail===0?null:event));
   const ui=getUI(),rotation=ui.selected===item.id&&!installed(item)?ui.rotation:item.rotation||0;
   selectModule(item,event.detail===0?null:itemGrab(item,module,event.clientX,event.clientY,rotation));
  }
  function bindGrid(){
   const ui=getUI();
   gridEvents.clear();
   for(const grid of activeGrids()){
    const preview=e=>{
     if(pointerDrag||e.target.closest('[data-action]'))return;
     const item=selectedItem();if(!item)return;
     const module=e.target.closest('[data-item]'),node=e.target.closest('[data-x]');
     let cell;
     if(module){
      if(!canClickReplace(grid,item))return;
      cell=moduleCell(inventoryItem(module.dataset.item),grid,e.type==='focusin'?null:e);
     }else if(e.type==='focusin'&&node)cell={x:Number(node.dataset.x),y:Number(node.dataset.y)};
     else cell=pointerToCell(readGridMetrics(grid),e.clientX,e.clientY);
     const p=selectedPlacement(item,cell);
     if(p)paintPlacement(item,p.x,p.y,ui.rotation,grid);else clearPlacementPreview();
    };
    gridEvents.listen(grid,'mousemove',preview);
    gridEvents.listen(grid,'focusin',preview);
    gridEvents.listen(grid,'mouseleave',()=>{if(!pointerDrag)clearPlacementPreview();});
    gridEvents.listen(grid,'click',e=>{
     if(e.target.closest('[data-item],[data-action]')||!selectedItem()||pointerDrag)return;
     const node=e.target.closest('[data-x]');
     clickPlacement(grid,e.detail===0&&node?{x:Number(node.dataset.x),y:Number(node.dataset.y)}:pointerToCell(readGridMetrics(grid),e.clientX,e.clientY));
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
  function inspectModule(target,allowTooltip){
   tooltip.hide();
   if(!allowTooltip||pointerDrag?.started||now()<ignoreClickUntil)return;
   const {hint,gearPreview,item:ownedId,tradeId,lootItem,moduleId}=target.dataset;
   if(hint)return tooltip.show(target);
   const ui=getUI();
   if(isCombatActive())return;
   const state=getState(),id=ownedId||tradeId||lootItem||moduleId;
   let item;
   if(gearPreview){
    item=JSON.parse(gearPreview);
   }else{
    if(ui.modal&&ui.modal!=='loot-modal')return;
    item=ui.page==='trade'?tradeItem(state,id,target.dataset.side):inventoryItem(id);
    if(!item||ui.selected===id||ui.lootSelected===id)return;
   }
   const comparison=ui.page==='trade'&&target.dataset.side==='buy'
    ?tradeComparison(state,ui.tradeInspection,item):null;
   tooltip.show(target,renderItemTooltip(item,state,comparison),rarityStyle(item));
  }

  // Touch users can inspect stock without first adding it to the exchange.
  function startTradeHold(target,e){
    const hold={pointerId:e.pointerId,x:e.clientX,y:e.clientY,shown:false};
    tradeHold=hold;
    hold.timer=window.setTimeout(()=>{
      hold.shown=true;
      inspectModule(target,true);
    },400);
  }
  function endTradeHold(){
    if(!tradeHold)return;
    window.clearTimeout(tradeHold.timer);
    if(tradeHold.shown){
      tooltip.hide();
      ignoreClickUntil=now()+400;
      suppressedPointer=tradeHold.pointerId;
    }
    tradeHold=null;
  }

  function insideRect(x,y,r){return r&&x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom;}
  function storageAt(d,x,y){
   if(!G.isSpecialType(d.item.type))return null;
   const pane=$(getUI().modal==='loot-modal'?'.loot-modal .special-storage':'.cargo-deck .special-storage');
   return pane&&insideRect(x,y,pane.getBoundingClientRect())?pane:null;
  }
  function bufferAt(d,x,y){
   if(getUI().modal!=='loot-modal'||d.pending||d.item.shipment)return null;
   const pane=$('[data-loot-buffer]');
   return pane&&insideRect(x,y,pane.getBoundingClientRect())?pane:null;
  }
  function moveToBuffer(id){
   const ui=getUI();
   if(ui.modal!=='loot-modal')return;
   const result=G.moveToLootBuffer(getCampaign(),id);
   if(!act(result,{quiet:true}))return;
   ui.selected=null;ui.lootSelected=id;ui.rotation=result.item.rotation;
   ui.grab=defaultGrab(result.item,ui.rotation);
  }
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
   ghost.className=`rarity-surface${d.inventory?' grid-drag-ghost':''}`;ghost.style.cssText=rarityStyle(d.item);
   if(d.inventory){
    const m=readGridMetrics(dragGrid(d)),shape=G.getShape(d.item.type,d.rotation),w=Math.max(...shape.map(c=>c[0]))+1,h=Math.max(...shape.map(c=>c[1]))+1;
    ghost.style.setProperty('--iw',w);ghost.style.setProperty('--ih',h);ghost.style.setProperty('--slot-gap',`${m.columnGap}px`);
    ghost.style.width=`${w*m.cellWidth+(w-1)*m.columnGap}px`;ghost.style.height=`${h*m.cellHeight+(h-1)*m.rowGap}px`;
    ghost.innerHTML=`${renderSlotItemContents(d.item,{rotation:d.rotation})}<button class="component-rotate drag-rotate" data-action="rotate-drag" aria-label="旋转拖动中的组件" data-hint="旋转 90°">${icon('rotate',17)}</button>`;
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
    const storage=storageAt(d,d.clientX,d.clientY);
    const destination=!storage&&gridAtPoint(d.clientX,d.clientY);
    if(destination){const p=dragPlacement(m,d.clientX,d.clientY,d.grab),good=paintPlacement(d.item,p.x,p.y,d.rotation,destination);ghost.classList.add(good?'placement-valid':'placement-invalid');}
    else (storage||bufferAt(d,d.clientX,d.clientY))?.classList.add('drag-over');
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
    endTradeHold();
    if (pointerDrag) {
      const drag = pointerDrag;
      pointerDrag = null;
      releaseDragCapture(drag);
      if (drag.started) restoreDragSelection(drag);
    }
    clearDragVisuals();
    previewKey = '';
    tooltip.hide();
  }
  function mount() {
    if (mounted) return;
    mounted = true;
    events.listen(document,'dragstart',e=>{if(e.target.closest('[data-item],[data-loot-item],.exchange-item'))e.preventDefault();});
    // Suppress only the click from the pointer that just dragged or held an item.
    events.listen(document,'click',e=>{
     if(rotationPressPointer!==null&&e.pointerId===rotationPressPointer){rotationPressPointer=null;e.preventDefault();e.stopImmediatePropagation();return;}
     if(now()>=ignoreClickUntil)return;
     if(e.detail!==0&&(e.pointerId===undefined||e.pointerId===suppressedPointer)){ignoreClickUntil=0;e.preventDefault();e.stopImmediatePropagation();}
    },true);
    events.listen(document,'pointerover',e=>{
      const target=e.target.closest(tipTargets);
      if(target&&!target.contains?.(e.relatedTarget))inspectModule(target,e.pointerType!=='touch');
    });
    events.listen(document,'pointerout',e=>{
      const target=e.target.closest(tipTargets);
      if(target&&!target.contains?.(e.relatedTarget))tooltip.hide();
    });
    events.listen(document,'focusin',e=>{
      const target=e.target.closest(tipTargets);
      if(target)inspectModule(target,target.matches?.(':focus-visible'));
    });
    events.listen(document,'focusout',tooltip.hide);
    events.listen(document,'scroll',()=>{endTradeHold();tooltip.hide();},true);
    // A second mouse button emits mousedown but not another pointerdown.
    events.listen(document,'mousedown',e=>{
     suppressDragMenu=e.button===2 && (e.buttons&1)!==0 && draggingWithMouse();
     if(!suppressDragMenu)return;
     e.preventDefault();
     rotateActiveDrag();
    });
    events.listen(document,'contextmenu',e=>{
     if(tradeHold){e.preventDefault();return;}
     // Some browsers open the menu on release, after the left-button drop.
     if(suppressDragMenu || draggingWithMouse())e.preventDefault();
     suppressDragMenu=false;
    });
    events.listen(document,'pointerdown',e=>{
     endTradeHold();
     tooltip.hide();
     const state=getState(),ui=getUI();
     ignoreClickUntil=0;suppressedPointer=null;rotationPressPointer=null;
     const action=e.target.closest('[data-action]');
     if(action?.dataset.action==='rotate-drag'&&pointerDrag?.started&&e.pointerId!==pointerDrag.pointerId){e.preventDefault();rotationPressPointer=e.pointerId;rotateActiveDrag();return;}
     if(e.button!==0||isCombatActive()||(ui.modal&&ui.modal!=='loot-modal')||pointerDrag)return;
     if(ui.page==='trade'&&!ui.modal&&e.pointerType==='touch'){
      const target=e.target.closest('.exchange-item,.offer-item,.trade-installed-item,.trade-figure');
      if(target)startTradeHold(target,e);
     }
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
     const id=target.dataset.item||target.dataset.lootItem||target.dataset.tradeId,side=target.dataset.side,item=side?tradeItem(state,id,side):inventoryItem(id);
     if(!item||target.getAttribute('aria-disabled')==='true')return;
     const pending=isLootItem(item),inventory=inventoryOpen(),rotation=pending&&ui.lootSelected===id?ui.rotation:item.rotation||0;
     const grab=inventory?itemGrab(item,target,e.clientX,e.clientY,rotation):null;if(inventory&&!grab)return;
     const rect=target.getBoundingClientRect();
     pointerDrag={target,id,side,item,inventory,pending,sourceGrid:target.closest('#ship-grid,.cargo-grid[data-grid="cargo"]'),startX:e.clientX,startY:e.clientY,clientX:e.clientX,clientY:e.clientY,pointerId:e.pointerId,pointerType:e.pointerType,rotation,initialRotation:rotation,grab,initialGrab:grab,cardGrab:{x:(e.clientX-rect.left)/rect.width,y:(e.clientY-rect.top)/rect.height},started:false};
    });
    events.listen(document,'pointermove',e=>{
     if(tradeHold&&tradeHold.pointerId===e.pointerId&&Math.hypot(e.clientX-tradeHold.x,e.clientY-tradeHold.y)>=9)endTradeHold();
     const ui=getUI();
     const d=pointerDrag;if(!d||e.pointerId!==d.pointerId)return;
     // Releasing left first is a button change, not the final pointerup.
     if(draggingWithMouse() && e.button===0 && (e.buttons&2) && !(e.buttons&1))return finishDrag(e);
     d.clientX=e.clientX;d.clientY=e.clientY;
     if(!d.started&&Math.hypot(e.clientX-d.startX,e.clientY-d.startY)<(d.pointerType==='touch'?9:6))return;
     e.preventDefault();
     if(!d.started){
      d.started=true;tooltip.hide();d.target.setPointerCapture?.(d.pointerId);d.target.classList.add('drag-source');
      if(d.inventory){
       ui.clickSwapId=null;ui.selected=d.pending?null:d.id;ui.lootSelected=d.pending?d.id:null;ui.rotation=d.rotation;ui.grab=d.grab;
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
      if(storageAt(d,e.clientX,e.clientY)){
       const result=d.pending?G.collectLoot(getCampaign(),d.id,{destination:'special'}):G.depositSpecial(getCampaign(),d.id);
       if(act(result,{quiet:true,sound:d.pending?'recovery':null}))Object.assign(ui,{selected:null,lootSelected:null,grab:null,hangarInspect:null,storageSelection:null});
      }else if(grid){
       const p=dragPlacement(readGridMetrics(grid),e.clientX,e.clientY,d.grab);
       const result=placeSelection(d.item,grid,p.x,p.y,d.rotation,true);
       if(act(result,{quiet:true,sound:d.pending?'recovery':null})){
        ui.rotation=d.rotation;ui.grab=d.grab;
        if(d.pending||result.item){ui.lootSelected=null;ui.selected=result.item?.id??d.id;}
       }
      }else if(bufferAt(d,e.clientX,e.clientY))moveToBuffer(d.id);
      refreshInventory();
     }else{
      const drop=$('#offer-drop');
      if(drop&&insideRect(e.clientX,e.clientY,drop.getBoundingClientRect())&&d.side&&!ui[d.side].includes(d.id)){
        ui[d.side].push(d.id);
        ui.storageSelection=null;
        if(d.side==='sell'){delete ui.sellQuantities?.[d.id];drop.scrollTop=0;}
      }
      render();
     }
    }
    events.listen(document,'pointerup',e=>{
     if(e.pointerId===tradeHold?.pointerId)endTradeHold();
     finishDrag(e);
    });
    events.listen(document,'pointercancel',e=>{
     if(e.pointerId===tradeHold?.pointerId)endTradeHold();
     if(e.pointerId===pointerDrag?.pointerId)cancelDrag();
    });
    events.listen(document,'lostpointercapture',e=>{const d=pointerDrag;if(d?.started&&e.pointerId===d.pointerId&&!d.target.hasPointerCapture?.(d.pointerId))cancelDrag();});
    const resetPointer=()=>{endTradeHold();tooltip.hide();cancelDrag();};
    events.listen(window,'blur',resetPointer);
    events.listen(window,'resize',resetPointer);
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
    selectModule, clickModule, itemGrab, defaultGrab, selectedItem, inventoryItem, isLootItem, inventoryOpen, moveToBuffer,
    hasDrag: () => !!pointerDrag, hasStartedDrag: () => !!pointerDrag?.started,
    cancelDrag, clearPlacementPreview,
  };
}
