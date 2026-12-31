const TAU = 2 * Math.PI;
const clamp = n => Math.max(0, Math.min(1, n));
const smooth = n => n * n * (3 - 2 * n);

function randomStream(seed) {
  let n = seed >>> 0;
  return () => {
    n = (Math.imul(1664525, n) + 1013904223) >>> 0;
    return n / 4294967296;
  };
}

// A warped noise field breaks up both the silhouette and the hot ridges
// inside the cloud. Bake the cooling sequence once, outside the draw loop.
function bakeCloud(document) {
  const side = 288, steps = 8;
  const random = randomStream(614);
  const grid = Float32Array.from({ length: 65536 }, () => random() * 2 - 1);
  function noise(x, y) {
    const i = Math.floor(x), j = Math.floor(y);
    const u = smooth(x - i), v = smooth(y - j);
    const l = i & 255, r = (i + 1) & 255;
    const a = (j & 255) * 256, b = ((j + 1) & 255) * 256;
    return (grid[a + l] * (1 - u) + grid[a + r] * u) * (1 - v)
         + (grid[b + l] * (1 - u) + grid[b + r] * u) * v;
  }
  function turbulence(x, y) {
    let value = 0, weight = .65;
    for (let i = 0; i < 5; i++) {
      value += noise(x, y) * weight;
      const next = 1.66 * x + 1.25 * y;
      y = 1.66 * y - 1.25 * x;
      x = next;
      weight *= .58;
    }
    return value;
  }
  const canvas = document.createElement('canvas');
  canvas.width = side * (steps + 2);
  canvas.height = side;
  const c = canvas.getContext('2d');
  const atlas = c.createImageData(canvas.width, side), pixels = atlas.data;
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const x = (2 * i + 1) / side - 1, y = (2 * j + 1) / side - 1;
    const r = Math.sqrt(x * x + y * y);
    if (r >= .98) continue;
    const u = x + turbulence(x * 3 + 17, y * 3) * .19;
    const v = y + turbulence(x * 3, y * 3 - 31) * .19;
    const billow = turbulence(u * 5, v * 5);
    const detail = turbulence(17 * u - 53, 17 * v);
    const edge = r - billow * .22 - detail * .1;
    const density = smooth(clamp((.79 - edge) * 5)) * clamp((.98 - r) * 10);
    if (!density) continue;
    const vein = 1 - Math.abs(billow * 2 + detail * .7);
    const heat = 1.23 - r * .97 + .29 * billow + .35 * detail + .21 * vein;
    const scatter = clamp(.5 + .5 * billow + .25 * detail + .28 * vein - v * .3);
    let offset = (j * canvas.width + i) * 4;
    // Smoke absorbs the starlight. The remaining tiles emit light additively.
    pixels[offset] = 17 + 80 * scatter;
    pixels[offset + 1] = 14 + 51 * scatter;
    pixels[offset + 2] = 24 + 36 * scatter;
    pixels[offset + 3] = 255 * density * clamp(.46 + scatter * .58);
    for (let k = 0; k <= steps; k++) {
      offset += side * 4;
      const h = heat - k / steps * (1.62 + .16 * billow);
      pixels[offset] = 255 * clamp(h * 3.7);
      pixels[offset + 1] = 255 * clamp((h - .1) * 1.22);
      pixels[offset + 2] = 255 * clamp((h - .5) * 1.74);
      pixels[offset + 3] = 255 * density * clamp(h * 2.6);
    }
  }
  c.putImageData(atlas, 0, 0);
  return { canvas, side, steps };
}

function bakeGlow(document) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 192;
  const c = canvas.getContext('2d');
  const g = c.createRadialGradient(96, 96, 0, 96, 96, 96);
  g.addColorStop(0, '#fffddb');
  g.addColorStop(.09, '#ffdc80e0');
  g.addColorStop(.27, '#ff8e32a0');
  g.addColorStop(.55, '#ff551d42');
  g.addColorStop(1, '#ff351000');
  c.fillStyle = g;
  c.fillRect(0, 0, 192, 192);
  return canvas;
}

function shock(ctx, age, phase, unit) {
  const progress = age / .69;
  if (progress >= 1) return;
  const front = .15 + 1.75 * (1 - (1 - progress) ** 3);
  ctx.beginPath();
  for (let i = 0; i < 144; i++) {
    const a = TAU * i / 144, d = front * (1 + .029 * Math.sin(5 * a + phase)
      + .018 * Math.cos(13 * a - phase) + .009 * Math.sin(29 * a + phase));
    ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d * .86);
  }
  ctx.closePath();
  const fade = (1 - progress) ** 2;
  ctx.strokeStyle = '#ff761e';
  ctx.globalAlpha = .17 * fade;
  ctx.lineWidth = .13;
  ctx.stroke();
  ctx.strokeStyle = '#ffe6a1';
  ctx.globalAlpha = .65 * fade;
  ctx.lineWidth = unit * 1.5 + .012 * fade;
  ctx.stroke();
}

function shrapnel(ctx, age, radius, random, glow) {
  const count = 50 + Math.floor(radius * .27);
  const width = .009 + .65 / radius;
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const a = random() * TAU, z = random() * 1.94 - .97;
    const velocity = (.9 + random() * 2.05) * Math.sqrt(1 - z * z);
    const drag = 2.1 + random() * 3, curl = (random() - .5) * .48;
    const life = .34 + random() * 1.11, weight = .45 + random();
    const delay = random() * .115, t = age - delay;
    if (t <= 0 || t >= life) continue;
    // Each streak spans two positions on a drag-limited 3D trajectory.
    const p = 1 - Math.exp(-drag * t);
    const q = 1 - Math.exp(-drag * Math.max(0, t - (i % 5 ? .049 : .13)));
    const scale = 1 / (1 - .35 * z * p);
    const d = velocity * p * scale, tail = velocity * q / (1 - .35 * z * q);
    const c = Math.cos(a), s = Math.sin(a);
    const x = d * (c - s * curl * p), y = d * (s + c * curl * p);
    const tx = tail * (c - s * curl * q), ty = tail * (s + c * curl * q);
    const w = width * weight * scale, fade = 1 - (t / life) ** 2;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo((x + tx) / 2 + s * curl * (d - tail) * (p - q) / 4,
      (y + ty) / 2 - c * curl * (d - tail) * (p - q) / 4, x, y);
    ctx.globalAlpha = .3 * fade;
    ctx.strokeStyle = '#ff521a';
    ctx.lineWidth = w * 3.2;
    ctx.stroke();
    ctx.globalAlpha = fade;
    ctx.strokeStyle = i % 3 ? '#ffb442' : '#ff6a26';
    ctx.lineWidth = w;
    ctx.stroke();
    if (i % 4 === 0) ctx.drawImage(glow, x - w * 6, y - w * 6, w * 12, w * 12);
    ctx.fillStyle = '#fff8ba';
    ctx.fillRect(x - w * .62, y - w * .62, w * 1.24, w * 1.24);
  }
}

// Only the two immutable textures survive between encounters, never sparks
// or simulation state. A new renderer need not bake a 3 MiB atlas each time.
const textures=new WeakMap();
export function createDetonation(document) {
  if(!textures.has(document))textures.set(document,{...bakeCloud(document),glow:bakeGlow(document)});
  const { canvas, side, steps, glow }=textures.get(document);
  return function drawDetonation(ctx, x, y, age, radius, seed) {
    if (age < 0 || age >= 1.45 || !(radius > 0)) return;
    const random = randomStream(Math.imul(seed, 0x9e3779b1));
    const phase = random() * TAU;
    const spread = .16 + .82 * (1 - Math.exp(-6.8 * age));
    const fade = 1 - smooth(clamp((age - .52) / .93));
    const flash = Math.exp(-age * 6.3);
    const tile = (i, r) => ctx.drawImage(canvas, i * side, 0, side, side, -r, -r, 2 * r, 2 * r);
    function flame(r, cooling, intensity) {
      const f = clamp(cooling) * steps, k = Math.floor(f);
      ctx.globalAlpha = intensity * (1 - (f - k));
      tile(k + 1, r);
      if (f > k) {
        ctx.globalAlpha = intensity * (f - k);
        tile(k + 2, r);
      }
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(radius, radius);
    ctx.save();
    ctx.rotate(phase + .26 * age);
    ctx.globalAlpha = fade * .87;
    tile(0, spread * (1.12 + .34 * age));
    ctx.restore();
    ctx.globalCompositeOperation = 'lighter';
    shock(ctx, age, phase, 1 / radius);
    ctx.globalAlpha = fade * (.29 + .68 * flash);
    ctx.drawImage(glow, -1.65, -1.65, 3.3, 3.3);
    const cooling = (age / 1.12) ** .78;
    ctx.save();
    ctx.rotate(phase + .26 * age);
    flame(spread * 1.12, cooling, fade);
    ctx.restore();
    for (let i = 0; i < 10; i++) {
      const a = phase + (i + random() * .75) * TAU / 10;
      const d = spread * (.44 + random() * .36);
      const size = spread * (.22 + random() * .29);
      ctx.save();
      ctx.translate(d * Math.cos(a), d * Math.sin(a));
      ctx.rotate(a + age * (random() - .5) * 1.8);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = .7 * fade;
      tile(0, size * (1 + .45 * age));
      ctx.globalCompositeOperation = 'lighter';
      flame(size, cooling * (.88 + random() * .32) + .16, .94 * fade);
      ctx.restore();
    }
    shrapnel(ctx, age, radius, random, glow);
    ctx.globalAlpha = flash;
    ctx.drawImage(glow, -1, -1, 2, 2);
    ctx.drawImage(glow, -2.7, -.122, 5.4, .244);
    ctx.drawImage(glow, -2.2, -.025, 4.4, .05);
    ctx.restore();
  };
}
