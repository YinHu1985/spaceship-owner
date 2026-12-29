import { footprint, plateArt } from './industrial-metal.js';

// The same airframe sits in the launch cradle and on its autonomy board.
function dockedDrone(x, y, size) {
  return `<ellipse cx="${x+2}" cy="${y+4}" rx="${size*.44}" ry="${size*.36}" fill="#060a11" opacity=".67"/><image href="./src/assets/fleet/drone.png" x="${x-size/2}" y="${y-size/2}" width="${size}" height="${size}"/>`;
}

function parked(definition) {
  const count=definition?.weapon?.droneCount||1;
  const cells=definition?.shape||[[0,0]];
  return Array.from({length:count},(_,i)=>{
    const [x,y]=cells[i?cells.findLastIndex(([,y])=>y===0):0];
    return dockedDrone(30+x*60,31+y*60,52);
  }).join('');
}
const controller = dockedDrone(30, 64, 40);
const fallback = '<path d="M5 16 16 5H44L55 16V44L44 55H16L5 44Z" fill="#193043"/><path d="M18 19H42M18 30H42M18 41H31" stroke="currentColor" stroke-width="5"/>';

export function equipmentArt(family, definition) {
  const model = family === 'laser' ? 'beam' : family === 'kinetic' ? 'cannon' : family;
  const {cols, rows} = definition?.shape ? footprint(definition.shape)
    : {cols: 1, rows: model === 'beam' || model === 'cannon' ? 3 : 1};
  const variant=definition?.model||model;
  const image = plateArt(variant, cols, rows);
  const drone = model === 'drone' ? parked(definition) : model === 'drone_autonomy' ? controller : '';
  return `<svg class="module-art" data-equipment="${image ? family : 'unknown'}" data-cells="${definition?.shape?.length ?? cols*rows}" viewBox="0 0 ${60*cols} ${60*rows}" fill="none" color="${definition?.color || '#52f3d3'}" aria-hidden="true">${image || fallback}${drone}</svg>`;
}
