import { COMBAT_WIDTH as W, COMBAT_HEIGHT as H } from './combat-world.js';
import { rng } from './random.js';

// Cache a small sheet per battlefield. No noise generation, timers or particle
// spawning in the scrolling loop. The sheet contains only decorative vapor.
const TW = 192, TH = 96, TILES = 3;
const sheets = new WeakMap();
const clamp01 = n => Math.min(1, Math.max(0, n));
const smooth = n => n * n * (3 - 2 * n);

function cloudNoise() {
  const random = rng('flight-vapor');
  const grid = Float32Array.from({length:128 * 128}, () => random() - .5);
  function sample(x, y) {
    const i = Math.floor(x), j = Math.floor(y);
    const u = smooth(x - i), v = smooth(y - j);
    const a = (j & 127) * 128, b = ((j + 1) & 127) * 128;
    const l = i & 127, r = (i + 1) & 127;
    return (grid[a+l] * (1-u) + grid[a+r] * u) * (1-v)
         + (grid[b+l] * (1-u) + grid[b+r] * u) * v;
  }
  return (x, y) => sample(x,y) + .53 * sample(2*x,2*y)
    + .28 * sample(4*x,4*y) + .15 * sample(8*x,8*y) + .08 * sample(16*x,16*y);
}

function vaporSheet(ctx, air, color) {
  const cached = sheets.get(ctx);
  if (cached?.color === color) return cached.image;
  const image = typeof OffscreenCanvas === 'function'
    ? new OffscreenCanvas(TW, TH * TILES)
    : ctx.canvas?.ownerDocument?.createElement('canvas');
  if (image) {
    image.width = TW;
    image.height = TH * TILES;
    const paint = image.getContext('2d');
    if (!paint) {
      sheets.set(ctx,{color,image:null});
      return null;
    }
    const pixels = paint.createImageData(TW, image.height);
    const noise = cloudNoise(), rgb = parseInt(color.slice(1),16);
    for (let y=0; y<image.height; y++) for (let x=0; x<TW; x++) {
      const u = x * 2 / TW - 1, v = (y % TH) * 2 / TH - 1;
      const rim = 1 - u*u - v*v;
      if (rim <= 0) continue;
      // Billows in air, stretched and folded filaments in orbit.
      const warp = noise(x/53, y/39);
      const detail = noise(x/19 + warp, y/(air ? 17 : 7) + warp*2.6);
      const density = smooth(clamp01(.36 + detail*.95 + warp*.63 - v*v*.47));
      const light = .84 + detail*.27 - v*.15;
      const i = (y*TW + x)*4;
      pixels.data[i] = (rgb >> 16) * light;
      pixels.data[i+1] = ((rgb >> 8) & 255) * light;
      pixels.data[i+2] = (rgb & 255) * light;
      pixels.data[i+3] = 255 * density * smooth(clamp01(rim*1.7));
    }
    paint.putImageData(pixels,0,0);
  }
  sheets.set(ctx,{color,image});
  return image;
}

// Index banks by distance travelled. The same bank retains its shape and
// lane when its row rolls over, even if a frame is skipped or replayed.
function drawBanks(ctx, env, t, sheet, air, near) {
  const spacing = near ? 352 : 305;
  const distance = t * (near ? 432 : 168) + (env.seed % spacing);
  const first = Math.floor(distance / spacing);
  const clouds = env.clouds;
  for (let row=-1; row<=Math.ceil(H/spacing)+1; row++) {
    const index = first - row + clouds.length * 2 + (near ? 3 : 0);
    const c = clouds[index % clouds.length];
    const y = distance % spacing + row * spacing + (c.y % 100) - 50;
    const width = (near ? 336 : 260) + c.rx;
    const height = (air ? 115 : 138) + c.ry;
    const angle = c.tilt + (air ? -.09 : -.34);
    const margin = (height + Math.abs(angle) * width) / 2;
    if (y < -margin || y > H + margin) continue;
    // Offset the densest banks to the sides, with thinner wisps in between.
    const center = index % 5 === 0;
    const inset = center ? W * .33 + c.x * .34 : c.x * .26;
    const x = index % 2 ? W - inset : inset;
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(angle);
    ctx.globalAlpha = (air ? .32 : .23) * (near ? 1 : .72) * (center ? .45 : 1);
    if (sheet) {
      ctx.drawImage(sheet, 0, (index % TILES)*TH, TW, TH, -width/2, -height/2, width, height);
    } else {
      // Canvas adapters without a secondary surface still get soft moving haze.
      ctx.scale(width/2,height/2);
      const fog = ctx.createRadialGradient(0,0,0,0,0,1);
      if (fog?.addColorStop) {
        const color = air ? '#c8e0ea' : env.palette.dust;
        fog.addColorStop(0,color+'99'); fog.addColorStop(1,color+'00');
        ctx.fillStyle=fog; ctx.fillRect(-1,-1,2,2);
      }
    }
    ctx.restore();
  }
}

// Near motes are thin, cool and concentrated at the edges. Their tails
// point up the screen, opposite the apparent motion of the scenery.
function drawMotes(ctx, stars, t, quality) {
  for (let i=0; i<stars.length; i++) {
    const star = stars[i];
    if (star.z < .69 || (!quality && star.z < .83)) continue;
    const x = W - star.x;
    const edge = Math.abs(x - W/2) > W*.3;
    const fast = edge && star.z > .82;
    const speed = fast ? 640 : 290 + star.z*95;
    const length = fast ? 22 + star.z*13 : 6 + star.z*7;
    const y = (star.y + t*speed) % (H+80) - 40;
    ctx.fillStyle = edge ? '#aed8ed40' : '#a6c8db25';
    ctx.fillRect(x,y-length,1.35,length);
    ctx.fillStyle = edge ? '#d3edff60' : '#cce5f244';
    ctx.fillRect(x,y-3,1.65,3);
  }
}

export function drawFlybyLayers(ctx, env, t, quality, stars) {
  const air = env.surface === 'land' || env.surface === 'ocean';
  const sheet = vaporSheet(ctx, air, air ? '#c8e0ea' : env.palette.dust);
  // Keep the fast layer continuous even on low quality.
  if (quality) drawBanks(ctx,env,t,sheet,air,false);
  drawBanks(ctx,env,t,sheet,air,true);
  if (!air) drawMotes(ctx,stars,t,quality);
}
