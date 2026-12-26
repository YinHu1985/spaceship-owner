/** Short, local impact cues. The renderer supplies simulation time and owns their lifetime. */
export function drawDefensePulse(ctx, impact, ship, quality) {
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

// Each layer adds a shorter, brighter stroke near the nozzle. Batch a whole
// squadron into one path per layer, so crossed trails never stack into a flash.
const fullTrail = [[10,1.15,.07],[8,1.6,.09],[6,2,.11],[4,2.5,.15],[2,3.1,.22]];
const shortTrail = [[7,1.5,.15],[3,2.4,.26]];

function drawTrailGroup(ctx, group, color, opacity, quality, ink) {
  ctx.strokeStyle = color;
  for (const [samples, width, alpha] of quality ? fullTrail : shortTrail) {
    ctx.beginPath();
    for (const missile of group) {
      const path = missile.trail;
      const start = Math.max(0, path.length - samples * 2);
      ctx.moveTo(path[start], path[start + 1]);
      for (let i = start + 2; i < path.length; i += 2) ctx.lineTo(path[i], path[i + 1]);
      ctx.lineTo(missile.x, missile.y);
    }
    ctx.lineWidth = width * ink;
    ctx.globalAlpha = alpha * opacity;
    ctx.stroke();
  }
}

/** Sampled flight history stays behind hulls, telegraphs and live projectiles. */
export function drawMissileTrails(ctx, bullets, enemies, quality, ink=1) {
  let own, escorts, hostile;
  for (const b of bullets) {
    if (b.type !== 'missile' || b.dead || !b.trail?.length) continue;
    if (!b.friendly) (hostile ??= []).push(b);
    else if (b.escortId != null) (escorts ??= []).push(b);
    else (own ??= []).push(b);
  }
  for (const e of enemies) {
    if (e.modelId === 'warhead' && !e.dead && e.trail?.length) (hostile ??= []).push(e);
  }
  if (!own && !escorts && !hostile) return;
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  if (escorts) drawTrailGroup(ctx, escorts, '#a5d7ec', .6, false, ink);
  if (own) drawTrailGroup(ctx, own, '#bde8fb', 1, quality, ink);
  if (hostile) drawTrailGroup(ctx, hostile, '#ff946a', .8, quality, ink);
  ctx.restore();
}

// Life advances in simulation ticks. Even paired launches have distinct
// guidance ticks, giving the exhaust its own phase without visual RNG.
export function missileFlame(b) {
  return 1 + .23 * Math.sin((b.life ?? 0) * 37 + (b.guidanceTick ?? 0) * .79);
}

/** A dark rim keeps incoming fire legible over decks and friendly effects. */
export function drawHostileProjectile(ctx, b, color, quality, ink=1) {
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
  } else if (b.type === 'kinetic') {
    ctx.beginPath();
    ctx.arc(b.x, b.y, 4.8*ink, 0, Math.PI * 2);
    ctx.lineWidth = 3*ink;
    ctx.stroke();
    ctx.fill();
  } else {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.scale(ink,ink);
    ctx.rotate(Math.atan2(b.vy, b.vx) + Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(5.5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5.5, 6);
    ctx.closePath();
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fill();
    ctx.fillStyle = '#ffc877';
    ctx.fillRect(-1.5, 5, 3, 7 * missileFlame(b));
    ctx.restore();
  }
  if (quality) {
    ctx.fillStyle = '#fffbee';
    ctx.fillRect(b.x - 1.5*ink, b.y - 1.5*ink, 3*ink, 3*ink);
  }
}
