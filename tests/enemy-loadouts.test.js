import test from 'node:test';
import assert from 'node:assert/strict';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { createEnemyLoadout, armEnemy, enemyModule } from '../src/enemy-loadouts.js';
import { bossLoadout, fitBossParts, disablePart, recoverPart } from '../src/boss-parts.js';
import { ENEMY_HULL_TYPES, ENEMY_MODELS } from '../src/enemy-types.js';
import { computeStats } from '../src/ship-stats.js';
import { canPlace } from '../src/ship-layout.js';
import { enemyHullDimensions } from '../src/ship-config.js';
import { HULL_TYPES } from '../src/hull-types.js';
import { resolveItem } from '../src/equipment.js';
import { CATALOG } from '../src/catalog.js';
import { renderEncounterIntel } from '../src/ui/views/encounter-intel.js';

const seeds={lance:1,hive:2,scythe:7,prism:8,arsenal:10,bastion:15};
const durable={maxHull:1e6,weapons:[]};

test('enemy presets meet the same low-grade score and count limits as player rolls',()=>{
  for(const [quality,rarity,score,count] of [
    [0,'white',0,0],[.04,'green',.25,2],[.2,'green',.5,2],[.3,'green',.70,2],
    [.32,'green',.75,2],[.58,'blue',1.4,3],
  ]){
    const item=resolveItem(enemyModule('beam',{id:'preset'},quality));
    assert.equal(item.rarity,rarity);
    assert.equal(item.affixScore,score);
    assert.equal(Object.keys(item.affixes).length,count);
    assert.ok(Object.values(item.affixes).every(part=>Number.isInteger(part*20)));
  }
});

test('all patrol, ground and commander presets fit real bays across every tier and density',()=>{
  for(const model of Object.values(ENEMY_MODELS)){
    for(const difficulty of [1,3,5,6,9,10])for(const swarm of [false,true]){
      const parts=bossLoadout({seed:difficulty},0,model.id);
      const layout=createEnemyLoadout({modelId:model.id,difficulty,special:true,swarm,parts});
      if(model.object||model.supply||model.support){
        assert.equal(layout,null);continue;
      }
      assert.ok(layout.items.length>0);
      if(ENEMY_HULL_TYPES[model.id]){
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
        assert.ok(item.untradeable);
        assert.ok(!CATALOG[item.type].legacy);
        const resolved=resolveItem(item);
        assert.ok(resolved.affixScore>0&&resolved.affixScore<=2.5);
        if(model.final)assert.equal(resolved.rarity,'orange');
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
    assert.doesNotMatch(html,/data-item=|data-inventory=|data-action=|<button |\stitle=/);
    const plan=createEnemyLoadout({modelId,difficulty:6,parts:bossLoadout(encounter,0,modelId)});
    const list=html.match(/class="enemy-fitting-list">[^]*?<\/div>/)[0];
    const previews=[...list.matchAll(/data-gear-preview="([^"]+)"/g)].map(([,encoded])=>JSON.parse(encoded.replaceAll('&quot;','"')));
    for(const item of plan.items)assert.deepEqual(previews.find(p=>p.type===item.type)?.affixes,item.affixes);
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

test('destroyed hardpoints stay disabled, lose adjacency, and intact salvage ignores the mounted model',()=>{
  const e={id:11,age:1,x:0,y:0,modelId:'bastion',r:62,boss:true,armorReduction:4,shieldReduction:0,antiAir:0,antiAirReduction:0,maxHp:1000};
  fitBossParts(e,{seed:15},0);
  const battery=armEnemy(e,{difficulty:6});
  const gun=e.parts.find(p=>p.kind==='gun');
  gun.tagged=true;
  const mount=battery.getGun(gun);
  assert.equal(recoverPart([gun]),'cannon');
  assert.notEqual(recoverPart([gun]),mount.type);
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
  assert.equal(recoverPart([gun]),'refit_actuator');
  e.age=12;
  assert.equal(battery.discharge(mount),false);
  assert.ok(battery.discharge());
});

test('NPC flight starts on launch, maintains only a live shield and shares a clock with firing',()=>{
  const e={id:1,modelId:'skimmer',special:true,age:0,flight:{delay:.5},shield:20};
  const fit=armEnemy(e,{difficulty:1});
  const {regen,driveEnergyPerSecond,shieldEnergyPerSecond}=fit.stats;
  assert.ok(driveEnergyPerSecond>0&&shieldEnergyPerSecond>0);
  e.energy=0;
  e.age=1;
  fit.advancePower();
  const expected=regen-shieldEnergyPerSecond-driveEnergyPerSecond*.5;
  assert.ok(Math.abs(e.energy-expected)<1e-9);
  assert.equal(e.shield,20);
  e.shield=0;
  e.overload=true;
  e.age=2;
  assert.ok(fit.discharge());
  assert.ok(Math.abs(e.energy-(expected+regen*2-driveEnergyPerSecond-fit.main.energyCost))<1e-9);
  assert.equal(e.shield,0);
  const after=e.energy;
  fit.advancePower();
  assert.equal(e.energy,after);

  const turret={id:2,modelId:'turret',age:0,surface:true};
  const ground=armEnemy(turret,{difficulty:1});
  turret.energy=0;
  turret.age=1;
  ground.advancePower();
  assert.equal(ground.stats.driveEnergyPerSecond,0);
  assert.equal(turret.energy,ground.stats.regen);
});

test('destroyed drives and shields stop consuming energy from the moment they are disabled',()=>{
  for(const [modelId,field] of [['scythe','driveEnergyPerSecond'],['prism','shieldEnergyPerSecond']]){
    const e={id:1,modelId,x:0,y:0,r:62,boss:true,age:0,maxHp:1000,shield:20,maxShield:20,
      antiAir:0,antiAirReduction:0,shieldReduction:4,armorReduction:0};
    fitBossParts(e,{seed:seeds[modelId]},0);
    const fit=armEnemy(e,{difficulty:1});
    const rate=fit.stats[field];
    assert.ok(rate>0);
    e.energy=0;
    for(const [index,part] of e.parts.entries()){
      const expected=e.energy+fit.stats.regen-fit.stats.systemEnergyPerSecond;
      e.age++;
      if(part.kind==='shield')fit.advancePower();
      disablePart(e,part,e.age);
      fit.disable(part);
      assert.ok(Math.abs(e.energy-expected)<1e-9);
      assert.equal(fit.stats[field],index?0:rate/2);
    }
  }
});

test('active enemy interception pays once from the gun battery and fails without sufficient charge',()=>{
  const e={id:1,modelId:'bomber',special:true,age:0,antiAir:2};
  const fit=armEnemy(e,{difficulty:1});
  const {interceptEnergyCost,regen,driveEnergyPerSecond}=fit.stats;
  assert.ok(interceptEnergyCost>0);
  e.energy=interceptEnergyCost/2;
  assert.equal(fit.tryIntercept(),false);
  assert.equal(e.energy,interceptEnergyCost/2);
  e.age=interceptEnergyCost/2/(regen-driveEnergyPerSecond);
  assert.equal(fit.tryIntercept(),true);
  assert.ok(e.energy<1e-9);
  assert.equal(fit.discharge(),false);
  assert.equal(fit.tryIntercept(),false);
  const scripted={id:2,modelId:'dart',age:0,antiAir:1};
  const fallback=armEnemy(scripted,{difficulty:1});
  scripted.energy=0;
  assert.equal(fallback.stats.antiAir,0);
  assert.equal(fallback.tryIntercept(),false,'a craft without a gun cannot fire');
  assert.equal(scripted.energy,0);
});

test('major hulls share the live fitting preview but cannot pass any fixed module to salvage',()=>{
  for(const [modelId,flags] of [['warden',{finalBoss:true}],['siege',{majorBoss:true}],['orrery',{majorBoss:false,survivalBoss:true}]]){
    const encounter={seed:5,difficulty:10,danger:4,supplyRun:false,...flags};
    const sim=createCombatSimulation({encounter,stats:durable,hull:durable.maxHull});
    sim.step(17*60);
    const boss=sim.snapshot().boss,html=renderEncounterIntel(encounter);
    assert.equal(boss.modelId,modelId);
    assert.match(html,/查看舰装/);
    assert.match(html,/橙色/);
    assert.ok(boss.maxEnergy>0);
    for(const item of boss.equipment){
      assert.ok(html.includes(CATALOG[item.type].name));
      assert.equal(resolveItem(item).rarity,'orange');
    }
    boss.equipment[0].affixes.power=0;
    assert.ok(sim.snapshot().boss.equipment[0].affixes.power>0);
    for(const part of boss.parts){
      const item=sim.snapshot().boss.equipment.find(i=>i.id===part.itemId);
      assert.equal(part.itemType,item.type);
      const drop=recoverPart([{...part,tagged:true}]);
      assert.notEqual(drop,item.type);
      assert.equal(recoverPart([{...part,tagged:true,itemType:'beam_red'}]),drop);
      assert.ok(!CATALOG[drop].untradeable&&!CATALOG[drop].legacy);
    }
    sim.step(6*60);
    const after=sim.snapshot().boss;
    assert.ok(after.energy<after.maxEnergy);
    assert.ok(sim.frame().enemies.find(e=>e.boss).shots>0);
  }
});

test('losing the last final-boss AA mount disables interception and damaged coolers remove their own reserve',()=>{
  const e={id:1,modelId:'warden',x:0,y:0,r:98,age:0,major:true,boss:true,attackPhase:'cooling',
    phaseUntil:2,antiAir:4,antiAirReduction:9,armorReduction:5,shieldReduction:6,maxHp:10000};
  fitBossParts(e,{seed:5},0);
  const fit=armEnemy(e,{difficulty:10});
  const [gun]=fit.stats.pointDefenses;
  const cost=gun.interceptEnergyCost;
  assert.notEqual(cost,fit.stats.interceptEnergyCost,'mixed batteries must pay actual per-shot costs');
  assert.ok(fit.tryIntercept(gun));
  assert.equal(e.energy,e.maxEnergy-cost);
  for(const part of e.parts.filter(p=>p.kind==='aa')){
    const mount=fit.batteries.get(part.itemId);
    assert.equal(mount.origin,part);
    disablePart(e,part,0);fit.disable(part);
    assert.ok(!fit.batteries.has(part.itemId));
    assert.equal(fit.batteries.size,fit.stats.pointDefenses.length);
  }
  assert.equal(e.antiAir,0);
  assert.equal(e.antiAirReduction,0);
  assert.equal(fit.tryIntercept(),false);
  assert.equal(fit.stats.interceptEnergyCost,0);
  assert.equal(e.energy,e.maxEnergy-cost);
  const initial=e.maxEnergy;
  const cooler=e.parts.find(p=>p.kind==='cooler');
  disablePart(e,cooler,0);fit.disable(cooler);
  assert.ok(e.maxEnergy<initial);
  assert.equal(e.energy,e.maxEnergy);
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
