/** Shared player hull geometry for static SVG previews and the small combat sprite. */
import { SHIP_CONFIGURATIONS } from './ship-config.js';

export const SHIP_COLORS = Object.freeze({
  teal: Object.freeze({ name:'青绿', paint:'#518d88', light:'#97c8bb', dark:'#294d50' }),
  blue: Object.freeze({ name:'钴蓝', paint:'#507eae', light:'#aac9e3', dark:'#293f62' }),
  red: Object.freeze({ name:'朱红', paint:'#a65b58', light:'#e4b2a2', dark:'#592d37' }),
  amber: Object.freeze({ name:'琥珀', paint:'#b88c45', light:'#edcf94', dark:'#624b2c' }),
  violet: Object.freeze({ name:'紫罗兰', paint:'#8670aa', light:'#cfc1e4', dark:'#473b64' }),
  ivory: Object.freeze({ name:'象牙白', paint:'#b9c4bf', light:'#edf0d9', dark:'#5b6f76' }),
});
export const SHIP_NAME_POOL = Object.freeze(['游隼','雨燕','苍鹭','信天翁','北辰','参宿','天狼','织女','开拓者','远行者','探路者','寻星者','自由港','晨星','曙光','引航员','天际线','海燕','猎鹰','白鹭','星槎','巡游者','向日葵','长风']);
export const DEFAULT_SHIP_IDENTITY = Object.freeze({ configuration:'balanced', color:'teal', name:'游隼' });

export function normalizeShipIdentity(input={}) {
  const value=input&&typeof input==='object'?input:{};
  const text=typeof value.name==='string'?value.name.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'').trim().replace(/号$/u,'').trim():'';
  return {
    configuration:Object.hasOwn(SHIP_CONFIGURATIONS,value.configuration)?value.configuration:'balanced',
    color:Object.hasOwn(SHIP_COLORS,value.color)?value.color:'teal',
    name:Array.from(text).slice(0,16).join('')||'游隼',
  };
}
export function randomShipName(random=Math.random,previous='') {
  const pool=SHIP_NAME_POOL.filter(name=>name!==previous),roll=Number(random());
  return pool[Math.max(0,Math.min(pool.length-1,Math.floor((Number.isFinite(roll)?roll:0)*pool.length)))];
}

const geometryCache=new Map();
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function geometry(configuration,color) {
  const key=`${configuration}:${color}`;
  if(geometryCache.has(key))return geometryCache.get(key);
  const palette=SHIP_COLORS[color],shapes=[];
  const poly=(points,fill,stroke='#849da2',lineWidth=.45,detail=false)=>shapes.push({kind:'poly',points,fill,stroke,lineWidth,detail});
  const line=(points,stroke='#233944',lineWidth=.6,detail=true)=>shapes.push({kind:'line',points,stroke,lineWidth,detail});
  const dot=(x,y,r,fill,detail=true)=>shapes.push({kind:'dot',x,y,r,fill,detail});
  const mirror=(points,side)=>points.map(([x,y])=>[x*side,y]);
  // Structural spars remain visible between the fuselage and replaceable side pods.
  poly([[-23,-12],[23,-12],[27,19],[-27,19]],'#233b48','#58717a');
  for(const side of [-1,1]){
    const p=(points,...style)=>poly(mirror(points,side),...style);
    const l=(points,...style)=>line(mirror(points,side),...style);
    if(configuration==='freight'){
      p([[17,-21],[29,-20],[36,-11],[36,24],[29,31],[18,24]],'#3f5661','#adbdba',.65);
      p([[20,-16],[28,-16],[32,-10],[32,21],[27,25],[20,21]],palette.paint,palette.light);
      p([[20,-15],[24,-15],[24,22],[20,20]],palette.light,'none');
      for(const y of [-5,7,18])l([[20,y],[32,y]],palette.dark,1.3);
      p([[25,-24],[29,-24],[31,-20],[23,-20]],'#8c9e9e','#c2c7b9');
      dot(side*33,17,.9,'#ecc478');
    }else{
      const combat=configuration==='combat';
      p([[12,-21],[20,-13],[combat?37:32,17],[combat?34:29,27],[19,19],[12,24]],'#4c6873','#a2b8b9',.6);
      p([[18,-9],[combat?32:28,16],[combat?29:26,19],[19,13],[16,3]],palette.paint,palette.light);
      p([[19,-6],[combat?29:26,14],[24,12]],palette.light,'none');
      l([[20,17],[29,22]],'#172d38',1.2);
      if(combat){
        p([[26,-19],[30,-19],[30,15],[26,13]],'#344954','#8da9b1');
        p([[27,-27],[29,-27],[29,-13],[27,-13]],'#b8ccc9','#607d87');
        l([[27.8,-26],[27.8,-17]],'#d2f2e9',.6);
      }else{
        p([[23,-8],[26,-7],[27,10],[23,8]],'#223e4b','#7e9ba1');
      }
      dot(side*(combat?34:29),19,1,'#f3c980');
    }
    // Twin armored engines, recessed grilles and small attachment bolts.
    p([[9,7],[18,3],[22,12],[21,30],[17,35],[10,32]],'#3a525f','#91aeb3',.65);
    p([[11,11],[16,8],[18,14],[18,26],[11,26]],'#142c39','#617f8b');
    for(let i=0;i<5;i++)l([[12,13+i*2.3],[17,13+i*2.3]],'#7295a0',.65);
    p([[11,27],[19,27],[18,32],[12,32]],'#112635','#91aeb3');
    p([[12,29],[18,29],[17.5,31],[12.5,31]],'#9cf4e3','none');
    l([[10,3],[10,16]],palette.light,.85);
    dot(side*20,22,.65,'#e0d9b9');
    dot(side*10,6,.65,'#c7dcda');
  }
  // Broad dorsal armor plates surround a narrow raised cockpit and central spine.
  poly([[0,-44],[7,-31],[10,-15],[15,-4],[13,18],[7,31],[0,35],[-7,31],[-13,18],[-15,-4],[-10,-15],[-7,-31]],'#667f88','#c6d6d1',.7);
  poly([[0,-40],[5,-29],[8,-12],[11,-3],[9,18],[4,28],[0,31]],palette.paint,palette.light,.4);
  poly([[0,-40],[-5,-29],[-8,-12],[-11,-3],[-9,18],[-4,28],[0,31]],palette.dark,palette.light,.4);
  poly([[0,-39],[2,-31],[1,-10],[-1,-10],[-2,-31]],'#d7e3da','none');
  poly([[0,-29],[4,-22],[4,-10],[0,-5],[-4,-10],[-4,-22]],'#143c50','#aaceda',.55);
  poly([[0,-27],[2.7,-22],[2.7,-13],[0,-9]],'#65bdc8','none');
  line([[-3,-20],[3,-20]],'#8ecbd1',.4);
  poly([[-5,-3],[5,-3],[7,11],[4,18],[-4,18],[-7,11]],'#213e4e','#96b5bc',.55);
  poly([[-2,-1],[2,-1],[2,12],[-2,12]],'#70999f','none');
  poly([[-.7,0],[.7,0],[.7,10],[-.7,10]],'#c5fff0','none');
  for(const y of [19,22,25])line([[-4,y],[4,y]],'#102a38',1.1);
  for(const side of [-1,1]){
    line([[side*7,-10],[side*9,-3],[side*8,5]],palette.light,.5);
    poly([[side*8,10],[side*10,10],[side*9.2,17],[side*7.2,17]],'#d8b465','none');
    dot(side*6,2,.55,'#d0deda');
    dot(side*6,15,.55,'#d0deda');
  }
  geometryCache.set(key,shapes);
  return shapes;
}

export function renderPlayerShip(ship={}) {
  const identity=normalizeShipIdentity(ship),shapes=geometry(identity.configuration,identity.color);
  const parts=shapes.map(shape=>shape.kind==='dot'?`<circle cx="${shape.x}" cy="${shape.y}" r="${shape.r}" fill="${shape.fill}"/>`:`<${shape.kind==='poly'?'polygon':'polyline'} points="${shape.points.map(p=>p.join(',')).join(' ')}" fill="${shape.fill||'none'}" stroke="${shape.stroke||'none'}" stroke-width="${shape.lineWidth}" stroke-linejoin="round" stroke-linecap="round"/>`).join('');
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
  for(const shape of shapes){
    if(!detail&&shape.detail)continue;
    ctx.beginPath();
    if(shape.kind==='dot')ctx.arc(shape.x,shape.y,shape.r,0,Math.PI*2);
    else{shape.points.forEach(([x,y],index)=>index?ctx.lineTo(x,y):ctx.moveTo(x,y));if(shape.kind==='poly')ctx.closePath();}
    if(shape.fill&&shape.fill!=='none'){ctx.fillStyle=shape.fill;ctx.fill();}
    if(shape.stroke&&shape.stroke!=='none'){ctx.strokeStyle=shape.stroke;ctx.lineWidth=shape.lineWidth;ctx.stroke();}
  }
  ctx.restore();
}
