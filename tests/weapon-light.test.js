import assert from 'node:assert/strict';
import test from 'node:test';
import { createCombatRenderer } from '../src/combat-renderer.js';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { COMBAT_WIDTH, COMBAT_HEIGHT } from '../src/combat-world.js';
import { drawEnemyBeam } from '../src/ui/views/hostile-effects.js';

// Exercise the offscreen-canvas path as well as the vector-only test host.
// Record emitted pixels' destinations, independent of any browser or GPU.
function canvasHost() {
  const images=[],stack=[];
  const gradient=()=>({addColorStop(){}});
  const ownerDocument={createElement(){
    return {getContext:()=>({
      createRadialGradient:gradient,fillRect(){},putImageData(){},
      createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    })};
  }};
  const ctx=new Proxy({
    globalAlpha:1,globalCompositeOperation:'source-over',
    createRadialGradient:gradient,createLinearGradient:gradient,
    drawImage(surface,...args) {
      assert.ok(args.every(Number.isFinite));
      images.push([surface.width,surface.height,this.globalAlpha,this.globalCompositeOperation,...args]);
    },
    save(){stack.push([this.globalAlpha,this.globalCompositeOperation]);},
    restore(){[this.globalAlpha,this.globalCompositeOperation]=stack.pop();},
  },{get:(o,k)=>o[k]??((...args)=>assert.ok(args.every(v=>typeof v!=='number'||Number.isFinite(v)),String(k)))});
  return {ownerDocument,getContext:()=>ctx,width:COMBAT_WIDTH,height:COMBAT_HEIGHT,images,stack};
}

test('high quality lighting is repeatable while paused and never edits the simulation snapshot',()=>{
  const canvas=canvasHost();
  const renderer=createCombatRenderer(canvas,{shipAppearance:{hullType:'spinal'}});
  const sim=createCombatSimulation({
    stats:{hullType:'spinal',maxHull:800,shield:100,energy:200,speed:2,weapons:[]},
    hull:800,encounter:{seed:42,difficulty:1},
  });
  sim.activateAbility();sim.step(36);sim.pause();
  const frame=sim.frame();
  frame.bullets.push(
    {friendly:true,type:'beam',x:400,y:600,vx:0,vy:-880,travelled:45,r:4},
    {friendly:true,type:'kinetic',x:410,y:522,vx:25,vy:-640,travelled:270,r:4},
    {friendly:true,type:'missile',x:420,y:610,vx:50,vy:-425,trail:[418,640,419,625]},
    {friendly:false,type:'kinetic',x:408,y:701,vx:-10,vy:200,r:4},
  );
  const before=structuredClone(frame);
  for(const event of [
    {type:'enemy-destroyed'}, {type:'enemy-hit',attackType:'kinetic',hullDamage:5},
    {type:'player-hit',attackType:'beam',shieldDamage:5},
  ])renderer.acceptEvent({...event,x:415,y:370,tick:frame.simTick-4});
  function paint(){
    renderer.draw(frame);
    assert.equal(canvas.stack.length,0);
    assert.deepEqual(frame,before);
    return canvas.images.splice(0);
  }
  const first=paint();
  assert.ok(first.some(([w,h])=>w>h*5),'cooling atlas');
  assert.ok(first.some(([,,,blend])=>blend==='lighter'),'additive light');
  assert.deepEqual(paint(),first);
  renderer.setQuality('low');
  assert.ok(!paint().some(([w,h])=>w>h*5),'low detail skips the atlas');
  renderer.destroy();
  sim.destroy();
});

test('a hostile fan shares one flash at its launch point, with a finite lifetime and a low-detail fallback',()=>{
  const sim=createCombatSimulation({stats:{maxHull:500,weapons:[]},hull:500,encounter:{seed:44}});
  const frame=sim.frame();
  function paint(count,quality=true,wait=0) {
    const canvas=canvasHost(),renderer=createCombatRenderer(canvas,{seed:44});
    renderer.setQuality(quality);
    for(let i=0;i<count;i++)renderer.acceptEvent({type:'enemy-fire',x:243,y:112,attackType:'kinetic',tick:frame.simTick});
    renderer.draw({...frame,simTick:frame.simTick+wait});
    assert.equal(canvas.stack.length,0);
    renderer.destroy();
    return canvas.images;
  }
  const single=paint(1);
  assert.ok(single.length>paint(0).length);
  assert.deepEqual(paint(8),single);
  assert.deepEqual(paint(8,false),paint(0,false));
  assert.deepEqual(paint(1,true,10),paint(0,true,10));
  sim.destroy();
});

test('firing split rays and the axial cannon keep the warning lane width, even at low detail',()=>{
  for(const split of [true,false])for(const quality of [true,false]){
    const width=split?24:108,length=515;
    const draws=[];
    const ctx={save(){},restore(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},createLinearGradient(){return {addColorStop(){}};},
      fillRect(...r){draws.push(r);}};
    const render=time=>{
      drawEnemyBeam(ctx,length,width,time,quality?{light(){}}:null,split);
      return draws.splice(0);
    };
    const rays=render(.23);
    assert.deepEqual(rays[0],[0,-width/2,length,width]);
    assert.deepEqual(render(.23),rays);
    if(quality)assert.notDeepEqual(render(.31),rays);
    for(const [x,y,w,h] of rays){
      assert.ok(x>=0&&x+w<=length);
      assert.ok(y>=-width/2&&y+h<=width/2);
    }
  }
});
