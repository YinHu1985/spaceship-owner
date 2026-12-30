import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../src/ui/session.js';
import { createUIState, resetGameSelection } from '../src/ui/model.js';
import { createActionRouter } from '../src/ui/action-router.js';
import { createModalHost } from '../src/ui/services/modal-host.js';
import { createNotifications } from '../src/ui/services/notifications.js';
import { createBrowserFiles } from '../src/platform/browser-files.js';
import { createEventScope } from '../src/ui/lifecycle.js';
import { createMenuController } from '../src/ui/controllers/menu-controller.js';
import { createDialogController } from '../src/ui/controllers/dialog-controller.js';
import { createGame } from '../src/voyage.js';

const game = () => ({ credits: 100, scrap: 10, fuel: 4, items: [{ id: 'owned' }], pendingLoot: [], map: { currentId: 'n0' }, sector: 1, day: 1 });

function clock() {
  let next = 0;
  const pending = new Map();
  return {
    schedule(fn) { const id = ++next; pending.set(id, fn); return id; },
    cancel(id) { pending.delete(id); },
    flush() { for (const [id, fn] of [...pending]) { pending.delete(id); fn(); } },
    size: () => pending.size,
  };
}

test('session receipts count newly acquired items once across pending loot and cargo placement', () => {
  const state = game(), writes = [];
  const session = createSession({ state, repository: { save: value => { writes.push(structuredClone(value)); return true; } } });
  state.credits += 70;
  state.pendingLoot.push({ id: 'recovered', type: 'beam' });
  const acquired = session.accept({ ok: true, message: '回收完成' });
  assert.deepEqual(acquired.receipt.gains, { credits: 70, scrap: 0 });
  assert.deepEqual(acquired.receipt.items.map(item => item.id), ['recovered']);
  assert.equal(acquired.saved, true);
  assert.equal(session.hasSave(), true);
  state.items.push(state.pendingLoot.pop());
  assert.equal(session.accept({ ok: true, message: '放入货仓' }).receipt, null, 'placing the same physical item is not another income');
  assert.equal(session.accept({ ok: true, message: '切换模式' }).receipt, null);
  assert.equal(writes.length, 3);
});

test('legacy fuel values and grants never trigger income receipts', () => {
  const state = game();
  const session = createSession({ state, repository: { save: () => true } });
  state.fuel++;
  assert.equal(session.accept({ ok: true }).receipt, null);
  assert.equal(session.accept({ ok: true, income: { fuel: 1 } }).receipt, null);
});

test('event receipts use their event title even without a resource gain', () => {
  const session = createSession({ state: game(), repository: { save: () => true } });
  const result = session.accept({ ok: true, receipt: true, eventTitle: '异常信标' });
  assert.equal(result.receipt.title, '异常信标');
});

test('zero-yield dismantling still produces its explicit receipt without inventing income', () => {
  const state = game();
  const session = createSession({ state, repository: { save: () => true } });
  state.items = [];
  const result = session.accept({ ok: true, receipt: true, dismantled: 'owned', message: '未回收到原料', income: { credits: 0, scrap: 0 } });
  assert.equal(result.receipt.title, '拆解结果');
  assert.deepEqual(result.receipt.gains, { credits: 0, scrap: 0 });
  assert.deepEqual(result.receipt.items, []);
  assert.equal(session.accept({ ok: true, message: '下一次普通操作' }).receipt, null);
});

test('save failure does not roll back accepted gameplay or duplicate income on the next action', () => {
  for (const save of [() => false, () => { throw new Error('storage denied'); }]) {
    const state = game(), session = createSession({ state, repository: { save } });
    state.scrap += 5;
    const accepted = session.accept({ ok: true });
    assert.equal(accepted.saved, false);
    assert.equal(accepted.receipt.gains.scrap, 5);
    assert.equal(session.getState(), state);
    assert.equal(state.scrap, 15);
    assert.equal(session.accept({ ok: true }).receipt, null);
  }
});

test('rejected commands do not save and replacing a game resets the receipt baseline', () => {
  let saves = 0;
  const session = createSession({ state: game(), repository: { save: () => { saves++; return true; } } });
  assert.deepEqual(session.accept({ ok: false, message: '资金不足' }), { receipt: null, saved: null });
  assert.equal(saves, 0);
  const imported = { ...game(), credits: 900, items: [{ id: 'imported-item' }] };
  session.replace(imported);
  assert.equal(session.getState(), imported);
  assert.equal(session.accept({ ok: true }).receipt, null, 'loading another save is not an income event');
});

test('UI state belongs to its session and game replacement clears selections without changing preferences', () => {
  const first = createUIState(game(), 'low'), second = createUIState(game());
  first.newShip.name = '测试舰'; first.newConfig.sectorCount = 3; first.buy.push('offer');
  assert.notEqual(second.newShip.name, first.newShip.name);
  assert.notEqual(second.newConfig.sectorCount, 3);
  assert.deepEqual(second.buy, []);
  Object.assign(first, { page: 'map', facility: 'market', serviceOrigin: {page:'catalog',previous:{page:'trade'}}, selected: 'old', lootSelected: 'old-loot', battleSelected: 'gun', npcId: 'npc', grab: { x: 1, y: 1 }, income: {}, autoPreferred: false, battleSpeed: 4 });
  resetGameSelection(first, { ...game(), sector: 4, map: { currentId: 'n9' } });
  assert.equal(first.screen, 'game'); assert.equal(first.page, 'map');
  for (const key of ['facility', 'serviceOrigin', 'selected', 'lootSelected', 'battleSelected', 'npcId', 'grab', 'income']) assert.equal(first[key], null);
  assert.deepEqual(first.buy, []); assert.deepEqual(first.sell, []);
  assert.equal(first.node, 'n9'); assert.equal(first.sector, 4);
  assert.equal(first.quality, 'low'); assert.equal(first.autoPreferred, false); assert.equal(first.battleSpeed, 4);
});

test('action router rejects duplicate ownership and consumes only registered commands', () => {
  assert.throws(() => createActionRouter({ trade() {} }, { trade() {} }), /Duplicate UI action: trade/);
  assert.throws(() => createActionRouter({ trade: 'not a function' }), TypeError);
  const calls = [], element = { dataset: { id: 'i1' } }, event = { type: 'click' };
  const router = createActionRouter({ trade: (...args) => { calls.push(args); return false; } });
  assert.equal(router.dispatch('unknown', element, event), false);
  assert.equal(router.dispatch('trade', element, event), true, 'handler return values do not change command ownership');
  assert.deepEqual(calls, [[element, event]]);
});

function modalFixture({ beforeReplace } = {}) {
  const ui = { screen: 'game', modal: null }, app = {}, title = {}, heading = {};
  const document = { activeElement: null };
  const focusable = (name, visible = true) => ({
    name, isConnected: true, getClientRects: () => visible ? [{}] : [],
    focus() { document.activeElement = this; },
  });
  const opener = focusable('opener'), first = focusable('close'), last = focusable('confirm'), hidden = focusable('hidden', false);
  const root = { innerHTML: '', querySelector: () => first, querySelectorAll: () => [first, hidden, last] };
  document.querySelector = selector => ({ '#modal-root': root, '#modal-root h2': heading, '#app': app, '#title-root': title })[selector];
  opener.focus();
  let openings = 0;
  const host = createModalHost({ document, getUI: () => ui, beforeOpen: () => { openings++; }, beforeReplace });
  return { ui, app, title, root, document, opener, first, last, heading, host, openings: () => openings };
}

test('replacing a modal retains the original return focus and traps only visible controls', () => {
  const f = modalFixture();
  f.host.show('<h2>领取</h2>', 'income-modal');
  assert.equal(f.document.activeElement, f.first);
  assert.equal(f.app.inert, true); assert.equal(f.title.inert, true);
  assert.equal(f.heading.id, 'dialog-title');
  f.last.focus();
  let prevented = 0;
  assert.equal(f.host.trapFocus({ key: 'Tab', preventDefault: () => { prevented++; } }), true);
  assert.equal(f.document.activeElement, f.first);
  f.host.trapFocus({ key: 'Tab', shiftKey: true, preventDefault: () => { prevented++; } });
  assert.equal(f.document.activeElement, f.last);
  assert.equal(prevented, 2);
  f.host.show('<h2>确认丢弃</h2>', 'confirm-modal');
  f.host.close();
  assert.equal(f.document.activeElement, f.opener, 'replacement dialog does not steal the original return target');
  assert.equal(f.ui.modal, null); assert.equal(f.root.innerHTML, '');
  assert.equal(f.app.inert, false); assert.equal(f.title.inert, false);
  assert.equal(f.openings(), 2);
  assert.equal(f.host.trapFocus({ key: 'Tab' }), false);
});

test('dialog refreshes stay still and closing immediately releases the application', () => {
  const f = modalFixture(), animated = [];
  const element = name => ({ animate: () => animated.push(name) });
  const find = f.document.querySelector;
  f.app.firstElementChild = element('scene');
  f.document.querySelector = selector => ({
    '#modal-root .modal-backdrop': element('backdrop'),
    '#modal-root .modal': element('panel'),
  })[selector] ?? find(selector);
  f.host.show('<h2>设置</h2>', 'settings-modal');
  f.host.show('<h2>设置</h2>', 'settings-modal');
  f.host.show('<h2>游戏说明</h2>', 'help-modal');
  assert.deepEqual(animated, ['backdrop', 'panel', 'panel']);
  f.host.close();
  assert.equal(f.app.inert, false);
  assert.equal(f.root.innerHTML, '');
  assert.equal(animated.at(-1), 'scene');
  f.document.defaultView = { matchMedia: () => ({ matches: true }) };
  f.host.show('<h2>设置</h2>', 'settings-modal');
  f.host.close();
  assert.equal(animated.length, 4);
});

test('modal disposal tolerates a removed opener and keeps the hidden game inert on the menu', () => {
  const f = modalFixture();
  f.ui.screen = 'menu'; f.host.show('<h2>设置</h2>');
  f.opener.isConnected = false;
  f.opener.focus = () => { throw new Error('stale opener'); };
  f.host.destroy(); f.host.destroy();
  assert.equal(f.ui.modal, null); assert.equal(f.root.innerHTML, '');
  assert.equal(f.app.inert, true); assert.equal(f.title.inert, false);
});

test('opening, replacing and closing dialogs release active interactions before removing their DOM', () => {
  const snapshots = [];
  const f = modalFixture({ beforeReplace: () => snapshots.push({ modal: f.ui.modal, html: f.root.innerHTML }) });
  f.host.show('<h2>收入</h2>', 'income-modal');
  const income = f.root.innerHTML;
  f.host.show('<h2>入仓</h2>', 'loot-modal');
  const loot = f.root.innerHTML;
  f.host.close();
  assert.deepEqual(snapshots, [
    { modal: null, html: '' },
    { modal: 'income-modal', html: income },
    { modal: 'loot-modal', html: loot },
  ]);
});

test('loot dialog snapshots the restored drag selection and rebinds the replacement grid', () => {
  const state = createGame(643), item = state.items.find(item => !item.flags?.protected);
  state.items = state.items.filter(value => value !== item);
  state.pendingLoot = [{ ...item, x: null, y: null, cargoX: null, cargoY: null }];
  const ui = { modal: 'loot-modal', selected: null, lootSelected: item.id, rotation: 2 };
  const layout = { scrollTop: 120 }, choices = { scrollTop: 40 }, grid = { parentElement: { scrollLeft: 39, scrollTop: 78 } }, calls = [];
  let html;
  const controller = createDialogController({
    getState: () => state, getUI: () => ui,
    document: { querySelector: selector => ({'.loot-layout':layout,'.loot-choices':choices,'#loot-cargo-grid':grid})[selector] },
    host: { show(body) { calls.push('show'); html = body; layout.scrollTop = choices.scrollTop = 0; grid.parentElement = { scrollLeft: 0, scrollTop: 0 }; } },
    inventory: {
      beforeRender() { calls.push('cleanup'); ui.rotation = 1; },
      selectedItem: () => state.pendingLoot[0],
      bindGrid() { calls.push('bind'); },
    },
  });
  controller.openLootDialog();
  assert.deepEqual(calls, ['cleanup', 'show', 'bind']);
  assert.match(html, / · 90°/);
  assert.doesNotMatch(html, / · 180°/);
  assert.match(html,/class="loot-footer">[^]*?data-action="loot-collect-all"[^]*?data-action="loot-finish"/);
  assert.equal(layout.scrollTop, 120);
  assert.equal(choices.scrollTop, 40);
  assert.equal(grid.parentElement.scrollLeft, 39);
  assert.equal(grid.parentElement.scrollTop, 78);
});

test('notification replacement cancels old expiry and disposal clears the remaining timer', () => {
  const timers = clock(), root = {}, sounds = [];
  const notices = createNotifications({ document: { querySelector: () => root }, audio: { play: value => sounds.push(value) }, schedule: timers.schedule, cancel: timers.cancel });
  notices.notify('第一条'); notices.notify('<img src=x onerror=alert(1)>', true);
  assert.equal(timers.size(), 1);
  assert.deepEqual(sounds, ['error']);
  assert.ok(root.innerHTML.includes('&lt;img'));
  assert.ok(!root.innerHTML.includes('<img'));
  assert.equal(root.className, 'visible bad');
  notices.destroy(); notices.destroy();
  assert.equal(timers.size(), 0); assert.equal(root.className, '');
  notices.notify('之后的新通知'); timers.flush();
  assert.equal(root.className, ''); assert.equal(timers.size(), 0);
});

function fileFixture() {
  const timers = clock(), blobs = new Map(), revoked = [], downloads = [];
  let next = 0;
  const window = {
    Blob, setTimeout: timers.schedule, clearTimeout: timers.cancel,
    URL: { createObjectURL(blob) { const url = `blob:test-${++next}`; blobs.set(url, blob); return url; }, revokeObjectURL: url => revoked.push(url) },
  };
  const document = { createElement: () => ({ click() { downloads.push({ href: this.href, name: this.download }); } }) };
  return { window, document, timers, blobs, revoked, downloads, files: createBrowserFiles({ document, window }) };
}

test('browser file adapter handles denied quality storage and rejects invalid imports before use', async () => {
  const f = fileFixture();
  Object.defineProperty(f.window, 'localStorage', { get() { throw new Error('storage denied'); } });
  assert.equal(f.files.readQuality(), 'high');
  assert.doesNotThrow(() => f.files.writeQuality('low'));
  assert.equal(f.files.readTestMode(), false);
  assert.doesNotThrow(() => f.files.writeTestMode(true));
  let reads = 0;
  await assert.rejects(f.files.readSave({ size: 8000001, text() { reads++; } }), /文件过大/);
  assert.equal(reads, 0);
  await assert.rejects(f.files.readSave({ size: 0, text: async () => 'x'.repeat(8000001) }), /文件过大/);
  await assert.rejects(f.files.readSave({ size: 1, text: async () => '{broken' }), SyntaxError);
  const state = game();
  assert.deepEqual(await f.files.readSave({ size: 1, text: async () => JSON.stringify(state) }), state);
});

test('browser exports release completed and outstanding object URLs exactly once', async () => {
  const f = fileFixture(), state = game();
  f.files.exportSave(state);
  const first = f.downloads[0];
  assert.equal(first.name, '边境漫游者-第1周.json');
  assert.deepEqual(JSON.parse(await f.blobs.get(first.href).text()), state);
  f.timers.flush();
  assert.deepEqual(f.revoked, [first.href]);
  f.files.exportSave(state); f.files.exportSave(state);
  assert.equal(f.timers.size(), 2);
  f.files.destroy(); f.files.destroy();
  assert.equal(f.timers.size(), 0);
  assert.deepEqual(f.revoked, f.downloads.map(download => download.href));
});

test('failed download activation or scheduling releases its URL before rethrowing', () => {
  for (const failure of ['click', 'timer']) {
    const f = fileFixture();
    if (failure === 'click') f.document.createElement = () => ({ click() { throw new Error('download denied'); } });
    else f.window.setTimeout = () => { throw new Error('timer unavailable'); };
    assert.throws(() => f.files.exportSave(game()), failure === 'click' ? /download denied/ : /timer unavailable/);
    assert.deepEqual(f.revoked, ['blob:test-1']);
    f.files.destroy();
    assert.deepEqual(f.revoked, ['blob:test-1'], 'failed exports leave no dangling tracked URL');
    assert.equal(f.timers.size(), 0);
  }
});

test('event scopes remove their own handlers and preserve subscription options across cleanup', () => {
  const registrations = [], removals = [], target = {
    addEventListener: (...args) => registrations.push(args),
    removeEventListener: (...args) => removals.push(args),
  };
  const scope = createEventScope(), first = () => {}, second = () => {}, options = { capture: true, passive: false };
  scope.listen(target, 'pointermove', first, options); scope.listen(target, 'click', second, true);
  scope.clear(); scope.clear();
  assert.deepEqual(removals, [...registrations].reverse());
  scope.listen(target, 'click', first); scope.clear();
  assert.equal(removals.length, 3);
});

test('async import commits only the latest request and never commits after controller disposal', async () => {
  const initial = createGame(100), ui = createUIState(initial), listeners = new Map(), writes = [], notices = [];
  const session = createSession({ state: initial, repository: { save: state => { writes.push(state.seed); return true; } } });
  const document = {
    addEventListener: (type, handler) => listeners.set(type, handler),
    removeEventListener: type => listeners.delete(type),
  };
  const menu = createMenuController({
    session, getUI: () => ui, document, window: {}, files: { readSave: file => file.promise },
    audio: { play() {} }, flightSettings: {}, battle: { destroy() {} }, map: { stop() {} },
    host: { close() { ui.modal = null; } }, persist: session.persist, render() {}, notify: value => notices.push(value),
  });
  function deferred() {
    let resolve;
    const promise = new Promise(accept => { resolve = accept; });
    return { promise, resolve };
  }
  const begin = file => listeners.get('change')({ target: { id: 'save-import', dataset: {}, files: [file] } });
  menu.mount(); menu.mount();
  const older = deferred(), newer = deferred(), newState = createGame(200);
  const olderRead = begin(older), newerRead = begin(newer);
  newer.resolve(newState); await newerRead;
  assert.equal(session.getState(), newState);
  older.resolve(createGame(300)); await olderRead;
  assert.equal(session.getState(), newState, 'a slow older file cannot overwrite the newest selected file');
  const abandoned = deferred(), abandonedRead = begin(abandoned);
  menu.destroy();
  assert.equal(listeners.size, 0);
  abandoned.resolve(createGame(400)); await abandonedRead;
  assert.equal(session.getState(), newState);
  assert.deepEqual(writes, [newState.seed]);
  assert.deepEqual(notices, ['存档已恢复']);
});
