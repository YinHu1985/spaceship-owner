import test from 'node:test';
import assert from 'node:assert/strict';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { createDroneWing, DRONE_MUZZLE_Y, isDrone } from '../src/combat-drones.js';
import { COMBAT_HEIGHT as H, COMBAT_WIDTH as W } from '../src/combat-world.js';
import { computeStats } from '../src/ship-stats.js';

const near = (a,b) => assert.ok(Math.abs(a-b)<1e-7, `${a} ≉ ${b}`);
const item = (id,type,x,y,mode) => ({id,type,x,y,mode,rotation:0});
function loadout({controller='on', mode='manual', hullType='interceptor', arenaRange=true}={}) {
  const stats=computeStats({ship:{upgrades:{},hullType},items:[
    item('bay','drone',0,1,mode),item('control','drone_autonomy',1,1,controller),
    item('battery','battery',2,4,'on'),
  ]});
  // Isolate guidance over the full height of the practice field. The real
  // mount's acquisition boundary is tested separately, below.
  if(arenaRange&&controller==='on')stats.weapons[0].droneSeekRadius=1100;
  return stats;
}
const trainingShip = {maxHull:10000, speed:31, energy:200, weapons:[]};
const arena = {stats:trainingShip,ship:{name:'训练舰'}};

test('the autonomous bay uses the actual mount radius to acquire and release a contact',()=>{
  const stats=loadout({arenaRange:false});
  const wing=createDroneWing(),player={x:410,y:930};
  const enemy={id:2,x:410,y:410,r:17,hp:80};
  assert.equal(stats.weapons[0].droneSeekRadius,500);
  wing.sync(stats.weapons,player,0);
  wing.update(player,1,{enemies:[enemy]});
  assert.ok(!wing.get('bay').targetId);
  enemy.y+=10;
  wing.update(player,2,{enemies:[enemy]});
  assert.equal(wing.get('bay').targetId,2);
  enemy.y-=10;
  wing.update(player,3,{enemies:[enemy]});
  assert.equal(wing.get('bay').targetId,null);
});

test('detached drones split visible targets, converge on a lone boss and return smoothly without screening',()=>{
  const wing=createDroneWing(), player={x:W/2,y:H-110};
  const bay=loadout().weapons[0];
  assert.equal(isDrone({type:'drone_autonomy_blue'}),false);
  wing.sync([bay,{...bay,id:'follow',autonomous:false},{...bay,id:'second'}],player,0);
  const boss={id:3,x:610,y:180,hp:1000,r:64,boss:true};
  const enemies=[{id:2,x:210,y:120,r:17,hp:10},boss];
  for(let t=1;t<=145;t++)wing.update(player,t/60,{enemies});
  const [a,follow,b]=wing.snapshot();
  assert.equal(a.targetId,2);
  assert.equal(b.targetId,3);
  assert.ok(Math.abs(a.x-enemies[0].x)<9 && Math.abs(b.x-boss.x)<9);
  assert.ok(a.y>120+200 && b.y>boss.y+boss.r+200);
  assert.ok(!follow.targetId && Math.abs(follow.y-player.y)<35);
  assert.equal(wing.absorb({...a,r:5,damage:30},145/60),false);
  enemies[0].dead=true;
  for(let t=146;t<=265;t++)wing.update(player,t/60,{enemies});
  const [first,,second]=wing.snapshot();
  assert.equal(first.targetId,boss.id);
  assert.equal(second.targetId,boss.id);
  assert.ok(Math.abs(first.x-boss.x)<boss.r && Math.abs(second.x-boss.x)<boss.r);
  assert.ok(Math.hypot(first.x-second.x,first.y-second.y)>20);
  const gone=[{...boss,y:-10},{...boss,x:W+10},{...boss,y:H-90},{...boss,hp:0}];
  let old=first;
  for(let t=266;t<410;t++) {
    wing.update(player,t/60,{enemies:gone});
    const current=wing.get('bay');
    assert.equal(current.targetId,null);
    assert.ok(Math.hypot(current.x-old.x,current.y-old.y)<9);
    old={...current};
  }
  assert.ok(Math.abs(old.x-(player.x-58))<12 && Math.abs(old.y-player.y)<35);
});

test('manual autonomous bays steer without firing and hot toggles preserve the actual muzzle, battery and cooldown',()=>{
  const sim=createCombatSimulation({stats:loadout(),arena});
  sim.step(140);
  const {player,drones:[drone]}=sim.frame();
  assert.equal(drone.targetId,1);
  assert.ok(drone.y<H/2 && drone.y>sim.frame().enemies[0].y);
  assert.equal(sim.snapshot().shotsFired[0].shots,0);
  assert.ok(sim.manualFire('bay').ok);
  const projectile=sim.frame().bullets[0];
  near(projectile.x,drone.x);
  near(projectile.y,drone.y+DRONE_MUZZLE_Y);
  assert.equal(projectile.vx,0);
  assert.equal(projectile.damage,9);
  assert.ok(sim.updateLoadout(loadout({controller:'off'})).ok);
  const recalled=sim.snapshot();
  near(recalled.drones[0].x,drone.x);
  near(recalled.drones[0].y,drone.y);
  near(recalled.energy,100-.864);
  near(recalled.weaponStatus[0].energyCost,.54);
  sim.step(17);
  assert.match(sim.manualFire('bay').message,/冷却/);
  sim.step();
  assert.ok(sim.manualFire('bay').ok);
  near(sim.snapshot().energy,100-.864-.54);
  sim.step(100);
  assert.ok(Math.abs(sim.frame().drones[0].y-player.y)<35);
  assert.ok(sim.updateLoadout(loadout({mode:'auto'})).ok);
  sim.step();
  assert.equal(sim.frame().drones[0].targetId,1);
  for(let i=0;i<180&&sim.snapshot().weaponStatus[0].shots===2;i++)sim.step();
  near(sim.snapshot().report.totals.energySpent,.864*2+.54);
  assert.ok(sim.updateLoadout(loadout({mode:'off'})).ok);
  assert.equal(sim.frame().drones.length,0);
});

test('a large wing spreads into separate rows on a single boss without leaving its firing lanes',()=>{
  const player={x:410,y:930}, wing=createDroneWing(), bay=loadout().weapons[0];
  const boss={id:1,x:310,y:250,r:80,coreRadius:36,hp:3000,boss:true};
  wing.sync(Array.from({length:12},(_,id)=>({...bay,id})),player,0);
  for(let t=1;t<=300;t++){
    wing.update(player,t/60,{enemies:[boss]});
    if(t<140)continue;
    const drones=wing.snapshot();
    for(const [index,d] of drones.entries()){
      assert.ok(Math.abs(d.x-boss.x)<boss.coreRadius);
      assert.ok(d.y>boss.y+boss.r+200);
      for(const other of drones.slice(index+1))assert.ok(Math.hypot(d.x-other.x,d.y-other.y)>22);
    }
  }
});

test('the carrier takes temporary control of all active drones, then only fitted bays resume autonomous fire',()=>{
  const stats=loadout({hullType:'carrier',mode:'auto'});
  const sim=createCombatSimulation({stats,arena});
  sim.step(130);
  const [bay,scout]=sim.frame().drones;
  assert.equal(bay.targetId,1);
  assert.ok(!scout.targetId && !scout.deployed);
  assert.ok(sim.activateAbility().ok);
  sim.step(100);
  const sortie=sim.frame();
  assert.ok(sortie.drones.every(d=>d.deployed && d.targetId==null));
  assert.ok(sortie.drones[0].y<bay.y-100);
  const shots=sim.snapshot().weaponStatus[0].shots;
  sim.step(180);
  const during=sim.snapshot();
  assert.ok(during.weaponStatus[0].shots-shots>=16);
  near(during.report.totals.energySpent,during.weaponStatus[0].shots*.864);
  sim.step(80);
  const after=sim.frame();
  assert.ok(after.drones.every(d=>!d.deployed));
  assert.equal(after.drones[0].targetId,1);
  assert.ok(!after.drones[1].targetId);
  sim.step(110);
  const resumed=sim.frame();
  assert.ok(resumed.drones[0].y<H/2 && resumed.drones[0].y>resumed.enemies[0].y);
  assert.ok(Math.abs(resumed.drones[1].y-resumed.player.y)<35);
});

test('rebuilding after a sortie blocks autonomous guidance even if the bay is restarted',()=>{
  const player={x:410,y:930}, wing=createDroneWing(), bays=loadout().weapons;
  const enemies=[{id:1,x:275,y:175,r:22,hp:10}];
  wing.sync(bays,player,0);
  wing.update(player,1,{enemies,sortie:true});
  assert.equal(wing.absorb({...wing.get('bay'),r:4,damage:30},1),true);
  wing.sync([{...bays[0],mode:'off'}],player,2);
  wing.sync(bays,player,3);
  wing.update(player,4.99,{enemies});
  assert.deepEqual(wing.snapshot(),[]);
  wing.update(player,5,{enemies});
  const [drone]=wing.snapshot();
  assert.equal(drone.targetId,1);
  assert.ok(!drone.deployed && Math.hypot(player.x-drone.x,player.y-drone.y)<8);
});

test('allied ships share target assignments with reproducible movement across pause and fast-forward',()=>{
  const stats=loadout({mode:'auto'}), ship={id:'escort',hullType:stats.hullType};
  const run=()=>createCombatSimulation({stats,autopilot:true,escorts:[{ship,stats,hull:120}],encounter:{seed:42}});
  const a=run(), b=run();
  a.setSpeed(4);a.step(115);
  b.step(60);b.pause();b.step(55);b.resume();b.step(55);
  const aFrame=a.frame(), bFrame=b.frame();
  assert.ok(aFrame.drones[0].targetId && aFrame.escorts[0].drones[0].targetId);
  assert.notEqual(aFrame.drones[0].targetId,aFrame.escorts[0].drones[0].targetId);
  assert.deepEqual(aFrame.escorts,bFrame.escorts);
  assert.deepEqual(aFrame.drones,bFrame.drones);
  assert.deepEqual(aFrame.bullets,bFrame.bullets);
});
