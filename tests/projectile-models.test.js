import test from 'node:test';
import assert from 'node:assert/strict';
import { drawHostileProjectile, drawCrystalSpike, drawMissile } from '../src/combat-effects.js';
import { drawBarrage } from '../src/ui/views/combat-signals.js';
import { fleetMesh, hullFinish, meshSpan } from '../src/ui/views/fleet-models.js';
import { createRasterizer } from '../src/ui/views/fleet-raster.js';
import { createFlightStage } from '../src/ui/views/flight-stage.js';

test('hostile projectiles have shaded depth and preserve a hollow flak centre',()=>{
  const render=createRasterizer(),paint=hullFinish(0,true);
  const ids=['kinetic','light','beam','crystal','mine','barrage-kinetic','barrage-beam',
    'missile-light','missile-medium','missile-torpedo'];
  for(const kind of ids){
    const mesh=fleetMesh('bolt-'+kind);
    const depth=mesh.vertices.filter((_,i)=>i%3===2);
    assert.ok(mesh.vertices.every(Number.isFinite),kind);
    assert.ok(Math.max(...depth)-Math.min(...depth)>2,kind);
    const project=heading=>render(mesh,paint,{pitch:.12,heading},61,meshSpan(mesh),false).pixels;
    const pixels=project(0);
    assert.notDeepEqual(pixels,project(Math.PI),kind);
    assert.equal(pixels[(30*61+30)*4+3],kind==='light'?0:255,kind);
  }
});

test('armed mine keeps a 7 px casing and emissive red band around the detonator',()=>{
  const mesh=fleetMesh('bolt-mine'),render=createRasterizer();
  assert.equal(mesh.extent,7);
  const {pixels}=render(mesh,hullFinish(0,true),{},81,16,false);
  const redAt=x=>{
    const i=(40*81+40+x)*4;
    return pixels[i]>230&&pixels[i+1]<135&&pixels[i+2]<125;
  };
  assert.ok(redAt(0)&&!redAt(18)&&redAt(28));
});

function recorder() {
  const calls=[];
  const ctx=new Proxy({},{
    get(target,key){return target[key]??((...args)=>calls.push([key,...args]));},
  });
  return {ctx,calls,stage:{projectile(_,id,heading,scale=1){calls.push(['model',id,heading,scale]);}}};
}
const shot=Object.freeze({x:111,y:372,vx:300,vy:400,r:4,type:'kinetic',friendly:false});

test('hostile rounds follow velocity, with charge and overdrive cues independent of quality',()=>{
  for(const quality of [true,false]){
    for(const [extra,kind] of [[{heavy:true},'kinetic'],[{light:true},'light'],
      [{type:'beam',source:'occupation',r:8},'beam'],[{crystalSpike:true},'crystal']]){
      const {ctx,calls,stage}=recorder();
      const round=Object.freeze({...shot,...extra});
      if(round.crystalSpike)drawCrystalSpike(ctx,round,1.25,stage);
      else drawHostileProjectile(ctx,round,'#ffcb7b',quality,1.25,stage);
      const heading=Math.atan2(-shot.vx,shot.vy);
      assert.deepEqual(calls.find(([op])=>op==='translate'),['translate',shot.x,shot.y]);
      assert.deepEqual(calls.find(([op])=>op==='rotate'),['rotate',heading]);
      assert.deepEqual(calls.find(([op])=>op==='model'),['model','bolt-'+kind,heading,extra.source?2.5:1.25]);
      if(round.heavy)assert.ok(calls.some(([op,x,y])=>op==='lineTo'&&x===shot.x+15&&y===shot.y));
      assert.equal(calls.at(-1)[0],'restore');
    }
  }
  const {ctx,calls}=recorder();
  drawCrystalSpike(ctx,shot,1);
  assert.ok(calls.some(([op,x,y])=>op==='lineTo'&&x===0&&y===9));
});

test('hostile missile meshes retain exhaust, torpedo markers and screen-aligned health',()=>{
  for(const missileClass of ['light','medium','torpedo']){
    const {ctx,calls,stage}=recorder();
    const b=Object.freeze({...shot,type:'missile',missileClass,hp:20,maxHp:40});
    drawMissile(ctx,b,false,1,stage);
    const model=calls.find(([op])=>op==='model');
    assert.equal(model[1],'bolt-missile-'+missileClass);
    const angle=calls.reduce((a,[op,x])=>op==='rotate'?a+x:a,0);
    for(const heading of [angle,model[2]]){
      assert.ok(Math.abs(Math.sin(heading)+.6)<1e-6);
      assert.ok(Math.abs(Math.cos(heading)-.8)<1e-6);
    }
    assert.ok(calls.some(([op,x,y])=>op==='lineTo'&&x===0&&y>10));
    const warnings=calls.filter(([op,x,y])=>op==='lineTo'&&Math.abs(x)===20&&y===-14);
    assert.equal(warnings.length,missileClass==='torpedo'?2:0);
    const len=missileClass==='torpedo'?30:20;
    assert.deepEqual(calls.at(-1),['fillRect',b.x-len/2,b.y-len-2,len/2,3]);
    calls.length=0;
    drawMissile(ctx,{...b,friendly:true},true,1,stage);
    assert.ok(!calls.some(([op])=>op==='model'));
  }
});

test('the entire survival fan shares two cached spheres and preserves its 5 px hit radius',()=>{
  let tiles=0;
  const stage=createFlightStage({ownerDocument:{createElement(){
    tiles++;
    return {getContext:()=>({
      createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){},
    })};
  }}});
  const {ctx,calls}=recorder();
  stage.begin({simTick:1},false,.5);
  for(let i=0;i<100;i++)drawBarrage(ctx,{...shot,r:5,vx:i*10-500,type:i%2?'beam':'kinetic'},'#eda1ff',1.5,stage);
  assert.equal(tiles,2);
  assert.equal(calls.filter(([op,x,y,r])=>op==='arc'&&x===shot.x&&y===shot.y&&r===5).length,100);
  const draws=calls.filter(([op])=>op==='drawImage');
  assert.equal(draws.length,100);
  assert.equal(new Set(draws.map(([,tile])=>tile)).size,2);
  stage.dispose();
});
