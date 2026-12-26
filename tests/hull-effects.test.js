import test from 'node:test';
import assert from 'node:assert/strict';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { createCombatRenderer } from '../src/combat-renderer.js';
import { COMBAT_HEIGHT as H, COMBAT_WIDTH as W } from '../src/combat-world.js';
import { HULL_TYPES } from '../src/hull-types.js';

const gun={id:'pilot-gun',attackType:'beam',mode:'manual',damage:10,energyCost:1,interval:1,chargeTime:.4};
function flight(type,rival, weapons=[gun],escorts=[]){
  const stats={maxHull:800,shield:100,energy:200,speed:2,weapons,hullType:type};
  return createCombatSimulation({
    stats,hull:800,encounter:{seed:42,difficulty:1},escorts,
    arena:rival?{stats:{...stats,hullType:rival},ship:{hullType:rival}}:undefined,
  });
}

function render(frame,quality=true){
  const trace=[],stack=[],state={globalAlpha:1};
  const ctx=new Proxy(state,{
    get(target,key){
      if(key in target)return target[key];
      if(key==='save')return ()=>stack.push({...target});
      if(key==='restore')return ()=>{assert.ok(stack.length);Object.assign(target,stack.pop());};
      if(key==='createRadialGradient')return ()=>({addColorStop(){}});
      return (...args)=>{
        assert.ok(args.every(v=>typeof v!=='number'||Number.isFinite(v)),String(key));
        trace.push([key,...args]);
      };
    },
    set(target,key,value){
      if(typeof value==='number')assert.ok(Number.isFinite(value),String(key));
      target[key]=value;
      return true;
    },
  });
  const before=structuredClone(frame);
  const renderer=createCombatRenderer({width:W,height:H,getContext:()=>ctx},{shipAppearance:{hullType:frame.ability.type}});
  renderer.setQuality(quality);renderer.draw(frame);
  assert.equal(stack.length,0);
  assert.deepEqual(frame,before);
  return trace;
}

test('both pilots show only a warning during axial charge, then one beam in the correct half-plane',()=>{
  const sim=flight('spinal','spinal');
  assert.ok(sim.activateAbility().ok);
  for(const ticks of [26,1,180]){
    sim.step(ticks);
    const frame=sim.frame(),{player,ability}=frame,enemy=frame.enemies[0];
    // Mirror the same input for the CPU to test simultaneous beams without
    // depending on when its tactical planner acquires the target.
    frame.arena.ability=structuredClone(ability);
    for(const quality of [true,false]){
      const trace=render(frame,quality);
      const columns=trace.filter(([op,x,y,w,h])=>op==='fillRect'&&w===ability.beamWidth&&h>300);
      assert.equal(columns.length,ticks===1?2:0);
      if(ticks===1){
        assert.ok(columns.some(([,x,y,w,h])=>x===player.x-w/2&&y===0&&h===player.y-25));
        assert.ok(columns.some(([,x,y,w,h])=>x===enemy.x-w/2&&y===enemy.y+25&&h===H-y));
      }
      if(ticks===26)assert.equal(trace.filter(([op,dash])=>op==='setLineDash'&&dash[0]===6&&dash[1]===11).length,2);
    }
  }
});

test('orbiting defenses track their hit area and remaining strength on both sides',()=>{
  const sim=flight('guardian','guardian');
  sim.activateAbility();sim.step(7);
  const frame=sim.frame();
  const [left,right]=frame.ability.panels;
  const [opposing]=frame.arena.ability.panels;
  left.hp=0;right.hp=right.max*.5;
  for(const quality of [true,false]){
    const trace=render(frame,quality);
    const rings=(panel,y)=>trace.filter(([op,x,cy,r])=>op==='arc'&&panel.x===x&&cy===y&&r===panel.r);
    assert.equal(rings(left,left.y).length,0);
    assert.ok(rings(right,right.y).some(([,,,,a,b])=>Math.abs(b-a-Math.PI)<.001));
    assert.ok(rings(opposing,H-opposing.y).length);
    assert.equal(rings(opposing,opposing.y).length,0);
  }
});

test('all active hull effects leave the frame and drawing stack intact at both quality levels',()=>{
  for(const key of Object.keys(HULL_TYPES)){
    const sim=flight(key,key);
    assert.ok(sim.activateAbility().ok,key);
    sim.step(10);
    const frame=sim.frame();
    for(const quality of [false,true]){
      const calls=render(frame,quality);
      if(key==='interceptor'){
        assert.ok(calls.some(([op,x,y,r])=>op==='arc'&&x===frame.player.x&&y===frame.player.y&&r===frame.player.hitRadius));
      }
      if(key==='assault')assert.ok(calls.some(([op,,,r])=>op==='arc'&&r===38));
    }
  }
});

test('charged muzzles follow offsets and both friendly and hostile split missiles keep a distinct sprite',()=>{
  const missile={id:'cluster',family:'missile',attackType:'missile',mode:'manual',damage:6,
    interval:1,energyCost:2,clusterCount:3,clusterAngle:1,splitRange:130};
  const sim=flight('energy',null,[gun,missile]);
  sim.manualFire(gun.id);sim.step(48);sim.manualFire(missile.id);
  const frame=sim.frame(),charged=frame.weapons[0];
  assert.ok(charged.charge>0&&charged.charge<1);
  frame.bullets.push({...frame.bullets.find(b=>b.clusterCount),friendly:false,y:72,vy:300});
  const trace=render(frame);
  assert.ok(trace.some(([op,x,y,r])=>op==='arc'&&x===frame.player.x+charged.offset&&y===frame.player.y-29&&r===2+charged.charge*4));
  assert.equal(trace.filter(([op,x,y])=>op==='scale'&&x===.57&&y===.57).length,2);
});

test('escorts fly their own hull and drones behind the flagship, with stable numbers and independent beam warnings',()=>{
  const escorts=['spinal','carrier'].map((hullType,i)=>({
    ship:{id:'wing-'+i,hullType,color:i?'amber':'red'},hull:180,
    stats:{maxHull:360,energy:100,shield:50,speed:2,hullType,weapons:[gun]},
  }));
  const sim=flight('energy',null,[gun],escorts);
  sim.step(6);
  const frame=sim.frame(),[first,second]=frame.escorts;
  assert.ok(second.drones.length);
  assert.ok(frame.bullets.some(b=>b.escortId===second.ship.id));
  const beam=first.weapons.find(w=>w.behavior==='sustained');
  beam.activeUntil=frame.simTick+80;
  first.ability.active=true;
  first.ability.charging=true;
  const badges=calls=>calls.filter(([op,label])=>op==='fillText'&&/^\d+$/.test(label)).map(([,label])=>label);
  const at=(calls,p)=>calls.findIndex(([op,x,y])=>op==='translate'&&x===p.x&&y===p.y);
  const column=([op,x,y,w,h])=>op==='fillRect'&&x===first.player.x-beam.width/2&&w===beam.width&&h===first.player.y-25;
  for(const quality of [true,false]){
    const warning=render(frame,quality);
    assert.deepEqual(badges(warning),['1','2']);
    const hero=at(warning,frame.player);
    for(const p of [first.player,second.player,...second.drones]){
      const i=at(warning,p);
      assert.ok(i>=0&&i<hero);
    }
    assert.ok(warning.some(([op,dash])=>op==='setLineDash'&&dash[0]===6&&dash[1]===11));
    assert.equal(warning.filter(column).length,0);
    first.ability.charging=false;
    assert.equal(render(frame,quality).filter(column).length,1);
    first.disabled=true;
    const survivor=render(frame,quality);
    assert.deepEqual(badges(survivor),['2']);
    assert.equal(at(survivor,first.player),-1);
    assert.equal(survivor.filter(column).length,0);
    first.disabled=false;
    first.ability.charging=true;
  }
});
