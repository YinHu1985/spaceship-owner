import test from 'node:test';
import assert from 'node:assert/strict';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { createCombatRenderer } from '../src/combat-renderer.js';
import { drawMissileTrails } from '../src/combat-effects.js';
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

function render(frame,quality=true,events=[],viewport){
  const trace=[],stack=[],state={globalAlpha:1,scaleY:1};
  const canvas={width:W,height:H,getContext:()=>ctx};
  const ctx=new Proxy(state,{
    get(target,key){
      if(key in target)return target[key];
      if(key==='save')return ()=>stack.push({...target});
      if(key==='restore')return ()=>{assert.ok(stack.length);Object.assign(target,stack.pop());};
      if(key==='createRadialGradient')return ()=>({addColorStop(){}});
      return (...args)=>{
        assert.ok(args.every(v=>typeof v!=='number'||Number.isFinite(v)),String(key));
        trace.push([key,...args]);
        if(key==='setTransform')target.scaleY=args[3];
        if(key==='scale')target.scaleY*=args[1];
        if(key==='fillText'&&viewport){
          const pixels=Number(target.font.match(/([\d.]+)px/)[1])*target.scaleY*viewport[1]/canvas.height;
          trace.push(['textSize',args[0],pixels]);
        }
      };
    },
    set(target,key,value){
      if(typeof value==='number')assert.ok(Number.isFinite(value),String(key));
      target[key]=value;
      return true;
    },
  });
  const before=structuredClone(frame);
  const renderer=createCombatRenderer(canvas,{shipAppearance:{hullType:frame.ability.type}});
  renderer.setQuality(quality);
  if(viewport)renderer.resize(...viewport);
  for(const event of events)renderer.acceptEvent(event);
  renderer.draw(frame);
  assert.equal(stack.length,0);
  assert.deepEqual(frame,before);
  return trace;
}

test('combat labels keep readable CSS sizes across narrow fields, render quality and pixel ratios',()=>{
  const frame=flight('energy',null,[{...gun,mode:'auto'}]).frame();
  frame.pickups.push({type:'equipment',itemType:'beam',x:W/2,y:240});
  frame.hazards.push({x:80,y:120,width:72,phase:'locked'});
  frame.player.energy=frame.weaponEnergy=0;
  const start={type:'notice',name:'start',sceneName:'进入战场',tick:0};
  const sizes=calls=>Object.fromEntries(calls.filter(([key])=>key==='textSize').map(([,text,size])=>[text,size]));
  for(const [w,h,warning,power,pickup] of [[795,715,16,14,13],[312,390,14,13,12],[280,420,14,13,12],[372,356.44,14,13,12]]){
    for(const [quality,dpr] of [[true,1],[true,2],[false,3]]){
      const labels=sizes(render(frame,quality,[start],[w,h,dpr]));
      assert.equal(Math.round(labels['航道锁定']),warning);
      assert.equal(Math.round(labels['能源不足 · 等待充能']),power);
      assert.equal(Math.round(labels['红激光炮']),pickup);
      assert.ok(labels['进入战场']>labels['手动驾驶']&&labels['手动驾驶']>=12);
    }
  }
  const arena=flight('spinal','spinal').frame();
  const clock=sizes(render(arena,true,[],[312,390,2]))['01:30'];
  assert.ok(clock>=11&&clock<=12);
});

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
      if(ticks===26){
        for(const [ship,offset] of [[player,-25],[enemy,25]]){
          assert.ok(trace.some(([op,x,y])=>op==='translate'&&x===ship.x&&y===ship.y+offset));
        }
      }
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

test('phase copies keep their own positions and the rival copies are mirrored once',()=>{
  const sim=flight('phase','phase');
  sim.activateAbility();sim.setControls({moveX:1});sim.step(30);
  sim.activateAbility();sim.step(10);
  const frame=sim.frame();
  frame.arena.ability=structuredClone(frame.ability);
  for(const quality of [true,false]){
    const trace=render(frame,quality);
    for(const copy of frame.ability.projections){
      for(const y of [copy.y,H-copy.y]){
        assert.ok(trace.some(([op,x,cy])=>op==='translate'&&x===copy.x&&cy===y));
      }
    }
  }
});

test('charged muzzles follow offsets and both friendly and hostile split missiles keep a distinct sprite',()=>{
  const missile={id:'cluster',family:'missile',attackType:'missile',mode:'manual',damage:6,
    interval:1,energyCost:2,clusterCount:3,clusterAngle:1,splitRange:130};
  const sim=flight('energy',null,[gun,missile]);
  sim.manualFire(gun.id);sim.step(12);sim.manualFire(missile.id);
  const frame=sim.frame(),charged=frame.weapons[0];
  assert.ok(charged.charge>0&&charged.charge<1);
  frame.bullets.push({...frame.bullets.find(b=>b.clusterCount),friendly:false,y:72,vy:300});
  const trace=render(frame);
  assert.ok(trace.some(([op,x,y,r])=>op==='arc'&&x===frame.player.x+charged.offset&&y===frame.player.y-29&&r===2+charged.charge*4));
  assert.equal(trace.filter(([op,x,y])=>op==='scale'&&x===.8&&y===.8).length,2);
});

test('missile silhouettes survive quality changes and both pilots recognize a torpedo at any damage multiplier',()=>{
  const frame=flight('spinal','spinal').frame();
  for(const quality of [true,false])for(const friendly of [true,false]){
    const shape=fields=>{
      frame.bullets=[{x:324,y:442,vx:23,vy:friendly?-360:360,type:'missile',friendly,...fields}];
      // No paint information in these traces. The silhouettes alone must differ.
      return render(frame,quality).filter(([op])=>op==='moveTo'||op==='lineTo');
    };
    const light=shape({missileClass:'light'}),medium=shape({missileClass:'medium'});
    const heavy=shape({missileClass:'heavy'}),torpedo=shape({missileClass:'torpedo'});
    assert.equal(new Set([light,medium,heavy,torpedo].map(s=>JSON.stringify(s))).size,4);
    for(const model of ['swarm','missile_hunter'])assert.deepEqual(shape({model,damage:168}),light);
    for(const model of ['missile','loiter','drone_missile'])assert.deepEqual(shape({model,damage:168}),medium);
    assert.deepEqual(shape({model:'cluster',damage:18}),heavy);
    assert.deepEqual(shape({model:'torpedo',damage:15}),torpedo);
    assert.deepEqual(shape({damage:168}),torpedo);
    const warning=torpedo.filter(([op,x,y])=>op==='lineTo'&&Math.abs(x)===20&&y===-14);
    assert.equal(warning.length,friendly?0:2);
  }
});

test('defense hits draw tracers and partial health, reserving destruction rings for kills',()=>{
  const frame=flight('spinal').frame();
  const torpedo={x:321,y:642,vx:25,vy:340,type:'missile',model:'torpedo',hp:66,maxHp:66};
  const warhead={modelId:'warhead',x:521,y:487,vx:-12,speed:150,rank:0,hp:8,maxHp:20};
  frame.enemies.push(warhead);
  const event={tick:frame.simTick,x:frame.player.x,y:frame.player.y,toX:torpedo.x,toY:torpedo.y};
  for(const quality of [true,false]){
    const renderEvent=type=>render(frame,quality,[{...event,type}]);
    const contact=([op,x,y])=>op==='lineTo'&&x===torpedo.x&&y===torpedo.y;
    const kill=([op,x,y])=>op==='arc'&&x===torpedo.x&&y===torpedo.y;
    const meter=([op,x,y,w,h])=>op==='fillRect'&&x===306&&y===610&&w===15&&h===3;
    frame.bullets=[torpedo];
    assert.ok(!render(frame,quality).some(meter));
    frame.bullets=[{...torpedo,hp:33}];
    const hit=renderEvent('intercept-hit');
    assert.ok(hit.some(contact)&&hit.some(meter)&&!hit.some(kill));
    assert.ok(hit.some(([op,x,y,w,h])=>op==='fillRect'&&x===511&&y===465&&w===8&&h===3));
    frame.bullets=[];
    const destroyed=renderEvent('intercept');
    assert.ok(destroyed.some(contact)&&destroyed.some(kill)&&!destroyed.some(meter));
  }
});

test('missile wake follows sampled turns behind both pilots and destructible warheads',()=>{
  const rocket={type:'missile',life:5,vx:50,vy:-300,friendly:true};
  for(const arena of [null,'guardian']){
    const frame=flight('guardian',arena).frame();
    const first={...rocket,x:220,y:301,trail:[202,329,214,318,219,308],guidanceTick:7};
    const second={...rocket,x:344,y:302,trail:[326,330,338,319,343,309],guidanceTick:12};
    const enemy={...rocket,friendly:false,x:143,y:216,vy:230,trail:[131,189,140,199,142,207]};
    frame.bullets=[first,second,enemy];
    if(!arena)frame.enemies.push({modelId:'warhead',x:433,y:186,vx:-43,speed:159,rank:0,
      trail:[451,161,439,173,435,181]});
    for(const quality of [true,false]){
      const trace=render(frame,quality);
      const at=(op,x,y)=>trace.findIndex(([name,a,b])=>name===op&&a===x&&b===y);
      for(const b of [...frame.bullets,...frame.enemies.filter(e=>e.modelId==='warhead')]){
        const [, ,x,y]=b.trail;
        const turn=at('lineTo',x,y),tip=at('lineTo',b.x,b.y);
        assert.ok(turn>=0&&turn<tip&&tip<at('translate',b.x,b.y));
      }
      const flames=trace.flatMap(([op,x,y],i)=>op==='moveTo'&&x===-2&&y===4?[trace[i+1][2]]:[]);
      assert.equal(flames.length,3);
      assert.notEqual(flames[0],flames[1]);
    }
  }
});

test('crossing trails share strokes by squadron and taper at both quality levels',()=>{
  const trail=Array.from({length:20},(_,i)=>i);
  const missile={type:'missile',friendly:true,x:20,y:21,trail};
  function strokes(quality,bullets) {
    const calls=[];
    const ctx={save(){},restore(){},beginPath(){},lineTo(){},moveTo(x){this.start=x;},
      stroke(){calls.push([this.start,this.lineWidth,this.globalAlpha,this.strokeStyle]);}};
    drawMissileTrails(ctx,bullets,[],quality);
    return calls;
  }
  const low=strokes(false,[missile]),full=strokes(true,[missile]);
  assert.ok(low.length>=2&&low.length<full.length);
  for(const quality of [true,false]){
    const single=strokes(quality,[missile]);
    assert.deepEqual(strokes(quality,Array(180).fill(missile)),single);
    for(let i=1;i<single.length;i++){
      for(const field of [0,1,2])assert.ok(single[i][field]>single[i-1][field]);
    }
    const enemy=strokes(quality,[{...missile,friendly:false}]);
    assert.notEqual(enemy[0][3],single[0][3]);
    const wakes=['light','medium','heavy','torpedo'].map(missileClass=>strokes(quality,[{...missile,missileClass}]));
    assert.ok(wakes[0][0][0]>wakes[1][0][0]&&wakes[1][0][0]>wakes[2][0][0]);
    for(let i=1;i<wakes.length;i++)assert.ok(wakes[i][0][1]>wakes[i-1][0][1]);
    assert.deepEqual(strokes(quality,[{...missile,dead:true},{...missile,type:'kinetic'},{...missile,trail:[]}]),[]);
  }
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
    assert.ok(warning.some(([op,x,y])=>op==='translate'&&x===first.player.x&&y===first.player.y-25));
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
