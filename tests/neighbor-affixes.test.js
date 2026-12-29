import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG } from '../src/catalog.js';
import { equipmentPool } from '../src/loot-rules.js';
import { NEIGHBOR_AFFIXES } from '../src/neighbor-affixes.js';
import { makeItemInstance } from '../src/item-instances.js';
import { computeStats } from '../src/ship-stats.js';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { resolveItem, rollAffixes } from '../src/equipment.js';
import { rng } from '../src/random.js';

const fitted=(type,x,y,affixes={},rotation=0)=>makeItemInstance(type,{
  id:type+'-'+x+'-'+y,x,y,rotation,source:{affixes},
});
const layout=(...items)=>computeStats({ship:{upgrades:{}},items});
const close=(a,b,label='')=>assert.ok(Math.abs(a-b)<.0001,label+' '+a+' ≠ '+b);

test('all six scanner rolls are reachable, and even orange can omit any one of them',()=>{
  const keys=['scanDamage','scanSpeed','scanAA','neighborTurn','neighborFlight','neighborSystemSaving'];
  assert.deepEqual(CATALOG.scanner.affixPool,keys);
  const random=rng('scanner'), sets=new Set();
  for(let i=0;i<500;i++){
    const affixes=rollAffixes('scanner',random,{rarity:'orange'});
    const item=resolveItem({type:'scanner',affixes});
    assert.equal(item.rarity,'orange');
    assert.ok([3,4].includes(Object.keys(affixes).length));
    sets.add(Object.keys(affixes).sort().join(','));
  }
  assert.equal(sets.size,35); // 6 choose 3 plus 6 choose 4.
});

test('every neighbor roll on every source changes a matching target, never the unconnected ship',()=>{
  const targets={
    neighborStorage:'battery',neighborRegen:'reactor',neighborShield:'shield',neighborArmor:'armor',
    neighborAA:'pointdefense',neighborDrive:'thruster',neighborRepair:'repairbot',neighborSystemSaving:'thruster',
    neighborTurn:'missile',neighborFlight:'drone',neighborBlast:'cannon',neighborPulse:'emp',
    neighborBeamRange:'beam',neighborBeamSaving:'beam',neighborRange:'cannon',
    neighborVelocity:'cannon',neighborRate:'cannon',neighborSaving:'cannon',
  };
  const seen=new Set();
  for(const type of equipmentPool)for(const key of CATALOG[type].affixPool){
    const rule=NEIGHBOR_AFFIXES[key];
    if(!rule)continue;
    const name=type+'/'+key;
    seen.add(key);
    const source=fitted(type,1,2,{[key]:1});
    const plain={...source,affixes:{}};
    assert.deepEqual(layout(source),layout(plain),name);
    // Align the rightmost occupied cell with the left edge of the target.
    const [x,y]=CATALOG[type].shape.reduce((a,b)=>a[0]>=b[0]?a:b);
    const target=fitted(targets[key],2+x,2+y);
    const initial=layout(plain,target),after=layout(source,target);
    const link=after.synergies.find(s=>s.name===rule.label);
    assert.equal(link?.sourceId,source.id,name);
    assert.equal(link.targetId,target.id,name);
    const read=stats=>rule.operation?stats.weapons.find(w=>w.id===target.id)[rule.stat]:stats[link.stat];
    assert.notEqual(read(initial),read(after),name);
    close(read(after)-read(initial),link.amount,name);
    assert.deepEqual(layout(source,{...target,mode:'off'}),layout(plain,{...target,mode:'off'}),name);
    assert.deepEqual(layout({...source,mode:'off'},target),layout({...plain,mode:'off'},target),name);
  }
  assert.deepEqual(seen,new Set(Object.keys(NEIGHBOR_AFFIXES)));
});

test('one scanner supports multiple neighbors and each target takes only its best eligible bonus',()=>{
  const scan=fitted('scanner',2,3,{neighborTurn:.5,neighborFlight:1});
  const missile=fitted('missile',2,1),drone=fitted('drone',2,4);
  const stronger=fitted('ai_tactical',2,0,{neighborTurn:1},1);
  const diagonal=fitted('drone',4,4);
  const stats=layout(scan,missile,drone,stronger,diagonal);
  const find=item=>stats.weapons.find(w=>w.id===item.id);
  close(find(missile).turnRate,CATALOG.missile.weapon.turnRate*1.2);
  close(find(drone).droneSpeed,384);
  close(find(diagonal).droneSpeed,320);
  assert.deepEqual(stats.synergies.filter(s=>s.stat==='turnRate').map(s=>s.sourceId),[stronger.id]);
  stronger.mode='off';
  close(layout(scan,missile,stronger).weapons[0].turnRate,CATALOG.missile.weapon.turnRate*1.1);
  assert.equal(layout(scan,fitted('drone_missile',2,1)).synergies.some(s=>s.stat==='turnRate'),false);
});

test('per-roll selection is stable for ties, works after rotation and uses the target’s own stats once',()=>{
  const top=fitted('battery',2,0,{neighborRegen:.5,neighborShield:.5});
  const left=fitted('battery',0,2,{neighborRegen:.5});
  const core=fitted('reactor',2,2,{output:.5,neighborStorage:1});
  const input=structuredClone([top,left,core]);
  for(const stats of [layout(top,left,core),layout(core,left,top)]){
    assert.equal(stats.synergies.find(s=>s.name==='邻接反应堆回能').sourceId,top.id);
    close(stats.regen,4*1.16*(1+.25+.05));
    close(stats.energy,224);
  }
  assert.deepEqual([top,left,core],input);
  const plate=fitted('armor',3,2,{capacity:.5},1);
  const bot=fitted('repairbot',1,4,{neighborArmor:1});
  close(layout(plate,bot).maxHull,120+45*1.2*1.1);
  plate.rotation=0;
  close(layout(plate,bot).maxHull,120+45*1.2);
});

test('one neighboring saver discounts only powered systems, using the best source for each receiver',()=>{
  const scan=fitted('scanner',2,2,{neighborSystemSaving:1}),cpu=fitted('ai_basic',1,1,{neighborSystemSaving:.5});
  const shield=fitted('shield',2,0,{shieldSaving:.5,rechargeSaving:1});
  const engine=fitted('booster_micro',4,2,{driveSaving:1});
  const aa=fitted('pointdefense',2,3,{interceptSaving:.75});
  const beam=fitted('beam',1,2);
  const load=()=>layout(scan,cpu,shield,engine,aa,beam);
  const stats=load();
  close(stats.driveEnergyPerSecond,.1*.7*.88);
  close(stats.shieldEnergyPerSecond,.14*.85*.88);
  close(stats.shieldEnergyPerPoint,.12*.7*.88);
  close(stats.interceptEnergyCost,.22*.775*.88);
  close(stats.weaponEnergyPerSecond,2.75);
  close(stats.systemEnergyPerSecond,(.1*.7+.14*.85)*.88);
  close(stats.totalEnergyPerSecond,2.75+(.1*.7+.14*.85)*.88);
  assert.deepEqual(stats.synergies.filter(s=>s.name==='邻接设备节能').map(s=>s.sourceId),[scan.id,scan.id,scan.id]);
  scan.mode='off';
  close(load().shieldEnergyPerPoint,.12*.7*.94);
  close(load().interceptEnergyCost,.22*.775);
  close(load().driveEnergyPerSecond,.1*.7);
});

test('pulse and beam support respect weapon families and continue into actual shot parameters',()=>{
  const prism=fitted('prism',1,2,{neighborBeamRange:1,neighborBeamSaving:1});
  const range=fitted('armor',2,1,{neighborRange:1});
  const beam=fitted('beam',2,2);
  beam.mode='manual';
  const stats=layout(prism,beam,range);
  close(stats.weapons[0].range,660*1.15*1.12);
  close(stats.weapons[0].energyCost,.55*.92);
  const sim=createCombatSimulation({stats:{...stats,energy:100},hull:stats.maxHull,encounter:{seed:3,difficulty:1,danger:1}});
  assert.ok(sim.manualFire(beam.id).ok);
  close(sim.frame().bullets.find(b=>b.friendly).range,660*1.15*1.12);
  sim.destroy();
  assert.equal(layout(prism,fitted('wave_lance',2,2)).synergies.length,0);
  assert.equal(layout(prism,range,fitted('beam_red',1,2)).synergies.length,0);
  const pulse=fitted('emp_lock',1,2,{neighborPulse:1,neighborSaving:1});
  const recipient=fitted('emp',4,3),gun=fitted('cannon',0,2);
  const loadout=layout(pulse,recipient,gun);
  close(loadout.weapons[1].interval,60/1.1);
  close(loadout.weapons[2].energyCost,.8*.94);
  assert.equal(loadout.synergies.length,2);
});
