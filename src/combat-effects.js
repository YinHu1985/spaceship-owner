import { CATALOG } from './catalog.js';
import { drawClusterMissile } from './ui/views/hull-effects.js';

/** Short, local impact cues. The renderer supplies simulation time and owns their lifetime. */
export function drawDefensePulse(ctx, impact, ship, quality, light) {
  const player = impact.type === 'player-hit';
  const radius = player ? 43 : ship.major ? 106 : ship.boss ? 77 : 30;
  const progress = 1 - impact.life / impact.duration;
  const shield = impact.shieldDamage > 0 || (impact.attackType === 'beam' && impact.blocked > 0);
  ctx.save();
  ctx.translate(ship.x, ship.y);
  // Face toward the opposing squadron and follow the ship while it moves.
  if (!player) ctx.rotate(Math.PI);
  ctx.globalAlpha = Math.min(1, (1 - progress) * 1.6);
  if (shield) {
    const width = radius + progress * 7;
    const height = width * (player ? 1.23 : 1);
    const sweep = .46 + progress * .98;
    if(light){
      ctx.save();
      if(player)ctx.translate(0,-5);
      light.shield(width,height,sweep);
      ctx.restore();
    }
    ctx.beginPath();
    ctx.ellipse(0, player ? -5 : 0, width, height, 0, -Math.PI/2 - sweep, -Math.PI/2 + sweep);
    if (quality) {
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#60edee38';
      ctx.stroke();
    }
    ctx.lineWidth = 3.5 - 2 * progress;
    ctx.strokeStyle = '#abfff6';
    ctx.stroke();
  }
  if (impact.blocked > 0 && impact.attackType !== 'beam') {
    const armor = impact.attackType === 'kinetic';
    ctx.translate(0, -(radius * .72 + 8 * progress));
    ctx.strokeStyle = armor ? '#ffce79' : '#e3baff';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    if (armor) {
      // Overlapping plates read distinctly from the smooth shield arc.
      for (let i = 0; i < 2; i++) {
        ctx.moveTo(-19, 7 + i * 7);
        ctx.lineTo(0, i * 7);
        ctx.lineTo(19, 7 + i * 7);
      }
    } else {
      for (const side of [-1, 1]) {
        ctx.moveTo(side * 16, -8);
        ctx.lineTo(side * 8, 0);
        ctx.lineTo(side * 16, 8);
      }
    }
    ctx.stroke();
  }
  ctx.restore();
}

/** A brief hot core and an expanding shock front. Draw below live projectiles. */
export function drawExplosion(ctx, effect, quality) {
  const age = 1 - effect.life / effect.duration;
  const size = effect.radius ?? (effect.boss ? 94 : 30);
  const radius = size * (.23 + .77 * Math.sqrt(age));
  ctx.save();
  ctx.translate(effect.x, effect.y);
  ctx.globalAlpha = (1 - age) ** 2;
  ctx.fillStyle = '#ff9c544a';
  ctx.strokeStyle = '#ffc98e';
  ctx.lineWidth = (effect.boss ? 6 : 3.5) * (1 - age);
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  if (quality && age < .55) {
    const flare = 1 - age / .55;
    ctx.globalAlpha = flare;
    ctx.fillStyle = '#ffe5b0';
    ctx.beginPath();
    ctx.ellipse(0, 0, size * flare, size * .2 * flare, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff9de';
    ctx.beginPath();
    ctx.arc(0, 0, size * .46 * flare, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// Never reclassify a buffed missile by damage. The fallback is only for
// snapshots with no class or known model, including older encounters.
function missileClass(b) {
  if (b.missileClass) return b.missileClass;
  if (b.modelId === 'warhead' || b.clusterCount) return 'heavy';
  return CATALOG[b.model]?.weapon?.missileClass ??
    (b.damage >= 130 ? 'torpedo' : b.damage >= 80 ? 'heavy' : b.damage >= 32 ? 'medium' : 'light');
}

// Trails use the same simulation samples for every class. Faster light darts
// retain fewer so they don't appear to have larger motors than a torpedo.
const wakes = {
  light:   {length:.5, width:.75},
  medium:  {length:.8, width:1.1},
  heavy:   {length:1, width:1.6},
  torpedo: {length:1, width:2.5},
};
const fullTrail = [[10,1.15,.07],[8,1.6,.09],[6,2,.11],[4,2.5,.15],[2,3.1,.22]];
const shortTrail = [[7,1.5,.15],[3,2.4,.26]];
const luminousTrail = [[10,9,.08],[9,5,.14],[8,2.8,.22],[6,1.65,.56],[3,1.45,.85]];

// Batch each layer by class and squadron so crossed trails never stack into a flash.
function drawTrailGroup(ctx, groups, color, opacity, quality, ink, glow) {
  for (const [tier, group] of groups) {
    const wake = wakes[tier];
    for (const [samples, width, alpha] of glow ? luminousTrail : quality ? fullTrail : shortTrail) {
      ctx.strokeStyle = glow && width>2 ? glow : color;
      const length = Math.ceil(samples * wake.length) * 2;
      ctx.beginPath();
      for (const missile of group) {
        const path = missile.trail;
        const start = Math.max(0, path.length - length);
        ctx.moveTo(path[start], path[start + 1]);
        for (let i = start + 2; i < path.length; i += 2) ctx.lineTo(path[i], path[i + 1]);
        ctx.lineTo(missile.x, missile.y);
      }
      ctx.lineWidth = width * ink * wake.width;
      ctx.globalAlpha = alpha * opacity;
      ctx.stroke();
    }
  }
}

function addTrail(groups, missile) {
  const tier = missileClass(missile);
  if (!groups.has(tier)) groups.set(tier, []);
  groups.get(tier).push(missile);
}

/** Sampled flight history stays behind hulls, telegraphs and live projectiles. */
export function drawMissileTrails(ctx, bullets, enemies, quality, ink=1, luminous=false) {
  let own, escorts, hostile;
  for (const b of bullets) {
    if (b.type !== 'missile' || b.dead || !b.trail?.length) continue;
    if (!b.friendly) addTrail(hostile ??= new Map(), b);
    else if (b.escortId != null) addTrail(escorts ??= new Map(), b);
    else addTrail(own ??= new Map(), b);
  }
  for (const e of enemies) {
    if (e.modelId === 'warhead' && !e.dead && e.trail?.length) addTrail(hostile ??= new Map(), e);
  }
  if (!own && !escorts && !hostile) return;
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  if (escorts) drawTrailGroup(ctx, escorts, '#a5d7ec', .6, false, ink);
  if(luminous)ctx.globalCompositeOperation='lighter';
  if (own) drawTrailGroup(ctx, own, '#bde8fb', 1, quality, ink, luminous && '#348bff');
  if (hostile) drawTrailGroup(ctx, hostile, '#ff946a', .8, quality, ink, luminous && '#fa5528');
  ctx.restore();
}

// Life advances in simulation ticks. Even paired launches have distinct
// guidance ticks, giving the exhaust its own phase without visual RNG.
export function missileFlame(b) {
  return 1 + .23 * Math.sin((b.life ?? 0) * 37 + (b.guidanceTick ?? 0) * .79);
}

const allied = {shell:'#77dbff', tip:'#edffff', jet:'#40bdff', stripe:'#88ffec', shade:'#346791'};
const hostile = {shell:'#ff6641', tip:'#fff4ce', jet:'#ff4724', stripe:'#ffcf54', shade:'#9e3a32'};
const rim = '#100f19';

function plate(ctx, points, color, edge=0, edgeColor=rim) {
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let i=2; i<points.length; i+=2) ctx.lineTo(points[i], points[i+1]);
  ctx.closePath();
  if (edge) {
    ctx.strokeStyle = edgeColor;
    ctx.lineWidth = edge;
    ctx.stroke();
  }
  ctx.fillStyle = color;
  ctx.fill();
}

const dart = [0,-9, 5,6, 0,3, -5,6];
const delta = [0,-13, 4,-6, 4,0, 9,6, 9,10, 4,8, -4,8, -9,10, -9,6, -4,0, -4,-6];
const torpedo = [-3,-23, 3,-23, 8,-15, 8,-1, 15,9, 15,17, 8,14, 6,18,
  -6,18, -8,14, -15,17, -15,9, -8,-1, -8,-15];

function jet(ctx, color, x, y, radius, length) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x-radius,y);
  ctx.lineTo(x,y+length);
  ctx.lineTo(x+radius,y);
  ctx.fill();
}

// Leave the flickering exhaust and warning markers outside the cached body.
function drawMissileJets(ctx, tier, paint, flame, incoming) {
  if (tier === 'torpedo') {
    jet(ctx,paint.jet,0,17,5,29*flame);
    jet(ctx,paint.tip,0,17,3,19*flame);
    for (const x of [-11,11]) jet(ctx,paint.stripe,x,14,2,17*flame);
    if (incoming) for (const s of [-1,1]) plate(ctx,[s*12,-8, s*20,-14, s*20,-2],paint.stripe,3);
  } else if (tier === 'medium') {
    jet(ctx,paint.jet,0,8,3.5,18*flame);
    jet(ctx,paint.tip,0,8,2,12*flame);
  } else {
    jet(ctx,paint.jet,0,4,2,11*flame);
  }
}

function drawTorpedo(ctx, paint) {
  plate(ctx,torpedo,paint.shell,4);
  plate(ctx,[3,-23, 8,-15, 8,0, 15,9, 15,17, 7,14, 4,5],paint.shade);
  plate(ctx,[-3,-23, 3,-23, 7,-16, -7,-16],paint.tip);
  plate(ctx,[-7,-16, -3,-23, -3,-16, -6,-12, -6,0, -8,4],paint.stripe);
  plate(ctx,[-7,-12, 7,-12, 7,12, 4,16, -4,16, -7,12],rim);
  for (const y of [-10,0]) {
    plate(ctx, [0,y, 7,y+4, 7,y+9, 0,y+5, -7,y+9, -7,y+4],paint.stripe);
  }
  ctx.fillStyle = '#06142940';
  ctx.fillRect(3,-12,4,24);
  ctx.fillStyle = paint.tip;
  ctx.fillRect(-4,12,8,2);
  for (const s of [-1,1]) {
    plate(ctx,[s*9,4, s*14,11, s*14,15, s*9,12],paint.stripe);
  }
}

// Screen-aligned, and only shown after a hit. Full-strength salvos leave
// the playfield clear of extra UI. Warheads use this same meter.
export function drawMissileHealth(ctx, b, ink) {
  if (!(b.hp > 0 && b.hp < b.maxHp)) return;
  const length = missileClass(b) === 'torpedo' ? 30 : 20;
  const x = b.x - length*ink/2;
  const y = b.y - (length+2)*ink;
  ctx.fillStyle = rim;
  ctx.fillRect(x-ink,y-ink,(length+2)*ink,5*ink);
  ctx.fillStyle = b.friendly ? allied.shell : hostile.stripe;
  ctx.fillRect(x,y,Math.max(1,length*b.hp/b.maxHp)*ink,3*ink);
}

export function drawMissile(ctx, b, quality, ink=1, stage) {
  const tier = missileClass(b), flame = missileFlame(b);
  if (tier === 'heavy') {
    drawClusterMissile(ctx,b,quality,flame,stage,ink);
  } else {
    const paint = b.friendly ? allied : hostile;
    const heading = Math.atan2(b.vy, b.vx) - Math.PI/2;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.scale(ink,ink);
    ctx.rotate(heading + Math.PI);
    ctx.lineJoin = 'round';
    drawMissileJets(ctx,tier,paint,flame,!b.friendly);
    if (!b.friendly && stage?.projectile) {
      // The old vector drawings point up. Flight meshes point down.
      ctx.rotate(Math.PI);
      stage.projectile(ctx,'bolt-missile-'+tier,heading);
    } else if (tier === 'torpedo') {
      drawTorpedo(ctx,paint);
    } else if (tier === 'medium') {
      plate(ctx,delta,paint.shell,3);
      plate(ctx,[2,-6, 4,-6, 4,0, 9,6, 9,10, 3,6],paint.shade);
      plate(ctx,[0,-13, 4,-6, -4,-6],paint.tip);
      if (quality) plate(ctx,[-2,3, -8,8, -2,6],paint.stripe);
      ctx.fillStyle = rim;
      ctx.fillRect(-4,1,8,3);
      ctx.fillStyle = paint.stripe;
      ctx.fillRect(-2,-5,4,5);
    } else {
      plate(ctx,dart,paint.shell,3);
      if (quality) plate(ctx,[0,-8, 2,1, -2,1],paint.tip);
    }
    ctx.restore();
  }
  drawMissileHealth(ctx,b,ink);
}

function drawBolt(ctx,b,ink,stage,id) {
  const heading=Math.atan2(-b.vx,b.vy);
  ctx.save();ctx.translate(b.x,b.y);ctx.rotate(heading);
  stage.projectile(ctx,id,heading,ink);
  ctx.restore();
}

export function drawCrystalSpike(ctx,b,ink=1,stage) {
  if(stage?.projectile)return drawBolt(ctx,b,ink,stage,'bolt-crystal');
  ctx.save();ctx.translate(b.x,b.y);ctx.rotate(Math.atan2(-b.vx,b.vy));ctx.scale(ink,ink);
  plate(ctx,[0,-12, 6,-3, 0,9, -6,-3],'#f9a765',2,'#311732');
  plate(ctx,[0,-11, 0,8, -4,-3],'#fff4c5');
  ctx.restore();
}

/** A dark rim keeps incoming fire legible over decks and friendly effects. */
export function drawHostileProjectile(ctx, b, color, quality, ink=1, stage) {
  if (b.type === 'missile') return drawMissile(ctx,b,quality,ink,stage);
  // The blockade batteries launch larger, more powerful rounds in a long fight.
  if(b.source==='occupation')ink*=b.r/4;
  // A gold diamond marks a charged round, including in low-detail mode.
  // The inner projectile still shows the actual type and collision radius.
  if(b.heavy){
    const r=12*ink;
    ctx.beginPath();
    ctx.moveTo(b.x,b.y-r);ctx.lineTo(b.x+r,b.y);
    ctx.lineTo(b.x,b.y+r);ctx.lineTo(b.x-r,b.y);ctx.closePath();
    ctx.lineWidth=5*ink;ctx.strokeStyle='#320e24';ctx.stroke();
    ctx.lineWidth=2.5*ink;ctx.strokeStyle='#ffef80';ctx.stroke();
  }
  ctx.strokeStyle = '#100f19';
  ctx.fillStyle = color;
  if (b.type === 'beam') {
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x - b.vx * .065, b.y - b.vy * .065);
    ctx.lineWidth = 8*ink;
    ctx.stroke();
    ctx.lineWidth = 5*ink;
    ctx.strokeStyle = color;
    ctx.stroke();
    // Keep the streak length proportional to speed behind the solid head.
    if(stage?.projectile)return drawBolt(ctx,b,ink,stage,'bolt-beam');
  } else if (b.type === 'kinetic') {
    if(stage?.projectile)return drawBolt(ctx,b,ink,stage,b.light?'bolt-light':'bolt-kinetic');
    ctx.beginPath();
    ctx.arc(b.x, b.y, 4.8*ink, 0, Math.PI * 2);
    ctx.lineWidth = 3*ink;
    ctx.stroke();
    if(b.light){
      ctx.strokeStyle=color;ctx.lineWidth=2*ink;ctx.stroke();
      return;
    }
    ctx.fill();
  }
  if (quality) {
    ctx.fillStyle = '#fffbee';
    ctx.fillRect(b.x - 1.5*ink, b.y - 1.5*ink, 3*ink, 3*ink);
  }
}
