/** Control centres and the corresponding points on the painted station.
 * Coordinates share a 1000 × 480 view box. Narrow phones use a second
 * arrangement with departure in the middle and the arena below. */
export const portSites = [
  { key:'shop',   x:165, y:102, narrow:[275,44],  anchor:[314,176] },
  { key:'depart', x:500, y:102, narrow:[500,240], anchor:[500,166] },
  { key:'market', x:835, y:102, narrow:[725,44],  anchor:[680,158] },
  { key:'yard',   x:218, y:404, narrow:[275,436], anchor:[249,244] },
  { key:'board',  x:850, y:404, narrow:[725,436], anchor:[730,238] },
  { key:'arena',  x:534, y:404, narrow:[500,592], anchor:[534,314] },
];

function leader({x,y,narrow:[nx,ny],anchor:[ax,ay]}) {
  const diagonal=Math.min(Math.abs(y-ay),Math.abs(x-ax));
  const bx=ax+Math.sign(x-ax)*diagonal, by=ay+Math.sign(y-ay)*diagonal;
  return `<g class="facility-leader">
    <path class="leader-wide" d="M${ax} ${ay} L${bx} ${by} L${x} ${y}"/>
    <path class="leader-narrow" d="M${ax} ${ay} L${nx} ${ny}"/>
    <path transform="translate(${ax} ${ay})" fill="#131a26" d="M0 -8 8 0 0 8 -8 0Z"/>
    <circle cx="${ax}" cy="${ay}" r="3" fill="currentColor" stroke="none"/>
  </g>`;
}

export function portOverviewArt(facilities) {
  if (!facilities.length) return '';
  return `<svg class="port-chart-art" viewBox="0 0 1000 480" preserveAspectRatio="none" fill="none" stroke="currentColor" aria-hidden="true" focusable="false">
    ${facilities.map(leader).join('')}
  </svg>`;
}
