import { FACTIONS } from '../../factions.js';

/** The invasion can leave safe pockets and disconnected fronts. Sample the
 * influence of nearby systems in chart space, independent of camera zoom.
 * A strong inverse-distance weight keeps each star on its own side. */
const WIDTH = 1000, HEIGHT = 720, STEP = 10, RIM = 50;
const margin = RIM + STEP;
const samples = size => Array.from({length:(size + 2 * margin) / STEP + 1}, (_, i) => i * STEP - margin);
const xs = samples(WIDTH), ys = samples(HEIGHT);

// Approximate a rounded, padded convex hull by projecting the complete chart
// onto evenly spaced axes. The rim stays put as control or visibility changes.
const directions = Array.from({length:32}, (_, i) => {
  const angle = (Math.PI * 2 * i) / 32;
  return {dx:Math.cos(angle), dy:Math.sin(angle)};
});
function chartRim(systems) {
  const bounds = directions.map(({dx, dy}) => ({
    dx, dy, limit: RIM + Math.max(...systems.map(s => s.x * dx + s.y * dy)),
  }));
  return (x, y) => {
    let distance = STEP;
    for (const {dx, dy, limit} of bounds) {
      distance = Math.min(distance, limit - x * dx - y * dy);
      if (distance <= -STEP) return -1;
    }
    return distance / STEP;
  };
}

// A convex rim alone fills the core of a ring and the gaps between arms.
// Use the same inverse-distance weights to fade the terrain in empty space.
// Spacing is measured on the complete chart so scanning a new star, or
// switching owners, never changes the shape of the terrain.
function densityFloor(systems, shape) {
  if (shape !== 'ring' && !shape?.startsWith('spiral')) return 0;
  const spacing = systems.map(star => {
    let first = Infinity, second = Infinity;
    for (const other of systems) {
      if (star === other) continue;
      const d2 = (star.x - other.x) ** 2 + (star.y - other.y) ** 2;
      if (d2 < first) { second = first; first = d2; }
      else if (d2 < second) second = d2;
    }
    return Math.sqrt(second);
  }).sort((a,b) => a-b);
  // A narrow arm needs less padding than the broad belt of a ring.
  const padding = spacing[Math.floor(spacing.length / 2)] * (shape === 'ring' ? .9 : .75);
  const radius = Math.max(RIM * .65, Math.min(RIM * 1.6, padding));
  return 1 / radius ** 6;
}

function influence(systems, x, y, floor) {
  let total = 0, balance = 0;
  for (const star of systems) {
    const d2 = (star.x - x) ** 2 + (star.y - y) ** 2 + 1;
    const weight = 1 / (d2 * d2 * d2);
    balance += star.sign * weight;
    total += weight;
  }
  return floor ? Math.min(balance / total, total / floor - 1) : balance / total;
}

function crossing(a, b) {
  if ((a.value > 0) === (b.value > 0)) return null;
  const t = a.value / (a.value - b.value);
  return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
}

const point = (x, y) => x.toFixed(1) + ' ' + y.toFixed(1);
const midpoint = (a, b) => point((a.x + b.x) / 2, (a.y + b.y) / 2);

function traceLoop(start) {
  let p = start, d = 'M' + midpoint(p, p.next);
  do {
    p = p.next;
    p.traced = true;
    d += 'Q' + point(p.x, p.y) + ' ' + midpoint(p, p.next);
  } while (p !== start);
  return d + 'Z';
}

/** Marching squares. Adjacent cells share each crossing by reference.
 * Intersecting the influence field with the rim closes even a full front. */
export function occupationPath(nodes, occupied, shape) {
  if (!occupied.size || !nodes.length) return '';
  const systems = nodes.map(n => ({
    x: n.x * WIDTH / 100, y: n.y * HEIGHT / 100, sign: occupied.has(n.id) ? 1 : -1,
  }));
  const rim = chartRim(systems), floor = densityFloor(systems, shape);
  const full = !floor && systems.every(s => s.sign > 0);
  const crossings = [];
  let previous = [];
  for (const y of ys) {
    const row = [];
    for (const x of xs) {
      const edge = rim(x, y);
      const i = row.length, left = row[i - 1], above = previous[i];
      const p = {x, y, value: full || edge <= -1 ? edge : Math.min(edge, influence(systems, x, y, floor))};
      row.push(p);
      if (left) p.horizontal = crossing(left, p);
      if (above) p.vertical = crossing(above, p);
      if (!left || !above) continue;
      const edges = [above.horizontal, p.vertical, p.horizontal, left.vertical];
      const corners = [previous[i - 1], above, p, left];
      for (let j = 0; j < 4; j++) {
        if (!edges[j] || corners[j].value > 0) continue;
        // Trace clockwise around each positive run. Diagonal islands stay separate.
        let k = (j + 1) % 4;
        while (!edges[k]) k = (k + 1) % 4;
        edges[j].next = edges[k];
        crossings.push(edges[j]);
      }
    }
    previous = row;
  }
  return crossings.map(p => p.traced ? '' : traceLoop(p)).join('');
}

function renderField(nodes, systems, className, shape) {
  if (!systems.size) return '';
  const d = occupationPath(nodes, systems, shape);
  return `<div class="occupation-field" aria-hidden="true"><svg class="${className}" viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none">
    <path d="${d}" fill-rule="evenodd" vector-effect="non-scaling-stroke"/>
  </svg></div>`;
}

export const renderOccupationFront = (nodes,occupied,shape) => renderField(nodes,occupied,'occupation-front',shape);
export const renderScanRange = (nodes,scanned,shape) => renderField(nodes,scanned,'scan-range',shape);

/** Current control, independent of future interception or temporary passes.
 * Active blockades keep their own high-contrast front above this overlay. */
export function renderTerritories(nodes, locations, shape) {
  const regions = new Map();
  for (const node of nodes) {
    if (!locations.has(node.id)) continue;
    const {occupation,territory} = locations.get(node.id);
    const id = territory.controllerId;
    if (occupation.occupied || !FACTIONS[id]) continue;
    if (!regions.has(id)) regions.set(id,new Set());
    regions.get(id).add(node.id);
  }
  if (!regions.size) return '';
  const paths = [...regions].map(([id,systems]) =>
    `<path data-territory="${id}" d="${occupationPath(nodes,systems,shape)}" fill-rule="evenodd" vector-effect="non-scaling-stroke" fill="${FACTIONS[id].color}" stroke="${FACTIONS[id].color}"/>`);
  return `<div class="occupation-field" aria-hidden="true"><svg class="territory-front" viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none">${paths.join('')}</svg></div>`;
}
