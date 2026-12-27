import { createBattleEnvironment, getSurfacePatches } from './battle-environment-data.js';
import { drawFlybyLayers } from './battle-parallax.js';
import { COMBAT_WIDTH as VIEW_WIDTH, COMBAT_HEIGHT as VIEW_HEIGHT } from './combat-world.js';
export { createBattleEnvironment, getSurfacePatch, getSurfacePatches } from './battle-environment-data.js';

const time=value=>Number.isFinite(value)?Math.max(0,value):0;

function polygon(ctx,points){ctx.beginPath();points.forEach(([x,y],index)=>index?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();}
function stationOutline(ctx,w,h){
  polygon(ctx,[[30,0],[w-54,0],[w-22,32],[w-22,76],[w,100],[w,h-72],[w-26,h-48],[w-26,h-22],[w-50,h],[64,h],[40,h-24],[40,h-62],[0,h-98],[0,62],[30,34]]);
}
function coastOutline(ctx,w,h){
  // Broad coves remain outside the central hardstand; all gameplay support bounds are unchanged.
  const curve=(...points)=>ctx.bezierCurveTo(...points.map((coordinate,index)=>coordinate*(index%2?h:w)));
  ctx.beginPath();ctx.moveTo(.15*w,.06*h);
  curve(.27,-.015,.34,.07,.46,.025);curve(.54,.005,.6,.09,.72,.075);
  curve(.82,.08,.8,.16,.91,.2);curve(.87,.29,1,.29,.98,.44);
  curve(1,.53,.91,.55,.94,.66);curve(.89,.7,.91,.82,.81,.86);
  curve(.72,.85,.69,.98,.56,.98);curve(.44,.91,.36,1,.27,.9);
  curve(.22,.82,.11,.83,.1,.74);curve(.02,.68,.09,.61,.015,.52);
  curve(.06,.42,.005,.32,.07,.25);curve(.045,.14,.16,.17,.15,.06);ctx.closePath();
}
// Local to the scrolling deck. The light direction matches the hull renderer.
function wash(ctx,w,h,lit,mid,shade){
  const g=ctx.createLinearGradient?.(0,0,w,h);
  if(!g?.addColorStop)return mid;
  g.addColorStop(0,lit);g.addColorStop(.48,mid);g.addColorStop(1,shade);
  return g;
}

function drawStation(ctx,patch,quality,baked){
  const {width:w,height:h,variant}=patch;
  // A stepped sidewall under the rim, in shadow below the landing deck.
  ctx.save();ctx.translate(patch.x+5,patch.y+11);stationOutline(ctx,w,h);ctx.fillStyle='#04080de0';ctx.fill();ctx.restore();
  ctx.save();ctx.translate(patch.x+3,patch.y+7);stationOutline(ctx,w,h);ctx.fillStyle='#111c28';ctx.fill();
  ctx.strokeStyle='#293746';ctx.lineWidth=1.5;ctx.stroke();ctx.restore();
  ctx.save();ctx.translate(patch.x,patch.y);
  stationOutline(ctx,w,h);ctx.fillStyle=wash(ctx,w,h,'#526069','#283744','#1c2532');ctx.fill();
  ctx.strokeStyle=wash(ctx,w,h,'#92958b','#415060','#202c3a');ctx.lineWidth=2;ctx.stroke();
  ctx.save();stationOutline(ctx,w,h);ctx.clip();
  ctx.fillStyle='#0c151d';ctx.fillRect(11,11,w-22,h-22);
  ctx.fillStyle=wash(ctx,w,h,'#35414b','#1b2932','#121923');ctx.fillRect(13,14,w-26,h-28);
  // Cargo road is also the guaranteed vehicle movement area.
  const roadY=h*.48;
  ctx.fillStyle='#0e1822';ctx.fillRect(0,roadY-48,w,97);
  ctx.fillStyle=wash(ctx,w,h,'#39444b','#26343c','#192430');ctx.fillRect(0,roadY-43,w,86);
  ctx.fillStyle='#060b1638';ctx.fillRect(0,roadY-43,w,7);
  for(const dy of [-26,19])ctx.fillRect(0,roadY+dy,w,7);
  ctx.strokeStyle='#71827a44';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(0,roadY-43);ctx.lineTo(w,roadY-43);ctx.moveTo(0,roadY+43);ctx.lineTo(w,roadY+43);ctx.stroke();
  ctx.fillStyle='#83938a4a';for(let x=25;x<w;x+=50)ctx.fillRect(x,roadY-1,20,2);
  // Panel joints and inset machinery are static and bounded, even at high speed.
  if(quality){
    ctx.strokeStyle='#43525c66';ctx.lineWidth=1;
    for(let x=32;x<w-20;x+=72)for(let y=28;y<h-22;y+=74){
      if(y+62<roadY-48||y>roadY+48){
        ctx.fillStyle='#060e175c';ctx.fillRect(x+2,y+3,60,62);
        ctx.fillStyle='#26343f';ctx.fillRect(x,y,60,62);ctx.strokeRect(x,y,60,62);
        ctx.fillStyle='#8ba3b33e';ctx.fillRect(x+1,y+1,58,1.5);ctx.fillRect(x+5,y+5,3,3);ctx.fillRect(x+49,y+50,3,3);
        if(baked){
          ctx.fillStyle='#0c172268';ctx.fillRect(x+6,y+48,30,5);
          ctx.fillStyle='#7785914a';ctx.fillRect(x+6,y+54,30,1);
        }
      }
    }
    ctx.strokeStyle='#66706b66';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(14,90);ctx.lineTo(29,90);ctx.lineTo(29,h-42);ctx.lineTo(w-65,h-42);ctx.stroke();
    ctx.strokeStyle='#171e25';ctx.lineWidth=2;ctx.stroke();
    for(let i=0;i<3;i++){
      const x=w-92,y=28+i*17;ctx.fillStyle='#101923';ctx.fillRect(x,y,49,11);ctx.fillStyle='#354651';ctx.fillRect(x+4,y+2,41,2);
    }
    ctx.fillStyle='#62748230';ctx.fillRect(57,h-92,52,35);ctx.strokeStyle='#89917c50';ctx.strokeRect(61,h-88,44,27);
    ctx.fillStyle='#0e1822';ctx.fillRect(w-100,h-105,55,42);ctx.fillStyle='#374750';ctx.fillRect(w-94,h-100,43,31);
    ctx.fillStyle='#779bbd38';ctx.fillRect(w-89,h-94,33,5);
  }
  if(baked){
    // Brushed finish and transverse expansion joints are painted once.
    for(let i=0;i<135;i++){
      ctx.fillStyle=i%3?'#b7d3da0a':'#000a1112';
      ctx.fillRect((i*113+variant*43)%w,i*89%h,8+i*17%47,1);
    }
    for(let x=47+variant*12;x<w;x+=81){
      ctx.fillStyle='#07122163';ctx.fillRect(x,roadY-42,2,84);
      ctx.fillStyle='#9db7c724';ctx.fillRect(x+2,roadY-42,1,84);
    }
    ctx.fillStyle=wash(ctx,w,h,'#ffc7840c','#bbcaff00','#0007163a');
    ctx.fillRect(0,0,w,h);
  }
  ctx.restore();
  ctx.strokeStyle='#87918c55';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(41,10);ctx.lineTo(w-64,10);ctx.moveTo(72,h-10);ctx.lineTo(w-66,h-10);ctx.stroke();
  ctx.fillStyle='#a0a07888';for(let i=0;i<4;i++){ctx.fillRect(40+i*12,18,5,3);ctx.fillRect(w-55,h-86-i*13,3,5);}
  ctx.fillStyle=variant%2?'#82a4a57a':'#bd9c6f72';ctx.fillRect(w-30,107,3,21);ctx.fillRect(3,h-130,3,21);
  ctx.restore();
}

// A seamless relief tile shared by all coastlines. Build it once, with
// several scales of variation and a directional slope facing the light.
const hillTiles=new WeakMap();
function drawHills(ctx,w,h){
  const doc=ctx.canvas?.ownerDocument;
  if(!doc?.createElement||!ctx.createPattern)return;
  let tile=hillTiles.get(doc);
  if(!tile){
    tile=doc.createElement('canvas');
    const size=256,mask=size-1;
    tile.width=tile.height=size;
    const layer=tile.getContext('2d');
    if(!layer)return;
    const image=layer.createImageData(size,size),heights=new Float32Array(size*size);
    const values=new Float32Array(size*size);
    let seed=127;
    for(let i=0;i<values.length;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      values[i]=seed/4294967296-.5;
    }
    for(let step=32;step>=1;step/=2){
      const weight=Math.sqrt(step);
      for(let y=0;y<size;y++){
        const a=y-y%step,b=(a+step)&mask,v=(y-a)/step;
        for(let x=0;x<size;x++){
          const c=x-x%step,d=(c+step)&mask,u=(x-c)/step;
          const top=values[a*size+c]*(1-u)+values[a*size+d]*u;
          const bottom=values[b*size+c]*(1-u)+values[b*size+d]*u;
          heights[y*size+x]+=weight*(top*(1-v)+bottom*v);
        }
      }
    }
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const i=y*size+x,z=heights[i],slope=z-heights[((y-2)&mask)*size+((x-2)&mask)];
      const light=z*5+slope*15;
      image.data[i*4]=light>0?136:4;
      image.data[i*4+1]=light>0?149:16;
      image.data[i*4+2]=light>0?102:16;
      image.data[i*4+3]=Math.min(118,Math.abs(light)*(light>0?1.05:2.8));
    }
    layer.putImageData(image,0,0);
    hillTiles.set(doc,tile);
  }
  const pattern=ctx.createPattern(tile,'repeat');
  if(pattern){ctx.fillStyle=pattern;ctx.fillRect(0,0,w,h);}
}

function drawCoast(ctx,patch,quality,baked){
  const {width:w,height:h,kind}=patch,ocean=kind==='ocean';
  ctx.save();ctx.translate(patch.x,patch.y);
  // Thin shelves and the coastline communicate an island without bright surf obscuring bullets.
  ctx.save();ctx.translate(-9,-9);coastOutline(ctx,w+18,h+18);ctx.fillStyle='#31515056';ctx.fill();
  ctx.strokeStyle='#76bdb322';ctx.lineWidth=3;ctx.stroke();ctx.restore();
  ctx.save();ctx.translate(4,7);coastOutline(ctx,w,h);ctx.fillStyle='#101d1bd6';ctx.fill();ctx.restore();
  coastOutline(ctx,w,h);ctx.fillStyle=wash(ctx,w,h,'#777760',ocean?'#455044':'#454837','#202f2b');ctx.fill();
  ctx.strokeStyle=wash(ctx,w,h,'#9ea393','#637868','#193132');ctx.lineWidth=1.5;ctx.stroke();
  ctx.save();ctx.translate(8,7);coastOutline(ctx,w-16,h-14);
  ctx.fillStyle=wash(ctx,w,h,'#45523b',ocean?'#263b31':'#303c2c','#142d26');ctx.fill();ctx.restore();
  ctx.save();coastOutline(ctx,w,h);ctx.clip();
  ctx.fillStyle=ocean?'#192f2750':'#1c2b2255';
  for(let i=0;i<5;i++){ctx.beginPath();ctx.ellipse(w*(.17+i*.17),h*(.18+(i%3)*.29),w*.2,h*.12,(i-2)*.4,0,Math.PI*2);ctx.fill();}
  if(baked)drawHills(ctx,w,h);
  const {x,y,width,height}=patch.localSupport;
  // A continuous military hardstand, inset far enough that every supported unit stays ashore.
  ctx.fillStyle='#081815a8';ctx.fillRect(x-3,y-1,width+17,height+18);
  ctx.fillStyle='#27312e';ctx.fillRect(x-8,y-8,width+16,height+16);
  ctx.strokeStyle=wash(ctx,w,h,'#80816c','#465349','#1a2925');ctx.lineWidth=2;ctx.strokeRect(x-8,y-8,width+16,height+16);
  ctx.fillStyle=wash(ctx,w,h,'#50564c','#343e37','#222e2d');ctx.fillRect(x,y,width,height);
  ctx.fillStyle='#09181848';ctx.fillRect(x,y,width,4);ctx.fillRect(x,y,3,height);
  ctx.fillStyle='#67706352';for(let xx=x+12;xx<x+width-5;xx+=34)ctx.fillRect(xx,y+height*.5,13,2);
  if(quality){
    ctx.strokeStyle='#62675a50';for(let yy=y+40;yy<y+height;yy+=46){ctx.beginPath();ctx.moveTo(x,yy);ctx.lineTo(x+width,yy);ctx.stroke();}
    if(baked){
      for(const side of [x+4,x+width-16]){
        ctx.fillStyle='#16231e47';ctx.fillRect(side,y+8,12,height-16);
        ctx.fillStyle='#95947966';
        for(let i=0;i<5;i++)ctx.fillRect(side+2,y+height/2-18+i*9,8,3);
      }
      ctx.fillStyle='#1b252438';for(let i=1;i<4;i++)ctx.fillRect(x+i*width/4,y,1,height);
      ctx.fillStyle='#b2baaa0b';
      for(let i=0;i<96;i++)ctx.fillRect(x+i*73%Math.floor(width-16),y+i*113%Math.floor(height),14,1);
    }
    // Low, non-colliding service buildings frame the clear driveable yard.
    for(let i=0;i<3;i++){
      const bx=x+12+i*43,by=y-37;
      ctx.fillStyle='#101d1a8c';ctx.fillRect(bx+6,by+8,31,20);
      ctx.fillStyle='#182621';ctx.fillRect(bx+3,by+5,31,20);
      ctx.fillStyle='#435048';ctx.fillRect(bx,by,31,20);
      ctx.fillStyle='#788471ac';ctx.fillRect(bx,by,31,2);ctx.fillRect(bx,by,1.5,20);
      ctx.fillStyle='#1e272772';ctx.fillRect(bx+4,by+11,23,4);
    }
    ctx.fillStyle='#71807633';ctx.fillRect(x-19,y+height*.2,5,height*.52);
    ctx.strokeStyle='#7883733d';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(w*.14,h*.26);ctx.lineTo(w*.1,h*.48);ctx.lineTo(w*.17,h*.65);ctx.stroke();
  }
  ctx.restore();ctx.restore();
}

// Sample each layer at simulation time. The extra margin keeps both ends of
// each wrap outside the camera, including at 4× and after a long pause.
const scrollY=(phase,distance,margin)=>(phase+distance)%(VIEW_HEIGHT+2*margin)-margin;

function mist(ctx,x,y,angle,rx,ry,color){
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(rx,ry);
  const gradient=ctx.createRadialGradient(0,0,0,0,0,1);
  if(gradient?.addColorStop){
    gradient.addColorStop(0,color+'17');gradient.addColorStop(.48,color+'0b');gradient.addColorStop(1,color+'00');
    ctx.fillStyle=gradient;ctx.fillRect(-1,-1,2,2);
  }
  ctx.restore();
}

function drawOrbit(ctx,env,t,stars,quality){
  const {palette,hazeX,hazeY,clouds}=env;
  const x=VIEW_WIDTH*hazeX,y=VIEW_HEIGHT*hazeY;
  const light=ctx.createRadialGradient(x,y,10,x,y,VIEW_WIDTH*.95);
  if(light?.addColorStop){
    light.addColorStop(0,palette.haze);light.addColorStop(1,palette.base);
    ctx.fillStyle=light;ctx.fillRect(0,0,VIEW_WIDTH,VIEW_HEIGHT);
  }
  if(quality){
    for(let i=0;i<Math.min(4,clouds.length);i++){
      const c=clouds[i];
      mist(ctx,c.x,scrollY(c.y,t*8,200),c.tilt,c.rx*1.45,c.ry,i===2?'#02070e':palette.dust);
    }
    if(['ion-wake','neutron-reach','gravity-well'].includes(palette.id)){
      // Continuous movement, without jumping the field lines back at a seam.
      const fieldY=10+Math.sin(t*.068)*90;
      ctx.strokeStyle=palette.dust+'12';ctx.lineWidth=1;
      for(let i=0;i<3;i++){
        ctx.beginPath();ctx.ellipse(VIEW_WIDTH/2+i*110,fieldY,400+i*85,220+i*70,-.28,0,Math.PI*2);ctx.stroke();
      }
    }
  }
  // Keep stars behind a station slower than its deck. The open sky has room
  // for faster stellar parallax. Close dust passes above both in drawFlybyLayers.
  const station=env.surface==='station';
  for(let i=0;i<stars.length;i++){
    const star=stars[i];
    if(!quality && i%2 && star.z<.8)continue;
    const near=star.z>.86,far=star.z<.58;
    const speed=station?(near?39:far?7:17):(near?204:far?22:96);
    const yy=scrollY(star.y,t*speed,10);
    ctx.fillStyle=near?'#adc4d96b':far?'#bbd3ea59':'#bfd3e37a';
    ctx.fillRect(star.x,yy,far?1.2:1.5,near?(station?4:7):far?1.2:2.2);
  }
}

// Small broken clusters pass along the margins, leaving the firing lanes quiet.
const ROCK=[[-13,-2],[-6,-10],[5,-9],[12,-3],[9,7],[-5,10],[-11,5]];
const RIDGE=[[-13,-2],[-6,-10],[5,-9],[0,-4]];
const FACET=[[0,-4],[5,-9],[12,-3],[9,7]];
function drawDebris(ctx,env,t){
  for(let i=0;i<Math.min(5,env.clouds.length);i++){
    const c=env.clouds[i],inset=14+c.x*.13;
    const y=scrollY(env.seed%1000+i*210+c.ry,t*82,60);
    ctx.save();ctx.translate(i%2?VIEW_WIDTH-inset:inset,y);
    ctx.rotate(c.tilt*6);ctx.scale(c.rx/165,c.ry/78);
    polygon(ctx,ROCK);ctx.fillStyle='#060a10a8';ctx.fill();
    polygon(ctx,RIDGE);ctx.fillStyle=env.palette.dust+'42';ctx.fill();
    polygon(ctx,FACET);ctx.fillStyle=env.palette.dust+'1c';ctx.fill();
    ctx.translate(18,-20);ctx.scale(.33,.4);polygon(ctx,ROCK);ctx.fillStyle='#080e158f';ctx.fill();
    ctx.restore();
  }
}

// The lower station trusses slide under the solid deck and its ground units.
function drawTrusses(ctx,env,t){
  const span=VIEW_HEIGHT+400;
  for(let i=0;i<2;i++){
    const y=scrollY(env.seed%span+i*span/2,t*env.scrollSpeed*.52,200);
    ctx.save();ctx.translate(i?VIEW_WIDTH-78:78,y);ctx.rotate(i?.21:-.21);
    ctx.fillStyle='#09131cb5';ctx.fillRect(-32,-163,64,326);
    ctx.lineWidth=6;ctx.strokeStyle='#2d404996';ctx.beginPath();
    ctx.moveTo(-27,-163);ctx.lineTo(-27,163);ctx.moveTo(27,-163);ctx.lineTo(27,163);
    ctx.moveTo(-27,-160);
    for(let j=1;j<=8;j++)ctx.lineTo(j%2?27:-27,j*40-160);
    ctx.stroke();
    ctx.fillStyle='#25353ebb';
    for(let j=-1;j<=1;j++)ctx.fillRect(-41,j*152-12,82,24);
    ctx.restore();
  }
}

// A patch moves as a single rigid object. Retain at most one viewport of
// painted scenery per battlefield. No scrolling textures or caches enter the sim.
const surfaceSheets=new WeakMap();
function drawSurface(ctx,patch,quality){
  const paint=patch.kind==='station'?drawStation:drawCoast;
  const document=ctx.canvas?.ownerDocument;
  if(!quality||!document?.createElement)return paint(ctx,patch,quality,false);
  let cache=surfaceSheets.get(ctx);
  if(!cache){cache=new Map();surfaceSheets.set(ctx,cache);}
  const {width,height,kind,variant}=patch,pad=14;
  const key=kind+':'+width+'x'+height+':'+variant;
  let sheet=cache.get(key);
  if(!sheet){
    sheet=document.createElement('canvas');
    sheet.width=width+2*pad;sheet.height=height+2*pad;
    const layer=sheet.getContext('2d');
    if(!layer?.beginPath)return paint(ctx,patch,quality,false);
    paint(layer,{...patch,x:pad,y:pad},true,true);
    if(cache.size>=3)cache.delete(cache.keys().next().value);
    cache.set(key,sheet);
  }
  ctx.drawImage(sheet,patch.x-pad,patch.y-pad);
}

function drawWater(ctx,env,t,quality){
  const ocean=env.surface==='ocean',distance=t*env.scrollSpeed;
  // Deep currents, small wave crests, then the coast at its simulation speed.
  for(let i=0;i<(quality?4:2);i++){
    const c=env.clouds[i];
    mist(ctx,c.x,scrollY(c.y,distance*.35,200),c.tilt,c.rx*1.6,c.ry*1.25,ocean?'#477f92':'#4c8275');
  }
  ctx.strokeStyle=ocean?'#92bdc522':'#99c1b21a';ctx.lineWidth=1.5;ctx.beginPath();
  for(let row=0;row*60<VIEW_HEIGHT+60;row+=quality?1:2){
    const c=env.clouds[row%env.clouds.length],y=scrollY(row*60,distance*.78,30);
    for(let col=0;col*240<VIEW_WIDTH;col++){
      const x=col*240+c.x%180;
      ctx.moveTo(x,y);ctx.lineTo(x+18,y-2);ctx.lineTo(x+c.ry,y+1);
    }
  }
  ctx.stroke();
}

export function drawBattleEnvironment(ctx,environment,elapsed=0,{width=VIEW_WIDTH,height=VIEW_HEIGHT,quality=true,stars=[]}={}){
  const env=environment??createBattleEnvironment(),t=time(elapsed);
  const water=env.surface==='ocean'||env.surface==='land';
  ctx.save();ctx.scale(width/VIEW_WIDTH,height/VIEW_HEIGHT);
  ctx.fillStyle=water?(env.surface==='ocean'?'#091c25':'#122222'):env.palette.base;
  ctx.fillRect(0,0,VIEW_WIDTH,VIEW_HEIGHT);
  if(water)drawWater(ctx,env,t,quality);
  else{
    drawOrbit(ctx,env,t,stars,quality);
    if(quality){
      if(env.surface==='station')drawTrusses(ctx,env,t);
      else drawDebris(ctx,env,t);
    }
  }
  for(const patch of getSurfacePatches(env,t))drawSurface(ctx,patch,quality);
  drawFlybyLayers(ctx,env,t,quality,stars);
  ctx.restore();
}
