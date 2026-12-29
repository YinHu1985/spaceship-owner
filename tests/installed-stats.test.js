import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveItem } from '../src/equipment.js';
import { makeItemInstance } from '../src/item-instances.js';
import { computeStats, installedItemStats } from '../src/ship-stats.js';

const moduleAt=(type,x,y,affixes={},rotation=0)=>makeItemInstance(type,{
  id:type+'-'+x+'-'+y,x,y,source:{affixes},rotation,
});
const layout=(...items)=>({items,ship:{upgrades:{}}});
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' ≠ '+b);

test('inspection keeps rolled stats separate from simultaneous mount improvements and drawbacks',()=>{
  const gun=moduleAt('beam',2,2,{power:.5,rate:.5});
  const prism=moduleAt('prism',1,2,{neighborBeamRange:1});
  const charge=moduleAt('beam_charge',3,2);
  const computer=moduleAt('ai_basic',2,1);
  const state=layout(gun,prism,charge,computer),input=structuredClone(state);
  const {plain,installed}=installedItemStats(state,gun.id);
  assert.deepEqual(plain,resolveItem(gun));
  const w=installed.weapon;
  close(w.damage,plain.stats.beam*1.15*2.4);
  close(installed.stats.beam,w.damage);
  close(w.range,plain.weapon.range*1.15);
  close(w.width,plain.weapon.width*.8);
  close(w.interval,plain.weapon.interval*3);
  close(w.energyCost,plain.weapon.energyCost*2.7);
  assert.equal(w.chargeTime,.3);
  assert.equal(plain.weapon.chargeTime,undefined);
  assert.deepEqual(w,computeStats(layout(gun,prism,charge)).weapons[0]);
  assert.ok(computeStats(state).weapons[0].damage>w.damage,'global AI damage is not an adjacency bonus');
  assert.deepEqual(state,input);
});

test('system comparisons include the best active saving, local capacity and both shield charges only',()=>{
  const shield=moduleAt('shield',2,2,{capacity:.5,rechargeSaving:1});
  const scanner=moduleAt('scanner',2,4,{neighborSystemSaving:1});
  const computer=moduleAt('ai_basic',1,2,{neighborSystemSaving:.5});
  const core=moduleAt('reactor',4,2);
  const extra=moduleAt('shield',0,0);
  const state=layout(shield,scanner,computer,core,extra);
  const {plain,installed}=installedItemStats(state,shield.id);
  close(installed.stats.shield,plain.stats.shield*1.2);
  close(installed.stats.shieldEnergyPerSecond,plain.stats.shieldEnergyPerSecond*.88);
  close(installed.stats.shieldEnergyPerPoint,plain.stats.shieldEnergyPerPoint*.88);
  assert.ok(computeStats(state).shield>installed.stats.shield,'other shields do not inflate the item');
  scanner.mode='off';
  close(installedItemStats(state,shield.id).installed.stats.shieldEnergyPerPoint,plain.stats.shieldEnergyPerPoint*.94);
});

test('a linked manual weapon gains only when the actual layout contains another automatic receiver',()=>{
  const beam=moduleAt('beam',2,2),link=moduleAt('linked_fire',3,2,{linkCost:1,linkDamage:1});
  const cannon=moduleAt('cannon',5,3);
  beam.mode='manual';
  const state=layout(beam,link,cannon);
  for(const mode of ['manual','auto','off']){
    cannon.mode=mode;
    const {plain,installed}=installedItemStats(state,beam.id);
    assert.deepEqual(installed.weapon,computeStats(state).weapons[0]);
    assert.equal(installed.weapon.linkId,mode==='auto'?link.id:undefined);
    close(installed.stats.beam,plain.stats.beam*(mode==='auto'?1.06:1));
    close(installed.weapon.energyCost,plain.weapon.energyCost*(mode==='auto'?.94:1));
  }
});

test('only installed, enabled modules participate, respecting occupied cells and rotation',()=>{
  const plate=moduleAt('armor',3,2,{capacity:.5},1),bot=moduleAt('repairbot',1,4,{neighborArmor:1});
  const spare=moduleAt('battery',null,null);
  const state=layout(plate,bot,spare);
  const {plain,installed}=installedItemStats(state,plate.id);
  close(installed.stats.armor,plain.stats.armor*1.1);
  plate.rotation=0;
  assert.deepEqual(installedItemStats(state,plate.id).installed.stats,plain.stats);
  plate.mode='off';
  for(const id of [plate.id,spare.id,'unknown',undefined])assert.equal(installedItemStats(state,id),null);
});
