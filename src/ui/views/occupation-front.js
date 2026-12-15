/** The invasion can leave safe pockets and disconnected fronts. Sample the
 * influence of nearby systems in chart space, independent of camera zoom.
 * A strong inverse-distance weight keeps each star on its own side. */
const WIDTH = 1000, HEIGHT = 720, STEP = 10;
// Wide screens and zooming out expose space beyond the outermost systems.
// Sample these margins more sparsely as we get farther from the chart.
const margin = [10, 25, 45, 75, 120, 200, 350, 600, 1000, 2000, 4000, 8000];
const samples = size => [
  ...margin.map(offset => -offset).reverse(),
  ...Array.from({length: size / STEP + 1}, (_, i) => i * STEP),
  ...margin.map(offset => size + offset),
];
const xs = samples(WIDTH), ys = samples(HEIGHT);

function influence(systems, x, y) {
  let total = 0, balance = 0;
  for (const star of systems) {
    const d2 = (star.x - x) ** 2 + (star.y - y) ** 2 + 1;
    const weight = 1 / (d2 * d2 * d2);
    balance += star.sign * weight;
    total += weight;
  }
  return balance / total;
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

/** Marching squares. Adjacent cells share each crossing by reference. A ring
 * outside the viewport closes edge contours without drawing a frame. */
export function occupationPath(nodes, occupied) {
  if (!occupied.size) return '';
  if (occupied.size === nodes.length) return `M${xs[0]} ${ys[0]}H${xs.at(-1)}V${ys.at(-1)}H${xs[0]}Z`;
  const systems = nodes.map(n => ({
    x: n.x * WIDTH / 100, y: n.y * HEIGHT / 100, sign: occupied.has(n.id) ? 1 : -1,
  }));
  const crossings = [];
  let previous = [];
  for (const y of ys) {
    const row = [];
    for (const x of xs) {
      const outer = x === xs[0] || x === xs.at(-1) || y === ys[0] || y === ys.at(-1);
      const i = row.length, left = row[i - 1], above = previous[i];
      const p = {x, y, value: outer ? -1 : influence(systems, x, y)};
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

export function renderOccupationFront(nodes, occupied) {
  if (!occupied.size) return '';
  const d = occupationPath(nodes, occupied);
  return `<div class="occupation-field" aria-hidden="true"><svg class="occupation-front" viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none">
    <path d="${d}" fill-rule="evenodd" vector-effect="non-scaling-stroke"/>
  </svg></div>`;
}
