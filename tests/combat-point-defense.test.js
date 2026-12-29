import test from 'node:test';
import assert from 'node:assert/strict';
import { COMBAT_STEP } from '../src/combat-world.js';
import { createPointDefense, validPointDefenses } from '../src/combat-point-defense.js';

const cannon=(id,overrides={})=>({
  id,type:'pointdefense',antiAir:4,interceptPower:13,interceptRange:175,interceptEnergyCost:.22,...overrides,
});
const missile=(hp,overrides={})=>({
  type:'missile',missileClass:'light',hp,maxHp:hp,x:0,y:-80,vx:0,vy:400,r:6,dead:false,...overrides,
});
function station(guns,energy=1000){
  const battery=createPointDefense(),hits=[],defender={x:0,y:0};
  battery.equip(guns);
  function fire(elapsed,...targets){
    return battery.fire({defender,targets,elapsed,
      pay(gun){
        if(gun.interceptEnergyCost>energy+1e-9)return false;
        energy-=gun.interceptEnergyCost;
        return true;
      },
      onHit(gun,target,damage,killed){hits.push([gun.id,target,damage,killed]);},
    });
  }
  return {defender,hits,fire,equip:battery.equip,energy:()=>energy};
}

test('a point defense loadout needs independent IDs, positive rates, strengths and ranges, and nonnegative costs',()=>{
  assert.ok(validPointDefenses([]));
  assert.ok(validPointDefenses([cannon('a'),cannon('b',{interceptEnergyCost:0})]));
  for(const invalid of [null,{},[null],[cannon('')],[cannon('a'),cannon('a')],[cannon('x',{antiAir:0})],
    [cannon('x',{interceptPower:Infinity})],[cannon('x',{interceptRange:-1})],
    [cannon('x',{interceptEnergyCost:-.1})],[cannon('x',{interceptEnergyCost:NaN})]]){
    assert.equal(validPointDefenses(invalid),false);
  }
});

test('two guns can focus fire in a tick, with independent cooldowns and payment for every hit',()=>{
  const target=missile(66,{missileClass:'torpedo',damage:168});
  const slow=cannon('slow',{antiAir:2.5,interceptPower:22,interceptRange:110,interceptEnergyCost:.18});
  const bay=station([slow,cannon('fast')],1);
  assert.equal(bay.fire(0,target),2);
  assert.deepEqual(bay.hits, [['slow',target,22,false],['fast',target,13,false]]);
  assert.ok(Math.abs(bay.energy()-.6)<1e-9);
  assert.equal(target.hp,31);
  assert.equal(target.maxHp,66);
  assert.equal(target.damage,168);
  assert.equal(bay.fire(.249,target),0);
  assert.equal(bay.fire(.25,target),1);
  assert.equal(target.hp,18);
  assert.equal(bay.fire(.4,target),1);
  assert.deepEqual(bay.hits.at(-1),['slow',target,18,true]);
  assert.equal(target.hp,0);
  assert.ok(target.dead);
  assert.equal(bay.fire(1,target),0);
  assert.ok(Math.abs(bay.energy()-.2)<1e-9);
});

test('a light round takes the smallest sufficient shot, leaving larger guns ready for other targets',()=>{
  const bay=station([cannon('heavy',{interceptPower:28}),cannon('light',{interceptPower:7})]);
  const swarm=missile(6,{y:-35}),cruise=missile(22,{y:-145});
  assert.equal(bay.fire(0,cruise,swarm),2);
  assert.deepEqual(bay.hits,[['light',swarm,6,true],['heavy',cruise,22,true]]);
  const single=missile(6);
  assert.equal(bay.fire(1,single),1);
  assert.equal(bay.fire(1,missile(20)),1);
});

test('threat selection considers closing speed, split distance and torpedoes without ignoring a decoy about to hit',()=>{
  const pulse=missile(8,{y:-110});
  const torpedo=missile(66,{y:-130,missileClass:'torpedo'});
  const cluster=missile(28,{y:-148,missileClass:'heavy',clusterCount:6,splitRange:100});
  const urgent=missile(6,{y:-25});
  const leaving=missile(6,{y:25});
  const fast=missile(8,{y:-125,vy:800});
  for(const [expected,other] of [[torpedo,pulse],[cluster,pulse],[urgent,torpedo],[pulse,leaving],[fast,pulse]]){
    const bay=station([cannon('laser',{interceptPower:1})]);
    assert.equal(bay.fire(0,other,expected),1);
    assert.equal(bay.hits[0][1],expected);
  }
});

test('warheads must reach the actual firing radius before release, and hull size is counted once',()=>{
  const short=station([cannon('short',{interceptRange:110})]);
  const warhead=missile(28,{modelId:'warhead',missileClass:'heavy',y:-165,speed:159,vy:undefined,splitRange:165});
  assert.equal(short.fire(0,warhead),0);
  const long=station([cannon('long',{interceptPower:28})]);
  assert.equal(long.fire(0,missile(6),warhead),1);
  assert.ok(warhead.dead);
  short.defender.r=20;
  assert.equal(short.fire(1,missile(6,{y:-131})),0);
  assert.equal(short.fire(1,missile(6,{y:-129})),1);
});

test('only reachable live missiles trigger fire and switching off never refreshes a gun early',()=>{
  const gun=cannon('mount');
  const bay=station([gun]);
  assert.equal(bay.fire(0,missile(8,{type:'kinetic'}),missile(8,{type:'beam'}),missile(0),
    missile(8,{dead:true}),missile(8,{y:-176}),missile(8,{vy:-30,ballistic:true}),
    missile(8,{modelId:'aegis',missileClass:undefined})),0);
  bay.defender.suppressed=true;
  assert.equal(bay.fire(0,missile(8)),0);
  bay.defender.suppressed=false;
  assert.equal(bay.fire(0,missile(8,{orbit:true})),1);
  bay.equip([]);
  assert.equal(bay.fire(.1,missile(6)),0);
  bay.equip([{...gun,antiAir:9}]);
  assert.equal(bay.fire(.2,missile(6)),0);
  assert.equal(bay.fire(.25,missile(6)),1);
  assert.equal(bay.fire(.37,missile(6)),1);
});

test('a failed payment neither consumes a cooldown nor prevents a cheaper independent shot',()=>{
  const bay=station([cannon('costly'),cannon('cheap',{interceptPower:7,interceptEnergyCost:.14})],.14);
  const target=missile(20);
  assert.equal(bay.fire(0,target),1);
  assert.equal(target.hp,13);
  assert.equal(bay.energy(),0);
  bay.equip([cannon('costly',{interceptEnergyCost:0})]);
  assert.equal(bay.fire(.01,target),1);
  assert.ok(target.dead);
});

test('a continuous fractional cadence preserves the specified fire rate without banking idle time',()=>{
  const bay=station([cannon('laser',{antiAir:9})]);
  const target=missile(5000);
  for(let tick=0;tick<600;tick++)bay.fire(tick*COMBAT_STEP,target);
  assert.equal(bay.hits.length,90);
  assert.equal(bay.fire(60,target),1);
  assert.equal(bay.fire(60+COMBAT_STEP,target),0);
  assert.equal(bay.fire(60.12,target),1);
});
