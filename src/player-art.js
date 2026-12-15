/** Shared player hull geometry for static SVG previews and the small combat sprite. */
import { SHIP_CONFIGURATIONS } from './ship-config.js';

import { SHIP_COLORS, normalizeShipIdentity } from './ship-identity.js';
export { SHIP_COLORS, SHIP_NAME_POOL, DEFAULT_SHIP_IDENTITY, normalizeShipIdentity, randomShipName } from './ship-identity.js';

const geometryCache=new Map();
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function hullParts() {
  const shapes=[];
  const poly=(points,fill,stroke='#849da2',lineWidth=.45,detail=false)=>shapes.push({kind:'poly',points,fill,stroke,lineWidth,detail});
  const line=(points,stroke='#233944',lineWidth=.6,detail=true)=>shapes.push({kind:'line',points,stroke,lineWidth,detail});
  const dot=(x,y,r,fill,detail=true)=>shapes.push({kind:'dot',x,y,r,fill,detail});
  const mirror=(points,side)=>points.map(([x,y])=>[x*side,y]);
  return {shapes,poly,line,dot,mirror};
}
const ink='#081522', rim='#30495b', silver='#93aebe', pearl='#e7f2f2';
const exhaust='#82fff2', gold='#ffb255';
function geometry(configuration,color) {
  const key=`${configuration}:${color}`;
  if(geometryCache.has(key))return geometryCache.get(key);
  const {paint,light,dark}=SHIP_COLORS[color],{shapes,poly,line,dot,mirror}=hullParts();
  // Paint on the upper faces; the underside and joints remain a common blue steel.
  poly([[-22,-6],[22,-6],[29,13],[20,24],[-20,24],[-29,13]],rim,ink,2.4);
  for(const side of [-1,1]){
    const p=(points,fill,stroke='none',width=1.3,detail=false)=>poly(mirror(points,side),fill,stroke,width,detail);
    const l=(points,stroke,width=1)=>line(mirror(points,side),stroke,width);
    if(configuration==='freight'){
      // Squared cargo sponsons, wide reflective bands and locking ribs.
      p([[15,-11],[23,-24],[30,-24],[36,-15],[36,24],[29,31],[15,25]],dark,ink,2.8);
      p([[19,-12],[24,-22],[29,-22],[34,-14],[34,19],[28,25],[18,21]],paint);
      p([[19,-12],[24,-22],[29,-22],[34,-14],[25,-11],[25,20],[19,21]],light);
      p([[19,-12],[24,-22],[29,-22],[31,-19],[25,-18]],pearl);
      p([[30,-10],[34,-14],[34,19],[29,24]],dark);
      for(const y of [-8,6,19]){
        p([[19,y],[31,y],[34,y-2],[34,y+1],[30,y+3],[19,y+3]],rim);
        l([[21,y],[29,y]],silver,.9);
      }
      p([[24,25],[30,24],[29,28],[24,28]],gold,ink,1);
    }else if(configuration==='combat'){
      // A split, forward swept trident silhouette with a pair of lance-shaped fins.
      p([[9,-18],[20,-6],[25,-9],[29,-27],[34,-18],[37,15],[33,26],[18,21]],dark,ink,2.8);
      p([[20,-3],[28,-8],[30,-21],[34,-12],[35,13],[32,20],[20,16]],paint);
      p([[22,2],[28,-8],[30,-21],[31,-17],[30,3],[21,15]],light);
      p([[31,-16],[34,-12],[35,13],[31,9]],rim);
      p([[28,-7],[30,-20],[31,-15],[30,-6]],pearl);
      p([[21,8],[31,2],[31,7],[20,13]],ink);
      l([[22,9],[28,6]],gold,1.6);
      p([[25,16],[33,12],[32,17],[27,20]],silver);
      l([[32,-11],[33,-4]],gold,1.7);
    }else{
      // Broad clipped delta fins, a deep notch behind each tip.
      p([[9,-22],[16,-16],[24,0],[31,-4],[35,20],[31,26],[19,20],[12,26]],dark,ink,2.8);
      p([[14,-15],[29,2],[31,0],[33,17],[28,19],[17,13]],paint);
      p([[13,-18],[19,-9],[26,5],[32,10],[32,15],[26,12],[19,3]],light);
      p([[23,0],[29,2],[31,0],[32,10],[28,5]],silver);
      p([[13,-16],[17,-11],[21,-1],[18,-2]],pearl);
      p([[22,14],[33,18],[31,22],[21,18]],rim);
      l([[26,10],[30,13]],pearl,1.2);
      l([[29,17],[31,18]],gold,1.8);
    }
    // Two separate engines. Intake and exhaust remain legible at low quality.
    p([[8,-1],[13,-13],[18,-8],[23,9],[21,30],[17,35],[10,33],[8,17]],rim,ink,2.1);
    p([[10,-1],[13,-11],[17,-7],[21,10],[18,14],[11,10]],paint);
    p([[10,0],[13,-11],[17,-7],[14,-7],[13,6],[11,10]],pearl);
    p([[14,-6],[17,-7],[20,4],[19,8],[15,2]],light);
    p([[12,11],[18,13],[19,23],[11,22]],ink);
    for(const y of [13,16,19])l([[12,y],[17,y+1]],silver,1.1);
    p([[11,24],[19,24],[20,30],[17,33],[12,32]],silver,ink,1);
    p([[11,27],[19,27],[18,31],[12,31]],ink);
    p([[12,29],[18,29],[17.5,31],[12.5,31]],exhaust);
    dot(side*18,9,1,gold);
  }
  // A light ceramic spine and a faceted canopy distinguish the player from red enemy optics.
  poly([[0,-44],[6,-33],[10,-14],[14,-3],[11,19],[5,31],[0,35],[-5,31],[-11,19],[-14,-3],[-10,-14],[-6,-33]],dark,ink,2.4);
  poly([[0,-42],[5,-32],[9,-13],[12,-4],[7,17],[0,30],[-7,17],[-12,-4],[-9,-13],[-5,-32]],paint,'none');
  poly([[0,-42],[0,26],[-7,15],[-11,-4],[-5,-29]],light,'none');
  poly([[0,-41],[3,-34],[0,-25],[-2,-22],[-4,-30]],pearl,'none');
  poly([[0,-30],[5,-21],[5,-10],[0,-2],[-5,-10],[-5,-21]],'#114f71',ink,1.8);
  poly([[0,-27],[3,-20],[1,-11],[-4,-13],[-3,-20]],'#28d3e5','none');
  poly([[-3,-19],[0,-26],[3,-20],[-2,-16]],'#cdfff7','none');
  line([[-3,-9],[0,-6],[3,-10]],'#68e6fa',1.1);
  poly([[-6,2],[0,6],[6,2],[4,16],[0,26],[-4,16]],rim,ink,1.3);
  poly([[-4,5],[0,8],[4,5],[0,16]],gold,'none');
  line([[-2,16],[0,19],[2,16]],silver,1);
  for(const side of [-1,1]){
    line([[side*7,-12],[side*10,-4],[side*8,5]],pearl,1.4);
    line([[side*7,12],[side*6,17]],pearl,1.2);
  }
  geometryCache.set(key,shapes);
  return shapes;
}
// Forward-swept vanes and a single optic distinguish wing drones at combat scale.
function wingGeometry(color) {
  const key='wing:'+color;
  if(geometryCache.has(key))return geometryCache.get(key);
  const palette=SHIP_COLORS[color],{shapes,poly,line,dot,mirror}=hullParts();
  poly([[-1.3,-11],[1.3,-11],[2,-4],[-2,-4]],'#7997a3','#cde2e2',.65);
  line([[0,-10.7],[0,-6]],'#bbfff2',1);
  for(const side of [-1,1]){
    const wing=points=>mirror(points,side);
    poly(wing([[2,-3],[6,-4],[8,-8],[11,-6],[10,1],[7,4],[3,2]]),palette.paint,ink,1.55);
    poly(wing([[4,-2],[8,-3],[10,-5],[9,0],[7,2.8],[4,1]]),palette.dark,'none',0,true);
    poly(wing([[6,-4],[8,-8],[10,-6],[9,-3],[7,-1]]),palette.light,'none',0,true);
    line(wing([[7.6,-1],[7,1]]),'#91fdf2',1.15);
  }
  poly([[-2.5,4],[2.5,4],[2,8],[-2,8]],'#193643','#97b4bd',.7);
  line([[-1.5,7.4],[1.5,7.4]],'#a8fff0',1);
  poly([[0,-8],[4,-4],[4,1],[2,5],[-2,5],[-4,1],[-4,-4]],silver,ink,1.3);
  poly([[0,-7],[3,-4],[3,1],[1.5,4],[0,4]],palette.light,'none',0,true);
  dot(0,-1.5,3.2,'#0c2431',false);
  dot(0,-1.5,2.2,'#42e4f4',false);
  dot(-.4,-2,.85,'#f0fff7');
  line([[-1.4,3],[1.4,3]],'#1c3344',.85);
  geometryCache.set(key,shapes);
  return shapes;
}

function hullMarkup(shapes) {
  return shapes.map(shape=>shape.kind==='dot'?`<circle cx="${shape.x}" cy="${shape.y}" r="${shape.r}" fill="${shape.fill}"/>`:`<${shape.kind==='poly'?'polygon':'polyline'} points="${shape.points.map(p=>p.join(',')).join(' ')}" fill="${shape.fill||'none'}" stroke="${shape.stroke||'none'}" stroke-width="${shape.lineWidth}" stroke-linejoin="round" stroke-linecap="round"/>`).join('');
}

let parkedDrone;
/** Parked airframe, without exhaust, for the launcher tile. */
export function renderDockedDrone() {
  return parkedDrone ??= hullMarkup(wingGeometry('teal'));
}

export function renderPlayerShip(ship={}) {
  const identity=normalizeShipIdentity(ship),parts=hullMarkup(geometry(identity.configuration,identity.color));
  const plumes=[-15,15].map(x=>`<path d="M${x-4} 31L${x-3} 44 ${x} 58 ${x+3} 44 ${x+4} 31Z" fill="#4ad4db" opacity=".2"/><path d="M${x-2} 31L${x} 46 ${x+2} 31Z" fill="#bdfff0" opacity=".8"/>`).join('');
  return `<svg class="ship-art player-ship-art" viewBox="-46 -53 92 116" fill="none" role="img" aria-label="${escape(identity.name)}号 · ${SHIP_CONFIGURATIONS[identity.configuration].name}构型 · ${SHIP_COLORS[identity.color].name}涂装"><ellipse cx="0" cy="10" rx="32" ry="38" fill="#000" opacity=".2"/>${plumes}${parts}</svg>`;
}

/** Draw centered on the already-translated player position; no layout or hitbox mutation. */
export function drawPlayerShip(ctx,ship={}, {detail=true,thrust=1}={}) {
  const configuration=Object.hasOwn(SHIP_CONFIGURATIONS,ship.configuration)?ship.configuration:'balanced';
  const color=Object.hasOwn(SHIP_COLORS,ship.color)?ship.color:'teal';
  const shapes=geometry(configuration,color),flame=Math.max(0,Math.min(1.5,Number(thrust)||0));
  ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
  for(const x of [-15,15]){
    ctx.beginPath();ctx.moveTo(x-3,31);ctx.lineTo(x,35+flame*15);ctx.lineTo(x+3,31);ctx.closePath();ctx.fillStyle='#73e2df';ctx.fill();
    ctx.beginPath();ctx.moveTo(x-1.3,31);ctx.lineTo(x,34+flame*8);ctx.lineTo(x+1.3,31);ctx.closePath();ctx.fillStyle='#defff2';ctx.fill();
  }
  drawHull(ctx,shapes,detail);
  ctx.restore();
}

function drawHull(ctx,shapes,detail) {
  for(const shape of shapes){
    if(!detail&&shape.detail)continue;
    ctx.beginPath();
    if(shape.kind==='dot')ctx.arc(shape.x,shape.y,shape.r,0,Math.PI*2);
    else{
      const points=shape.points;
      ctx.moveTo(points[0][0],points[0][1]);
      for(let i=1;i<points.length;i++)ctx.lineTo(points[i][0],points[i][1]);
      if(shape.kind==='poly')ctx.closePath();
    }
    if(shape.fill&&shape.fill!=='none'){ctx.fillStyle=shape.fill;ctx.fill();}
    if(shape.stroke&&shape.stroke!=='none'){ctx.strokeStyle=shape.stroke;ctx.lineWidth=shape.lineWidth;ctx.stroke();}
  }
}

/** Called at the simulated drone position. Banking pivots about its muzzle. */
export function drawWingDrone(ctx,ship={}, {detail=true,thrust=1,flash=0,bank=0}={}) {
  const color=Object.hasOwn(SHIP_COLORS,ship.color)?ship.color:'teal';
  const flame=Math.max(0,Math.min(1.2,Number(thrust)||0));
  const lean=Math.max(-1,Math.min(1,Number(bank)||0));
  ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
  if(lean){
    ctx.translate(0,-11);ctx.rotate(lean*.08);ctx.translate(0,11);
  }
  if(flame){
    ctx.beginPath();ctx.moveTo(-1.9,8);ctx.lineTo(0,8+6*flame);ctx.lineTo(1.9,8);
    ctx.fillStyle='#61dedd';ctx.fill();
    if(detail){
      ctx.beginPath();ctx.moveTo(-1.1,8);ctx.lineTo(0,8+3.7*flame);ctx.lineTo(1.1,8);
      ctx.fillStyle='#d6fff2';ctx.fill();
    }
  }
  drawHull(ctx,wingGeometry(color),detail);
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
