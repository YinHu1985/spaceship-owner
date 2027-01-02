// Render after changing any aircraft, hardware, material or paint definition.
// All PNGs ship with the game. Opening a catalog never runs the 3D renderer.
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { HULL_TYPES } from '../src/hull-types.js';
import { SHIP_COLORS } from '../src/ship-identity.js';
import { ENEMY_MODELS, ENEMY_RANKS, WILD_MODELS } from '../src/enemy-types.js';
import { HULLS, FITTINGS } from '../src/ui/views/fleet-geometry.js';
import { fleetMesh, hullFinish, enemyHullModel, pilotModel } from '../src/ui/views/fleet-models.js';
import { createRasterizer } from '../src/ui/views/fleet-raster.js';

const out=new URL('../src/assets/fleet/', import.meta.url);
mkdirSync(out,{recursive:true});
const raster=createRasterizer();
const crcTable=Uint32Array.from({length:256},(_,i)=>{
  for(let bit=0;bit<8;bit++)i=(i>>>1)^(i&1?0xedb88320:0);
  return i;
});
function chunk(type,data) {
  const buf=Buffer.alloc(12+data.length);
  buf.writeUInt32BE(data.length);
  buf.write(type,4);
  data.copy(buf,8);
  let crc=-1;
  for(const b of buf.subarray(4,-4))crc=crcTable[(crc^b)&255]^(crc>>>8);
  buf.writeUInt32BE((~crc)>>>0,buf.length-4);
  return buf;
}
function png(size,pixels) {
  const head=Buffer.alloc(13);
  head.writeUInt32BE(size);head.writeUInt32BE(size,4);
  head[8]=8;head[9]=6;
  const stride=4*size,body=Buffer.alloc(size*(stride+1));
  for(let y=0;y<size;y++){
    const row=y*(stride+1);
    body[row]=1;
    for(let i=0;i<stride;i++)body[row+1+i]=pixels[y*stride+i]-(i<4?0:pixels[y*stride+i-4]);
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',head),
    chunk('IDAT',deflateSync(body,{level:9})),chunk('IEND',Buffer.alloc(0))]);
}
let count=0;
function bake(file,id,color,size,span,pitch=.22,yaw=0) {
  const samples=3;
  const {pixels}=raster(fleetMesh(id),hullFinish(color,typeof color==='number'),{pitch,yaw},size*samples,span);
  const outPixels=Buffer.alloc(size*size*4);
  // Downsample with coverage weighting to keep bright edges on transparency.
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    let r=0,g=0,b=0,n=0;
    for(let j=0;j<samples;j++)for(let i=0;i<samples;i++){
      const k=((y*samples+j)*size*samples+x*samples+i)*4;
      if(!pixels[k+3])continue;
      r+=pixels[k];g+=pixels[k+1];b+=pixels[k+2];n++;
    }
    if(!n)continue;
    const k=(y*size+x)*4;
    outPixels[k]=r/n&252;outPixels[k+1]=g/n&252;outPixels[k+2]=b/n&252;
    outPixels[k+3]=Math.round(n*255/(samples*samples));
  }
  writeFileSync(new URL(file+'.png',out),png(size,outPixels));
  count++;
}
bake('drone','drone','teal',128,26);
for(const id of Object.keys(HULL_TYPES))for(const paint of Object.keys(SHIP_COLORS))
  bake(id+'-'+paint,id,paint,224,166,.33);
for(const {id,boss} of Object.values(ENEMY_MODELS)){
  const {extent,turret,rotor}=HULLS[id],model=enemyHullModel(id);
  for(const {index} of ENEMY_RANKS){
    bake('enemy-'+id+'-'+index,model,index,boss?192:128,extent*2,.18,pilotModel(model)?Math.PI:0);
    if(turret||rotor){
      const part=id+(turret?'-head':'-rotor');
      bake(part+'-'+index,part,index,boss?192:128,extent*2,.13);
    }
  }
}
for(const kind of Object.keys(FITTINGS))if(kind!=='tag')bake('part-'+kind,'part-'+kind,0,80,40,.13);
for(const {id,boss} of Object.values(WILD_MODELS))for(const {index} of ENEMY_RANKS)
  bake('enemy-'+id+'-'+index,id,index,boss?192:128,fleetMesh(id).span,.26);
console.log('Rendered '+count+' fleet textures.');
