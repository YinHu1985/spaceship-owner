import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/domain.js';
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

function fixture() {
  let state = createGame(73);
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
  Object.assign(grid, { id: 'ship-grid', dataset: { cols: '8', rows: '7', grid: 'ship' } });
  grid.querySelector = selector => {
    const match = selector.match(/data-x="(-?\d+)".*data-y="(-?\d+)"/);
    if (!match) return null;
    const x = Number(match[1]), y = Number(match[2]);
    if (x < 0 || y < 0 || x >= 8 || y >= 7) return null;
    return { classList: classes(), getBoundingClientRect: () => ({ left: x * 39, top: y * 39, right: x * 39 + 36, bottom: y * 39 + 36, width: 36, height: 36 }) };
  };
  grid.closest = selector => selector.includes('#ship-grid') ? grid : null;
  const item = state.items.find(item => item.type === 'beam');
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
  nodes.set('ship-grid', grid);
  const document = {
    ...eventTarget(),
    querySelector: selector => selector === '#app' ? { querySelector: () => module } : nodes.get(selector.slice(1)) || null,
    querySelectorAll: selector => selector === '[data-item]' || selector === '.drag-source' ? [module] : [],
    getElementById: id => nodes.get(id) || null,
    createElement: element,
    elementsFromPoint: () => [grid],
    body: { append: node => nodes.set(node.id, node) },
  };
  const window = { ...eventTarget(), innerWidth: 1200, innerHeight: 800, CSS: { escape: value => value } };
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
  f.controller.beforeRender();
  assert.equal(f.controller.hasDrag(), false);
  assert.equal(f.captured(), null);
  assert.equal(f.nodes.has('drag-ghost'), false);
  assert.equal(f.grid.total(), 0);
  assert.equal(f.paints(), 0);
  assert.deepEqual(f.state(), original);
  f.pointer('pointerup', { clientX: 90 });
  assert.equal(f.paints(), 0, 'late release from the removed grid cannot submit');
  f.controller.destroy();
});

test('inventory queries follow the replacement game rather than retaining the previous save', () => {
  const f = fixture(), next = createGame(99);
  f.ui.selected = next.items[0].id;
  f.replaceState(next);
  assert.equal(f.controller.selectedItem(), next.items[0]);
  assert.equal(f.controller.inventoryItem(f.item.id), undefined);
});
