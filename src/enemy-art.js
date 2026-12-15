import { ENEMY_RANKS, getEnemyModel } from './enemy-types.js';
import { bossLayout } from './boss-parts.js';
import { HULLS, FITTINGS, DEFENSE_PARTS } from './ui/views/fleet-geometry.js';

const DEFENSE_COLORS = {beam:'#7cf5ee',kinetic:'#ffcb7b',missile:'#ff857b'};
const COLORS = ENEMY_RANKS.map(rank=>({
  ...rank,ink:'#081520',hardware:'#435a71',metal:'#aec3d1',white:'#edf9ff',optic:'#ff583f',
  flare:'#ffcb6e',bronze:'#9e522b',plasma:'#45bbef',mint:'#83ffe5',glass:'#0c2131',
  engine:'#d4eff0',gold:'#ffe26f',
}));
const escape = value => String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const rankIndex = rank => Number.isInteger(rank)&&rank>=0&&rank<ENEMY_RANKS.length?rank:0;
function pathCanvas(ctx,shape) {
  ctx.beginPath();
  if(shape.kind==='ellipse')ctx.ellipse(shape.x,shape.y,shape.rx,shape.ry,0,0,Math.PI*2);
  else {for(let i=0;i<shape.points.length;i++){const p=shape.points[i];if(i===0)ctx.moveTo(p[0],p[1]);else ctx.lineTo(p[0],p[1]);}if(!shape.open)ctx.closePath();}
}
function paintCanvas(ctx,parts,colors) {
  for(const shape of parts){
    pathCanvas(ctx,shape);
    if(shape.fill){ctx.fillStyle=colors[shape.fill]||shape.fill;ctx.fill();}
    if(shape.stroke){ctx.strokeStyle=colors[shape.stroke]||shape.stroke;ctx.lineWidth=shape.width;ctx.stroke();}
  }
}
function shapeSvg(shape,colors) {
  const style=`fill="${shape.fill?colors[shape.fill]||shape.fill:'none'}" stroke="${shape.stroke?colors[shape.stroke]||shape.stroke:'none'}" stroke-width="${shape.width}" stroke-linejoin="round" stroke-linecap="round"`;
  return shape.kind==='ellipse'?`<ellipse cx="${shape.x}" cy="${shape.y}" rx="${shape.rx}" ry="${shape.ry}" ${style}/>`:`<${shape.open?'polyline':'polygon'} points="${shape.points.map(p=>p.join(',')).join(' ')}" ${style}/>`;
}
// Leave clearance for rotating generators, including a gold salvage tag.
const escortBadge=[25,-23],bossBadge=[75,-67],capitalBadge=[94,-72];
const badgeOffset = model => model.major?capitalBadge:model.boss?bossBadge:escortBadge;
const shieldWidth = model => model.final?131:model.major?106:model.id==='prism'?85:model.boss?77:29;
const shieldHeight = model => model.major?103:model.id==='prism'?85:model.boss?76:31;
function defenseMarkCanvas(ctx,type,model,shieldActive) {
  if(!DEFENSE_PARTS[type])return;
  const [x,y]=badgeOffset(model);
  ctx.save();ctx.translate(x,y);
  ctx.fillStyle='#061019';ctx.strokeStyle=DEFENSE_COLORS[type];ctx.lineWidth=.8;
  ctx.beginPath();ctx.arc(0,0,9,0,Math.PI*2);ctx.fill();ctx.stroke();
  if(type==='beam'&&!shieldActive)ctx.globalAlpha*=.45;
  paintCanvas(ctx,DEFENSE_PARTS[type],{marker:DEFENSE_COLORS[type]});ctx.restore();
}

function drawFitting(ctx,ship,part,colors,elapsed,quality) {
  if(!Object.hasOwn(FITTINGS,part.kind)) return;
  ctx.save();
  ctx.translate(Number.isFinite(part.x-ship.x)?part.x-ship.x:part.dx,Number.isFinite(part.y-ship.y)?part.y-ship.y:part.dy);
  const scale=part.r/16;
  ctx.scale(scale,scale);
  paintCanvas(ctx,part.dead?FITTINGS.broken:FITTINGS[part.kind],colors);
  const sinceHit=elapsed-part.hitAt;
  if(sinceHit>=0&&sinceHit<.11) {
    ctx.fillStyle=part.dead?'#ff8d48bb':'#ffffff90';
    ctx.beginPath();ctx.arc(0,0,16,0,Math.PI*2);ctx.fill();
  }
  if(part.dead) {
    if(quality) {
      const spark=(elapsed*2+Math.abs(part.id || 0)*.7)%1;
      ctx.fillStyle=colors.flare;
      ctx.globalAlpha*=1-spark;
      ctx.fillRect(6-12*spark,3-15*spark,2,2);
    }
  } else {
    if(part.hp<part.maxHp) {
      const fraction=Math.max(0,part.hp/part.maxHp);
      ctx.fillStyle=colors.ink;
      ctx.fillRect(-14,16,28,5);
      ctx.fillStyle=fraction<.35?colors.optic:colors.flare;
      ctx.fillRect(-13,17,26*fraction,3);
    }
    if(part.tagged)paintCanvas(ctx,FITTINGS.tag,colors);
  }
  ctx.restore();
}

function fittingSvg(part,colors) {
  if(!Object.hasOwn(FITTINGS,part.kind)||![part.dx,part.dy,part.r].every(Number.isFinite))return '';
  const kind=part.dead?'broken':part.kind;
  const tag=part.tagged&&!part.dead?FITTINGS.tag.map(s=>shapeSvg(s,colors)).join(''):'';
  return `<g data-boss-part="${kind}" transform="translate(${part.dx} ${part.dy}) scale(${part.r/16})">${FITTINGS[kind].map(s=>shapeSvg(s,colors)).join('')}${tag}</g>`;
}

function drawArray(ctx,e,hull,colors,elapsed) {
  const age=e.age??elapsed;
  ctx.save();
  ctx.rotate(age*.55);
  if(e.survivalPhase==='阵列展开') {
    const aperture=.58+.42*Math.min(1,age/1.5);
    ctx.scale(aperture,aperture);
  }
  paintCanvas(ctx,hull.rotor,colors);
  ctx.restore();
  if(e.survivalPhase!=='双星')return;
  // The two emitters sit inside the spawn arcs, leaving the projectiles clear.
  for(const side of [-1,1]) {
    const x=86*side;
    ctx.fillStyle=colors.glass;
    ctx.strokeStyle=side<0?colors.mint:colors.flare;
    ctx.lineWidth=2;
    ctx.beginPath();ctx.arc(x,0,15,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.fillStyle=ctx.strokeStyle;
    ctx.beginPath();ctx.arc(x,0,9,0,Math.PI*2);ctx.fill();
    ctx.fillStyle=colors.white;
    ctx.beginPath();ctx.arc(x-1,-1,5,0,Math.PI*2);ctx.fill();
  }
}

/** Local origin, nose down. No RNG, images, gradients, filters, or per-frame geometry. */
export function drawEnemyHull(ctx,e,{elapsed=0,quality=true}={}) {
  const model=getEnemyModel(e.modelId),hull=HULLS[model.id],colors=COLORS[rankIndex(e.rank)];
  const defense=e.defenseType??(e.special?e.type:model.defenseType);
  ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
  const hullScale = e.special && !model.boss ? 1.12 : 1;
  if (hullScale !== 1) ctx.scale(hullScale, hullScale);
  const flame=quality?1+Math.sin(elapsed*23)*.12:1;
  for(const [x,y,size]of hull.engines){
    ctx.beginPath();ctx.moveTo(x-size,y);ctx.lineTo(x,y-size*2.5*flame);ctx.lineTo(x+size,y);ctx.closePath();ctx.fillStyle=colors.color;ctx.fill();
    if(quality){ctx.beginPath();ctx.moveTo(x-size*.45,y);ctx.lineTo(x,y-size*1.65*flame);ctx.lineTo(x+size*.45,y);ctx.closePath();ctx.fillStyle=colors.engine;ctx.fill();}
  }
  // Aiming is simulation data. The warning remains visible at low quality.
  if((model.id==='lancer'||model.id==='lance')&&e.charge>0){
    const charge=Math.min(1,e.charge),nose=model.boss?73:28,length=model.boss?230:140;
    // The hull banks with the flight tangent, while the aim is in world space.
    // Start at the rotating muzzle, then cancel the bank before drawing its ray.
    ctx.save();
    const muzzle = (e.r || nose) * .65 / hullScale;
    ctx.translate(0, muzzle);
    ctx.rotate(-(e.aimAngle || 0) - (model.boss ? 0 : e.heading || 0));
    ctx.globalAlpha *= .25 + charge * .65;
    ctx.strokeStyle='#f5e4c0';ctx.lineWidth=1+charge;
    ctx.setLineDash([3,7]);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(0,length);ctx.stroke();ctx.setLineDash([]);
    ctx.fillStyle='#fff4d9';ctx.beginPath();ctx.arc(0,nose-muzzle,2+charge*(model.boss?4:2),0,Math.PI*2);ctx.fill();ctx.restore();
  }
  if(hull.rotor)drawArray(ctx,e,hull,colors,elapsed);
  paintCanvas(ctx,hull.parts,colors);
  if(e.parts)for(const part of e.parts)drawFitting(ctx,e,part,colors,elapsed,quality);
  if(hull.turret){
    ctx.save();ctx.rotate(-(e.turretAngle??e.aimAngle??0));
    if(e.charge>0){
      const charge=Math.min(1,e.charge),nose=model.id==='turret'?30:17;
      ctx.save();ctx.globalAlpha*=.3+charge*.45;ctx.strokeStyle='#f5cba0';ctx.lineWidth=1;
      ctx.setLineDash([3,7]);ctx.beginPath();ctx.moveTo(0,nose);ctx.lineTo(0,nose+90);ctx.stroke();ctx.setLineDash([]);
      ctx.fillStyle='#ffe9bb';ctx.beginPath();ctx.arc(0,nose,2+charge*2,0,Math.PI*2);ctx.fill();ctx.restore();
    }
    paintCanvas(ctx,hull.turret,colors);ctx.restore();
  }
  if(model.major&&!model.survival){
    const cooling=e.attackPhase==='cooling',charge=Math.max(0,Math.min(1,e.charge||0));
    const coreY=model.final?-8:-21;
    if(cooling||charge>0){ctx.strokeStyle=cooling?'#96f4ca':'#ffd89b';ctx.fillStyle=cooling?'#96f4ca55':'#ffd89b44';ctx.lineWidth=1.5;ctx.beginPath();ctx.ellipse(0,cooling?coreY:76,cooling?14:4+charge*4,cooling?14:7,0,0,Math.PI*2);ctx.fill();ctx.stroke();}
  }
  if(model.final&&e.combatPhase===2){ctx.strokeStyle='#ffb192';ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(0,-8,27,29,0,0,Math.PI*2);ctx.stroke();}
  if(defense==='beam'&&e.shield>0){ctx.strokeStyle='#7cf5ee55';ctx.lineWidth=1;ctx.beginPath();ctx.ellipse(0,0,shieldWidth(model),shieldHeight(model),0,0,Math.PI*2);ctx.stroke();}
  defenseMarkCanvas(ctx,defense,model,e.shield>0);
  ctx.restore();
}

/** Recognition cards use exactly the same hull geometry and paint as combat. */
export function enemyArt(modelId,rank=0,{defenseType=null,shieldActive=true,turretAngle=0,parts}={}) {
  const model=getEnemyModel(modelId),hull=HULLS[model.id],colors=COLORS[rankIndex(rank)],defense=defenseType??model.defenseType;
  const engine=hull.engines.map(([x,y,size])=>`<path d="M${x-size} ${y}L${x} ${y-size*2.5}L${x+size} ${y}Z" fill="${colors.color}"/><path d="M${x-size*.45} ${y}L${x} ${y-size*1.65}L${x+size*.45} ${y}Z" fill="${colors.engine}"/>`).join('');
  const shield=defense==='beam'&&shieldActive?`<ellipse cx="0" cy="0" rx="${shieldWidth(model)}" ry="${shieldHeight(model)}" fill="none" stroke="#7cf5ee55" stroke-width="1"/>`:'';
  const marker=DEFENSE_PARTS[defense]?`<g transform="translate(${badgeOffset(model).join(' ')})"><circle r="9" fill="#061019" stroke="${DEFENSE_COLORS[defense]}" stroke-width=".8"/><g opacity="${defense==='beam'&&!shieldActive?0.45:1}">${DEFENSE_PARTS[defense].map(p=>shapeSvg(p,{marker:DEFENSE_COLORS[defense]})).join('')}</g></g>`:'';
  const extent=hull.extent;
  const rotor=hull.rotor?.map(s=>shapeSvg(s,colors)).join('')??'';
  const fittings=model.boss?(parts??bossLayout(model.id)).map(p=>fittingSvg(p,colors)).join(''):'';
  const turret=hull.turret?`<g data-enemy-turret="" transform="rotate(${Number.isFinite(turretAngle)?-turretAngle*180/Math.PI:0})">${hull.turret.map(p=>shapeSvg(p,colors)).join('')}</g>`:'';
  return `<svg class="enemy-hull-art" viewBox="${-extent} ${-extent} ${extent*2} ${extent*2}" role="img" aria-label="${escape(model.name)} · ${escape(colors.name)}涂装" data-enemy-model="${model.id}" data-enemy-rank="${rankIndex(rank)}">${engine}${rotor}${hull.parts.map(p=>shapeSvg(p,colors)).join('')}${fittings}${turret}${shield}${marker}</svg>`;
}

export function defenseBadgeArt(type) {
  const parts=DEFENSE_PARTS[type];if(!parts)return '';
  const label={beam:'护盾特化',kinetic:'装甲特化',missile:'防空特化'}[type];
  return `<svg class="enemy-defense-badge" viewBox="-10 -10 20 20" role="img" aria-label="${label}"><circle r="9" fill="#061019" stroke="${DEFENSE_COLORS[type]}" stroke-width=".8"/>${parts.map(p=>shapeSvg(p,{marker:DEFENSE_COLORS[type]})).join('')}</svg>`;
}
