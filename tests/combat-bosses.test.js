import test from 'node:test';
import assert from 'node:assert/strict';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { MISSILE_GAP_TICKS } from '../src/missile-salvo.js';
import { COMBAT_WIDTH as W } from '../src/combat-world.js';
import { fleetPressure } from '../src/combat-fleet.js';
import { getEncounterPlan } from '../src/encounter-plan.js';
import { PART_NAMES, bossLoadout, disablePart, fitBossParts, recoverPart } from '../src/boss-parts.js';
import { moveAuxiliary, auxiliaryStats } from '../src/combat-auxiliaries.js';
import { CATALOG } from '../src/catalog.js';
import { renderEncounterIntel } from '../src/ui/views/encounter-intel.js';
import { renderBossIntel } from '../src/ui/views/battle-outcome.js';

const durable={maxHull:500000,energy:100,shield:0,speed:10000,weapons:[]};
const laser={id:'focus',attackType:'beam',behavior:'sustained',mode:'manual',energyCost:0,
  duration:1/60,tickInterval:.15,width:12,damage:1e5,interval:.05};
const emp={id:'pulse',attackType:'beam',behavior:'emp',mode:'manual',damage:180,energyCost:0,interval:60};

function run(encounter,options={}){
  const events=[],results=[];
  const simulation=createCombatSimulation({stats:durable,hull:durable.maxHull,encounter:{danger:1,supplyRun:false,...encounter},
    onEvent:e=>events.push(e),onComplete:r=>results.push(r),...options});
  const boss=()=>simulation.frame().enemies.find(e=>e.boss);
  return {simulation,boss,events,results};
}

test('one seeded layout drives preflight paint, part locations, salvage and detached frames',()=>{
  const encounter={seed:5,majorBoss:true,danger:3,difficulty:6};
  const html=renderEncounterIntel(encounter);
  const {simulation,boss}=run(encounter);
  simulation.step(18*60);
  const ship=boss(),parts=bossLoadout(encounter,0,ship.modelId);
  assert.equal(ship.modelId,'siege');
  assert.match(html,/可回收 · 输能器/);
  assert.ok(html.includes(CATALOG.beam_uv.name+'（独立抽取词条）'));
  assert.deepEqual([...html.matchAll(/data-boss-part="(\w+)"/g)].map(m=>m[1]),parts.map(p=>p.kind));
  assert.deepEqual(ship.parts.map(({kind,dx,dy,r,tagged})=>({kind,dx,dy,r,tagged})),parts.map(p=>({tagged:undefined,...p})));
  for(const part of ship.parts)assert.deepEqual([part.x,part.y],[ship.x+part.dx,ship.y+part.dy]);
  ship.parts[0].hp=-1;
  simulation.snapshot().boss.parts[0].dead=true;
  assert.ok(boss().parts[0].hp>0&&!boss().parts[0].dead);
  assert.equal(new Set(ship.parts.map(p=>p.id)).size,parts.length);
});

test('a precision hit on a relay interrupts a locked beam and substitutes salvage material for gear',()=>{
  for(const breakRelay of [true,false]){
    const {simulation,boss,events}=run({seed:5,majorBoss:true,danger:3,difficulty:6},{stats:{...durable,weapons:[laser]}});
    simulation.step(20*60+32);
    const ship=boss(),marked=ship.parts.find(p=>p.tagged);
    assert.equal(ship.attackPhase,'locked');
    const pulse=x=>{
      simulation.setControls({target:{x,y:780}});simulation.step(5);
      assert.ok(simulation.manualFire('focus').ok);simulation.step();
    };
    if(breakRelay){
      pulse(marked.x);
      assert.equal(boss().attackPhase,'cooling');
      assert.equal(boss().hp,ship.hp);
      assert.equal(boss().parts.find(p=>p.tagged).dead,true);
      assert.equal(simulation.snapshot().hazards.length,0);
      assert.equal(events.filter(e=>e.part==='relay').length,1);
      assert.ok(boss().phaseUntil-simulation.snapshot().elapsed>3.9);
    }
    pulse(boss().x);
    assert.equal(boss(),undefined);
    const crate=simulation.frame().pickups.find(p=>p.type==='equipment');
    assert.equal(crate.itemType,breakRelay?'refit_conductor':'beam_uv');
    assert.equal(simulation.snapshot().bosses,1);
  }
});

test('all nine marked module types give legal, graded loot and dismantling never heals a boss',()=>{
  for(const kind of Object.keys(PART_NAMES))for(const difficulty of [1,3,6,9]){
    for(const dead of [true,false]){
      const item=CATALOG[recoverPart([{kind,dead,tagged:true}],difficulty)];
      assert.ok(item&&!item.untradeable&&item.rarity!=='red');
      assert.equal(item.category==='material',dead);
    }
  }
  const e={modelId:'prism',id:1,r:62,x:150,y:80,hp:900,maxHp:900,shield:50,maxShield:240,shieldReduction:8,armorReduction:0,antiAirReduction:0};
  fitBossParts(e,{seed:1},0);
  disablePart(e,e.parts[0],1);
  assert.equal(e.shield,25);
  disablePart(e,e.parts[0],1);assert.equal(e.shield,25);
  disablePart(e,e.parts[1],1);
  assert.equal(e.shield,0);assert.equal(e.shieldReduction,0);assert.ok(e.stripped);
});

test('each commander has its own observable attack cycle and destructible fittings',()=>{
  for(const [seed,model] of [[1,'lance'],[2,'hive'],[7,'scythe'],[8,'prism'],[10,'arsenal'],[15,'bastion']]){
    const {simulation,boss}=run({seed});
    simulation.step(17*60);
    const initial=boss();
    assert.equal(initial.modelId,model);
    const phases=new Set(),escorts=new Set();
    let charged=false,curtain=false,maxY=0;
    for(let i=0;i<90;i++){
      simulation.step(6);
      const f=simulation.frame(),e=f.enemies.find(enemy=>enemy.boss);
      phases.add(e.dashPhase);
      if(e.charge>0)charged=true;
      if(f.bullets.filter(b=>b.type==='beam'&&b.vx===0).length>=10)curtain=true;
      maxY=Math.max(e.y,maxY);
      for(const unit of f.enemies)if(unit.auxiliary)escorts.add(unit.modelId);
    }
    assert.ok(initial.parts.length>=2);
    if(model==='scythe'){
      for(const phase of ['warning','rush','stagger','return'])assert.ok(phases.has(phase));
      assert.ok(maxY>=700);
    }
    if(model==='prism'){assert.ok(curtain);assert.notEqual(initial.parts[0].dx,boss().parts[0].dx);}
    if(model==='lance')assert.ok(charged);
    if(model==='hive')assert.ok(escorts.has('dart'));
    if(model==='arsenal')assert.ok(escorts.has('warhead'));
    if(model==='bastion')assert.equal(boss().parts.filter(p=>p.kind==='plate').length,3);
  }
});

test('support links repair or protect a nearby fighter, and an intercepted warhead cannot split',()=>{
  for(const modelId of ['tender','aegis']){
    const ship={modelId,age:2,...auxiliaryStats(modelId,310,180,1,1)};
    const target={id:5,x:320,y:250,hp:35,maxHp:40,flight:{},shield:0,maxShield:0};
    moveAuxiliary(ship,{enemies:[target],enemyScale:1});
    assert.equal(ship.linkId,5);
    assert.equal(target.hp,modelId==='tender'?40:35);
    assert.equal(target.shield,modelId==='aegis'?20:0);
  }
  for(const stopped of [true,false]){
    const warhead={modelId:'warhead',dead:stopped,...auxiliaryStats('warhead',300,612,1,1)};
    const fan=[];
    moveAuxiliary(warhead,{player:{x:300,y:730},aimEnemy:()=>0,difficulty:6,danger:3,enemyBullet:(e,a)=>fan.push(a)});
    assert.equal(fan.length,stopped?0:7);
  }
});

test('carrier sorties fire the beam from their installed bay',()=>{
  const {simulation,boss}=run({seed:2});
  simulation.step(20*60);
  const bays=boss().parts.filter(p=>p.kind==='hangar');
  const shots=simulation.frame().bullets.filter(b=>bays.some(p=>p.itemId===b.weaponId));
  assert.ok(shots.length>0);
  assert.ok(shots.every(b=>b.type==='beam'&&!b.friendly));
});

test('a carrier pays once for a staggered missile fan and EMP interrupts the remaining rounds',()=>{
  for(const interrupt of [false,true]){
    const {simulation,boss}=run({seed:2},{stats:{...durable,weapons:[emp]}});
    simulation.step(20*60);
    for(let i=0;i<90&&!boss().shots;i++)simulation.step();
    const first=boss();
    assert.equal(first.shots,1);
    if(interrupt)assert.ok(simulation.manualFire(emp.id).ok);
    for(let i=1;i<=2;i++){
      simulation.step(MISSILE_GAP_TICKS-1);
      assert.equal(boss().shots,interrupt?1:i);
      simulation.step();
      assert.equal(boss().shots,interrupt?1:i+1);
      assert.equal(boss().energy,first.energy);
    }
    if(interrupt){
      simulation.step(120);
      assert.equal(boss().shots,1,'EMP cancels the fan instead of resuming it after stun');
    }
  }
});

test('an arsenal commander launches from moving racks in turn and loses a pending shot with its rack',()=>{
  for(const disable of [false,true]){
    const {simulation,boss}=run({seed:10},{stats:{...durable,weapons:[laser]}});
    const warheads=()=>simulation.frame().enemies.filter(e=>e.modelId==='warhead');
    const nextRack=()=>boss().parts.find(p=>p.dx>0&&p.dy>0);
    simulation.step(18*60);
    for(let i=0;i<60&&!warheads().length;i++){
      simulation.setControls({target:{x:nextRack().x,y:780}});
      simulation.step();
    }
    assert.equal(warheads().length,1);
    assert.notEqual(warheads()[0].weaponId,nextRack().itemId);
    if(disable)assert.ok(simulation.manualFire(laser.id).ok);
    simulation.step(MISSILE_GAP_TICKS-1);
    assert.equal(nextRack().dead,disable);
    assert.ok(!warheads().some(w=>w.weaponId===nextRack().itemId));
    simulation.step();
    const second=warheads().find(w=>w.weaponId===nextRack().itemId);
    if(disable)assert.equal(second,undefined);
    else assert.equal(second.x,nextRack().x);
  }
});

test('warheads on the same broadside separate and begin closing before they split',()=>{
  const {simulation}=run({seed:10});
  simulation.step(18*60);
  const firstPair=()=>simulation.frame().enemies.filter(e=>e.modelId==='warhead').slice(0,2);
  for(let i=0;i<60&&firstPair().length<2;i++)simulation.step();
  const [left,right]=firstPair();
  assert.deepEqual([left.side,right.side],[-1,1]);
  for(const carrier of [left,right]){
    assert.equal(carrier.model,'cluster');
    assert.equal(carrier.missileClass,'heavy');
    assert.equal(carrier.hp,28);
    assert.equal(carrier.maxHp,28);
  }
  simulation.step(155);
  const [a,b]=firstPair();
  assert.deepEqual([a.id,b.id],[left.id,right.id]);
  assert.ok(b.x-a.x>100);
  simulation.step(75);
  const [c,d]=firstPair();
  assert.deepEqual([c.id,d.id],[left.id,right.id]);
  assert.ok(d.x-c.x<b.x-a.x);
});

test('warheads split by proximity in either half of the field and never fire back at a pilot who slipped past',()=>{
  for(const [x,y,range,expected] of [[300,210,120,5],[300,210,75,0],[300,90,120,0],[500,210,120,0]]){
    const warhead={modelId:'warhead',splitRange:range,...auxiliaryStats('warhead',300,110,1,1)};
    const fragments=[];
    moveAuxiliary(warhead,{player:{x,y},difficulty:1,danger:1,bullet:b=>fragments.push(b)});
    assert.equal(fragments.length,expected);
    assert.ok(fragments.every(b=>Number.isFinite(b.damage)&&b.vy>0));
  }
});

test('survival replaces only the last ordinary commander and clears the previous wave',()=>{
  const encounter={seed:9,danger:2,bossCount:2};
  const plan=getEncounterPlan(encounter);
  assert.equal(plan.bosses.length,2);
  assert.equal(plan.bosses[1].modelId,'orrery');
  assert.ok(!getEncounterPlan({...encounter,battleType:'fortified'}).bosses.some(b=>b.modelId==='orrery'));
  assert.equal(getEncounterPlan({...encounter,finalBoss:true}).bosses[0].modelId,'warden');
  assert.match(renderEncounterIntel(encounter),/25 秒自毁/);
  const {simulation,boss}=run(encounter,{stats:{...durable,weapons:[{...emp,damage:1e6}]}});
  simulation.step(18*60);simulation.manualFire('pulse');
  simulation.step(21*60);
  assert.equal(boss().modelId,'orrery');
  assert.equal(simulation.snapshot().enemies.length,1);
  assert.equal(simulation.snapshot().projectiles.hostile,0);
  simulation.step(6*60);
  assert.ok(simulation.frame().bullets.every(b=>b.barrage));
  assert.match(renderBossIntel(simulation.snapshot()),/旋臂/);
});

test('a no-fire survival victory takes 25 seconds after entry, EMP suppresses only firing, bursts cannot skip phases',()=>{
  const {hostileLimit}=fleetPressure(0,false,1);
  for(const mode of ['none','emp','overkill']){
    const weapons=mode==='none'?[]:mode==='emp'?[emp]:[{...laser,mode:'auto',width:W}];
    const {simulation,boss,results,events}=run({seed:9,danger:2,difficulty:10},{stats:{...durable,weapons}});
    simulation.step(19*60);
    assert.equal(boss().survivalPhase,'旋臂');
    if(mode==='overkill')assert.ok(simulation.snapshot().boss.remainingSeconds<=18,'HUD countdown includes direct fire');
    if(mode==='emp'){
      const before=boss().survivalTicks;
      simulation.manualFire('pulse');simulation.step(100);
      assert.equal(boss().survivalTicks,before-100);
      assert.equal(simulation.snapshot().projectiles.hostile,0);
    }
    const phases=new Set();
    let shots=0;
    for(let i=0;i<270&&boss();i++){
      const e=boss();
      phases.add(e.survivalPhase);
      assert.equal(simulation.snapshot().enemies.length,1);
      assert.ok(simulation.snapshot().projectiles.hostile<hostileLimit);
      shots=e.shots;
      simulation.step(6);
    }
    assert.deepEqual([...phases],['旋臂','星门','双星']);
    const end=events.find(e=>e.name==='boss-destroyed').tick;
    assert.ok(end>=16*60+90+1125-1);
    if(mode==='none'){
      assert.equal(end,16*60+90+1500-1);
      assert.ok(shots>=1400,'the enlarged battlefield must retain dense fire throughout all three patterns');
    }
    simulation.step(120);
    assert.ok(results[0]?.victory);
    assert.equal(results[0].bosses,1);
  }
});

test('barrage and advanced pilot are deterministic at 1×/2×/4× and leave manual weapons alone',()=>{
  const replay=simulationSpeed=>{
    const {simulation,results}=run({seed:9,danger:2,difficulty:10},{autopilot:true,simulationSpeed,
      stats:{...durable,speed:265,aiLevel:3,weapons:[emp]}});
    for(let i=0;i<3000&&!results.length;i+=simulationSpeed)simulation.step(simulationSpeed);
    assert.ok(results[0]?.victory);
    assert.equal(simulation.snapshot().weaponStatus[0].shots,0);
    return results[0];
  };
  const baseline=replay(1);
  assert.deepEqual(replay(2),baseline);assert.deepEqual(replay(4),baseline);
});

test('point defense can catch an arsenal warhead before its split distance',()=>{
  const {simulation,events}=run({seed:10},{stats:{...durable,pointDefenses:[
    {id:'pd',antiAir:1.65,interceptPower:36,interceptRange:300,interceptEnergyCost:.48}]}});
  simulation.step(31*60);
  const stopped=events.find(e=>e.type==='intercept'&&e.tick>18*60&&e.maxHp===28);
  assert.ok(stopped);
  assert.equal(stopped.damage,28);
  assert.ok(Math.hypot(stopped.toX-stopped.x,stopped.toY-stopped.y)>165);
});

test('a low impact kinetic build can unseal fortified front plates even when the core blocks direct fire',()=>{
  const stats={...durable,speed:300,weapons:[{id:'rapid',attackType:'kinetic',damage:13,interval:.05,mode:'auto',energyCost:0}]};
  const {simulation,boss}=run({seed:4,danger:3,difficulty:4,majorBoss:false,battleType:'fortified'},{stats});
  simulation.step(16*60);
  assert.equal(boss().modelId,'bastion');
  assert.ok(boss().armorReduction>13);
  const first=boss().hp;
  for(let i=0;i<280&&boss()&&boss().hp===first;i++){
    simulation.setControls({target:{x:boss().x,y:780}});simulation.step(6);
  }
  assert.ok(!boss()||boss().hp<first);
});
