import test from 'node:test';
import assert from 'node:assert/strict';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { createArenaRival } from '../src/arena-roster.js';
import { computeStats } from '../src/ship-stats.js';
import { makeItemInstance } from '../src/item-instances.js';
import { createCombatPower } from '../src/combat-power.js';
import { renderBattleReport } from '../src/ui/views/battle-report.js';
import { COMBAT_HEIGHT } from '../src/combat-world.js';

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' ≠ '+b);
function profile(...types){
  const items=types.map((type,i)=>makeItemInstance(type,{id:'part-'+i,x:i*4,y:0}));
  return {...computeStats({ship:{upgrades:{}},items}),maxHull:2000,energy:1000,speed:31};
}
function duel(stats,opposition){
  const impacts=[];
  const sim=createCombatSimulation({stats,hull:stats.maxHull,arena:{stats:opposition,ship:{name:'靶舰'}},
    onEvent:e=>{if(e.type==='intercept'||e.type==='intercept-hit')impacts.push(e);}});
  return {sim,impacts};
}
function launch(type,...defenses){
  const stats=profile(type);
  stats.weapons[0].mode='manual';
  const battle=duel(stats,profile(...defenses));
  assert.ok(battle.sim.manualFire(stats.weapons[0].id).ok);
  return battle;
}
function incoming(...defenses){
  const rival=profile('torpedo');
  rival.weapons[0].interval=99;
  return duel(profile(...defenses),rival);
}

test('each fired missile including drone pairs carries a detached profile, with a distinct hostile torpedo',()=>{
  for(const type of ['swarm','missile_hunter','drone_missile','loiter','missile','cluster','torpedo']){
    const {sim}=launch(type);
    const gun=profile(type).weapons[0];
    sim.step(15);
    const missiles=sim.frame().bullets;
    assert.ok(missiles.length,type);
    for(const b of missiles){
      assert.equal(b.model,type);
      assert.equal(b.missileClass,gun.missileClass);
      assert.equal(b.maxHp,gun.missileHp);
      assert.equal(b.hp,b.maxHp);
    }
    assert.ok(sim.updateLoadout(profile()).ok);
    missiles[0].hp=0;
    assert.equal(sim.frame().bullets[0].hp,gun.missileHp);
  }
  const {sim}=duel(profile(),computeStats(createArenaRival('sovereign')));
  sim.step(10);
  const b=sim.frame().bullets.find(b=>!b.friendly&&b.model==='torpedo');
  assert.equal(b.missileClass,'torpedo');
  assert.equal(b.hp,66);
  assert.equal(profile('torpedo').weapons[0].damage,168);
});

test('a damaged torpedo keeps its warhead, and each nonlethal shot costs energy without claiming a kill',()=>{
  const {sim,impacts}=incoming('pointdefense');
  sim.step(230);
  const {report,hull,energy,intercepted}=sim.snapshot();
  assert.deepEqual(impacts.map(e=>e.hp),[53,40]);
  assert.ok(impacts.every(e=>e.type==='intercept-hit'&&e.y>COMBAT_HEIGHT/2&&e.toY<e.y));
  assert.equal(intercepted,0);
  assert.equal(report.intercepted,0);
  assert.equal(report.totals.damage,0);
  close(2000-hull,(168-3)/3);
  close(1000-energy,.44);
  close(report.totals.interceptEnergyUsed,.44);
  assert.deepEqual(report.pointDefenses,[{id:'part-0',type:'pointdefense',shots:2,kills:0,damage:26,energySpent:.44}]);
});

test('two different mounts can finish one torpedo, with mirrored positions and no overkill in either report',()=>{
  const guns=['pointdefense_far','pointdefense_burst'];
  const {sim,impacts}=incoming(...guns);
  sim.step(230);
  const {report,hull}=sim.snapshot();
  assert.equal(hull,2000);
  assert.equal(report.intercepted,1);
  assert.equal(impacts.at(-1).type,'intercept');
  const rows=report.pointDefenses;
  assert.deepEqual(rows.map(g=>[g.shots,g.kills,g.damage]),[[2,1,45],[3,0,21]]);
  close(report.totals.interceptEnergyUsed,2*.48+3*.14);
  close(report.totals.energySpent,0);
  rows[0].name='<xxx>';
  const html=renderBattleReport(report);
  assert.match(html,/近防记录/);
  assert.match(html,/削减耐久/);
  assert.match(html,/&lt;xxx&gt;/);
  rows[0].damage=0;
  assert.equal(sim.snapshot().report.pointDefenses[0].damage,45);
  const reverse=launch('torpedo',...guns);
  reverse.sim.step(230);
  assert.equal(reverse.sim.snapshot().arena.intercepted,1);
  assert.equal(reverse.sim.snapshot().report.intercepted,0);
  assert.ok(reverse.impacts.every(e=>e.y<COMBAT_HEIGHT/2&&e.toY>e.y));
  assert.equal(reverse.impacts.reduce((n,e)=>n+e.damage,0),66);
});

test('range, time to split and rate change which volleys get through',()=>{
  for(const [type,gun,stopped,hits] of [
    ['swarm','pointdefense_burst',5,0],['swarm','pointdefense_far',2,3],
    ['cluster','pointdefense_far',1,0],['cluster','pointdefense',0,2],
    ['missile','pointdefense_short',1,0],['torpedo','pointdefense_far',0,1],
  ]){
    const {sim}=launch(type,gun);
    sim.step(300);
    const {arena,report}=sim.snapshot();
    assert.equal(arena.intercepted,stopped,type+' vs '+gun);
    assert.equal(report.totals.hits,hits,type+' vs '+gun);
  }
});

test('a cluster carrier commits before the fuse and the fragments follow its heading',()=>{
  const {sim}=launch('cluster');
  let heading;
  for(let tick=0;tick<200;tick++){
    sim.step();
    const shots=sim.frame().bullets.filter(b=>b.friendly);
    if(shots.length===1&&shots[0].ballistic){
      const [b]=shots;
      heading??=Math.atan2(b.vy,b.vx);
      close(Math.atan2(b.vy,b.vx),heading);
    }
    if(shots.length===6){
      assert.ok(Number.isFinite(heading));
      const aggregate=key=>shots.reduce((sum,b)=>sum+b[key],0);
      close(Math.atan2(aggregate('vy'),aggregate('vx')),heading);
      return;
    }
  }
  assert.fail('carrier never released its fragments');
});

test('hot re-equipping a gun preserves its firing clock, and malformed profiles cannot replace it',()=>{
  const stats=profile('pointdefense');
  const {sim,impacts}=incoming('pointdefense');
  for(let i=0;i<200&&!impacts.length;i++)sim.step();
  assert.equal(impacts.length,1);
  assert.ok(sim.updateLoadout(profile()).ok);
  assert.ok(sim.updateLoadout(stats).ok);
  assert.ok(!sim.updateLoadout({...stats,pointDefenses:[...stats.pointDefenses,...stats.pointDefenses]}).ok);
  const invalid=profile('torpedo');
  invalid.weapons[0].missileHp=-1;
  assert.ok(!sim.updateLoadout(invalid).ok);
  stats.pointDefenses[0].interceptPower=999;
  sim.step(15);
  assert.equal(impacts.length,2);
  assert.equal(impacts[1].tick-impacts[0].tick,15);
  assert.equal(impacts[1].hp,40);
  assert.equal(sim.snapshot().report.pointDefenses.length,1);
});

test('defense reserves each enabled gun once and escorts report their own shots against campaign fire',()=>{
  const stats=profile('pointdefense_far','pointdefense_burst');
  const power=createCombatPower({shield:0,energy:5});
  power.equip(stats);
  power.setPriority('defense');
  close(power.weaponEnergy(5),5-.48-.14);
  power.equip(profile('pointdefense_far'));
  close(power.weaponEnergy(5),5-.48);
  stats.hullType='assault';
  const sim=createCombatSimulation({stats:profile(),hull:2000,encounter:{seed:10,difficulty:1,danger:1},
    escorts:[{ship:{id:'ally',hullType:stats.hullType},stats,hull:stats.maxHull}]});
  sim.step(29*60);
  const {report}=sim.snapshot();
  assert.equal(report.pointDefenses.length,2);
  assert.ok(report.pointDefenses.every(g=>g.id.startsWith('ally/')&&g.shots>0));
  close(report.totals.interceptEnergyUsed,report.pointDefenses.reduce((n,g)=>n+g.energySpent,0));
});
