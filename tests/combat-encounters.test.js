import test from 'node:test';
import assert from 'node:assert/strict';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { getEncounterPlan } from '../src/encounter-plan.js';
import { resolveHit } from '../src/combat-damage.js';
import { ENEMY_MODELS } from '../src/enemy-types.js';
import { fleetPressure } from '../src/combat-fleet.js';
import { getDifficultyInfo } from '../src/campaign.js';

const durable={maxHull:100000,shield:100000,energy:1000,regen:100,speed:4.2,aiLevel:2,
  armorReduction:10000,shieldReduction:10000,antiAirReduction:10000,antiAir:0,weapons:[]};
const baseEncounter={seed:42,danger:3,difficulty:5,bossCount:1,majorBoss:false,supplyRun:false,stellarType:'blackhole'};
const types=['balanced','swarm','fortified'];
function make(battleType,options={}) {
  return createCombatSimulation({stats:durable,hull:durable.maxHull,...options,
    encounter:{...baseEncounter,battleType,...options.encounter}});
}
function sample(type,difficulty=5,seconds=15) {
  const simulation=make(type,{encounter:{difficulty}}),firstVolleys={};
  let maxPatrols=0,maxHostile=0;
  for(let tick=0;tick<seconds*60;tick++) {
    simulation.step();const snapshot=simulation.snapshot();
    maxHostile=Math.max(maxHostile,snapshot.projectiles.hostile);
    maxPatrols=Math.max(maxPatrols,snapshot.enemies.filter(enemy=>!enemy.boss&&!enemy.surface&&!enemy.supply).length);
    for(const enemy of snapshot.enemies)if(!enemy.boss&&enemy.shots&&!firstVolleys[enemy.modelId])firstVolleys[enemy.modelId]=enemy.shots;
  }
  return {snapshot:simulation.snapshot(),maxPatrols,maxHostile,firstVolleys};
}

test('encounter roles change actual formation and projectile density at equal regional difficulty',()=>{
  for(const difficulty of [1,5,10]) {
    const [balanced,swarm,fortified]=types.map(type=>sample(type,difficulty));
    assert.ok(swarm.snapshot.enemyActivity.spawned>balanced.snapshot.enemyActivity.spawned);
    assert.ok(swarm.snapshot.enemyActivity.shots>balanced.snapshot.enemyActivity.shots);
    assert.ok(fortified.snapshot.enemyActivity.spawned<balanced.snapshot.enemyActivity.spawned);
    assert.ok(fortified.snapshot.enemyActivity.shots<balanced.snapshot.enemyActivity.shots);
    assert.equal(swarm.firstVolleys.gunship,balanced.firstVolleys.gunship+2);
    assert.equal(swarm.firstVolleys.bomber,balanced.firstVolleys.bomber+2);
    assert.equal(swarm.firstVolleys.suppressor,balanced.firstVolleys.suppressor+2);
    const limits=fleetPressure(0,true,(difficulty-1)/9);
    assert.ok(swarm.maxHostile<=limits.hostileLimit);assert.ok(swarm.maxPatrols<=limits.patrolLimit);
    assert.equal(balanced.snapshot.enemyScale,swarm.snapshot.enemyScale,'the difference is not numerical difficulty');
  }
});

test('a high-tier swarm bomber salvo stays readable as it reaches the pilot',()=>{
  const battle=make('swarm',{encounter:{difficulty:10,danger:5}});
  for(let tick=0;tick<600;tick++){
    battle.step();
    const {bullets,player}=battle.frame();
    const missiles=bullets.filter(b=>!b.friendly&&b.type==='missile');
    if(!missiles.some(b=>b.y>player.y-100))continue;
    const oldest=Math.min(...missiles.map(b=>b.life));
    const salvo=missiles.filter(b=>b.life===oldest).sort((a,b)=>a.x-b.x);
    assert.equal(salvo.length,6);
    for(let i=1;i<salvo.length;i++){
      assert.ok(salvo[i].x-salvo[i-1].x>=salvo[i].r*2,'neighboring missiles keep distinct lanes');
    }
    return;
  }
  assert.fail('expected a bomber salvo to reach the pilot');
});

test('swarm ships are lighter targets and their commander is less durable without increasing incoming shot damage',()=>{
  const balanced=make('balanced'),swarm=make('swarm');
  balanced.step(60);swarm.step(60);
  const regular=balanced.frame().enemies.find(enemy=>enemy.modelId==='dart'),light=swarm.frame().enemies.find(enemy=>enemy.modelId==='dart');
  assert.equal(light.maxHp,regular.maxHp*.72);
  const firstKinetic=new Map();
  for(let tick=0;tick<1000;tick++)for(const battle of [balanced,swarm]) {
    battle.step();
    const shot=battle.frame().bullets.find(bullet=>!bullet.friendly&&bullet.type==='kinetic');
    if(shot&&!firstKinetic.has(battle))firstKinetic.set(battle,shot.damage);
  }
  const normalBoss=balanced.snapshot().boss,swarmBoss=swarm.snapshot().boss;
  assert.equal(normalBoss.modelId,swarmBoss.modelId);
  assert.equal(swarmBoss.maxHull,normalBoss.maxHull*.7);
  assert.ok(Math.abs(swarmBoss.armorReduction-normalBoss.armorReduction*.7)<1e-9);
  assert.ok(firstKinetic.has(balanced)&&firstKinetic.has(swarm));
  assert.equal(firstKinetic.get(swarm),firstKinetic.get(balanced),'density increases do not require stronger bullets');
});

test('both commander appearances exactly follow pre-battle models and defense directions',()=>{
  const pulse={id:'clear',attackType:'beam',behavior:'emp',damage:100000,interval:.1,energyCost:0,mode:'manual'};
  for(const battleType of types)for(const majorBoss of [false,true]) {
    const encounter={...baseEncounter,battleType,bossCount:2,majorBoss},plan=getEncounterPlan(encounter);
    const simulation=make(battleType,{encounter,stats:{...durable,weapons:[pulse]}}),seen=[];
    for(let tick=0;tick<45*60;tick++) {
      simulation.step();const boss=simulation.frame().enemies.find(enemy=>enemy.boss);
      if(boss&&boss.y>0) {
        seen.push({modelId:boss.modelId,defenseType:boss.defenseType});
        assert.equal(ENEMY_MODELS[boss.modelId].defenseType,boss.defenseType,'the silhouette defense marker remains truthful');
        assert.equal(simulation.manualFire('clear').ok,true);
      }
    }
    assert.deepEqual(seen,plan.bosses);
    assert.equal(simulation.snapshot().battleType,battleType);
  }
});

test('each defense specialist resists its matching fire but leaves the other types usable',()=>{
  const reductionKey={beam:'shieldReduction',kinetic:'armorReduction',missile:'antiAirReduction'};
  const baseDamage={beam:18,kinetic:13,missile:60};
  for(const attackType of Object.keys(reductionKey)) {
    const seed=Array.from({length:100},(_,i)=>i+1).find(seed=>getEncounterPlan({...baseEncounter,battleType:'fortified',seed,majorBoss:false}).bosses[0].defenseType===attackType);
    assert.ok(seed);
    const simulation=make('fortified',{encounter:{seed,danger:1,difficulty:1}});simulation.step(1080);
    const boss=simulation.frame().enemies.find(enemy=>enemy.boss),key=reductionKey[attackType];
    assert.ok(boss[key]>=baseDamage[attackType]*.7);
    assert.ok(resolveHit(boss,{attackType,damage:baseDamage[attackType]}).effectiveDamage<=baseDamage[attackType]*.3);
    for(const other of Object.keys(reductionKey).filter(type=>type!==attackType)) {
      assert.equal(boss[reductionKey[other]],0);
      assert.equal(resolveHit(boss,{attackType:other,damage:30}).effectiveDamage,30);
    }
    assert.ok(resolveHit(boss,{attackType,damage:baseDamage[attackType]*3.65}).effectiveDamage>0,'strong single impacts can still penetrate');
    if(attackType==='beam') {
      assert.equal(boss.maxShield,(100+25)*1.8);
      assert.equal(resolveHit({...boss,shield:0},{attackType,damage:18}).effectiveDamage,18);
    }
    if(attackType==='missile')assert.equal(resolveHit(boss,{attackType,damage:60*.33}).effectiveDamage,0,'small split warheads remain separate hits');
  }
});

test('specialization scales its fixed reduction with regional difficulty without creating universal armor',()=>{
  for(const difficulty of [1,10]) {
    const simulation=make('fortified',{encounter:{difficulty}});simulation.step(1080);
    const boss=simulation.frame().enemies.find(enemy=>enemy.boss),scale=1+(getDifficultyInfo(difficulty).enemyScale-1)*.4;
    const base={beam:14+2*baseEncounter.danger,kinetic:11+2*baseEncounter.danger,missile:40+4*baseEncounter.danger};
    const key={beam:'shieldReduction',kinetic:'armorReduction',missile:'antiAirReduction'}[boss.defenseType];
    assert.equal(boss[key],base[boss.defenseType]*scale);
    assert.equal(['shieldReduction','armorReduction','antiAirReduction'].filter(key=>boss[key]>0).length,1);
  }
});

test('all encounter roles preserve deterministic simulation at 1x, 2x and 4x and loadout mode changes',()=>{
  const weapons=[{id:'beam',attackType:'beam',damage:15,interval:.325,energyCost:1,mode:'auto',projectilePattern:'ripple',rippleMaxWidth:220,rippleMaxTargets:4,rippleGrowthDistance:360},
    {id:'missile',attackType:'missile',family:'missile',damage:27,interval:1.38,energyCost:4.8,mode:'manual',projectileCount:3}];
  for(const battleType of types) {
    const replay=speed=>{
      const simulation=make(battleType,{autopilot:true,simulationSpeed:speed,stats:{...durable,weapons}});
      for(let tick=0;tick<1800;tick+=speed) {
        if(tick===600)simulation.manualFire('missile');
        if(tick===1200)simulation.updateLoadout({...durable,weapons:weapons.map(w=>w.id==='missile'?{...w,mode:'auto'}:w)});
        simulation.step(speed);
      }
      const snapshot=simulation.snapshot();delete snapshot.speedMultiplier;
      return {snapshot,frame:simulation.frame()};
    };
    assert.deepEqual(replay(2),replay(1));assert.deepEqual(replay(4),replay(1));
  }
});

test('the final guardian ignores ordinary encounter roles and keeps its bespoke defenses and warning phases',()=>{
  const replay=battleType=>{
    const simulation=make(battleType,{encounter:{finalBoss:true,difficulty:10,danger:5,bossCount:2}});simulation.step(1080);
    return {snapshot:simulation.snapshot(),frame:simulation.frame()};
  };
  const balanced=replay('balanced');assert.equal(balanced.snapshot.boss.modelId,'warden');
  assert.deepEqual(replay('swarm'),balanced);assert.deepEqual(replay('fortified'),balanced);
  assert.ok(balanced.snapshot.boss.armorReduction>0&&balanced.snapshot.boss.antiAirReduction>0);
});
