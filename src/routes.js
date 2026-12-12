/** Breadth-first traversal shared by the route preview and station dispatchers. */
function chartPaths(map, fromId, targetId) {
  const previous = new Map(), distances = new Map();
  if (!Array.isArray(map?.nodes) || !Array.isArray(map?.edges)) return { previous, distances };
  const neighbors = new Map(map.nodes.map(node => [node.id, new Set()]));
  if (!neighbors.has(fromId)) return { previous, distances };
  for (const edge of map.edges) {
    if (!Array.isArray(edge) || edge.length !== 2) continue;
    const [a, b] = edge;
    if (a === b || !neighbors.has(a) || !neighbors.has(b)) continue;
    neighbors.get(a).add(b);
    neighbors.get(b).add(a);
  }
  previous.set(fromId, null);
  distances.set(fromId, 0);
  const queue = [fromId];
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const id = queue[cursor];
    if (id === targetId) break;
    for (const next of [...neighbors.get(id)].sort()) {
      if (previous.has(next)) continue;
      previous.set(next, id);
      distances.set(next, distances.get(id) + 1);
      queue.push(next);
    }
  }
  return { previous, distances };
}

export function chartDistances(map, fromId) {
  return chartPaths(map, fromId).distances;
}

export function findRoute(map, targetId, fromId = map?.currentId) {
  const { previous } = chartPaths(map, fromId, targetId);
  if (!previous.has(targetId)) return null;
  const path = [];
  for (let id = targetId; id !== null; id = previous.get(id)) path.push(id);
  return path.reverse();
}
