import test from 'node:test';
import assert from 'node:assert/strict';
import { WEAPON_MODELS } from '../src/weapon-models.js';
import { computeStats } from '../src/ship-stats.js';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { moveShot, resolveProjectile } from '../src/combat-ballistics.js';
import { createPulseController } from '../src/combat-pulses.js';
import { updateMissileGuidance } from '../src/combat-guidance.js';
import { commitVolley, energyDue } from '../src/combat-volley.js';

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' ≉ '+b);
const statsFor=(type,mode='manual')=>({
  ...computeStats({ship:{upgrades:{}},items:[{id:type,type,x:0,y:0,rotation:0,mode}]}),
  energy:1000,maxHull:10000,aiLevel:3,
});
const battle=type=>createCombatSimulation({stats:statsFor(type),encounter:{seed:7}});
const shots=sim=>sim.frame().bullets.filter(b=>b.friendly);
const hull=(id,x,y)=>({id,x,y,r:5,hp:500});

test('all 39 profiles survive live changes and activate in an actual seeded battle',()=>{
  assert.equal(WEAPON_MODELS.length,39);
  for(const {model,stats:base,weapon} of WEAPON_MODELS){
    const stats=statsFor(model,'auto');
    const sim=createCombatSimulation({stats,autopilot:true,encounter:{seed:7}});
    assert.equal(sim.updateLoadout(stats).ok,true,model);
    sim.step(39*60);
    const {report}=sim.snapshot();
    assert.ok(report.totals.shots>0,model);
    if(base[weapon.attackType]>0)assert.ok(report.totals.damage>0,model);
    else assert.equal(report.totals.damage,0,model);
    close(report.totals.energySpent,report.totals.shots*weapon.energyCost);
  }
});

test('swept penetration applies falloff in traversal order and never counts a boss hull twice',()=>{
  const targets=[hull(4,0,0),hull(3,0,30),{...hull(2,0,60),bossId:3},hull(1,0,80)];
  const beam={x:0,y:0,r:3,damage:100,pierceRetention:.6,pierce:.2,hitIds:[]};
  const hits=[];
  const strike=(e,b)=>hits.push([e.id,b.damage,b.pierce]);
  for(let i=0;i<2;i++)resolveProjectile(beam,{x:0,y:100},targets,strike);
  assert.deepEqual(hits,[[1,100,.2],[2,60,.2],[4,36,.2]]);
  assert.deepEqual(beam.hitIds,[1,3,4]);
});

test('wave fronts reach every distinct hull, then stop exactly at their range limit',()=>{
  for(const type of ['wave_lance','wave_arc','wave_fan']){
    const sim=battle(type);
    assert.ok(sim.manualFire(type).ok);
    const [b]=shots(sim),from={x:b.x,y:b.y,distance:0};
    const targets=Array.from({length:15},(_,i)=>hull(i,b.x,b.y-20-i*20));
    targets.push(hull(101,b.x,b.y-b.range-100));
    moveShot(b,2);
    assert.ok(b.expired);close(b.rippleDistance,b.range);
    const hits=[];
    for(let i=0;i<2;i++)resolveProjectile(b,from,targets,e=>hits.push(e.id));
    assert.deepEqual(hits,targets.slice(0,-1).map(e=>e.id));
    sim.step(Math.ceil(60*b.range/Math.abs(b.vy))+1);
    assert.equal(shots(sim).length,0);
  }
});

test('proximity, explosive falloff and arming distances use the point of impact',()=>{
  const marks=[],blasts=[];
  const grenade={x:0,y:0,r:4,damage:100,splashRadius:100,splashFactor:.6,triggerRadius:15};
  const targets=[hull(1,0,30),hull(2,50,50),hull(3,110,50)];
  resolveProjectile(grenade,{x:0,y:100},targets,(e,b)=>marks.push([e.id,b.damage]),(point,r)=>blasts.push([point,r]));
  assert.ok(grenade.dead);
  assert.deepEqual(blasts,[[{x:0,y:50},100]]);
  assert.deepEqual(marks,[[1,100],[2,30]]);
  const shell={x:0,y:0,r:2,damage:40,armingDistance:160,travelled:166};
  resolveProjectile(shell,{x:0,y:22},[hull(4,0,20)],()=>assert.fail('inside fuse blind spot'));
  assert.ok(!shell.dead);
  resolveProjectile(shell,{x:0,y:22},[hull(5,0,1)],e=>marks.push([e.id,40]));
  assert.ok(shell.dead);
});

test('a mine ignores the delivery path, stops for three seconds and can trigger while still',()=>{
  const sim=battle('mine');
  sim.manualFire('mine');
  const [start]=shots(sim);
  sim.step(29);
  const [delivery]=shots(sim);
  resolveProjectile(delivery,start,[hull(1,start.x,start.y-120)],()=>assert.fail('in transit'));
  sim.step();
  const [mine]=shots(sim);
  close(mine.y,start.y-240);assert.ok(mine.mined);
  const hits=[];
  resolveProjectile(mine,mine,[hull(1,mine.x+57,mine.y),hull(2,mine.x+35,mine.y)],
    (e,b)=>hits.push([e.id,b.damage]),()=>{});
  assert.deepEqual(hits[0],[2,80]);
  assert.ok(hits[1][1]<80);
  sim.step(181);
  assert.equal(shots(sim).length,0);
});

test('a delayed burst has one paid trigger and follows the moving muzzle. Tachyons return on their original line',()=>{
  const burst=battle('beam_uv');
  burst.manualFire('beam_uv');
  const [first]=shots(burst);
  burst.setControls({moveX:1});
  burst.step(4);assert.equal(shots(burst).length,1);
  burst.step();assert.equal(shots(burst).length,2);
  assert.ok(shots(burst)[1].x>first.x);
  burst.step(5);
  assert.equal(shots(burst).length,3);
  close(burst.snapshot().energy,997.6);
  const tachyon=battle('beam_red');
  tachyon.manualFire('beam_red');
  const [trace]=tachyon.frame().fields;
  tachyon.setControls({moveX:1});
  tachyon.step(26);assert.equal(tachyon.frame().fields.length,0);
  tachyon.step();assert.equal(tachyon.frame().fields[0].x,trace.x);
  assert.ok(tachyon.frame().player.x!==trace.x);
  assert.equal(tachyon.snapshot().report.totals.projectiles,2);
  assert.equal(shots(tachyon).length,0);
});

test('two-plane bays launch from the two visible fighters and lock one target',()=>{
  for(const type of ['drone_pair','drone_missile']){
    const sim=createCombatSimulation({stats:statsFor(type),arena:{ship:{name:'训练舰'},stats:{weapons:[],maxHull:2000}}});
    sim.manualFire(type);
    const {drones}=sim.frame();
    assert.equal(drones.length,2);
    assert.deepEqual(shots(sim).map(b=>b.x),drones.map(d=>d.x));
    if(type==='drone_missile')assert.deepEqual(shots(sim).map(b=>b.targetId),[1,1]);
    else assert.ok(shots(sim).every(b=>b.pierceRetention===.7));
    assert.equal(sim.snapshot().report.totals.shots,1);
  }
});

test('torpedoes fly straight initially. A loitering missile waits without spending range and can dive backwards',()=>{
  const torpedo=battle('torpedo');
  torpedo.manualFire('torpedo');torpedo.step(32);
  const [b]=shots(torpedo);close(b.vx,0);close(b.travelled,176);
  const sim=battle('loiter');
  sim.manualFire('loiter');sim.step(32);
  const [holding]=shots(sim);
  assert.ok(holding.orbit);
  sim.step(8);
  const [later]=shots(sim);
  assert.notEqual(holding.x,later.x);close(holding.travelled,later.travelled);
  const target=hull(7,later.x,later.y+200);
  updateMissileGuidance(later,[target],[later],864,1080,41,1/60);
  assert.equal(later.targetId,7);assert.ok(later.vy>0&&later.diving&&!later.orbit);
});

test('EMP variants distinguish a preannounced area strike, suppression, clearing and local slow',()=>{
  const player={x:400,y:900},nearest=hull(1,400,700),other=hull(2,100,320);
  for(const e of [nearest,other])Object.assign(e,{modelId:'fighter',age:1,shotAt:2});
  const enemies=[nearest,other],hits=[],clears=[];
  const pulses=createPulseController({player,enemies,opponent:()=>null,emit:()=>{},
    damageEnemy:(e,b)=>hits.push([e.id,b.damage]),clearShots:(x,y,r)=>clears.push(r)});
  const fire=(type,time)=>pulses.fire(statsFor(type).weapons[0],time);
  fire('emp_blast',0);
  nearest.x+=200;
  enemies.push(hull(3,400,700));
  pulses.advance(.79);assert.deepEqual(hits,[]);
  pulses.advance(.8);assert.deepEqual(hits,[[3,260]]);
  fire('emp_line',1);
  assert.deepEqual(hits.at(-1),[3,150]);
  assert.equal(enemies[2].stunnedUntil,3);assert.ok(!nearest.suppressed);
  fire('emp_lock',2);
  assert.ok(enemies.every(e=>e.stunnedUntil===5));
  enemies.push(hull(4,400,500));
  assert.ok(!enemies[3].suppressed);assert.deepEqual(clears,[]);
  fire('emp_slow',3);
  assert.equal(pulses.effectAt(player),.6);assert.equal(pulses.effectAt(other),0);
  fire('emp_local',4);assert.equal(pulses.effectAt(player),1);
  player.x+=270;pulses.advance(4.1);
  assert.equal(pulses.effectAt({x:400,y:900}),0);
  assert.deepEqual(clears,[190,190]);
  pulses.advance(4.35);assert.equal(pulses.effectAt(player),.6);
  pulses.advance(8);assert.equal(pulses.effectAt(player),0);
});

test('a zero-damage EMP interrupts arena weapons without erasing already fired shots',()=>{
  const sim=createCombatSimulation({stats:statsFor('emp_lock'),arena:{ship:{name:'训练舰'},
    stats:{maxHull:5000,energy:500,weapons:[{id:'rifle',mode:'auto',attackType:'beam',interval:.1,energyCost:1,damage:3}]}}});
  sim.step(10);
  const before=sim.snapshot();
  assert.ok(before.projectiles.hostile>0&&sim.manualFire('emp_lock').ok);
  assert.equal(sim.snapshot().projectiles.hostile,before.projectiles.hostile);
  sim.step(179);assert.deepEqual(sim.snapshot().arena.shotsFired,before.arena.shotsFired);
  sim.step(2);assert.ok(sim.snapshot().arena.shotsFired[0].shots>before.arena.shotsFired[0].shots);
});

test('a side rail pays the initial turn in time, without spending the missile main range',()=>{
  const stats=statsFor('missile');
  Object.assign(stats.weapons[0],{launchMode:'side',sideDistance:90});
  const sim=createCombatSimulation({stats});
  sim.manualFire('missile');
  const [initial]=shots(sim);
  sim.step(8);
  const [opening]=shots(sim);
  close(Math.abs(opening.x-initial.x),initial.speed*8/60);
  assert.equal(opening.travelled,0);
  sim.step(50);
  const [guided]=shots(sim);
  assert.ok(!guided.banking&&guided.travelled>0);
});

test('a link saves energy on exactly one receiving volley and never grants free shots',()=>{
  const ship={energy:50};
  const pair=['a','b'].map(id=>({id,linkId:'fire-control',linkBoost:.15,linkSaving:.1,
    intervalTicks:60,nextTick:0,mode:'auto',energyCost:10,shots:0}));
  for(const w of pair)commitVolley(ship,w,pair,1);
  assert.equal(ship.energy,30);
  assert.ok(pair.every(w=>w.nextTick===52&&energyDue(w)===9));
  commitVolley(ship,pair[0],pair,52);
  assert.equal(ship.energy,21);
  assert.equal(energyDue(pair[0]),10);
  assert.equal(energyDue(pair[1]),9);
});

test('cross resistances, shield regeneration and defensive affixes follow live mode changes',()=>{
  const stats={maxHull:2000,weapons:[],shield:60,armorBeamReduction:4,shieldReduction:5,shieldRegen:4.5,shieldDelayCut:2.6};
  const beam={id:'test',mode:'auto',model:'beam_red',pierceRetention:1,width:600,range:1080,damage:39,interval:100,attackType:'beam',energyCost:0};
  const sim=createCombatSimulation({stats,arena:{ship:{name:'训练舰'},stats:{maxHull:2000,weapons:[beam]}}});
  sim.step();
  assert.equal(sim.snapshot().report.incoming[0].blocked,9);
  close(sim.snapshot().shield,50);
  sim.step(90);
  close(sim.snapshot().shield,50+.5*(2+60*.025+4.5)/3);
  const changed={...stats,armorBeamReduction:0,shieldKineticReduction:4,collisionReduction:.6,interceptRange:100,shieldRegen:0};
  const before=sim.snapshot().shield;
  assert.ok(sim.updateLoadout(changed).ok);
  const {player}=sim.frame();
  for(const k of ['armorBeamReduction','shieldKineticReduction','collisionReduction','interceptRange','shieldRegen'])
    assert.equal(player[k],changed[k]);
  close(player.shield,before);
  assert.ok(!sim.updateLoadout({...changed,interceptRange:-5}).ok);
  assert.equal(sim.frame().player.interceptRange,100);
});

test('additional AA reach intercepts earlier and collision protection reduces actual contact damage',()=>{
  function firstIntercept(interceptRange){
    const events=[];
    const sim=createCombatSimulation({stats:{maxHull:2000,weapons:[],energy:100,
      pointDefenses:[{id:'pd',antiAir:1.65,interceptRange,interceptPower:28,interceptEnergyCost:.48}]},
      arena:{ship:{name:'训练舰'},stats:statsFor('missile','auto')},
      onEvent:e=>{if(e.type==='intercept')events.push(e);}});
    sim.step(180);
    return events[0];
  }
  const early=firstIntercept(250),normal=firstIntercept(150);
  assert.ok(early.tick<normal.tick);
  assert.ok(Math.hypot(early.toX-early.x,early.toY-early.y)>115);
  function contact(collisionReduction){
    const sim=createCombatSimulation({stats:{maxHull:1e6,weapons:[],collisionReduction},encounter:{seed:3}});
    sim.step(2400);
    return sim.snapshot().report.incoming.find(r=>r.type==='collision');
  }
  const bare=contact(0),padded=contact(.4);
  assert.ok(bare.hits>0&&bare.hits===padded.hits);
  close(padded.damage,.6*bare.damage);
});
