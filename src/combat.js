import { createCombatSimulation } from './combat-simulation.js';
import { createCombatRenderer } from './combat-renderer.js';
import { COMBAT_WIDTH as W, COMBAT_HEIGHT as H, COMBAT_STEP as STEP } from './combat-world.js';

// Game seconds per wall-clock second at 1×. The simulation still runs at 60 fixed steps per game second.
export const DEFAULT_COMBAT_PACE = 1.12;
// The thumb has less room than the playing field. Scale screen displacement
// equally on both axes and let the simulator enforce the ship's actual speed.
const PAD_GAIN = 1.35;

/** Browser host for the portable fixed-step simulation. Public battle controls stay compatible. */
export function startCombat(canvas, { flightPad, ...options }) {
  const { onUpdate = () => {}, onSound = () => {} } = options;
  const inputBlocked = () => options.isInputBlocked?.() === true;
  const renderer = createCombatRenderer(canvas, { shipAppearance: options.shipAppearance, seed: options.encounter?.seed });
  const simulation = createCombatSimulation({ ...options, onEvent(event) {
    // An unavailable presentation backend must not interrupt combat rules or another observer.
    try { renderer.acceptEvent(event); } catch { /* Canvas effects are optional. */ }
    if (event.type === 'sound' && typeof onSound === 'function') {
      try { onSound(event.sound); } catch { /* Audio may be unavailable. */ }
    }
    if (typeof options.onEvent === 'function') {
      try { options.onEvent(event); } catch { /* External observers are optional. */ }
    }
  } });
  const MAX_STEPS_PER_FRAME = 32;
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  let alive = true, autoPaused = false, raf = 0;
  let previous = performance.now(), lastUpdateWall = -Infinity, accumulator = 0;
  const keys = new Set();
  let target = null, gesture = null, lastPlayer = null;
  const surfaces = flightPad ? [canvas, flightPad] : [canvas];
  const escortCount = options.arena ? 0 : options.escorts?.length || 0;
  const escortKeys = escortCount ? `按 ${escortCount > 1 ? '1 / 2' : '1'} 释放对应僚舰能力，` : '';
  canvas.setAttribute('tabindex', '0');
  canvas.setAttribute('aria-label', `纵版射击战场。WASD 或方向键移动，也可在战场中拖动。空格释放舰型能力，${escortKeys}Q / E / R / T 发射绑定武器，P 或 Escape 暂停。`);

  function resize() {
    const bounds = canvas.getBoundingClientRect();
    if (gesture && (bounds.width !== gesture.width || bounds.height !== gesture.height)) clearPointerInput();
    renderer.resize(bounds.width, bounds.height, window.devicePixelRatio || 1);
  }
  function notify() { onUpdate(simulation.snapshot()); }
  function syncControls() {
    const moveX = Number(keys.has('d') || keys.has('arrowright')) - Number(keys.has('a') || keys.has('arrowleft'));
    const moveY = Number(keys.has('s') || keys.has('arrowdown')) - Number(keys.has('w') || keys.has('arrowup'));
    if (moveX || moveY) target = null;
    simulation.setControls({
      moveX, moveY,
      target,
    });
  }
  function clearPointerInput() {
    const held = gesture;
    gesture = null;
    target = null;
    // Reset ownership before releasing capture; browsers may dispatch its loss synchronously.
    if (held) {
      const { surface, id } = held;
      if (surface === flightPad) flightPad.classList.toggle('tracking', false);
      try { if (surface.hasPointerCapture?.(id)) surface.releasePointerCapture?.(id); } catch { /* Capture may already be released. */ }
    }
    syncControls();
  }
  function setAutopilot(enabled) {
    const status = simulation.status();
    if (!status.alive || status.done) return status.autopilot;
    keys.clear(); clearPointerInput();
    return simulation.setAutopilot(enabled);
  }
  function manualTakeover() {
    const status = simulation.status();
    if (status.autopilot || status.speedMultiplier !== 1) setAutopilot(false);
  }
  function setPaused(value) {
    const status = simulation.status();
    if (!status.alive || status.done || (!value && inputBlocked())) return;
    previous = performance.now();
    keys.clear(); clearPointerInput();
    if (value) simulation.pause(); else simulation.resume();
  }
  function loop(now) {
    if (!alive) return;
    const realDt = Math.min(.1, Math.max(0, (now - previous) / 1000));
    previous = now;
    let status = simulation.status();
    if (!status.paused && !status.done) {
      accumulator = Math.min(accumulator + realDt * DEFAULT_COMBAT_PACE * status.speedMultiplier, STEP * MAX_STEPS_PER_FRAME);
      let steps = 0;
      while (accumulator + 1e-9 >= STEP && steps < MAX_STEPS_PER_FRAME && status.alive && !status.done && !status.paused) {
        accumulator = Math.max(0, accumulator - STEP);
        simulation.step();
        steps++;
        status = simulation.status();
      }
    }
    if (alive && !status.done && now - lastUpdateWall >= 100) { lastUpdateWall = now; notify(); }
    const frame = simulation.frame();
    lastPlayer = frame.player;
    renderer.draw(frame);
    if (alive && !status.done) raf = requestAnimationFrame(loop);
  }
  function keyDown(event) {
    const status = simulation.status();
    if (!alive || status.done || inputBlocked() || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.isComposing || (event.target !== canvas && (event.target?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target?.tagName)
      || event.target?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]')))) return;
    const key = event.key.toLowerCase();
    // Equipment buttons keep native Enter/Space activation. Flight shortcuts
    // remain available after clicking them; Tab handles control navigation.
    if (event.target !== canvas && [' ', 'enter'].includes(key) && (['BUTTON', 'A'].includes(event.target?.tagName)
      || event.target?.closest?.('button, a, [role="button"], [role="slider"]'))) return;
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'w', 'a', 's', 'd', 'escape', 'p'].includes(key)) event.preventDefault();
    if (key === ' ') {
      if(!event.repeat)simulation.activateAbility();
      return;
    }
    if (!event.shiftKey && (key === '1' || key === '2') && Number(key) <= escortCount) {
      event.preventDefault();
      if (!event.repeat && !status.paused) simulation.activateEscortAbility(Number(key) - 1);
      return;
    }
    if ((key === 'p' || key === 'escape') && !event.repeat) { setPaused(!status.paused); return; }
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(key)) manualTakeover();
    keys.add(key);
    syncControls();
  }
  function keyUp(event) { keys.delete(event.key.toLowerCase()); syncControls(); }
  function pointerPoint(event, rect) {
    const scale = Math.min(rect.width / W, rect.height / H);
    const xOffset = (rect.width - W * scale) / 2, yOffset = (rect.height - H * scale) / 2;
    return { x: clamp((event.clientX - rect.left - xOffset) / scale, 32, W - 32), y: clamp((event.clientY - rect.top - yOffset) / scale, 55, H - 45) };
  }
  function slidePad(event) {
    const { pad, gain, x, y } = gesture;
    const dx = (event.clientX - x) * gain, dy = (event.clientY - y) * gain;
    gesture.x = event.clientX;
    gesture.y = event.clientY;
    flightPad.style.setProperty('--pad-x', clamp(event.clientX - pad.left, 0, pad.width) + 'px');
    flightPad.style.setProperty('--pad-y', clamp(event.clientY - pad.top, 0, pad.height) + 'px');
    if (!dx && !dy) return;
    // Reversals start at the current ship instead of fighting an old target
    // ahead of it. Clamping each increment also discards excess edge travel.
    const ship = lastPlayer || simulation.snapshot().player;
    const goal = target || ship;
    const move = (from, to, delta) => ((to - from) * delta < 0 ? from : to) + delta;
    target = {
      x: clamp(move(ship.x, goal.x, dx), 32, W - 32),
      y: clamp(move(ship.y, goal.y, dy), 55, H - 45),
    };
  }
  function pointerDown(event) {
    const status = simulation.status();
    const surface = event.currentTarget || canvas;
    const relative = surface === flightPad;
    // The other thumb may already be pressing a fire button. The first
    // steering contact owns both surfaces until its capture ends.
    if (!alive || status.done || inputBlocked() || gesture || (relative && status.paused)
      || (event.isPrimary === false && !(relative && event.pointerType === 'touch'))
      || (event.button !== undefined && event.button !== 0)) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    event.preventDefault();
    canvas.focus({ preventScroll: true });
    manualTakeover();
    if (status.paused) { setPaused(false); return; }
    gesture = { surface, id: event.pointerId, width: rect.width, height: rect.height };
    if (relative) {
      target = null;
      Object.assign(gesture, {
        pad: flightPad.getBoundingClientRect(), x: event.clientX, y: event.clientY,
        gain: PAD_GAIN / Math.min(rect.width / W, rect.height / H),
      });
      slidePad(event);
      flightPad.classList.toggle('tracking', true);
    } else target = pointerPoint(event, rect);
    syncControls();
    surface.setPointerCapture?.(event.pointerId);
  }
  function pointerMove(event) {
    if (!gesture || event.pointerId !== gesture.id || inputBlocked()) return;
    if (gesture.surface === flightPad) slidePad(event);
    else target = pointerPoint(event, canvas.getBoundingClientRect());
    syncControls();
  }
  function pointerUp(event) {
    if (gesture && event.pointerId === gesture.id) clearPointerInput();
  }
  function visibilityChange() {
    const { paused } = simulation.status();
    if (document.hidden && !paused) { autoPaused = true; setPaused(true); }
    else if (!document.hidden && autoPaused) { autoPaused = false; previous = performance.now(); }
  }
  function blur() { keys.clear(); clearPointerInput(); if (!simulation.status().paused) setPaused(true); }
  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);
  window.addEventListener('blur', blur);
  const pointerEvents = { pointerdown: pointerDown, pointermove: pointerMove, pointerup: pointerUp,
    pointercancel: pointerUp, lostpointercapture: pointerUp };
  for (const surface of surfaces) {
    surface.style.touchAction = 'none';
    for (const [name, handler] of Object.entries(pointerEvents)) surface.addEventListener(name, handler);
  }
  document.addEventListener('visibilitychange', visibilityChange);
  const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  observer?.observe(canvas);
  window.addEventListener('resize', resize);
  resize();
  notify();
  raf = requestAnimationFrame(loop);
  return {
    pause: () => setPaused(true), resume: () => setPaused(false),
    setAutopilot, setTestAutopilot: simulation.setTestAutopilot, setSpeed: simulation.setSpeed, setPowerPriority:simulation.setPowerPriority,
    updateLoadout: simulation.updateLoadout, manualFire: simulation.manualFire, activateAbility:simulation.activateAbility, snapshot: simulation.snapshot,
    activateEscortAbility:simulation.activateEscortAbility, setEscortAbilityMode:simulation.setEscortAbilityMode,
    setManualEscortPolicy:simulation.setManualEscortPolicy,
    setQuality(value) {
      if (!alive || simulation.status().done) return;
      renderer.setQuality(value); resize();
    },
    destroy() {
      if (!alive) return;
      alive = false;
      simulation.destroy();
      renderer.destroy();
      cancelAnimationFrame(raf);
      observer?.disconnect();
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      window.removeEventListener('blur', blur);
      window.removeEventListener('resize', resize);
      for (const surface of surfaces) {
        for (const [name, handler] of Object.entries(pointerEvents)) surface.removeEventListener(name, handler);
      }
      document.removeEventListener('visibilitychange', visibilityChange);
      keys.clear(); clearPointerInput();
    },
  };
}
