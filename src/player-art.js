/** A player hull, its hangar preview and the arena rival use the same airframe. */
import { HULL_TYPES, normalizeHullType } from './hull-types.js';
import { SHIP_COLORS, normalizeShipIdentity } from './ship-identity.js';
import { playerGeometry } from './ui/views/player-geometry.js';
import { P, L, E, wings, trim } from './ui/views/fleet-geometry.js';
import { paintCanvas, shapeSvg } from './ui/views/fleet-paint.js';
export { SHIP_COLORS, SHIP_NAME_POOL, DEFAULT_SHIP_IDENTITY, normalizeShipIdentity, randomShipName } from './ship-identity.js';

const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paints = Object.fromEntries(Object.entries(SHIP_COLORS).map(([key,{paint,light,dark}])=>[key,{
  body:paint,edge:light,dark,ink:'#081522',hardware:'#30495b',metal:'#93aebe',white:'#edfafa',
  optic:'#28d3e5',flare:'#ffb255',bronze:'#9e522b',plasma:'#218cce',mint:'#83ffe5',glass:'#0c2131',
}]));

export function renderPlayerShip(ship={}) {
  const {name,color,hullType}=normalizeShipIdentity(ship);
  const model=playerGeometry(hullType),paint=paints[color];
  const plumes=model.engines.map(([x,y,r])=>
    `<path d="M${x-r} ${y}l${r} ${r*5} ${r} ${-r*5}Z" fill="#4ad4db" opacity=".45"/><path d="M${x-r*.55} ${y}l${r*.55} ${r*3} ${r*.55} ${-r*3}Z" fill="#bdfff0"/>`).join('');
  const parts=model.parts.map(shape=>shapeSvg(shape,paint)).join('');
  const label=`${escape(name)}号 · ${HULL_TYPES[hullType].name} · ${SHIP_COLORS[color].name}涂装`;
  return `<svg class="ship-art player-ship-art" viewBox="-46 -48 92 98" fill="none" role="img" data-hull-model="${hullType}" aria-label="${label}"><ellipse cx="0" cy="7" rx="32" ry="32" fill="#000" opacity=".2"/>${plumes}${parts}</svg>`;
}

/** Draw centered on the already-translated player position; no layout or hitbox mutation. */
export function drawPlayerShip(ctx,ship={}, {detail=true,thrust=1}={}) {
  const color=Object.hasOwn(SHIP_COLORS,ship.color)?ship.color:'teal';
  const model=playerGeometry(normalizeHullType(ship.hullType));
  const flame=Math.max(0,Math.min(1.5,Number(thrust)||0));
  ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
  for(const [x,y,r] of model.engines){
    ctx.beginPath();ctx.moveTo(x-r,y);ctx.lineTo(x,y+r*flame*5);ctx.lineTo(x+r,y);ctx.closePath();ctx.fillStyle='#73e2df';ctx.fill();
    ctx.beginPath();ctx.moveTo(x-r*.55,y);ctx.lineTo(x,y+r*flame*3);ctx.lineTo(x+r*.55,y);ctx.closePath();ctx.fillStyle='#defff2';ctx.fill();
  }
  paintCanvas(ctx,detail?model.parts:model.simple,paints[color]);
  ctx.restore();
}

// Forward-swept vanes and a single optic distinguish wing drones at combat scale.
const drone=[
  P('-1.3,-11 1.3,-11 2,-4 -2,-4','#7997a3','#cde2e2',.65),
  L('0,-10.7 0,-6','#bbfff2',1),
  ...wings('2,-3 6,-4 8,-8 11,-6 10,1 7,4 3,2','body','ink',1.55),
  ...wings('4,-2 8,-3 10,-5 9,0 7,2.8 4,1','dark'),
  ...wings('6,-4 8,-8 10,-6 9,-3 7,-1','edge'),
  ...trim('7.6,-1 7,1','#91fdf2',1.15),
  P('-2.5,4 2.5,4 2,8 -2,8','#193643','#97b4bd',.7),
  L('-1.5,7.4 1.5,7.4','#a8fff0',1),
  P('0,-8 4,-4 4,1 2,5 -2,5 -4,1 -4,-4','metal','ink',1.3),
  P('0,-7 3,-4 3,1 1.5,4 0,4','edge'),
  E(0,-1.5,3.2,3.2,'#0c2431',null),
  E(0,-1.5,2.2,2.2,'#42e4f4',null),
  E(-.4,-2,.85,.85,'#f0fff7',null),
  L('-1.4,3 1.4,3','#1c3344',.85),
];
const simpleDrone=drone.filter(shape=>!shape.open&&(shape.stroke||shape.rx>1));
let parkedDrone;
/** Parked airframe, without exhaust, for the launcher tile. */
export function renderDockedDrone() {
  return parkedDrone ??= drone.map(shape=>shapeSvg(shape,paints.teal)).join('');
}

/** Called at the simulated drone position. Banking pivots about its muzzle. */
export function drawWingDrone(ctx,ship={}, {detail=true,thrust=1,flash=0,bank=0}={}) {
  const color=Object.hasOwn(SHIP_COLORS,ship.color)?ship.color:'teal';
  const flame=Math.max(0,Math.min(1.2,Number(thrust)||0));
  const lean=Math.max(-1,Math.min(1,Number(bank)||0));
  ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
  if(lean){
    ctx.translate(0,-11);ctx.rotate(lean*.24);ctx.translate(0,11);
  }
  if(flame){
    ctx.beginPath();ctx.moveTo(-1.9,8);ctx.lineTo(0,8+6*flame);ctx.lineTo(1.9,8);
    ctx.fillStyle='#61dedd';ctx.fill();
    if(detail){
      ctx.beginPath();ctx.moveTo(-1.1,8);ctx.lineTo(0,8+3.7*flame);ctx.lineTo(1.1,8);
      ctx.fillStyle='#d6fff2';ctx.fill();
    }
  }
  paintCanvas(ctx,detail?drone:simpleDrone,paints[color]);
  if(flash>0){
    ctx.globalAlpha=Math.min(1,flash);
    ctx.beginPath();ctx.arc(0,-11,2.1,0,Math.PI*2);ctx.fillStyle='#dafffd';ctx.fill();
    if(detail){
      ctx.beginPath();ctx.moveTo(-4,-11);ctx.lineTo(4,-11);
      ctx.strokeStyle='#94fff6';ctx.lineWidth=.95;ctx.stroke();
    }
  }
  ctx.restore();
}
