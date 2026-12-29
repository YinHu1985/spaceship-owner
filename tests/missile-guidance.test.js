import test from 'node:test';
import assert from 'node:assert/strict';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { COMBAT_STEP as dt, COMBAT_WIDTH as W, COMBAT_HEIGHT as H } from '../src/combat-world.js';
import { MISSILE_SPEED, MISSILE_TURN_RATE, aheadOfMissile, updateMissileGuidance,
  guideHostileMissile, selectMissileTarget, shapeMissileLaunch, createLaunchDistance, guidanceStart } from '../src/combat-guidance.js';
import { moveAuxiliary, auxiliaryStats } from '../src/combat-auxiliaries.js';
import { MISSILE_GAP_TICKS as gap } from '../src/missile-salvo.js';
import { outsideIn } from '../src/combat-volley.js';
import { rng } from '../src/random.js';

const rack={id:'rack',type:'missile',attackType:'missile',damage:60,energyCost:4,interval:99,mode:'auto'};
const unarmed={maxHull:10000,energy:500,speed:4.2,weapons:[]};
const target={id:1,x:365,y:210,hp:100,r:18};
const shot=()=>({x:300,y:620,vx:0,vy:-MISSILE_SPEED,guided:true,friendly:true,targetId:1,guidanceTick:0});
const advance=b=>{ b.x+=b.vx*dt; b.y+=b.vy*dt; };

// No other targets or flak. Observe the actual crossing of the halfway line
// and entry into a small target's hit circle, not the nominal launch angles.
function traceFan(seed,range,side=false,x=W/2) {
  const dist=createLaunchDistance(seed), random=rng(seed+':flight');
  const mark={...target,x,y:900-range};
  const halfway=[],arrivals=[];
  for(let i=0;i<5;i++){
    const tick=i*gap;
    const m={...shot(),x,y:900,...(side?{launchMode:'side',banking:true}:{})};
    const length=shapeMissileLaunch(m,mark,outsideIn(i,5)/2-1,i%2?1:-1,dist(tick,side),random,W);
    m.guidanceTick=guidanceStart(tick,m,length);
    for(let t=tick;t<tick+200;t++){
      updateMissileGuidance(m,[mark],[m],W,H,t,dt);
      advance(m);
      assert.ok(m.vy<=0 && m.x>=0 && m.x<=W);
      assert.ok(Math.abs(Math.hypot(m.vx,m.vy)-m.speed)<1e-8);
      if(m.y<=900-range/2 && halfway.length===i)halfway.push(m.x);
      if(Math.hypot(m.x-mark.x,m.y-mark.y)<=mark.r+6){
        arrivals.push(t);
        break;
      }
    }
  }
  assert.equal(arrivals.length,5);
  const span=values=>Math.max(...values)-Math.min(...values);
  return {width:span(halfway),time:span(arrivals),halfway};
}

test('outer rounds flank a distant target and the shorter centre route closes the arrival gap',()=>{
  assert.deepEqual([0,1,2,3,4].map(i=>outsideIn(i,5)),[0,4,1,3,2]);
  for(let seed=1;seed<=20;seed++) {
    const {width,halfway,time}=traceFan(seed,600);
    assert.ok(width>125);
    assert.ok(halfway[0]<halfway[2] && halfway[2]<halfway[4]);
    assert.ok(halfway[1]>halfway[3] && halfway[3]>halfway[4]);
    assert.ok(time<4*gap);
    assert.ok(traceFan(seed,600,true).width>width);
    assert.ok(traceFan(seed,120).width<15);
    assert.ok(traceFan(seed,120,true).width<40);
  }
});

test('muzzles at both field edges narrow the outward arc without losing their target',()=>{
  for(const x of [20,W-20])for (const side of [false,true]){
    const far=traceFan(27,600,side);
    assert.ok(traceFan(27,600,side,x).width<far.width);
  }
});

test('mirrored arena trails follow the actual path, stop on pause and never expose simulation memory',()=>{
  const stats={...unarmed,weapons:[{...rack,projectileCount:3}]};
  const sim=createCombatSimulation({stats,arena:{ship:{name:'试验舰'},stats}});
  sim.step(40);
  const frame=sim.frame();
  assert.ok(frame.bullets.some(b=>b.friendly) && frame.bullets.some(b=>!b.friendly));
  for(const b of frame.bullets) {
    assert.equal(b.trail.length,20);
    const direction=b.friendly?-1:1;
    assert.ok((b.y-b.trail[1])*direction>0);
    assert.ok(Math.hypot(b.x-b.trail.at(-2),b.y-b.trail.at(-1))<13);
    b.trail[0]=-999;
  }
  const trails=()=>sim.frame().bullets.map(b=>b.trail);
  const before=trails();
  assert.ok(before.every(points=>points[0]!==-999));
  sim.pause();sim.step(20);
  assert.deepEqual(trails(),before);
  sim.resume();sim.step(2);
  assert.notDeepEqual(trails(),before);
});

test('guidance delay varies by seed and starts at each staggered launch',()=>{
  function flight(seed,side=false) {
    const weapon={...rack,projectileCount:7,...(side?{launchMode:'side'}:{})};
    const sim=createCombatSimulation({stats:{...unarmed,weapons:[weapon]},encounter:{seed}});
    const delays=[];
    for(let i=0;i<7;i++){
      sim.step(i?gap:1);
      const salvo=sim.frame().bullets;
      assert.equal(salvo.length,i+1);
      const m=salvo[i], delay=m.guidanceTick-sim.status().simTick;
      assert.ok(Math.abs(m.speed/MISSILE_SPEED-1)<.08);
      assert.ok(Math.abs(m.turnRate/MISSILE_TURN_RATE-1)<.15);
      const distance=delay*m.speed*dt;
      assert.ok(distance>=(side?30*.52:30)-1e-8 && distance<(side?78:102)+m.speed*dt);
      if(side)assert.equal(m.vy,0);
      delays.push(delay);
    }
    assert.equal(sim.snapshot().report.totals.energySpent,4);
    assert.ok(new Set(delays).size>1);
    if(side){
      sim.step(delays.at(-1)-1);
      assert.equal(sim.frame().bullets.at(-1).vy,0);
      sim.step();
      assert.ok(sim.frame().bullets.filter(b=>b.friendly).at(-1).vy<0);
    }
    return delays;
  }
  for(const side of [false,true]){
    assert.deepEqual(flight(42,side),flight(42,side));
    const sequences=Array.from({length:12},(_,i)=>flight(i+1,side).join(','));
    assert.ok(new Set(sequences).size>3);
  }
  const sim=createCombatSimulation({stats:{...unarmed,weapons:[{...rack,projectileCount:2}]}});
  sim.step();
  assert.equal(new Set(sim.frame().bullets.map(m=>m.guidanceTick)).size,2);
});

test('a straight launcher cannot acquire behind, or lock again after a pilot slips past',()=>{
  const m=shot();
  const behind={...target,y:m.y+1};
  assert.equal(selectMissileTarget(m,[behind],[],W,H),null);
  assert.equal(aheadOfMissile(m,behind),false);
  updateMissileGuidance(m,[target],[],W,H,1,dt);
  const velocity=[m.vx,m.vy];
  assert.ok(m.vx>0);
  updateMissileGuidance(m,[behind],[],W,H,2,dt);
  assert.equal(m.targetId,null);
  for(let tick=3;tick<50;tick++) {
    updateMissileGuidance(m,[{...target,x:200}],[],W,H,tick,dt);
    assert.deepEqual([m.vx,m.vy],velocity);
    advance(m);
  }
  const crossing={...shot(),vx:300,vy:-160};
  assert.ok(!aheadOfMissile(crossing,{...target,x:100,y:600}));
});

test('repeated changes of target cannot reset the steering budget or reverse flight',()=>{
  const m=shot();
  let heading=0, rotation=0;
  for(let tick=1;tick<=80;tick++){
    const e={...target,id:tick,x:tick%20<10?635:75};
    updateMissileGuidance(m,[e],[],W,H,tick,dt);
    const next=Math.atan2(m.vx,-m.vy);
    assert.ok(Math.abs(next-heading)<=MISSILE_TURN_RATE*dt+1e-8);
    rotation+=Math.abs(next-heading);
    heading=next;
    assert.ok(m.vy<0);
    assert.ok(Math.abs(Math.hypot(m.vx,m.vy)-MISSILE_SPEED)<1e-7);
  }
  assert.ok(m.ballistic);
  assert.ok(Math.abs(rotation-Math.PI/2)<1e-7);
});

test('a side rail at either wall still bends forward and cannot chase a target below it',()=>{
  for(const side of [-1,1]){
    const sim=createCombatSimulation({stats:{...unarmed,speed:50000,weapons:[
      {...rack,mode:'manual',launchMode:'side',projectileCount:2}]}});
    sim.setControls({moveX:side});
    sim.step();
    assert.ok(sim.manualFire('rack').ok);
    sim.step(30);
    const missiles=sim.frame().bullets;
    assert.equal(missiles.length,2);
    assert.ok(missiles.every(m=>m.vy<-250));
  }
});

test('the final approach scales with actual launch speed, without changing patrol steering',()=>{
  const mark={...target,x:310,y:480};
  function guided(speed){
    const m={...shot(),speed,vy:-speed};
    updateMissileGuidance(m,[mark],[m],W,H,1,dt);
    return m;
  }
  // The same target is 140.4 units away. A boosted shot is already in
  // its 160-unit terminal approach. The slower shot can still steer.
  const fast=guided(800),normal=guided(430);
  assert.ok(fast.ballistic);
  assert.equal(fast.vx,0);
  assert.ok(!normal.ballistic&&normal.vx>0);
  const slow={...shot(),speed:250,vy:-250};
  updateMissileGuidance(slow,[{...mark,y:560}],[slow],W,H,1,dt);
  assert.ok(slow.ballistic,'slow shots still have a minimum straight approach');
  const patrol={x:300,y:340,vy:155,vx:0,guidanceTick:0};
  guideHostileMissile(patrol,mark,1,dt);
  assert.ok(!patrol.ballistic&&patrol.vx>0);
  guideHostileMissile(patrol,{...mark,y:400},2,dt);
  assert.ok(patrol.ballistic);
});

test('arena missile hits a stationary pilot but misses a late strafe without point defense',()=>{
  function duel(dodge) {
    const sim=createCombatSimulation({stats:unarmed,arena:{ship:{name:'试验舰'},
      stats:{...unarmed,speed:31,weapons:[rack]}}});
    let passed=false;
    for(let tick=0;tick<205;tick++){
      sim.step();
      const {player,bullets}=sim.frame();
      const m=bullets[0];
      if(!m)break;
      assert.ok(m.vy>0);
      if(dodge && player.y-m.y<100)sim.setControls({moveX:1});
      if(m.y>player.y){passed=true;assert.ok(m.ballistic);}
    }
    const result=sim.snapshot();
    assert.equal(result.intercepted,0);
    return [result.incomingHits,passed];
  }
  assert.deepEqual(duel(false),[1,false]);
  assert.deepEqual(duel(true),[0,true]);
});

test('bomber salvos coast separately and can be dodged in campaign flight',()=>{
  function flight(dodge){
    const sim=createCombatSimulation({stats:unarmed,encounter:{seed:42,difficulty:5,danger:3,
      battleType:'balanced',supplyRun:false,stellarType:'blackhole'}});
    let approach;
    for(let tick=0;tick<600;tick++){
      sim.step();
      const frame=sim.frame(), salvo=frame.bullets.filter(m=>m.type==='missile');
      if(!salvo.length)continue;
      if(!approach && frame.player.y-salvo[0].y<115){
        assert.ok(new Set(salvo.map(m=>m.guidanceTick)).size>1);
        approach=tick;
        if(dodge)sim.setControls({moveX:1});
      }
      if(approach && tick>approach+82)break;
    }
    const {report,intercepted}=sim.snapshot();
    assert.ok(approach);
    assert.equal(intercepted,0);
    return report.incoming.find(r=>r.type==='missile')?.hits??0;
  }
  assert.ok(flight(false)>0);
  assert.equal(flight(true),0);
});

test('hostile locks stay ballistic after passing, including the arsenal commander’s heavy warhead',()=>{
  const m={x:300,y:500,vx:40,vy:155,guidanceTick:4};
  for(let i=1;i<=4;i++)guideHostileMissile(m,{x:410,y:790},i,dt);
  assert.ok(m.vx>40);
  guideHostileMissile(m,{x:310,y:490},5,dt);
  const fixed=m.vx;
  guideHostileMissile(m,{x:110,y:800},6,dt);
  assert.equal(m.vx,fixed);

  const heavy={modelId:'warhead',...auxiliaryStats('warhead',310,300,1,1),coastDistance:45};
  const move=(age,y)=>{heavy.age=age;moveAuxiliary(heavy,{player:{x:310,y},intercept:()=>false,bullet:()=>assert.fail('retroactive split')});};
  move(.1,800);
  assert.equal(heavy.x,310);
  move(.4,800);
  assert.ok(heavy.x>310);
  move(.6,200);
  move(.7,350);
  assert.ok(heavy.ballistic);
});
