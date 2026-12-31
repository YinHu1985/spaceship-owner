import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const sourceRoot = fileURLToPath(new URL('../src/', import.meta.url));
function sourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? sourceFiles(path) : entry.name.endsWith('.js') ? [path] : [];
  });
}
const graph = new Map(sourceFiles(sourceRoot).map(path => {
  const source = readFileSync(path, 'utf8');
  const imports = [...source.matchAll(/\b(?:from\s*|import\s*(?:\(\s*)?)['"](\.[^'"]+)['"]/g)];
  return [path, [...new Set(imports.map(match => resolve(dirname(path), match[1])))]];
}));
const label = path => relative(sourceRoot, path).replaceAll('\\', '/');

// Explicit boundaries make a future renderer/storage import into game rules a
// failing check, including when it arrives indirectly through a helper module.
const coreModules = new Set([
  'fleet.js', 'fleet-rules.js', 'fleet-formation.js', 'combat-fleet.js', 'combat-tactics.js', 'fleet-save.js', 'ship-management.js',
  'hull-types.js', 'hull-abilities.js', 'combat-hulls.js', 'combat-projections.js', 'combat-attachments.js', 'enemy-loadouts.js', 'combat-volley.js', 'combat-power.js', 'combat-point-defense.js',
  'arena.js', 'arena-roster.js', 'arena-combat.js',
  'contracts.js', 'routes.js', 'world-clock.js', 'world-links.js', 'system-names.js', 'chart-layout.js', 'difficulty.js',
  'factions.js', 'troops.js', 'contacts.js', 'instances.js', 'intel.js', 'chart-rules.js', 'inn.js', 'combat-wildlife.js',
  'instance-layouts.js', 'fixed-targets.js', 'reputation.js',
  'domain.js', 'catalog.js', 'weapon-models.js', 'system-models.js', 'equipment-migration.js', 'affixes.js', 'neighbor-affixes.js', 'combat-ballistics.js', 'combat-pulses.js', 'commodity-data.js', 'refit-data.js', 'weapon-profiles.js', 'weapon-modifiers.js',
  'equipment.js', 'item-instances.js', 'cargo.js', 'test-grants.js', 'ship-config.js', 'starter-layout.js',
  'ship-identity.js', 'ship-layout.js', 'ship-stats.js', 'weapon-bindings.js',
  'random.js', 'state-events.js', 'inventory.js', 'material-stacks.js', 'special-storage.js', 'equipment-swap.js', 'shipyard.js', 'refit.js',
  'npcs.js', 'commerce.js', 'campaign.js', 'world.js', 'celestial-data.js', 'location-profiles.js', 'campaign-pressure.js', 'campaign-operations.js', 'loot-rules.js',
  'events.js', 'event-catalog.js', 'visit-events.js', 'location-access.js',
  'voyage.js', 'investigation.js', 'save-state.js', 'combat-simulation.js', 'combat-damage.js', 'encounter-plan.js', 'encounter-state.js',
  'autopilot.js', 'enemy-types.js', 'battle-environment-data.js', 'combat-world.js', 'combat-guidance.js', 'missile-salvo.js', 'missile-trails.js', 'combat-ripple.js',
  'boss-parts.js', 'combat-bosses.js', 'combat-survival.js', 'combat-auxiliaries.js', 'combat-formations.js', 'combat-maneuvers.js', 'combat-telemetry.js', 'combat-drones.js', 'combat-drone-guidance.js',
]);

test('game rules depend only on platform-independent domain modules', () => {
  const visited = new Set();
  function visit(path, chain = []) {
    assert.ok(coreModules.has(label(path)), `Platform dependency in core: ${[...chain, label(path)].join(' -> ')}`);
    assert.ok(graph.has(path), `Missing module: ${label(path)}`);
    if (visited.has(path)) return;
    visited.add(path);
    for (const dependency of graph.get(path)) visit(dependency, [...chain, label(path)]);
  }
  for (const root of ['domain.js', 'refit.js', 'combat-simulation.js']) visit(join(sourceRoot, root));
});

const viewHelpers = new Set([
  'wildlife-art.js', 'port-art.js', 'port-interior-art.js', 'npc-portrait.js', 'officers.js', 'ui/locations.js',
  'art.js', 'audio-ui.js', 'battle-bay.js', 'cargo-ui.js', 'celestial-art.js',
  'docking-ui.js', 'enemy-art.js', 'enemy-guide.js', 'galaxy-layout.js',
  'item-presentation.js', 'loadout-preview.js', 'main-menu.js', 'navigation.js',
  'player-art.js', 'refit-ui.js', 'sector-map.js',
  'slot-grid.js', 'synergy-view.js', 'ui-headings.js', 'ui-help.js', 'weapon-controls.js',
  'ui/view-helpers.js', 'ui/map-display.js', 'ui/ship-context.js', 'ui/chart-mode.js', 'ui/tool-windows.js',
]);
const isView = name => name.startsWith('ui/views/') || ['ui/view-helpers.js', 'ui/map-display.js'].includes(name);

test('HTML views never depend on controllers, application state owners or browser adapters', () => {
  const visited = new Set();
  function visit(path, chain = []) {
    const name = label(path);
    assert.ok(isView(name) || coreModules.has(name) || viewHelpers.has(name),
      `Non-view dependency in rendering: ${[...chain, name].join(' -> ')}`);
    assert.ok(graph.has(path), `Missing module: ${name}`);
    if (visited.has(path)) return;
    visited.add(path);
    for (const dependency of graph.get(path)) visit(dependency, [...chain, name]);
  }
  for (const path of graph.keys()) if (isView(label(path))) visit(path);
});

test('importing reusable UI modules does not access browser globals, install listeners or start timers', () => {
  // A fresh process catches import-time side effects even if another test has
  // already loaded these modules. main.js is deliberately the one startup file.
  const modules = [...graph.keys()].filter(path => label(path).startsWith('ui/')).map(path => pathToFileURL(path).href);
  const script = `
    const forbidden = ['window', 'document', 'localStorage', 'requestAnimationFrame',
      'cancelAnimationFrame', 'ResizeObserver', 'AudioContext', 'webkitAudioContext',
      'matchMedia', 'addEventListener', 'removeEventListener'];
    for (const name of forbidden) Object.defineProperty(globalThis, name, {
      configurable: true, get() { throw new Error('Import accessed browser global: ' + name); },
    });
    for (const name of ['setTimeout', 'setInterval', 'setImmediate']) {
      globalThis[name] = () => { throw new Error('Import started timer: ' + name); };
    }
    for (const path of ${JSON.stringify(modules)}) await import(path);
  `;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    encoding: 'utf8', timeout: 10000,
  });
  assert.equal(result.error, undefined, result.error?.message);
  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test('source module graph has no missing imports or circular dependencies', () => {
  const completed = new Set();
  const active = new Set();
  function visit(path, chain = []) {
    assert.ok(graph.has(path), `Missing import: ${[...chain, label(path)].join(' -> ')}`);
    assert.ok(!active.has(path), `Circular dependency: ${[...chain, label(path)].join(' -> ')}`);
    if (completed.has(path)) return;
    active.add(path);
    for (const dependency of graph.get(path)) visit(dependency, [...chain, label(path)]);
    active.delete(path);
    completed.add(path);
  }
  for (const path of graph.keys()) visit(path);
});
