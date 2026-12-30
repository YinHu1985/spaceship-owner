import test from 'node:test';
import assert from 'node:assert/strict';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { MISSILE_GAP_TICKS } from '../src/missile-salvo.js';
import { COMBAT_STEP, COMBAT_WIDTH as W } from '../src/combat-world.js';
import { getEncounterPlan } from '../src/encounter-plan.js';
import { resolveHit } from '../src/combat-damage.js';
import { createEnemyLoadout } from '../src/enemy-loadouts.js';
import { bossLoadout } from '../src/boss-parts.js';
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
    for(const enemy of snapshot.enemies)if(enemy.volleys===1)firstVolleys[enemy.modelId]=Math.max(firstVolleys[enemy.modelId]||0,enemy.shots);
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

test('late patrol volleys distinguish suppressive fire, aimed shots and telegraphed artillery',()=>{
  const battle=make('balanced',{encounter:{seed:0,danger:5,difficulty:10,sceneContext:{stellarType:'yellow-star',nodeType:'combat'}}});
  const damage={},warning=new Map();
  let elite,regular;
  for(let tick=0;tick<15*60;tick++){
    battle.step();
    const {enemies,bullets}=battle.frame();
    for(const e of enemies){
      if(e.modelId==='lancer'){
        if(e.special)elite??=e;
        else regular??=e;
      }
      if(e.charge>0)warning.set(e.id,(warning.get(e.id)||0)+1);
      if(e.special||!e.shots||damage[e.modelId])continue;
      const shot=bullets.find(b=>b.weaponId?.startsWith('enemy-'+e.id+'-'));
      if(!shot)continue;
      const artillery=e.modelId==='lancer'||e.modelId==='turret';
      assert.equal(!!shot.heavy,artillery);
      if(artillery)assert.ok(warning.get(e.id)>=15,'at least a quarter second to see a heavy shot');
      damage[e.modelId]=shot.damage;
    }
  }
  battle.destroy();
  for(const key of ['skimmer','suppressor'])assert.ok(damage[key]>=5&&damage[key]<=10,key);
  for(const key of ['dart','gunship'])assert.ok(damage[key]>=12&&damage[key]<=22,key);
  for(const key of ['lancer','turret'])assert.ok(damage[key]>=40,key);
  assert.ok(regular.maxHp>350&&regular.maxShield===0);
  assert.ok(elite.maxHp>regular.maxHp*2&&elite.maxShield>350);
  assert.ok(elite.shieldReduction>0&&elite.shieldReduction<10,'extra durability mostly comes from hull and shield capacity');
});

test('a high-tier bomber staggers all six launchers and keeps separate lanes as its salvo reaches the pilot',()=>{
  const battle=make('swarm',{encounter:{difficulty:10,danger:5}});
  let bomber;
  for(let tick=0;tick<600;tick++){
    battle.step();
    const {bullets,player,enemies}=battle.frame();
    bomber??=enemies.find(e=>e.modelId==='bomber'&&e.shots);
    if(!bomber)continue;
    const salvo=bullets.filter(b=>b.weaponId?.startsWith('enemy-'+bomber.id+'-')).slice(0,6);
    if(!salvo.some(b=>b.y>player.y-100))continue;
    assert.equal(new Set(salvo.map(b=>b.weaponId)).size,6);
    assert.deepEqual(salvo.map(b=>b.laneOffset),[-45,45,-27,27,-9,9]);
    for(let i=1;i<salvo.length;i++){
      const a=salvo[i-1],b=salvo[i];
      assert.equal(Math.round((b.life-a.life)/COMBAT_STEP),MISSILE_GAP_TICKS);
      for(const other of salvo.slice(0,i)){
        assert.ok(Math.hypot(b.x-other.x,b.y-other.y)>=b.r*2,'neighboring missiles stay visually distinct');
      }
    }
    return;
  }
  assert.fail('expected a bomber salvo to reach the pilot');
});

test('ordinary bombers, crawlers and carriers open the outer lanes first, then converge',()=>{
  for(const [modelId,encounter] of [
    ['bomber',{}],
    ['crawler',{seed:0,danger:2,sceneContext:{stellarType:'yellow-star',nodeType:'combat'}}],
    ['hive',{seed:2,danger:1,difficulty:1}]
  ]){
    const battle=make('balanced',{encounter});
    let source;
    for(let i=0;i<24*60&&!source;i++){
      battle.step();
      source=battle.snapshot().enemies.find(e=>e.modelId===modelId&&e.shots);
    }
    assert.ok(source,modelId);
    const salvo=()=>battle.frame().bullets.filter(b=>b.type==='missile'&&b.weaponId?.startsWith('enemy-'+source.id+'-')).slice(0,3);
    battle.step(2*MISSILE_GAP_TICKS);
    assert.deepEqual(salvo().map(b=>Math.sign(b.arcOffset||0)),[-1,1,0]);
    battle.step(100-2*MISSILE_GAP_TICKS);
    const [left,right,center]=salvo();
    assert.ok(left.x+20<center.x&&center.x+20<right.x,modelId+' opens three distinct lanes');
    battle.step(80);
    const [a,b]=salvo();
    assert.ok(Math.abs(b.x-a.x)<(right.x-left.x)*.5,modelId+' converges after opening');
  }
});

test('enemy launch angles tighten near the pilot and either wall',()=>{
  const width=(x,y)=>{
    const battle=make('balanced');
    battle.setControls({target:{x,y}});
    for(let i=0;i<300;i++){
      battle.step();
      const [left,right]=battle.frame().bullets.filter(b=>b.type==='missile');
      if(right)return Math.atan2(right.vx,right.vy)-Math.atan2(left.vx,left.vy);
    }
    assert.fail('expected a missile pair');
  };
  const open=width(W/2,960);
  assert.ok(open>.25);
  for(const reduced of [width(18,960),width(W-18,960),width(W/2,310)])assert.ok(reduced>=0&&reduced<open*.4);
});

test('a bomber keeps the original pilot lock until its next volley, even with two escorts',()=>{
  const escorts=['left','right'].map(id=>({ship:{id,hullType:'guardian'},stats:{...durable,hullType:'guardian'},hull:durable.maxHull}));
  const battle=make('swarm',{escorts,encounter:{difficulty:10,danger:5}});
  let bomberId;
  for(let tick=0;tick<500;tick++){
    battle.step();
    const {enemies,bullets}=battle.frame();
    bomberId??=enemies.find(e=>e.modelId==='bomber'&&e.shots)?.id;
    if(!bomberId)continue;
    const missiles=bullets.filter(b=>b.weaponId?.startsWith('enemy-'+bomberId+'-'));
    if(missiles.length<12)continue;
    for(let i=0;i<12;i++){
      const target=(bomberId+Math.floor(i/6))%3;
      assert.equal(missiles[i].escortTarget,target<2?target:undefined);
    }
    return;
  }
  assert.fail('expected two complete bomber salvos');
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
  const baseDamage={beam:10,kinetic:13,missile:22};
  for(const attackType of Object.keys(reductionKey)) {
    const seed=Array.from({length:100},(_,i)=>i+1).find(seed=>getEncounterPlan({...baseEncounter,battleType:'fortified',seed,majorBoss:false}).bosses[0].defenseType===attackType);
    assert.ok(seed);
    const simulation=make('fortified',{encounter:{seed,danger:1,difficulty:1}});simulation.step(1080);
    const boss=simulation.frame().enemies.find(enemy=>enemy.boss),key=reductionKey[attackType];
    assert.ok(boss[key]>=baseDamage[attackType]*.7);
    assert.ok(resolveHit(boss,{attackType,damage:baseDamage[attackType]}).effectiveDamage<=baseDamage[attackType]*.3);
    for(const other of Object.keys(reductionKey).filter(type=>type!==attackType)) {
      assert.equal(boss[reductionKey[other]],0);
      const cross=other==='kinetic'?boss.shieldKineticReduction:other==='beam'?boss.armorBeamReduction:0;
      const impact=resolveHit(boss,{attackType:other,damage:30});
      assert.equal(impact.effectiveDamage,30-cross);
      assert.ok(impact.effectiveDamage>27,'a minor cross-resistance leaves counterplay');
    }
    assert.ok(resolveHit(boss,{attackType,damage:baseDamage[attackType]*3.65}).effectiveDamage>0,'strong single impacts can still penetrate');
    if(attackType==='beam') {
      assert.ok(boss.maxShield>=200&&boss.maxShield<=270);
      assert.equal(resolveHit({...boss,shield:0},{attackType,damage:18}).effectiveDamage,18);
    }
    if(attackType==='missile')assert.equal(resolveHit(boss,{attackType,damage:16}).effectiveDamage,0,'small split warheads remain separate hits');
  }
});

test('specialization scales its fixed reduction with regional difficulty without creating universal armor',()=>{
  for(const difficulty of [1,10]) {
    const simulation=make('fortified',{encounter:{difficulty}});simulation.step(1080);
    const boss=simulation.frame().enemies.find(enemy=>enemy.boss),scale=1+(getDifficultyInfo(difficulty).enemyScale-1)*.1;
    const base={beam:6+baseEncounter.danger,kinetic:8+baseEncounter.danger,missile:23+2*baseEncounter.danger};
    const key={beam:'shieldReduction',kinetic:'armorReduction',missile:'antiAirReduction'}[boss.defenseType];
    const fit=createEnemyLoadout({modelId:boss.modelId,parts:bossLoadout(baseEncounter,0,boss.modelId),difficulty});
    assert.equal(boss[key],base[boss.defenseType]*scale+.2*fit.stats[key]);
    assert.equal(['shieldReduction','armorReduction','antiAirReduction'].filter(key=>boss[key]>0).length,1);
  }
});

test('all encounter roles preserve deterministic simulation at 1x, 2x and 4x and loadout mode changes',()=>{
  const weapons=[{id:'beam',attackType:'beam',damage:15,interval:.325,energyCost:1,mode:'auto',projectilePattern:'ripple',rippleMaxWidth:220,range:900,rippleGrowthDistance:360},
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
