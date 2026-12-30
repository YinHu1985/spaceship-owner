import test from 'node:test';
import assert from 'node:assert/strict';
import { planAutopilot } from '../src/autopilot.js';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { applyEscortPolicy, createTacticalFleet, tacticalOrders } from '../src/combat-tactics.js';
import { createGunQueue } from '../src/combat-ballistics.js';
import { selectMissileTarget } from '../src/combat-guidance.js';
import { COMBAT_STEP } from '../src/combat-world.js';

const stats = {hullType:'spinal', maxHull:9000, energy:0, weapons:[], aiLevel:3, speed:280};
const escort = hullType => ({ship:{hullType,id:hullType},stats:{...stats,hullType},hull:stats.maxHull});
const options = {stats,hull:stats.maxHull,escorts:[escort('guardian'),escort('energy')],
  encounter:{seed:13,difficulty:4,danger:3}};
const order = (cell,tactic='free',abilityMode='auto') => ({cell,tactic,abilityMode});
const formation = (third=4) => [order(3),order(0,'guard'),order(third,'hold')];

test('default orders reproduce independent flight and formation commands never leak into a duel', () => {
  const run = extra => {
    const sim=createCombatSimulation({...options,autopilot:true,...extra});
    sim.step(600);
    return sim.frame();
  };
  assert.deepEqual(run({formation:[order(7),order(3),order(5)]}),run({}));
  const arena=escort('guardian');
  assert.deepEqual(run({arena,formation:formation()}),run({arena}));
});

test('a guard actually crosses between two adjacent lanes and never visits the detached wing', () => {
  for (const third of [4,5]) {
    const sim=createCombatSimulation({...options,formation:formation(third)});
    const initial=sim.snapshot();
    let last=initial.escorts[0].player.x, maxX=last;
    const sequence=[];
    for(let i=0;i<240;i++){
      sim.step();
      const e=sim.frame().escorts[0];
      if(sequence.at(-1)!==e.covering)sequence.push(e.covering);
      assert.ok(e.player.y<initial.player.y);
      assert.ok(Math.abs(e.player.x-last)<=stats.speed*COMBAT_STEP+1e-6);
      maxX=Math.max(maxX,e.player.x);
      last=e.player.x;
    }
    assert.deepEqual(sequence,third===4?[0,2,0]:[0]);
    assert.ok(third===4 ? maxX>initial.player.x+100 : maxX===initial.player.x);
    assert.ok(Math.abs(last-initial.player.x)<2);
  }
});

test('a manual flagship moving across the field keeps the guard two rows ahead without idle swaps', () => {
  for (const reverse of [false,true]) {
    const wing=[order(1,'guard'),order(4,'hold')], escorts=[...options.escorts];
    if(reverse){wing.reverse();escorts.reverse();}
    const sim=createCombatSimulation({...options,escorts,manualEscortPolicy:'follow',formation:[order(7),...wing]});
    const start=sim.frame();
    const guardIndex=reverse?1:0;
    const front=start.escorts[guardIndex].player, middle=start.escorts[1-guardIndex].player;
    sim.setControls({target:{x:602,y:start.player.y}});
    for(let tick=1;tick<=150;tick++){
      sim.step();
      const frame=sim.frame(), guard=frame.escorts[guardIndex];
      assert.equal(frame.bullets.some(b=>!b.friendly),false);
      assert.equal(guard.player.y,front.y,'front row at tick '+tick);
      assert.equal(frame.escorts[1-guardIndex].player.y,middle.y);
      assert.equal(guard.covering,0);
    }
    assert.equal(sim.frame().escorts[guardIndex].player.x,602);
  }
});

test('a guard respects an empty row when following a flagship moving up the field', () => {
  const sim=createCombatSimulation({...options,escorts:options.escorts.slice(0,1),formation:[order(7),order(1,'guard')]});
  const initial=sim.frame(), depth=initial.player.y-initial.escorts[0].player.y;
  sim.setControls({target:{x:initial.player.x,y:720}});
  sim.step(84);
  const frame=sim.frame();
  assert.equal(frame.player.y,720);
  assert.equal(frame.player.y-frame.escorts[0].player.y,depth);
});

test('a quick reversal leaves room for a slower-reacting middle ship in the same lane', () => {
  const escorts=[escort('guardian'),escort('energy')];
  escorts[1].stats.aiLevel=1;
  const sim=createCombatSimulation({...options,escorts,formation:[order(7),order(1,'guard'),order(4,'hold')]});
  const initial=sim.frame(), [front,middle]=initial.escorts;
  const gap=middle.player.y-front.player.y;
  sim.setControls({target:{x:initial.player.x,y:740}});
  sim.step(84);
  sim.setControls({target:initial.player});
  for(let i=0;i<68;i++){
    sim.step();
    const [guard,wing]=sim.frame().escorts;
    // The pilots plan on different ticks. Allow some drift, never a row crossing.
    assert.ok(wing.player.y-guard.player.y>=gap*.75);
  }
});

test('manual flight can release both wings, leave them working together, or bring the formation along', () => {
  const run=(manualEscortPolicy,x=75)=>{
    const sim=createCombatSimulation({...options,formation:formation(),manualEscortPolicy});
    sim.setControls({target:{x,y:848}});
    sim.step(60);
    const view=sim.snapshot();
    assert.equal(view.player.x,x);
    return view.escorts;
  };
  const free=run('free');
  assert.deepEqual(free.map(e=>e.tactic),['free','free']);
  assert.equal(free[0].covering,null);
  assert.deepEqual(free[0].guardTargets,[]);
  const independent=run('independent');
  assert.deepEqual(independent,run('independent',530),'the flagship can fly either way without dragging its wing along');
  assert.deepEqual(independent.map(e=>e.tactic),['guard','hold']);
  assert.deepEqual(independent[0].guardTargets,[2]);
  assert.equal(independent[0].covering,2);
  assert.equal(independent[0].player.x,independent[1].player.x);
  const follow=run('follow');
  assert.deepEqual(follow,run(undefined));
  assert.deepEqual(follow[0].guardTargets,[0,2]);
  assert.equal(follow[0].covering,0);
  assert.equal(follow[0].player.x,75);
  assert.ok(follow[1].player.x<independent[1].player.x-150);
});

test('manual takeover and live policy switches do not rewrite assignments or refresh abilities', () => {
  const orders=formation();
  orders[1].abilityMode='manual';
  const sim=createCombatSimulation({...options,formation:orders,autopilot:true,manualEscortPolicy:'free'});
  const guard=()=>sim.snapshot().escorts[0];
  sim.step();
  assert.equal(guard().covering,0);
  assert.ok(sim.activateEscortAbility(0).ok);
  sim.setControls({moveX:1});
  assert.equal(guard().tactic,'free');
  sim.pause();
  assert.ok(sim.setManualEscortPolicy('independent').ok);
  assert.equal(sim.setManualEscortPolicy('invalid').ok,false);
  assert.equal(sim.snapshot().manualEscortPolicy,'independent');
  assert.deepEqual(guard().guardTargets,[2]);
  sim.resume();
  sim.step();
  assert.equal(guard().covering,2);
  assert.equal(guard().abilityMode,'manual');
  assert.ok(guard().ability.active);
  assert.equal(guard().ability.charges,0);
  sim.setAutopilot(true);
  assert.ok(sim.setManualEscortPolicy('free').ok);
  assert.equal(guard().tactic,'guard');
  assert.deepEqual(guard().guardTargets,[0,2]);
  sim.setAutopilot(false);
  assert.equal(guard().tactic,'free');
  assert.equal(orders[1].tactic,'guard');
  sim.destroy();
  assert.equal(sim.setManualEscortPolicy('independent').ok,false);
});

test('independent orders neither chase an isolated flagship nor focus its target', () => {
  const fleet=setup(),[lead,guard,wing]=fleet;
  wing.cell=5;
  wing.assignedTactic='focus';
  applyEscortPolicy(fleet,'independent',0);
  lead.player.x=740;
  const plan=m=>tacticalOrders(fleet,m,1,[],[],null);
  assert.deepEqual(guard.guardTargets,[]);
  assert.deepEqual(plan(guard).station,guard.start);
  assert.equal(plan(guard).tactic,'hold');
  lead.goal={target:{id:1}};
  guard.goal={target:{id:2}};
  assert.equal(plan(wing).focusId,2);
  applyEscortPolicy(fleet,'follow',1);
  assert.equal(plan(wing).focusId,1);
});

function setup(orders=formation()) {
  const fleet=createTacticalFleet(orders,3);
  for (const member of fleet) Object.assign(member, {
    player:{...member.start,hull:300,shield:100},maxHull:300,maxShield:100,
    speed:300,immune:()=>false,radius:r=>r,
  });
  return fleet;
}
const round = {x:300,y:696,vx:0,vy:300,r:4,type:'beam',damage:8};

test('a guard can still intercept a diagonal round aimed only at the middle ship in its column', () => {
  const fleet=setup([order(7),order(1,'guard'),order(4,'hold')]);
  const [lead,guard,wing]=fleet;
  tacticalOrders(fleet,guard,1,[],[],null);
  assert.equal(guard.covering,lead.index);
  const shot={...round,x:316,y:558,vx:120};
  const {station}=tacticalOrders(fleet,guard,40,[],[shot],null);
  assert.equal(guard.covering,wing.index);
  assert.equal(station.y,guard.start.y);
  assert.ok(station.x<guard.start.x);
});

test('back line discounts only a shot crossing a live guard, never a missile, heavy shot or locked beam', () => {
  const fleet=setup(),[lead,guard,wing]=fleet;
  const shots=[round,{...round,type:'missile'},{...round,heavy:true},{...round,damage:95},
    {...round,y:780},{...round,x:355},{...round,barrage:true}];
  const plan=m=>tacticalOrders(fleet,m,1,[],shots,null);
  assert.deepEqual(plan(guard).bullets,shots.slice(1).filter(b=>b.y<guard.player.y));
  assert.deepEqual(plan(lead).bullets,shots.slice(1));
  assert.deepEqual(plan(wing).bullets,shots);
  const lane={phase:'locked',width:100,x:300,y:155};
  for(const member of [lead,guard]) {
    const p=planAutopilot({...plan(member),level:3,player:member.player,hazards:[lane]});
    assert.match(p.decision,/轴炮/);
    assert.ok(Math.abs(p.x-lane.x)>lane.width/2);
  }
  guard.goal={x:432,y:736};
  assert.deepEqual(plan(lead).bullets,shots);
  guard.goal=null;
  guard.player.hull=0;
  assert.deepEqual(plan(lead).bullets,shots);
});

test('a reachable incoming round takes precedence over the idle patrol, disabled allies are skipped', () => {
  const fleet=setup(),[lead,guard,wing]=fleet;
  const diagonal={...round,x:320,y:490,vx:95};
  const orders=tacticalOrders(fleet,guard,1,[],[diagonal],null);
  assert.equal(guard.covering,wing.index);
  assert.ok(orders.station.x>guard.player.x && orders.station.x<wing.player.x);
  wing.player.hull=0;
  tacticalOrders(fleet,guard,2,[],[diagonal],null);
  assert.equal(guard.covering,lead.index);
  lead.player.hull=0;
  assert.equal(tacticalOrders(fleet,guard,3,[],[],null).tactic,'hold');
  assert.equal(guard.covering,null);
});

test('guard withdrawal ignores short weapon range until the shield recovers, critical hull stays back', () => {
  const fleet=setup(),guard=fleet[1];
  const plan=()=>tacticalOrders(fleet,guard,1,[],[],null);
  guard.player.shield=0;
  const retreat=plan();
  const p=planAutopilot({...retreat,player:guard.player,level:3,
    enemies:[{x:300,y:200,hp:100,r:17}],stats:{weapons:[{range:200,damage:20}]}});
  assert.ok(p.y>guard.player.y);
  assert.equal(guard.covering,null);
  guard.player.shield=20;
  assert.equal(plan().tactic,'withdraw');
  guard.player.shield=60;
  assert.equal(plan().tactic,'guard');
  guard.player.hull=10;
  assert.equal(plan().tactic,'withdraw');
  guard.immune=()=>true;
  assert.equal(plan().tactic,'guard');
});

test('manual escort abilities wait for orders while piloting continues, auto allows a preemptive cast', () => {
  const orders=[order(3),order(0,'guard','manual'),order(4,'hold')];
  const sim=createCombatSimulation({...options,formation:orders,autopilot:true,simulationSpeed:4});
  assert.ok(sim.activateEscortAbility(1).ok);
  assert.equal(sim.activateEscortAbility(1).ok,false);
  sim.step(520);
  const first=sim.snapshot().escorts[0];
  assert.ok(first.ability.canUse);
  assert.equal(first.abilityMode,'manual');
  assert.ok(first.covering!=null);
  first.guardTargets.length=0;
  assert.deepEqual(sim.snapshot().escorts[0].guardTargets,[0,2]);
  sim.pause();
  assert.ok(sim.setEscortAbilityMode(0,'auto').ok);
  assert.equal(sim.activateEscortAbility(0).ok,false);
  assert.equal(sim.setEscortAbilityMode(0,'bad').ok,false);
  assert.equal(sim.setEscortAbilityMode(-1,'auto').ok,false);
  assert.equal(sim.activateEscortAbility(2).ok,false);
  sim.resume();
  assert.ok(sim.activateEscortAbility(0).ok);
  assert.ok(sim.snapshot().escorts[0].ability.active);
  assert.equal(sim.status().autopilot,true);
  assert.equal(sim.status().speedMultiplier,4);
  assert.equal(orders[1].abilityMode,'manual');
  sim.destroy();
  assert.equal(sim.setEscortAbilityMode(0,'auto').ok,false);
  assert.equal(sim.activateEscortAbility(0).ok,false);
});

test('attack, support, and hold use distinct posts and follow the manual flagship', () => {
  const fleet=setup(), [lead,,wing]=fleet;
  const plan=tactic=>{
    wing.tactic=tactic;
    const orders=tacticalOrders(fleet,wing,1,[],[],null);
    return planAutopilot({...orders,player:wing.player,level:3,enemies:[{x:432,y:180,r:20,hp:50}]});
  };
  assert.ok(plan('assault').y<wing.player.y);
  assert.ok(plan('support').y>wing.player.y);
  lead.player.x+=125;
  assert.ok(plan('hold').x>wing.player.x);
});

test('focus follows the flagship lock or manual firing line, including servos and guided launches', () => {
  const fleet=setup(),[lead,,wing]=fleet;
  wing.tactic='focus';
  const near={x:432,y:620,id:1,r:12,hp:50},far={x:300,y:360,id:2,r:12,hp:40};
  const enemies=[near,far];
  const select=()=>tacticalOrders(fleet,wing,1,enemies,[],null);
  assert.equal(select().focusId,2);
  lead.goal={target:near};
  assert.equal(select().focusId,1);
  lead.goal={target:far};
  assert.equal(planAutopilot({...select(),level:3,player:wing.player,enemies}).target.id,2);
  far.focused=true;
  const missile={...wing.player,vx:0,vy:-120};
  assert.equal(selectMissileTarget(missile,enemies,[],864,1080).id,2);
  const shots=[];
  const guns=createGunQueue({player:wing.player,canFitShots:()=>true,counts:{reserved:0},
    bullet:b=>shots.push(b),telemetry:{recordProjectile(){}}});
  const fire=servoAngle=>guns.start({attackType:'kinetic',offset:0,range:800,servoAngle},1,0,enemies);
  fire(.7);
  fire(.05);
  assert.ok(shots[0].vx<0);
  assert.equal(shots[1].vx,0);
});
