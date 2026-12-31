import { createGame } from '../src/voyage.js';
import { createOwnedItem } from '../src/item-instances.js';
import { autoArrangeCargo } from '../src/inventory.js';
import { rollAffixes } from '../src/affixes.js';
import { rng } from '../src/random.js';
import { buyShip, toggleEscort } from '../src/fleet.js';
import { createSaveLibrary } from '../src/platform/save-storage.js';
import { createFlightSettings } from '../src/flight-settings.js';
import { createMapPreferences } from '../src/map-view.js';
import { createGameApplication } from '../src/ui/application.js';

export function previewVoyage() {
  const state = createGame(42, { fullExploration:true, fogOfWar:false });
  state.credits = 32000;
  state.scrap = 286;
  for (const type of ['carrier', 'phase']) {
    state.fleet.parts[type] += 3;
    const purchase = buyShip(state, type);
    if (!purchase.ok) throw new Error(purchase.message);
    toggleEscort(state, purchase.shipId);
  }
  for (const type of ['railgun', 'drone_pair', 'shield_phase', 'scanner', 'swarm', 'emp',
    'reactor_fusion', 'platinum_ingot', 'ore_titanium', 'antimatter_catalyst',
    'refit_optics', 'refit_core', 'refit_conductor', 'refit_weave']) {
    state.items.push(createOwnedItem(state, type));
  }
  const random = rng('preview');
  const grades = { beam:'blue', cannon:'orange', shield:'green', reactor:'blue',
    missile:'green', swarm:'purple', railgun:'orange', shield_phase:'blue', drone_pair:'green' };
  for (const item of state.items) {
    const rarity = grades[item.type];
    if (rarity) item.affixes = rollAffixes(item.type, random, { rarity });
  }
  const packed = autoArrangeCargo(state);
  if (!packed.ok) throw new Error(packed.message);
  return state;
}

// The game can create and restore slots within the iframe's lifetime only.
export function previewLibrary() {
  const slots = new Map();
  return createSaveLibrary({
    get length() { return slots.size; },
    key: index => [...slots.keys()][index],
    getItem: key => slots.get(key) ?? null,
    setItem: (key, value) => slots.set(key, value),
    removeItem: key => slots.delete(key),
  });
}

async function loadStyles() {
  const response = await fetch('./index.html');
  const source = new DOMParser().parseFromString(await response.text(), 'text/html');
  const styles = document.importNode(source.getElementById('game-styles').content, true);
  const ready = [...styles.querySelectorAll('link')].map(link => new Promise((resolve, reject) => {
    link.onload = resolve;
    link.onerror = () => reject(new Error('无法加载 ' + link.href));
  }));
  document.head.append(styles);
  await Promise.all(ready);
}

async function mount() {
  window.addEventListener('message', ({ origin, source, data }) => {
    if (origin !== location.origin || source !== window.parent) return;
    if (['classic', 'enhanced'].includes(data?.skin)) document.documentElement.dataset.skin = data.skin;
  });
  await loadStyles();
  const state = previewVoyage();
  const library = previewLibrary();
  if (!library.write(state)) throw new Error('演示航程无效');
  const noop = () => {};
  const game = createGameApplication({
    window, document, state, library,
    mapPreferences:createMapPreferences(null),
    flightSettings:createFlightSettings({ storage:null }),
    files:{ readQuality:() => 'high', readTutorials:() => false, writeQuality:noop, destroy:noop },
    audio:{
      getSettings:() => ({ muted:true, music:0, effects:0 }),
      play:noop, unlock:noop, combatEvent:noop, setSettings:noop,
      setScene:noop, setPaused:noop, setHidden:noop, destroy:noop,
    },
  });
  game.mount();
  // Use the same navigation path as a player so closing the bay returns to port.
  document.querySelector('.landscape-hint .modal-close')?.click();
  document.querySelector('#title-root [data-action="continue-game"]').click();
  document.querySelector('#app .tool-launcher[data-page="hangar"]').click();
  document.getElementById('connecting').remove();
  window.addEventListener('pagehide', event => { if (!event.persisted) game.destroy(); });
}

if (typeof window !== 'undefined') mount().catch(error => {
  document.getElementById('connecting').textContent = '舰桥连接失败，请刷新后重试。';
  console.error(error);
});
