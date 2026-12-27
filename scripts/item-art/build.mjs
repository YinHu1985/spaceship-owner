// Optional art authoring step: node scripts/item-art/build.mjs (ImageMagick 7).
// The generated WebP ships with the game. Neither the normal build nor any
// browser view needs to load the modeling or lighting code.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CATALOG } from '../../src/catalog.js';
import { columns, rows, plates, tile, footprint } from '../../src/ui/views/industrial-metal.js';
import { Studio, glow } from './studio.mjs';
import { equipment } from './parts.mjs';
import { cargo } from './cargo.mjs';

// The runtime crops the same square texture to the unrotated footprint.
// Reject clipped rails or geometry spilling into a neighboring empty cell.
function checkEquipment(name, shape, w, h, pixels) {
  const unit=tile/Math.max(w,h);
  const cells=new Set(shape.map(([x,y])=>x+','+y));
  const covered=new Set();
  for(let j=0;j<tile;j++)for(let i=0;i<tile;i++){
    if(pixels[4*(j*tile+i)+3]<128)continue;
    const x=Math.floor((i+.5-tile/2)/unit+w/2);
    const y=Math.floor((j+.5-tile/2)/unit+h/2);
    const cell=x+','+y;
    if(!cells.has(cell)||i===0||j===0||i===tile-1||j===tile-1)
      throw new Error(name+' extends beyond its footprint at '+i+','+j);
    covered.add(cell);
  }
  if(covered.size!==cells.size)throw new Error(name+' has an empty occupied cell');
}

const spectrum = {beam: 0xff5264, beam_green: 0x449fff, beam_blue: 0xb969ff,
  beam_purple: 0x58e8ff, beam_orange: 0x66ffc4, beam_red: 0xffe37e};
const width = tile * columns, height = tile * rows;
const atlas = Buffer.alloc(width * height * 4);
for (const [index, name] of plates.entries()) {
  const family = spectrum[name] ? 'beam' : name;
  const def = Object.values(CATALOG).find(d => d.family === family);
  if (!def && name !== 'cradle') throw new Error('Unknown inventory model ' + name);
  const {cols: w, rows: h} = footprint(def?.shape ?? [[0, 0]]);
  // Long cargo has a square center model and separate transport jaws. Leave
  // the missing corner transparent on the two L-shaped cargo clusters.
  const emblem = def?.category === 'commodity' && w*h === def.shape.length;
  const studio = emblem ? new Studio() : new Studio(w, h);
  const isCargo = !def || ['commodity', 'material'].includes(def.category);
  if (isCargo) cargo(studio, family);
  else equipment(studio, family, spectrum[name] && glow(spectrum[name]));
  const pixels = studio.shade(!isCargo);
  if(!isCargo)checkEquipment(name,def.shape,w,h,pixels);
  const x = index % columns * tile, y = Math.floor(index / columns) * tile;
  for (let i = 0; i < tile; i++) {
    pixels.copy(atlas, ((y + i) * width + x) * 4, i * tile * 4, (i + 1) * tile * 4);
  }
}
const output = fileURLToPath(new URL('../../src/assets/industrial-parts.webp', import.meta.url));
const process = spawnSync('magick', ['-size', width+'x'+height, '-depth', '8', 'rgba:-',
  '-quality', '94', '-define', 'webp:method=6', output], {input: atlas});
if (process.error) throw process.error;
if (process.status !== 0) throw new Error(process.stderr.toString());
console.log('Rendered', plates.length, 'inventory miniatures to', output);
