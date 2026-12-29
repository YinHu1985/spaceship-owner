import test from 'node:test';
import assert from 'node:assert/strict';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { clusterFragments } from '../src/combat-attachments.js';
import { effectiveVolleyDamage } from '../src/combat-damage.js';
import { ARENA_DAMAGE_SCALE } from '../src/arena-combat.js';
import { computeStats } from '../src/ship-stats.js';
import { makeItemInstance } from '../src/item-instances.js';
import { catalogEntries, renderCatalogRows } from '../src/ui/views/catalog.js';
import { renderItemDetail } from '../src/ui/views/hangar.js';
import { renderBattleModuleControls } from '../src/battle-bay.js';
import { weaponPatternText } from '../src/item-presentation.js';

const near = (actual, expected) => assert.ok(Math.abs(actual-expected)<1e-8, actual+' ≉ '+expected);
const layout = rows => ({
  ship:{upgrades:{}},
  items:rows.map(([type,x,y,mode],i)=>makeItemInstance(type,{id:'part-'+i,x,y,source:{mode}})),
});
const profile = state=>({...computeStats(state),maxHull:2000,energy:1000});
const simulate = (stats,opponent={})=>createCombatSimulation({
  stats, hull:stats.maxHull,
  arena:{ship:{name:'训练舰'},stats:{maxHull:2000,speed:31,weapons:[],...opponent}},
});
const shots = simulation=>simulation.frame().bullets.filter(b=>b.friendly&&!b.dead);

test('preheating trades sustained output for a larger independent hit and preserves a committed payload',()=>{
  const state=layout([['beam',2,2,'manual'],['beam_charge',1,2]]);
  const stats=profile(state),gun=stats.weapons[0],defense={shield:1000,shieldReduction:10};
  assert.equal(gun.damage,24);
  assert.equal(gun.interval,.6);
  assert.equal(effectiveVolleyDamage([gun],defense),14);
  const sim=simulate(stats);
  assert.ok(sim.manualFire(gun.id).ok);
  assert.equal(shots(sim).length,0);
  near(sim.snapshot().energy,1000-gun.energyCost);
  assert.equal(sim.frame().weapons[0].charge,0);
  sim.step(9);
  near(sim.frame().weapons[0].charge,.5);
  state.items[1].mode='off';
  assert.ok(sim.updateLoadout(profile(state)).ok);
  assert.equal(sim.manualFire(gun.id).ok,false);
  sim.step(9);
  assert.equal(shots(sim).length,1);
  assert.equal(shots(sim)[0].damage,24);
  sim.step(18);
  assert.ok(sim.manualFire(gun.id).ok);
  assert.equal(shots(sim).at(-1).damage,10);
});

test('intrinsic waves retain their trajectory with a compatible charger and ignore swing mounts',()=>{
  const state=layout([['wave_lance',2,2],['beam_charge',1,2],['swing_mount',3,2]]);
  const initial=profile(state);
  assert.equal(initial.weapons[0].projectilePattern,'ripple');
  assert.equal(initial.weapons[0].damage,72);
  assert.equal(initial.weapons[0].swingAngle,undefined);
  assert.deepEqual(initial.synergies.map(s=>s.sourceId),['part-1']);
  assert.match(weaponPatternText(initial.weapons[0]),/预热.*波动/);
  state.items[1].mode='off';
  assert.equal(profile(state).weapons[0].projectilePattern,'ripple');
  assert.equal(profile(state).weapons[0].damage,30);
});

test('swing mounts sweep in both directions on simulation time, including the centre of a kinetic fan',()=>{
  for(const type of ['beam','shotgun','howitzer']){
    const stats=profile(layout([[type,2,2,'manual'],['swing_mount',1,2]])),gun=stats.weapons[0],simulation=simulate(stats);
    for(const [ticks,sign] of [[24,1],[144,-1]]){
      simulation.step(ticks);
      assert.ok(simulation.manualFire(gun.id).ok);
      const volley=shots(simulation).slice(-(gun.projectileCount||1));
      assert.equal(volley.length,type==='shotgun'?5:1);
      assert.ok(volley.every(p=>p.damage===gun.damage));
      const centre=volley[Math.floor(volley.length/2)];
      near(Math.atan2(centre.vx,-centre.vy),sign*24*Math.PI/180);
    }
    near(simulation.snapshot().energy,1000-2*gun.energyCost);
  }
});

const clusterLayout=()=>layout([['cluster',2,2,'manual'],['missile_side',1,2]]);

test('a cluster rack supports a side launch without replacing its intrinsic split',()=>{
  const state=clusterLayout(),stats=profile(state),weapon=stats.weapons[0];
  assert.deepEqual(weapon.modifierFamilies,['missile_side']);
  assert.equal(stats.synergies.length,1);
  assert.equal(stats.missileDps,0);
  assert.equal(stats.kinetic,108);
  near(stats.kineticDps,72);
  assert.equal(weapon.launchMode,'side');
  near(effectiveVolleyDamage([weapon],{hull:200,armorReduction:5,antiAirReduction:60}),6*(18-5));
  for(const html of [renderItemDetail({state,ui:{rotation:0},item:state.items[0]}),renderBattleModuleControls(state,weapon.id)]){
    assert.match(html,/整轮伤害/);
    assert.match(html,/108/);
    assert.match(html,/分裂为 6 枚实弹/);
  }
  state.items[1].mode='off';
  const standard=profile(state).weapons[0];
  assert.equal(standard.clusterCount,6);
  assert.equal(standard.launchMode,undefined);
  assert.equal(standard.projectileCount,undefined);
});

test('one guided carrier splits once near a reachable target, retains its fired profile and deals per-pellet kinetic damage',()=>{
  const state=clusterLayout();
  state.items[1].mode='off';
  const stats=profile(state),weapon=stats.weapons[0];
  const sim=simulate(stats,{armorReduction:5,antiAirReduction:60});
  assert.ok(sim.manualFire(weapon.id).ok);
  assert.equal(shots(sim).length,1);
  assert.equal(shots(sim)[0].type,'missile');
  assert.equal(shots(sim)[0].guided,true);
  state.items[1].mode='on';
  assert.ok(sim.updateLoadout(profile(state)).ok);
  for(let tick=0;tick<180&&shots(sim).length===1;tick++)sim.step();
  const fragments=shots(sim);
  assert.equal(fragments.length,6);
  assert.ok(fragments.every(p=>p.type==='kinetic'&&!p.guided&&!p.clusterCount&&p.weaponId===weapon.id&&p.damage===18&&p.range===220));
  assert.equal(sim.snapshot().arena.hull,2000,'the carrier did not deal contact damage');
  near(sim.snapshot().energy,1000-weapon.energyCost);
  sim.step(90);
  const row=sim.snapshot().report.weapons[0];
  assert.equal(row.shots,1);
  assert.ok(row.hits>0&&row.hits<=6);
  near(row.blocked,row.hits*5);
  near(row.damage,row.hits*(18-5)*ARENA_DAMAGE_SCALE);
});

test('ready anti-air intercepts the carrier before it can split',()=>{
  const stats=profile(layout([['cluster',2,2,'manual']])),sim=simulate(stats,profile(layout([['pointdefense_far',0,0,'on']])));
  assert.ok(sim.manualFire(stats.weapons[0].id).ok);
  sim.step(180);
  assert.equal(sim.snapshot().arena.intercepted,1);
  assert.equal(sim.snapshot().report.totals.hits,0);
  assert.equal(shots(sim).length,0);
});

test('kinetic fragments use the launch side, speed and aim but cannot generate more fragments',()=>{
  for(const friendly of [false,true]){
    const missile={x:20,y:40,friendly,weaponId:'rack',clusterAngle:1,clusterCount:5,damage:20};
    const fragments=clusterFragments(missile,{x:20,y:friendly?0:80});
    near(fragments[2].vx,0);
    near(fragments[2].vy,friendly?-640:230);
    assert.ok(fragments.every(f=>f.friendly===friendly&&f.weaponId==='rack'&&f.damage===20&&f.type==='kinetic'));
    assert.deepEqual(clusterFragments(fragments[0]),[]);
  }
});

test('same-tick linked fire gives each automatic weapon exactly one boost regardless of iteration order',()=>{
  const rows=[['beam',2,2],['linked_fire',3,2],['cannon',5,2],['missile',3,0]];
  for(const order of [rows,[...rows].reverse()]){
    const state=layout(order),stats=profile(state);
    // Force identical trigger eligibility. Working range is tested separately.
    for(const w of stats.weapons)delete w.range;
    const sim=simulate(stats);
    assert.equal(stats.synergies.length,3);
    sim.step();
    const statuses=sim.snapshot().weaponStatus;
    for(const gun of stats.weapons){
      const status=statuses.find(s=>s.id===gun.id);
      assert.equal(status.shots,1);
      near(status.cooldownRemaining,gun.interval*.85);
    }
    near(sim.snapshot().energy,1000-(.55+.8+4));
    const link=state.items.find(i=>i.type==='linked_fire');
    for(const mode of ['off','on']){
      link.mode=mode;
      assert.ok(sim.updateLoadout(profile(state)).ok);
    }
    sim.step(15);
    const missile=sim.snapshot().weaponStatus.find(s=>s.id===stats.weapons.find(w=>w.family==='missile').id);
    near(missile.cooldownRemaining,1.2*.85-15/60);
    assert.equal(missile.shots,1);
  }
});

test('link uses real adjacency, never fires manual guns or bypasses the battery',()=>{
  const state=layout([['beam',1,2,'manual'],['linked_fire',2,2],['missile',4,2,'off']]);
  assert.equal(profile(state).synergies.length,0);
  state.items[2].mode='auto';
  const stats={...profile(state),energy:4.55},sim=simulate(stats);
  const [manual,rack]=stats.weapons;
  assert.equal(rack.linkId,state.items[1].id);
  assert.equal(manual.linkId,rack.linkId);
  sim.step();
  assert.equal(sim.snapshot().weaponStatus[0].shots,0);
  assert.ok(sim.manualFire(manual.id).ok);
  const [first,second]=sim.snapshot().weaponStatus;
  near(first.cooldownRemaining,manual.interval);
  near(second.cooldownRemaining,rack.interval*.85);
  sim.step(120);
  assert.deepEqual(sim.snapshot().shotsFired.map(w=>w.shots),[1,1]);
  near(sim.snapshot().energy,0);
});

test('the equipment catalog excludes legacy trajectory mounts and explains each unique attachment',()=>{
  const ui={catalogQuery:'',catalogCategory:'all',catalogRarity:'all'};
  const items=catalogEntries(ui);
  assert.ok(!items.some(([key])=>key==='siegebeam'));
  assert.ok(!items.some(([key])=>/^(kinetic_spread|beam_ripple|missile_salvo|missile_cluster)/.test(key)));
  for(const [family,pattern] of [['beam_charge',/2\.4/],['missile_side',/90/],
    ['swing_mount',/24°/],['linked_fire',/15%/]]){
    const variants=items.filter(([,d])=>d.family===family);
    assert.deepEqual(variants.map(([key])=>key),[family]);
    const html=renderCatalogRows({ui,items:variants});
    assert.match(html,pattern);
    assert.doesNotMatch(html,/undefined|NaN/);
  }
});
