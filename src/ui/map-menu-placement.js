const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
const overlap = (a, size, b, length) => Math.max(0, Math.min(a + size, b + length) - Math.max(a, b));

/** The arrow extends beyond the card. Reserve its tip and the fixed name
 * on the side facing the menu without moving the star's own annotations. */
export function menuGaps({x,y},label,gap) {
  if (!label) return {left:gap,right:gap,top:gap,bottom:gap};
  return {
    left:Math.max(gap,x-label.x+10), right:Math.max(gap,label.x+label.width-x+10),
    top:Math.max(gap,y-label.y+10), bottom:Math.max(gap,label.y+label.height-y+10),
  };
}

/** All coordinates are viewport-local CSS pixels. The arrow faces the anchor. */
export function placeMapMenu({ width, height, anchor, menu, obstacles = [], gap = 32, padding = 10, label = null }) {
  const { x, y } = anchor;
  if (!(x >= 0 && x <= width && y >= 0 && y <= height)) return null;

  const right = width - menu.width - padding, bottom = height - menu.height - padding;
  const gaps = menuGaps(anchor,label,gap);
  const sides = [
    ['right', right - x], ['left', x - menu.width - padding],
    ['bottom', bottom - y], ['top', y - menu.height - padding],
  ];
  // Keep the star clear even when the viewport cannot fit the preferred gap.
  const clearance = Math.min(gap, 12, Math.max(...sides.map(([, room]) => room)));
  let best = null, bestCost = Infinity;
  for (const [side, room] of sides) {
    if (room < clearance) continue;
    const horizontal = side === 'right' || side === 'left';
    const distance = Math.min(gaps[side], room);
    const fixed = clamp({
      right: x + distance, left: x - menu.width - distance,
      bottom: y + distance, top: y - menu.height - distance,
    }[side], padding, horizontal ? right : bottom);
    const point = horizontal ? y : x, length = horizontal ? menu.height : menu.width;
    const inset = Math.min(12, length / 2);
    const fit = value => clamp(value, padding, horizontal ? bottom : right);
    const min = fit(point - length + inset), max = fit(point - inset);
    const center = fit(point - length / 2);

    // Slide along this edge only as far as the arrow can still point at the star.
    const stops = obstacles.flatMap(box => horizontal
      ? [box.y - length, box.y + box.height] : [box.x - length, box.x + box.width]);
    const positions = stops.map(stop => clamp(stop, min, max));
    positions.sort((a,b) => Math.abs(a - center) - Math.abs(b - center) || a - b);
    for (const start of new Set([center, ...positions])) {
      const left = horizontal ? fixed : start, top = horizontal ? start : fixed;
      let cost = (gaps[side] - distance) * length;
      if (label && overlap(left,menu.width,label.x,label.width) && overlap(top,menu.height,label.y,label.height))
        cost += width * height;
      for (const box of obstacles) {
        cost += overlap(left, menu.width, box.x, box.width) * overlap(top, menu.height, box.y, box.height);
      }
      if (cost >= bestCost) continue;
      best = { x:left, y:top, side, offset:clamp(point - start, inset, length - inset) };
      if (cost === 0) return best;
      bestCost = cost;
    }
  }
  return best;
}
