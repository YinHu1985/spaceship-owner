import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, getShop, hullDimensions } from '../src/domain.js';
import { createOwnedItem } from '../src/item-instances.js';
import { getCommercialNpcs } from '../src/npcs.js';
import { createInventoryController } from '../src/ui/controllers/inventory-controller.js';

function eventTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, handler, options) {
      const handlers = listeners.get(type) || [];
      handlers.push({ handler, options });
      listeners.set(type, handlers);
    },
    removeEventListener(type, handler) {
      listeners.set(type, (listeners.get(type) || []).filter(entry => entry.handler !== handler));
    },
    fire(type, values = {}) {
      const event = {
        prevented: false, stopped: false,
        preventDefault() { this.prevented = true; },
        stopImmediatePropagation() { this.stopped = true; },
        ...values,
      };
      for (const { handler } of [...(listeners.get(type) || [])]) {
        handler(event);
        if (event.stopped) break;
      }
      return event;
    },
    count: type => (listeners.get(type) || []).length,
    total: () => [...listeners.values()].reduce((sum, handlers) => sum + handlers.length, 0),
  };
}

function fixture({ pending = false } = {}) {
  // Keep a vertical beam at the test pointer and the rest of the fit in the stern.
  let state = createGame(73, undefined, { hullType: 'carrier' });
  state.ship.upgrades.grid=3;
  const {main,cargo}=hullDimensions(state.ship.hullType,state.ship.upgrades.grid);
  const rowsAdded=main.height-state.ship.gridHeight;
  state.ship.gridHeight=main.height;
  for (const module of state.items) if (module.y!==null) module.y+=rowsAdded;
  const item = createOwnedItem(state,'beam_uv',1,0);
  state.items.push(item);
  const ui = { screen: 'game', page: 'hangar', modal: null, selected: null, lootSelected: null, rotation: 0, grab: null };
  const nodes = new Map();
  const classes = () => {
    const values = new Set();
    return {
      add: (...names) => names.forEach(name => values.add(name)),
      remove: (...names) => names.forEach(name => values.delete(name)),
      toggle: (name, enabled) => enabled ? values.add(name) : values.delete(name),
      contains: name => values.has(name),
    };
  };
  const element = () => ({
    ...eventTarget(), style: { setProperty() {} }, classList: classes(), dataset: {},
    offsetHeight: 114, offsetWidth: 36,
    setAttribute() {}, getAttribute: () => null,
    remove() { nodes.delete(this.id); },
    closest: () => null, querySelector: () => null,
  });
  const grid = element();
  const {width,height}=pending?cargo:main;
  Object.assign(grid, { id: 'ship-grid', dataset: { cols: String(width), rows: String(height), grid: 'ship' } });
  grid.querySelector = selector => {
    const match = selector.match(/data-x="(-?\d+)".*data-y="(-?\d+)"/);
    if (!match) return null;
    const x = Number(match[1]), y = Number(match[2]);
    if (x < 0 || y < 0 || x >= width || y >= height) return null;
    return { classList: classes(), getBoundingClientRect: () => ({ left: x * 39, top: y * 39, right: x * 39 + 36, bottom: y * 39 + 36, width: 36, height: 36 }) };
  };
  grid.closest = selector => selector.includes('#ship-grid') ? grid : null;
  const module = element();
  let captured = null, released = 0;
  Object.assign(module, {
    dataset: { item: item.id },
    getBoundingClientRect: () => ({ left: 39, top: 0, right: 75, bottom: 114, width: 36, height: 114 }),
    closest: selector => selector.includes('#ship-grid') ? grid : selector.includes('[data-item]') ? module : null,
    setPointerCapture: id => { captured = id; },
    hasPointerCapture: id => captured === id,
    releasePointerCapture: () => { captured = null; released++; },
  });
  if (pending) {
    state.items = state.items.filter(candidate => candidate !== item);
    state.pendingLoot = [item];
    Object.assign(item, { x: null, y: null, cargoX: null, cargoY: null });
    ui.modal = 'loot-modal';
    grid.id = 'loot-cargo-grid';
    grid.dataset.grid = 'cargo';
    grid.closest = selector => selector.includes('.cargo-grid') ? grid : null;
    module.dataset = { action: 'loot-select', moduleId: item.id, lootItem: item.id };
    module.closest = selector => selector.includes('[data-action]') || selector.includes('[data-loot-item]') ? module : null;
  }
  nodes.set(grid.id, grid);
  const document = {
    ...eventTarget(),
    querySelector: selector => selector === '#app' ? { querySelector: () => module } : nodes.get(selector.slice(1)) || null,
    querySelectorAll: selector => selector === '[data-item]' || selector === '.drag-source' ? [module] : [],
    getElementById: id => nodes.get(id) || null,
    createElement: element,
    elementsFromPoint: () => [grid],
    body: { append: node => nodes.set(node.id, node) },
  };
  const window = { ...eventTarget(), setTimeout, clearTimeout, innerWidth: 1200, innerHeight: 800, CSS: { escape: value => value } };
  let paints = 0, receipts = 0;
  const controller = createInventoryController({
    getState: () => state, getUI: () => ui, document, window, now: () => 100,
    act: result => result.ok, render: () => { paints++; }, notify() {}, openLootDialog: () => { receipts++; },
  });
  const pointer = (type, values = {}) => document.fire(type, {
    target: module, button: 0, pointerId: 7, pointerType: 'touch', clientX: 50, clientY: 18, ...values,
  });
  return {
    controller, document, window, grid, module, ui, nodes, pointer, item,
    state: () => state, replaceState: next => { state = next; },
    captured: () => captured, released: () => released, paints: () => paints, receipts: () => receipts,
  };
}

test('click replacement previews the larger fit and selects the returned item for the next swap', () => {
  const f=fixture(),state=f.state();
  Object.assign(f.item,{type:'prism',x:2,y:2});
  const next=createOwnedItem(state,'prism',4,2);
  const incoming=Object.assign(createOwnedItem(state,'beam'),{cargoX:0,cargoY:0});
  state.items=[f.item,next,incoming];
  f.controller.mount();
  f.controller.selectModule(incoming);
  f.controller.bindGrid();
  const preview={};
  f.nodes.set('loadout-preview',preview);
  const click={target:f.module,detail:1,clientX:96,clientY:96};
  f.grid.fire('mousemove',click);
  assert.match(preview.innerHTML,/替换效果预览/);
  assert.equal(f.item.x,2);
  f.controller.clickModule(f.module,click);
  assert.deepEqual([incoming.x,incoming.y],[2,2]);
  assert.deepEqual([f.item.x,f.item.cargoX,f.item.cargoY],[null,0,0]);
  assert.equal(f.ui.selected,f.item.id);
  assert.equal(f.ui.rotation,f.item.rotation);
  assert.deepEqual(f.ui.grab,{x:0.5,y:0.5});
  f.module.dataset.item=next.id;
  f.controller.clickModule(f.module,{detail:0});
  assert.deepEqual([f.item.x,f.item.y],[4,2]);
  assert.equal(next.x,null);
  assert.equal(f.ui.selected,next.id);
  f.controller.destroy();
});

test('a failed click preserves selection and an adjacent empty tile can anchor a replacement', () => {
  const f=fixture(),state=f.state();
  Object.assign(f.item,{type:'prism',x:2,y:5});
  const incoming=Object.assign(createOwnedItem(state,'beam_uv'),{cargoX:0,cargoY:0});
  state.items=[f.item,incoming];
  f.controller.mount();
  f.controller.selectModule(incoming);
  f.controller.bindGrid();
  const before=structuredClone(state);
  f.controller.clickModule(f.module,{detail:1,clientX:96,clientY:213});
  assert.deepEqual(state,before);
  assert.equal(f.ui.selected,incoming.id);
  f.grid.fire('click',{target:f.grid,detail:1,clientX:96,clientY:174});
  assert.deepEqual([incoming.x,incoming.y],[2,4]);
  assert.equal(f.ui.selected,f.item.id);
  assert.equal(f.item.x,null);
  f.controller.destroy();
});

test('drag replacement keeps the incoming module selected and respects holes in its footprint', () => {
  const f=fixture(),state=f.state();
  const cargo={...f.grid,id:'cargo-grid',dataset:{grid:'cargo'}};
  f.nodes.set(cargo.id,cargo);
  f.module.closest=selector=>selector.includes('.cargo-grid')?cargo:selector.includes('[data-item]')?f.module:null;
  Object.assign(f.item,{type:'reactor',x:null,y:null,cargoX:1,cargoY:0});
  const old=createOwnedItem(state,'prism',2,2),neighbor=createOwnedItem(state,'prism',3,2);
  state.items=[old,neighbor,f.item];
  f.controller.mount();
  f.pointer('pointerdown');
  f.pointer('pointermove',{clientX:89,clientY:96});
  f.pointer('pointerup',{clientX:89,clientY:96});
  assert.deepEqual([f.item.x,f.item.y],[2,2]);
  assert.deepEqual([neighbor.x,neighbor.y],[3,2]);
  assert.equal(old.x,null);
  assert.equal(f.ui.selected,f.item.id);
  f.controller.destroy();
});

test('dragging within the main bay swaps with a neighbor, ordinary clicks still inspect modules', () => {
  const f=fixture(),state=f.state();
  const neighbor=createOwnedItem(state,'prism',1,3),other=createOwnedItem(state,'prism',2,2);
  state.items=[f.item,neighbor,other];
  f.controller.mount();
  f.controller.bindGrid();
  const preview={};
  f.nodes.set('loadout-preview',preview);
  f.pointer('pointerdown');
  f.pointer('pointermove',{clientY:57});
  assert.match(preview.innerHTML,/交换位置预览/);
  f.pointer('pointerup',{clientY:57});
  assert.deepEqual([f.item.x,f.item.y,neighbor.x,neighbor.y],[1,1,1,0]);
  assert.equal(f.ui.selected,f.item.id);
  const before=structuredClone(state);
  f.module.dataset.item=other.id;
  f.controller.clickModule(f.module,{detail:1,clientX:96,clientY:96});
  assert.equal(f.ui.selected,other.id);
  assert.deepEqual(state,before);
  f.controller.destroy();
});

test('an automatic cargo selection cannot displace a module by clicking an adjacent empty tile', () => {
  const f=fixture(),state=f.state();
  Object.assign(f.item,{type:'prism',x:2,y:5});
  const incoming=Object.assign(createOwnedItem(state,'beam'),{cargoX:0,cargoY:0});
  state.items=[f.item,incoming];
  const before=structuredClone(state);
  f.controller.mount();
  f.controller.selectModule(incoming,null,{allowReplace:false});
  f.controller.bindGrid();
  const preview={};
  f.nodes.set('loadout-preview',preview);
  const point={target:f.grid,detail:1,clientX:96,clientY:174};
  f.grid.fire('mousemove',point);
  assert.doesNotMatch(preview.innerHTML,/替换效果预览/);
  f.grid.fire('click',point);
  assert.equal(f.ui.selected,incoming.id);
  assert.deepEqual(state,before);
  f.controller.destroy();
});

function tradeFixture(){
  const f=fixture(),state=f.state();
  const npcId=getCommercialNpcs(state).find(npc=>npc.stockRule==='standard').id;
  const stock=getShop(state,npcId);
  Object.assign(f.ui,{npcId,page:'trade',buy:[],sell:[],tradeInspection:{shipId:state.ship.id,pinned:null}});
  f.product=(type,selector='.exchange-item')=>({
    ...f.module,
    dataset:{side:'buy',tradeId:stock.find(item=>item.type===type).id},
    closest(query){ return query.includes(selector)?this:null; },
    matches:query=>query===':focus-visible',
  });
  f.tip=()=>f.nodes.get('item-tooltip');
  f.controller.mount();
  return f;
}

test('trade stock and staged purchases compare in one tooltip without touching the cargo grids',()=>{
  const f=tradeFixture();
  const before=structuredClone(f.ui);
  const pane={innerHTML:'untouched'};
  f.nodes.set('trade-comparison',pane);
  f.pointer('pointerover',{pointerType:'mouse',target:f.product('beam')});
  assert.match(f.tip().innerHTML,/红激光炮[^]*已装备[^]*紫外脉冲炮/);
  f.document.fire('focusin',{target:f.product('drone','.offer-item')});
  assert.equal(f.tip().innerHTML.match(/tooltip-equipped/g).length,1,'one card even with two matching drones');
  f.pointer('pointerover',{pointerType:'mouse',target:f.product('missile')});
  assert.doesNotMatch(f.tip().innerHTML,/tooltip-equipped|已装备|未装备/);
  assert.equal(f.tip().innerHTML.match(/class="tooltip-title"/g).length,1);
  assert.equal(pane.innerHTML,'untouched');
  const installed={
    dataset:{moduleId:f.item.id,action:'trade-inspect'},
    closest(selector){return selector.includes('[data-action]')?this:null;},
  };
  f.pointer('pointerdown',{pointerType:'mouse',target:installed});
  f.pointer('pointermove',{pointerType:'mouse',target:installed,clientX:180});
  assert.equal(f.controller.hasDrag(),false);
  assert.equal(f.paints(),0);
  assert.deepEqual(f.ui,before);
  f.controller.destroy();
});

test('touch hold previews trade gear without staging it, while taps and swipes stay distinct',()=>{
  const f=tradeFixture(),target=f.product('beam');
  f.window.getComputedStyle=()=>({touchAction:'pan-x pan-y'});
  let show;
  f.window.setTimeout=fn=>{show=fn;return 1;};
  f.window.clearTimeout=()=>{show=null;};
  f.pointer('pointerdown',{target});
  f.pointer('pointerup',{target});
  assert.equal(show,null);
  assert.ok(!f.document.fire('click',{pointerId:7,detail:1}).stopped);
  f.pointer('pointerdown',{target});
  f.pointer('pointermove',{target,clientY:80});
  assert.equal(show,null);
  f.pointer('pointerdown',{target});
  f.pointer('pointercancel',{target});
  assert.equal(show,null);
  f.pointer('pointerdown',{target});
  show();
  assert.match(f.tip().innerHTML,/已装备/);
  f.pointer('pointerup',{target});
  assert.equal(f.tip(),undefined);
  assert.equal(f.document.fire('click',{pointerId:7,detail:1}).stopped,true);
  assert.equal(f.paints(),0);
  assert.deepEqual(f.ui.buy,[]);
  f.pointer('pointerdown',{target});
  f.controller.destroy();
  assert.equal(show,null);
});

test('a two-axis touch scroller leaves swipes to the browser and still accepts mouse drags', () => {
  const f = fixture();
  f.window.getComputedStyle = () => ({touchAction:'pan-x pan-y'});
  f.controller.mount();
  f.pointer('pointerdown');
  f.pointer('pointermove',{clientY:72});
  assert.equal(f.captured(),null);
  assert.equal(f.nodes.has('drag-ghost'),false);
  f.pointer('pointercancel');
  assert.equal(f.paints(),0);
  f.pointer('pointerdown',{pointerType:'mouse'});
  f.pointer('pointermove',{pointerType:'mouse',clientY:72,buttons:1});
  assert.equal(f.nodes.has('drag-ghost'),true);
  f.controller.destroy();
});

test('dragging an L from its central seam keeps the original grab through rotation and a one-cell move', () => {
  const f = fixture();
  f.controller.mount();
  Object.assign(f.item,{type:'reactor',x:1,y:1});
  f.state().items = [f.item];
  assert.equal(f.controller.itemGrab(f.item, f.module, 96, 57), null, 'empty upper-right corner stays open');
  f.pointer('pointerdown',{clientX:76.5,clientY:76.5});
  f.pointer('pointermove',{clientX:115.5,clientY:76.5});
  assert.equal(f.nodes.get('drag-ghost').style.left,'78px');
  assert.equal(f.nodes.get('drag-ghost').style.top,'39px');
  f.controller.rotateActiveDrag();
  f.pointer('pointerup',{clientX:115.5,clientY:76.5});
  assert.deepEqual([f.item.x,f.item.y,f.item.rotation],[2,1,1]);
  f.controller.destroy();
});

test('inventory mounting, grid replacement and disposal own every listener exactly once', () => {
  const f = fixture();
  assert.equal(f.document.total(), 0, 'construction is inert');
  f.controller.mount(); f.controller.mount();
  assert.equal(f.document.count('pointerdown'), 1);
  assert.equal(f.document.count('click'), 1);
  assert.equal(f.window.count('blur'), 1);
  f.controller.bindGrid(); f.controller.bindGrid();
  assert.equal(f.grid.count('click'), 1, 'rebinding the same grid never submits twice');
  f.controller.beforeRender();
  assert.equal(f.grid.total(), 0);
  f.controller.bindGrid();
  f.controller.destroy(); f.controller.destroy();
  assert.equal(f.document.total() + f.window.total() + f.grid.total(), 0);
  f.controller.mount();
  assert.equal(f.document.count('pointerdown'), 1, 'controller can be remounted');
  f.controller.destroy();
});

test('right clicks rotate once per press around the mouse grab without dropping or opening a menu', () => {
  const f=fixture();
  Object.assign(f.item,{type:'reactor',x:1,y:1});
  f.state().items=[f.item];
  f.controller.mount();
  const mouse=(type,button,buttons,clientX=115.5)=>f.pointer(type,{pointerType:'mouse',button,buttons,clientX,clientY:76.5});
  mouse('pointerdown',0,1,76.5);
  mouse('mousedown',0,1,76.5);
  mouse('pointermove',-1,1);
  const grab={...f.ui.grab};
  for(let i=1;i<=5;i++){
    mouse('pointermove',2,3);
    assert.equal(mouse('mousedown',2,3).prevented,true);
    assert.equal(mouse('contextmenu',2,3).prevented,true);
    mouse('pointermove',2,1);
    mouse('mouseup',2,1);
    assert.equal(f.ui.rotation,i%4);
    assert.equal(f.item.rotation,0);
    assert.equal(f.captured(),7);
    if(i===4)assert.deepEqual(f.ui.grab,grab);
  }
  mouse('pointerup',0,0);
  assert.deepEqual([f.item.x,f.item.y,f.item.rotation],[2,1,1]);
  assert.equal(f.paints(),1);
  assert.equal(mouse('mousedown',2,2).prevented,false);
  assert.equal(mouse('contextmenu',2,2).prevented,false);
  f.controller.destroy();
});

test('loot drops at left release even when the right button and its menu arrive later',()=>{
  const f=fixture({pending:true});
  f.controller.mount();
  const mouse=(type,button,buttons,clientX=160)=>f.pointer(type,{pointerType:'mouse',button,buttons,clientX,clientY:57});
  mouse('pointerdown',0,1,55);
  mouse('pointermove',-1,1);
  mouse('mousedown',2,3);
  assert.equal(f.ui.rotation,1);
  mouse('pointermove',0,2);
  assert.equal(f.controller.hasDrag(),false);
  assert.equal(f.state().pendingLoot.length,0);
  assert.equal(f.item.rotation,1);
  mouse('pointerup',2,0,900);
  assert.equal(mouse('contextmenu',2,0).prevented,true);
  assert.equal(f.receipts(),1);
  f.controller.destroy();
});

test('touch drag keeps the grab point, supports second-finger rotation and restores on blur', () => {
  const f = fixture(), original = structuredClone(f.item);
  f.controller.mount();
  f.pointer('pointerdown');
  assert.equal(f.controller.hasDrag(), true);
  f.pointer('pointermove', { clientX: 56 });
  assert.equal(f.controller.hasStartedDrag(), false, 'small touch motion remains a click');
  f.pointer('pointermove', { clientX: 70 });
  assert.equal(f.controller.hasStartedDrag(), true);
  assert.equal(f.captured(), 7);
  const grab = { ...f.ui.grab };
  assert.equal(f.document.fire('mousedown',{button:2,buttons:3}).prevented,false);
  assert.equal(f.ui.rotation,0);
  assert.ok(Math.abs(grab.x - 11 / 39) < 1e-12, 'drag anchors to the original contact, not the cursor cell');
  const rotate = { dataset: { action: 'rotate-drag' } };
  f.pointer('pointerdown', { pointerId: 8, target: { closest: () => rotate } });
  assert.equal(f.ui.rotation, 1);
  assert.notDeepEqual(f.ui.grab, grab);
  assert.deepEqual(f.item, original, 'rotation during a drag only updates the proposal');
  const click = f.document.fire('click', { pointerId: 8, detail: 1 });
  assert.equal(click.stopped, true, 'the second finger does not rotate twice on its click');
  f.window.fire('blur');
  assert.equal(f.controller.hasDrag(), false);
  assert.equal(f.captured(), null);
  assert.equal(f.released(), 1);
  assert.equal(f.nodes.has('drag-ghost'), false);
  assert.deepEqual(f.ui.grab, grab);
  assert.equal(f.ui.rotation, 0);
  assert.deepEqual(f.item, original);
  assert.equal(f.paints(), 1);
  f.controller.destroy();
});

test('render teardown releases an active capture without recursively repainting or moving equipment', () => {
  const f = fixture(), original = structuredClone(f.state());
  f.controller.mount(); f.controller.bindGrid();
  f.pointer('pointerdown'); f.pointer('pointermove', { clientX: 70 });
  const grab = { ...f.ui.grab };
  f.controller.rotateActiveDrag();
  assert.equal(f.ui.rotation, 1);
  f.controller.beforeRender();
  assert.equal(f.controller.hasDrag(), false);
  assert.equal(f.captured(), null);
  assert.equal(f.nodes.has('drag-ghost'), false);
  assert.equal(f.grid.total(), 0);
  assert.equal(f.paints(), 0);
  assert.equal(f.ui.rotation, 0, 'a removed drag cannot leave an uncommitted rotation selected');
  assert.deepEqual(f.ui.grab, grab);
  assert.deepEqual(f.state(), original);
  f.pointer('pointerup', { clientX: 90 });
  assert.equal(f.paints(), 0, 'late release from the removed grid cannot submit');
  f.controller.destroy();
});

test('loot view teardown rolls back the pending proposal without claiming it or repainting', () => {
  const f = fixture({ pending: true }), original = structuredClone(f.state());
  f.controller.mount(); f.controller.bindGrid();
  f.pointer('pointerdown'); f.pointer('pointermove', { clientX: 70 });
  const grab = { ...f.ui.grab };
  f.controller.rotateActiveDrag();
  f.controller.beforeRender();
  assert.equal(f.controller.hasDrag(), false);
  assert.equal(f.captured(), null);
  assert.equal(f.ui.lootSelected, f.item.id);
  assert.equal(f.ui.rotation, 0);
  assert.deepEqual(f.ui.grab, grab);
  assert.equal(f.receipts(), 0, 'the modal host can invoke teardown without reentering itself');
  f.pointer('pointerup', { clientX: 90 });
  assert.deepEqual(f.state(), original, 'late release never collects the pending item');
  assert.equal(f.receipts(), 0);
  f.controller.destroy();
});

test('capture loss retargeted to document cancels a loot drag and preserves its prior selected rotation', () => {
  const f = fixture({ pending: true }), original = structuredClone(f.state());
  f.ui.lootSelected = f.item.id; f.ui.rotation = 1;
  f.controller.mount();
  f.pointer('pointerdown'); f.pointer('pointermove', { clientX: 70 });
  const grab = { ...f.ui.grab };
  f.controller.rotateActiveDrag();
  assert.equal(f.ui.rotation, 2);
  f.module.releasePointerCapture(7);
  f.document.fire('lostpointercapture', { target: f.document, pointerId: 7 });
  assert.equal(f.controller.hasDrag(), false, 'disconnected capture targets lose capture on document');
  assert.equal(f.ui.rotation, 1);
  assert.deepEqual(f.ui.grab, grab);
  assert.equal(f.receipts(), 1);
  f.pointer('pointerup', { clientX: 90 });
  assert.equal(f.receipts(), 1, 'the stale release cannot submit a second operation');
  assert.deepEqual(f.state(), original);
  f.controller.destroy();
});

test('teardown never restores a drag over a new selection or a reloaded physical instance', () => {
  for (const replacement of ['selection', 'save']) {
    const f = fixture();
    f.controller.mount();
    f.pointer('pointerdown'); f.pointer('pointermove', { clientX: 70 });
    f.controller.rotateActiveDrag();
    if (replacement === 'selection') f.ui.selected = f.state().items.find(item => item.id !== f.item.id).id;
    else f.replaceState(structuredClone(f.state()));
    f.ui.rotation = 3; f.ui.grab = { x: 0.2, y: 0.3 };
    const expected = structuredClone(f.ui);
    f.controller.beforeRender();
    assert.deepEqual(f.ui, expected, replacement);
    assert.equal(f.controller.hasDrag(), false);
    f.controller.destroy();
  }
});

test('an invalid rotated drop restores the selection and leaves the item unchanged', () => {
  const f = fixture(), original = structuredClone(f.state());
  f.controller.mount();
  f.pointer('pointerdown'); f.pointer('pointermove', { clientX: 70 });
  const grab = { ...f.ui.grab };
  f.controller.rotateActiveDrag();
  f.document.elementsFromPoint = () => [];
  f.pointer('pointerup', { clientX: 900, clientY: 900 });
  assert.equal(f.ui.rotation, 0);
  assert.deepEqual(f.ui.grab, grab);
  assert.deepEqual(f.state(), original);
  assert.equal(f.paints(), 1);
  assert.equal(f.document.fire('click', { pointerId: 7, detail: 1 }).stopped, true);
  f.controller.destroy();
});

test('trade drag only stages an offer on its own completed pointer, never after view teardown', () => {
  for (const replaceView of [false, true]) {
    const f = fixture(), original = structuredClone(f.state());
    const cargo = f.state().items.find(item => item.x === null && item.y === null);
    Object.assign(f.ui, { page: 'trade', buy: [], sell: [] });
    f.module.dataset = { tradeId: cargo.id, side: 'sell' };
    f.module.closest = selector => selector.includes('.exchange-item') ? f.module : null;
    f.nodes.set('offer-drop', {
      getBoundingClientRect: () => ({ left: 150, right: 250, top: 20, bottom: 120 }),
      classList: { add() {}, remove() {} },
    });
    f.controller.mount();
    f.pointer('pointerdown'); f.pointer('pointermove', { clientX: 200, clientY: 80 });
    f.pointer('pointerup', { pointerId: 8, clientX: 200, clientY: 80 });
    assert.equal(f.controller.hasDrag(), true, 'a second finger cannot submit the trade offer');
    assert.deepEqual(f.ui.sell, []);
    if (replaceView) f.controller.beforeRender();
    f.pointer('pointerup', { clientX: 200, clientY: 80 });
    assert.deepEqual(f.ui.sell, replaceView ? [] : [cargo.id]);
    assert.equal(f.paints(), replaceView ? 0 : 1);
    assert.deepEqual(f.state(), original, 'staging an offer never moves or sells the actual instance');
    f.controller.destroy();
  }
});

test('inventory queries follow the replacement game rather than retaining the previous save', () => {
  const f = fixture(), next = createGame(99);
  f.ui.selected = next.items[0].id;
  f.replaceState(next);
  assert.equal(f.controller.selectedItem(), next.items[0]);
  assert.equal(f.controller.inventoryItem(f.item.id), undefined);
});

test('only one game tooltip is active, including in loot dialogs and for read-only previews',()=>{
  for(const pending of [false,true]){
    const f=fixture({pending});
    f.item.affixes={power:1,rate:.2};
    const saved=structuredClone(f.state());
    f.controller.mount();
    const tip=()=>f.nodes.get('item-tooltip');
    f.pointer('pointerover',{pointerType:'mouse'});
    assert.match(tip().innerHTML,/主属性.*词条加成.*威力 \+35%/);
    f.pointer('pointerout',{pointerType:'mouse'});
    assert.equal(tip(),undefined);
    f.pointer('pointerover',{pointerType:'touch'});
    assert.equal(tip(),undefined);
    f.module.matches=selector=>selector===':focus-visible';
    f.document.fire('focusin',{target:f.module});
    assert.match(tip().innerHTML,/紫外脉冲炮/);
    f.document.fire('scroll');
    assert.equal(tip(),undefined);
    const target={...f.module,dataset:{hint:'<舰船>'},closest(){return this;}};
    f.pointer('pointerover',{pointerType:'mouse',target});
    assert.equal(f.nodes.get('ui-tooltip').textContent,'<舰船>');
    f.ui.modal='encounter';
    target.dataset={gearPreview:JSON.stringify({type:'cannon',affixes:{power:.5}})};
    f.pointer('pointerover',{pointerType:'mouse',target});
    assert.match(tip().innerHTML,/物质炮.*主属性.*词条加成.*威力 \+17.5%/);
    assert.equal(f.nodes.get('ui-tooltip'),undefined);
    f.controller.beforeRender();
    assert.equal(tip(),undefined);
    f.controller.destroy();
    assert.deepEqual(f.state(),saved);
  }
});

test('tooltip placement flips at the right edge and clears when dragging starts',()=>{
  const f=fixture();
  f.controller.mount();
  f.module.getBoundingClientRect=()=>({left:1150,right:1186,top:742,bottom:778});
  f.pointer('pointerover',{pointerType:'mouse'});
  const tip=f.nodes.get('item-tooltip');
  assert.ok(parseFloat(tip.style.left)+tip.offsetWidth<1150);
  assert.ok(parseFloat(tip.style.top)+tip.offsetHeight<800);
  f.pointer('pointerdown',{pointerType:'mouse'});
  assert.equal(f.nodes.get('item-tooltip'),undefined);
  f.controller.destroy();
});
