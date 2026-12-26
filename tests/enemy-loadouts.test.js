import test from 'node:test';
import assert from 'node:assert/strict';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { createEnemyLoadout, armEnemy } from '../src/enemy-loadouts.js';
import { bossLoadout, fitBossParts, disablePart, recoverPart } from '../src/boss-parts.js';
import { ENEMY_HULL_TYPES, ENEMY_MODELS } from '../src/enemy-types.js';
import { computeStats } from '../src/ship-stats.js';
import { canPlace } from '../src/ship-layout.js';
import { enemyHullDimensions } from '../src/ship-config.js';
import { HULL_TYPES } from '../src/hull-types.js';
import { CATALOG } from '../src/catalog.js';
import { renderEncounterIntel } from '../src/ui/views/encounter-intel.js';

const seeds={lance:1,hive:2,scythe:7,prism:8,arsenal:10,bastion:15};
const durable={maxHull:1e6,weapons:[]};

test('all patrol, ground and commander presets fit real bays across every tier and density',()=>{
  for(const model of Object.values(ENEMY_MODELS)){
    for(const difficulty of [1,3,5,6,9,10])for(const swarm of [false,true]){
      const parts=bossLoadout({seed:difficulty},0,model.id);
      const layout=createEnemyLoadout({modelId:model.id,difficulty,special:true,swarm,parts});
      if(model.major||model.object||model.supply||model.support){
        assert.equal(layout,null);continue;
      }
      assert.ok(layout.items.length>0);
      if(model.boss){
        const {main}=enemyHullDimensions(ENEMY_HULL_TYPES[model.id],layout.ship.upgrades.grid);
        assert.equal(layout.ship.gridHeight,main.height);
      }
      assert.equal(layout.hardpoints.length,parts.length);
      assert.deepEqual(computeStats(layout),layout.stats);
      const ids=new Set();
      for(const item of layout.items){
        assert.ok(canPlace(layout,item,item.x,item.y),model.id+' '+item.type);
        if(CATALOG[item.type].weaponModifier){
          assert.ok(layout.stats.synergies.some(effect=>effect.sourceId===item.id),model.id+' must use '+item.type);
        }
        assert.ok(!ids.has(item.id));
        ids.add(item.id);
      }
      const gun=layout.stats.weapons[0];
      assert.equal(gun.attackType,model.attackType);
      assert.ok(gun.energyCost<=layout.stats.energy);
      if(model.id==='lancer')assert.ok(gun.chargeTime);
      if(model.id==='gunship')assert.ok(gun.linkId);
      if(model.id==='scythe')assert.ok(gun.swingAngle&&gun.projectileCount>=3);
      if(model.id==='arsenal')assert.equal(layout.stats.weapons.filter(w=>w.clusterCount).length,4);
    }
  }
});

test('the six read-only enemy bays match their live ship and component identities',()=>{
  for(const [modelId,seed] of Object.entries(seeds)){
    const encounter={seed,difficulty:6,danger:1,majorBoss:false,supplyRun:false};
    const html=renderEncounterIntel(encounter);
    const sim=createCombatSimulation({encounter,stats:durable,hull:durable.maxHull});
    sim.step(17*60);
    const first=sim.snapshot().boss;
    assert.equal(first.modelId,modelId);
    assert.equal(first.hullType,ENEMY_HULL_TYPES[modelId]);
    assert.ok(html.includes(HULL_TYPES[first.hullType].name));
    assert.match(html,/查看舰装/);
    assert.match(html,/data-grid="scan"/);
    assert.doesNotMatch(html,/data-item=|data-inventory=|data-action=|<button /);
    const plan=createEnemyLoadout({modelId,difficulty:6,parts:bossLoadout(encounter,0,modelId)});
    assert.deepEqual(first.equipment.map(i=>[i.type,i.x,i.y]),plan.items.map(i=>[i.type,i.x,i.y]));
    for(const part of first.parts) {
      assert.equal(first.equipment.find(item=>item.id===part.itemId).type,part.itemType);
      assert.ok(html.includes(CATALOG[part.itemType].name));
    }
    first.equipment[0].type='changed';
    assert.notEqual(sim.snapshot().boss.equipment[0].type,'changed');
    sim.step(100);
    assert.ok(sim.snapshot().boss.energy<first.maxEnergy,modelId);
    const weapons=new Set(first.equipment.map(i=>i.id));
    const frame=sim.frame();
    assert.ok([...frame.bullets,...frame.enemies].some(entity=>weapons.has(entity.weaponId)),modelId);
  }
});

test('destroyed hardpoints stay disabled, lose adjacency, and intact salvage is the installed model',()=>{
  const e={id:11,age:1,x:0,y:0,modelId:'bastion',r:62,boss:true,armorReduction:4,shieldReduction:0,antiAir:0,antiAirReduction:0,maxHp:1000};
  fitBossParts(e,{seed:15},0);
  const battery=armEnemy(e,{difficulty:6});
  const gun=e.parts.find(p=>p.kind==='gun');
  gun.tagged=true;
  const mount=battery.getGun(gun);
  assert.equal(recoverPart([gun],6),mount.type);
  assert.equal(CATALOG[mount.type].family,'railgun');
  assert.ok(battery.discharge(mount));
  assert.equal(battery.discharge(mount),false);
  const before=mount.damage;
  for(const p of e.parts.filter(p=>p.kind==='plate')){
    disablePart(e,p,0);battery.disable(p);
  }
  assert.ok(mount.damage<before);
  disablePart(e,gun,0);battery.disable(gun);
  assert.equal(battery.inspect().find(i=>i.id===gun.itemId).mode,'off');
  assert.equal(recoverPart([gun],6),'refit_actuator');
  e.age=12;
  assert.equal(battery.discharge(mount),false);
  assert.ok(battery.discharge());
});

test('spinal commanders warn before firing and an EMP breaks the lock',()=>{
  const emp={id:'test',mode:'manual',behavior:'emp',attackType:'beam',energyCost:0,damage:1,interval:60};
  for(const disrupt of [false,true]){
    const sim=createCombatSimulation({encounter:{seed:1,danger:1},stats:{...durable,weapons:[emp]},hull:durable.maxHull});
    sim.step(16*60);
    while(sim.snapshot().simTick<26*60&&!sim.snapshot().hazards.length)sim.step(3);
    const hazard=sim.snapshot().hazards[0];
    assert.equal(hazard.phase,'locked');
    assert.ok(hazard.timeToFire>1);
    if(disrupt)assert.ok(sim.manualFire(emp.id).ok);
    sim.step(75);
    assert.equal(sim.snapshot().hazards[0]?.phase,disrupt?undefined:'firing');
  }
});
