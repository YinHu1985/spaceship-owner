import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HULL_TYPES } from '../src/hull-types.js';
import { SHIP_COLORS } from '../src/ship-identity.js';
import { ENEMY_MODELS, ENEMY_RANKS, WILD_MODELS } from '../src/enemy-types.js';
import { enemyArt, drawEnemyHull } from '../src/enemy-art.js';
import { renderPlayerShip } from '../src/player-art.js';
import { createMesh } from '../src/ui/views/space-mesh.js';
import { createRasterizer } from '../src/ui/views/fleet-raster.js';
import { fleetMesh, hullFinish, enemyHullModel, wildlifeMesh } from '../src/ui/views/fleet-models.js';
import { createFlightAttitudes, enemyHeading } from '../src/ui/views/flight-attitude.js';
import { createFlightStage } from '../src/ui/views/flight-stage.js';
import { inspectionModel, inspectionSpan } from '../src/ui/views/inspection-model.js';
import { inspectShip, inspectionDetails } from '../src/ui/views/hull-inspection.js';

const models={...ENEMY_MODELS,...WILD_MODELS};
const ships=Object.keys(HULL_TYPES),enemies=Object.keys(models);
test('recognition lists reference existing local transparent textures at every paint and rank',()=>{
  const paths=new Set();
  function check(html){
    assert.doesNotMatch(html,/<canvas|undefined|NaN/);
    const refs=[...html.matchAll(/(?:src|href)="(\.\/src\/assets\/fleet\/[\w-]+\.png)"/g)];
    assert.ok(refs.length);
    for(const [,path] of refs){
      if(paths.has(path))continue;
      paths.add(path);
      const image=readFileSync(new URL('../'+path,import.meta.url));
      assert.equal(image.readUInt32BE(0),0x89504e47);
      assert.equal(image.readUInt32BE(16),image.readUInt32BE(20));
      assert.equal(image[25],6); // RGBA
    }
  }
  for(const hullType of ships)for(const color of Object.keys(SHIP_COLORS))check(renderPlayerShip({hullType,color}));
  for(const id of enemies)for(const {index} of ENEMY_RANKS)check(enemyArt(id,index));
  assert.ok(paths.size>=ships.length*Object.keys(SHIP_COLORS).length+enemies.length*ENEMY_RANKS.length);
  assert.match(inspectShip({hullType:'carrier',color:'ivory'}),/data-inspect-type="carrier" data-paint="ivory"/);
  for(const id of enemies){
    const info=inspectionDetails({inspectEnemy:id,rank:'5'});
    assert.equal(info.id,id);
    assert.equal(info.color,5);
    assert.ok(info.hostile);
  }
});

test('fins and crystals articulate in 3D within a fixed tile without changing the inspection model',()=>{
  for(const id of Object.keys(WILD_MODELS)){
    const rest=fleetMesh(id),before=rest.vertices.slice();
    const moving=wildlifeMesh(id,1.1),charged=wildlifeMesh(id,1.1,1);
    assert.notDeepEqual(moving.vertices,before,id);
    assert.notDeepEqual(charged.vertices,moving.vertices,id);
    for(const pose of [rest,moving,charged]){
      assert.equal(pose.span,rest.span,id);
      assert.ok(pose.extent<pose.span/2,id);
      assert.ok(pose.faces.every(f=>Number.isFinite(f.nx+f.ny+f.nz)),id);
    }
    assert.deepEqual(inspectionModel({id,hostile:true}).vertices,before,id);
  }
});

test('crystal fans and refraction use distinct charge colours, and both families shed solid fragments',()=>{
  const fan=wildlifeMesh('geode',.3,1),beam=wildlifeMesh('geode',.3,1,true);
  assert.ok(fan.faces.some(f=>f.mat==='goldGlow'));
  assert.ok(!beam.faces.some(f=>f.mat==='goldGlow'));
  assert.ok(beam.faces.some(f=>f.mat==='violetGlow'));
  for(const id of ['crystal-prism','shed-scale']){
    const mesh=fleetMesh(id);
    const z=mesh.vertices.filter((_,i)=>i%3===2);
    assert.ok(Math.min(...z)<0&&Math.max(...z)>0,id);
  }
});

test('every flight model has depth, a finite inspection volume and a visible side and underside',()=>{
  const raster=createRasterizer();
  for(const hostile of [false,true])for(const id of hostile?enemies:[...ships,'drone']){
    const mesh=inspectionModel({id,hostile}),span=inspectionSpan(mesh);
    assert.ok(mesh.vertices.every(Number.isFinite),id);
    assert.ok(Number.isFinite(span)&&span>0,id);
    const z=mesh.vertices.filter((_,i)=>i%3===2);
    assert.ok(Math.max(...z)-Math.min(...z)>1,id);
    const paint=hullFinish(hostile?3:'teal',hostile);
    const project=pitch=>raster(mesh,paint,{pitch,yaw:.6},96,span).pixels;
    const top=project(0),side=project(Math.PI/2),bottom=project(Math.PI);
    for(const pixels of [top,side,bottom]){
      let visible=0;
      for(let i=3;i<pixels.length;i+=4)if(pixels[i])visible++;
      assert.ok(visible>55,id);
    }
    assert.notDeepEqual(top,side,id);
    assert.notDeepEqual(top,bottom,id);
    assert.strictEqual(fleetMesh(enemyHullModel(id)),fleetMesh(enemyHullModel(id)));
  }
});

test('depth, not triangle creation order, determines which plate can be seen',()=>{
  const render=createRasterizer();
  const stack=createMesh();
  stack.box(0,0,3,8,8,1,'amber');
  stack.box(0,0,-3,8,8,1,'light');
  const mesh=stack.finish();
  const offset=4*(25*51+25);
  const center=pitch=>Array.from(render(mesh,hullFinish('teal'),{pitch},51,16).pixels.slice(offset,offset+4));
  assert.deepEqual(center(0),[255,179,93,255]);
  assert.deepEqual(center(Math.PI),[178,245,252,255]);
});

test('bank, pitch and local heading respond to travel and stay still on redraw or pause',()=>{
  const a=createFlightAttitudes();
  for(const dir of [-1,1]){
    const key='flight'+dir,still=a.sample(key,{x:100,y:100},0);
    const body=Object.freeze({x:100+dir*44,y:100-dir*40});
    const moving=a.sample(key,body,10);
    assert.ok(dir*moving.roll>.2);
    assert.ok(dir*(moving.pitch-still.pitch)>.11);
    assert.strictEqual(a.sample(key,body,10),moving);
    assert.ok(Math.abs(a.sample(key,body,30).roll)<.06);
    const drone=a.sample('wing'+dir,{x:0,y:0,bank:1},10,dir===1?0:Math.PI,'drone');
    assert.ok(dir*drone.bank>0);
  }
  assert.equal(enemyHeading({modelId:'warhead',vx:2,speed:2}),-Math.PI/4);
  assert.equal(enemyHeading({heading:1.4,boss:true}),0);
});

test('live 3D stage reuses tiles between identical frames and frees backing stores on teardown',()=>{
  const surfaces=[],images=[];
  const canvas={ownerDocument:{createElement(tag){
    assert.equal(tag,'canvas');
    const tile={getContext(){return {
      createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};},
      putImageData(image){assert.ok(image.data.some(value=>value>0));},fillRect(){},
    };}};
    surfaces.push(tile);return tile;
  }}};
  const ctx=new Proxy({globalAlpha:1,drawImage(surface){images.push(surface);},
    createRadialGradient(){return {addColorStop(){}};}},
    {get(target,key){return target[key]??((...args)=>{assert.ok(args.flat().every(Number.isFinite),key);});}});
  const stage=createFlightStage(canvas);
  const paint={hullType:'spinal',color:'red'},ship=Object.freeze({x:340,y:870});
  function draw(){
    stage.friendlyShadow(ctx,{player:ship},paint);
    stage.pilot(ctx,ship,paint,false,1);
    stage.pilot(ctx,{id:'wing',x:10,y:10,bank:1,flash:.5},paint,true,1,true);
    for(const [id,model] of Object.values(models).entries()){
      drawEnemyHull(ctx,{...model,id,modelId:model.id,x:80,y:126,age:.2,rank:3,charge:.3,
        parts:model.id==='lance'?[{kind:'relay',dx:52,dy:8,r:17,dead:true}]:[]},{stage});
    }
  }
  stage.begin({simTick:1},true,1);
  draw();
  const count=surfaces.length;
  assert.ok(images.length>=enemies.length+7);
  draw();
  assert.equal(surfaces.length,count);
  stage.begin({simTick:2},false,.6);
  draw();
  stage.dispose();
  assert.ok(surfaces.every(tile=>tile.width===1&&tile.height===1));
});
