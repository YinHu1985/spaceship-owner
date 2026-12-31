/** Creature anatomy is built in the combat plane. Pose the same geometry at
 * rest for the guide. All motion comes from simulation age, never wall time. */
import { paintCanvas, shapeSvg } from './ui/views/fleet-paint.js';

const TAU=Math.PI*2;
const shape=(points,fill,stroke,width=1)=>({points,fill,stroke,width});
const path=(points,stroke,width=1)=>({...shape(points,null,stroke,width),open:true});
const eye=(x,y,rx,ry,fill,stroke,width=1)=>({kind:'ellipse',x,y,rx,ry,fill,stroke,width});
const point=(a,r)=>[Math.sin(a)*r,Math.cos(a)*r];

// A pair of layered fins folds against the shell as the muscles contract.
// The tail oscillation lags by one joint to carry the wave to the tip.
function skate(age,boss,charge,quality) {
  const parts=[],sway=Math.sin(age*4),tip=45+7*sway-13*charge;
  const glow=charge>.56?'#ffe19c':'#9effca';
  const joints=Array.from({length:7},(_,i)=>[i*1.9*Math.sin(age*4-i*.68),-12-i*7]);
  parts.push(path(joints,'#091d20',6),path(joints,'#3a887d',3),eye(...joints.at(-1),2,3,glow));
  for (const side of [-1,1]) {
    const mirror=points=>points.map(([x,y])=>[x*side,y]);
    const wing=[tip,-13+6*sway-24*charge];
    parts.push(shape(mirror([[9,20],[23,12],[tip-5,0],wing,[tip-9,-10],[23,-14],[7,-25]]),
      '#184349','#95ccb7',1.8));
    parts.push(shape(mirror([[10,-16],wing,[tip-10,-1],[20,5],[7,16]]),'#2a766c'));
    parts.push(shape(mirror([[12,15],[23,6],wing,[tip-5,0],[21,13]]),'body'));
    if(quality) for (let i=0;i<3;i++) parts.push(path(mirror([
      [13,-7+i*7],[tip-7-i*3,-12+5*sway-16*charge+i*4],
    ]),'#96e3bd',1.2));
    parts.push(shape(mirror([[9,-4],[21,7],[21,24],[15,33],[17,18],[7,11]]),'#17353c','edge',1.2));
    if (boss) {
      const whisker=Array.from({length:8},(_,i)=>[18+2.45*i+Math.sin(age*3-i*.8)*i,8+i*5]);
      parts.push(path(mirror(whisker),'#1e5552',3),path(mirror(whisker),glow,1));
      parts.push(eye(side*whisker[7][0],whisker[7][1],2,3,glow));
      parts.push(shape(mirror([[12,-10],[22,-24],[35,-37+6*sway],[28,-12],[15,1]]),'#297269','edge',1.3));
      for(let i=0;i<3;i++){
        const y=-18+i*8;
        parts.push(shape(mirror([[7,y],[22,y-8],[18,y+3],[10,y+9]]),'dark','#ccdfbd',1.1));
        parts.push(path(mirror([[12,y+4],[16,y],[19,y-4]]),glow,.9));
      }
      parts.push(shape(mirror([[14,11],[20,19],[16,35],[11,42],[12,26]]),'#dfdcab','#573827'));
    }
    for (let i=0;i<3;i++) parts.push(eye((21+i*6)*side,5-i*4,1.6,1.6,glow));
  }
  parts.push(shape([[0,-35],[12,-19],[16,6],[11,23],[0,29],[-11,23],[-16,6],[-12,-19]],
    '#12353a','#081d26',2));
  for(let i=0;i<4;i++){
    const y=i*10-26,w=i*2+5;
    parts.push(shape([[-w,y],[0,y-6],[w,y],[w+2,y+11],[0,y+6],[-w-2,y+11]],
      i%2?'dark':'body','edge',1.1));
    parts.push(path([[-w+1,y+3],[0,y],[w-1,y+3]],'#c6e9ca',1));
  }
  parts.push(eye(0,14,11,10,'#376960','#7ca69c'),eye(0,12,5+charge*4,8,glow),eye(0,13,1.7,5,'#172735'));
  for(const side of [-1,1])parts.push(eye(10*side,16,2.5,3,'#ffc474'));
  return parts;
}

function geode(age,boss,charge,quality) {
  const parts=[],n=boss?8:5, pulse=Math.sin(age*4);
  const inner=15+1.5*pulse+4*charge;
  const flare=charge>.6?'#fff7c6':'#c5fcff';
  if(boss){
    parts.push(eye(0,0,39,39,null,'#bcabff99',1),eye(0,0,24,24,null,'#aff9ff80',1.5));
    for(let i=0;i<4;i++){
      const a=i*TAU/4-age*.37;
      parts.push(shape([point(a-.32,48),point(a,57),point(a+.32,48),point(a,53)],'#9875f0','#caccff',1));
      parts.push(shape([point(a,48),point(a+.09,43),point(a,37),point(a-.09,43)],'#78d5f8'));
    }
  }
  // Two counter-rotating rings, with a three-facet cut on each large shard.
  for(let i=0;i<n;i++){
    const a=i*TAU/n+age*.72;
    const far=42+5*Math.sin(age*3+i*1.8)+charge*7;
    const root=point(a,inner+6), tip=point(a,far), l=point(a-.24,31), r=point(a+.24,31);
    parts.push(shape([l,tip,r,root],'#543ab5','#c9caff',1.4));
    parts.push(shape([l,tip,root],i%2?'body':'#ac8fff'),shape([r,tip,root],'#3d478c'));
    parts.push(path([l,tip,root],flare,1.1));
    if(quality || boss) {
      const b=i*TAU/n-age*.57;
      parts.push(shape([point(b,24),point(b-.1,19),point(b,15),point(b+.1,19)],'#99efff'));
    }
  }
  const vertices=Array.from({length:6},(_,i)=>point(TAU*i/6-age*.31,inner));
  parts.push(shape(vertices,'#212445','#f4dbff',1.2));
  for(let i=0;i<6;i++)parts.push(shape([vertices[i],vertices[(i+1)%6],[0,0]],
    ['dark','#7cd6f6','#b18cfa','#5444a9','body','#6890e8'][i]));
  parts.push(eye(0,0,inner*.51,inner*.51,'#392664','#fce5ff',1.4),
    shape([[0,-8-charge*4],[6,0],[0,8+charge*4],[-6,0]],flare));
  return parts;
}
function geometry(model,age,charge,quality) {
  return (model.family==='beasts'?skate:geode)(age,model.boss,charge,quality);
}
const scaleOf = model => model.boss?1.33:.56;

export function wildlifeSvg(model,colors) {
  const body=geometry(model,.35,0,true).map(part=>{
    if (part.points) part.points=part.points.map(([x,y])=>[x.toFixed(1),y.toFixed(1)]);
    return shapeSvg(part,colors);
  }).join('');
  return `<g transform="scale(${scaleOf(model)})">${body}</g>`;
}
export function drawWildlife(ctx,e,model,colors,quality) {
  const scale=scaleOf(model);
  ctx.save();
  if (model.boss && e.family==='beasts') ctx.rotate(e.heading||0);
  ctx.scale(scale,scale);
  if (e.attackPhase==='spikes') {
    ctx.save();
    ctx.rotate(-e.spikeHeading);
    for(let i=-(e.boss?2:1);i<=(e.boss?2:1);i++){
      ctx.save();ctx.rotate(-i*.25);
      ctx.strokeStyle='#ffd59a';ctx.fillStyle='#ffecad';
      ctx.lineWidth=1.7/scale;
      ctx.setLineDash([5/scale,6/scale]);
      ctx.beginPath();ctx.moveTo(0,42);ctx.lineTo(0,42+(28+68*e.charge)/scale);ctx.stroke();
      ctx.fillRect(-2/scale,44+8/scale,4/scale,9/scale);
      ctx.restore();
    }
    ctx.restore();
  }
  paintCanvas(ctx,geometry(model,e.age||0,e.charge||0,quality),colors);
  if(e.attackPhase==='cooling'){
    ctx.strokeStyle='#94fcca';ctx.lineWidth=2;ctx.setLineDash([7,5]);
    ctx.beginPath();ctx.arc(0,0,50,0,TAU);ctx.stroke();
  }
  ctx.restore();
}

export function drawWildHazard(ctx,hazard) {
  const split=hazard.kind==='split', firing=hazard.phase==='firing';
  const length=Math.hypot(hazard.toX-hazard.x,hazard.toY-hazard.y);
  ctx.save();ctx.translate(hazard.x,hazard.y);
  ctx.rotate(Math.atan2(hazard.toY-hazard.y,hazard.toX-hazard.x));
  ctx.fillStyle=split?(firing?'#ba6dffae':'#a773e834'):'#ff7d4227';
  const half=hazard.width/2;
  ctx.fillRect(0,-half,length,hazard.width);
  ctx.strokeStyle=split?'#e5caff':'#ffb47b';
  ctx.lineWidth=2;
  if(!firing)ctx.setLineDash([10,8]);
  ctx.beginPath();
  for(const y of [-half,half]){ctx.moveTo(0,y);ctx.lineTo(length,y);}
  ctx.stroke();ctx.setLineDash([]);
  if(split){
    if(firing){ctx.fillStyle='#f9eeff';ctx.fillRect(0,-3,length,6);}
    ctx.fillStyle='#feebff';ctx.beginPath();ctx.arc(0,0,firing?9:5,0,TAU);ctx.fill();
  }else{
    for(let x=24;x+14<length;x+=82){
      ctx.beginPath();ctx.moveTo(x,-8);ctx.lineTo(x+12,0);ctx.lineTo(x,8);ctx.stroke();
    }
  }
  ctx.restore();
}

export function drawCrystalSpike(ctx,b,ink) {
  ctx.save();ctx.translate(b.x,b.y);ctx.rotate(Math.atan2(-b.vx,b.vy));ctx.scale(ink,ink);
  paintCanvas(ctx,[shape([[0,-12],[6,-3],[0,9],[-6,-3]],'#f9a765','#311732',2),
    shape([[0,-11],[0,8],[-4,-3]],'#fff4c5')],{});
  ctx.restore();
}

export function drawWildBurst(ctx,effect,quality) {
  const crystal=effect.family==='crystal';
  const t=1-effect.life/effect.duration;
  const n=(effect.boss?16:8)*(quality?1:.5);
  ctx.save();ctx.translate(effect.x,effect.y);
  ctx.globalAlpha=1-t*t;
  const extent=effect.boss?124:54;
  for(let i=0;i<n;i++){
    const a=TAU*i/n, radius=extent*(1-(1-t)**2)*(.78+.2*Math.sin(i*2));
    ctx.save();ctx.rotate(a);ctx.translate(0,radius);ctx.rotate(i+t*(i%2?4:-4));
    const size=(effect.boss?12:6)*(1-t*.7);
    ctx.scale(size,size);
    if(crystal){
      paintCanvas(ctx,[shape([[0,-2],[.6,0],[0,1],[-.6,0]],'#8664de','#eae9ff',.1),
        shape([[0,-2],[.6,0],[0,1]],'#91f4ff')],{});
    }else{
      ctx.fillStyle=i%2?'#acffa5':'#4cd8a9';ctx.beginPath();ctx.ellipse(0,0,.4,.9,0,0,TAU);ctx.fill();
    }
    ctx.restore();
  }
  ctx.strokeStyle=crystal?'#c9c3ff':'#95f6cb';ctx.lineWidth=2;
  ctx.beginPath();ctx.arc(0,0,extent*.58*t,0,TAU);ctx.stroke();
  ctx.restore();
}
