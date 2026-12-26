// Shared icon primitives. Layered facets work in small inline SVGs and don't
// require document-wide filter or gradient IDs when modules are duplicated.
export const ink = '#07101c', dark = '#203448', steel = '#536a81', alloy = '#91a9b7';
export const light = '#deded2', white = '#fffbec', edge = '#ffe2aa';
export const amber = '#ffb447', coral = '#ff684f', mint = '#52f3d3', cyan = '#64ddff';
export const path = (d, fill, stroke = '', width = 1) =>
  `<path d="${d}" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="${width}"` : ''}/>`;
export const line = (d, color, width) => path(d, 'none', color, width);
export const disk = (x, y, r, fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
export const group = (transform, body) => `<g transform="${transform}">${body}</g>`;

// One warm machined face, a shadowed lip and a cool bounce at the heel.
export function collar(x, y, radius) {
  return group(`translate(${x} ${y}) scale(${radius / 20})`,
    disk(0, 0, 20, ink) + disk(0, 0, 18.5, steel)
    + path('M-17 7A18.5 18.5 0 0 1 9 -16L1 0Z', light)
    + path('M18 -4A18.5 18.5 0 0 1 -3 18L1 0Z', dark)
    + line('M3 18A18 18 0 0 0 17 6', '#88b0c3', 1)
    + line('M-16 -8Q-12 -16 -3 -18', edge, 1.5)
    + disk(0, 0, 14.75, ink));
}

export function lamp(x, y, radius, color) {
  return group(`translate(${x} ${y}) scale(${radius / 12})`,
    disk(0, 0, 12, ink) + disk(0, 0, 10, color)
    + path('M-9 -4A10 10 0 0 1 10 0Q1 -3 -7 7Z', '#0d253886')
    + disk(.4, .4, 4.5, white)
    + line('M-7 -4L-4 -7M3 8L6 6', white, 1.8));
}
