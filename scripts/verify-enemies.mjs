/** Headless balance sample. Execute with node scripts/verify-enemies.mjs. */
import assert from 'node:assert/strict';
import { ARENA_OPPONENTS, createArenaRival, getArenaOpponents } from '../src/arena-roster.js';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { getEncounterPlan } from '../src/encounter-plan.js';
import { HULL_TYPES } from '../src/hull-types.js';
import { RARITIES } from '../src/catalog.js';
import { resolveItem } from '../src/equipment.js';
import { computeStats } from '../src/ship-stats.js';
import { canPlace } from '../src/ship-layout.js';
import { createGame } from '../src/voyage.js';

const seeds=[1,2,7,8,10,15];
const regular={battleType:'balanced',majorBoss:false,supplyRun:false};
const models=seeds.map(seed=>getEncounterPlan({...regular,seed}).bosses[0].modelId);
assert.equal(new Set(models).size,6);
const start=hullType=>createGame(42,undefined,{hullType});

const arena=ARENA_OPPONENTS.map(({id,name})=>{
  const rival=createArenaRival(id),s=computeStats(rival);
  const rarity=resolveItem(rival.items[0]).rarity;
  assert.ok(rival.items.every(item=>canPlace(rival,item,item.x,item.y)&&item.untradeable));
  assert.ok(s.regen*20+s.energy>=s.totalEnergyPerSecond*20);
  const target={maxHull:1e5,weapons:[]};
  const duel=createCombatSimulation({stats:target,hull:target.maxHull,arena:{stats:s,ship:rival.ship}});
  duel.step(20*60);
  const actual=Math.round(target.maxHull-duel.snapshot().hull);
  assert.ok(actual>0,name+'无法命中静止目标');
  duel.destroy();
  return {对手:name,品质:RARITIES[rarity].label,理论秒伤:s.autoDps,船体:s.maxHull,护盾:s.shield,
    每秒耗电:s.totalEnergyPerSecond,每秒回能:s.regen,静止靶20秒:actual};
});
console.table(arena);

// Reuse the arena configurations with ordinary, player-sized bays as
// reproducible mid/late game fittings. No XP, escorts or test pilot boosts.
function sample(ship,difficulty,danger,finalBoss=false){
  const stats=computeStats(ship);
  assert.ok(ship.ship.upgrades.grid<=3);
  const wins=[],samples={};
  let unfinished=0,losses=0;
  for(const [i,seed] of seeds.entries()){
    const encounter={...regular,seed,difficulty,danger,finalBoss};
    let receipt;
    const battle=createCombatSimulation({stats,hull:stats.maxHull,encounter,autopilot:true,onComplete:r=>{receipt=r;}});
    battle.step((finalBoss?300:120)*60);
    const result=battle.snapshot();
    const key=finalBoss?'seed '+seed:models[i];
    if(!receipt){unfinished++;samples[key]='未结束';}
    else if(!receipt.victory){losses++;samples[key]='战败';}
    else {wins.push(result.elapsed);samples[key]=Math.round(result.elapsed);}
    battle.destroy();
  }
  return {舰装:ship.ship.name||HULL_TYPES[ship.ship.hullType].name,难度:difficulty,危险:danger,
    胜:wins.length,败:losses,未结束:unfinished,...samples};
}

const early=Object.values(HULL_TYPES).map(({key,name})=>({...sample(start(key),1,1),舰装:name}));
const late=[start('spinal'),createArenaRival('pincer'),createArenaRival('prism')];
late[0].ship.name='出厂主炮舰';
const commanders=late.map(ship=>sample(ship,10,5));
const final=late.map(ship=>sample(ship,10,5,true));
console.log('战役自动驾驶，胜场显示结算秒数，120 秒截断');
console.table([...early,...commanders]);
console.log('最终决战单舰对照，300 秒截断。完整舰队样本见 verify-hull-matchups.mjs。');
console.table(final);
assert.ok(early.every(row=>row.胜===seeds.length),'a factory hull failed against a first-sector commander');
assert.equal(commanders.at(-1).胜,seeds.length,'a late shield build should handle regular commanders');
assert.equal(final[0].败,seeds.length,'a factory ship should not survive the station barrage');

// Leave the empty cells empty. Recompute adjacency, power and hull capacity
// exactly as the hangar does when the armor and shields are removed.
function defenseSample(bare){
  let wins=0,stalled=0,total=0,low=0,hits=0;
  for(const {id} of getArenaOpponents(true).filter(p=>p.testOnly)){
    const ship=createArenaRival(id);
    if(bare)ship.items=ship.items.filter(i=>!['armor','shield'].includes(resolveItem(i).family));
    const stats=computeStats(ship);
    for(const seed of seeds){
      let result,minimum=stats.maxHull;
      const battle=createCombatSimulation({stats,hull:stats.maxHull,autopilot:true,
        encounter:{...regular,seed,difficulty:10,danger:5},onComplete:r=>{result=r;},
        onEvent:e=>{
          if(e.type==='player-hit'&&e.hullDamage>0)minimum=Math.min(minimum,battle.snapshot().hull);
        }});
      battle.step(240*60);
      total++;
      if(!result)stalled++;
      else if(result.victory)wins++;
      hits+=battle.snapshot().incomingHits;
      low+=minimum/stats.maxHull;
      battle.destroy();
    }
  }
  return {配置:bare?'拆下装甲和护盾':'原配橙装',总场数:total,胜:wins,负:total-wins-stalled,超时:stalled,
    场均受击:+(hits/total).toFixed(1),'平均最低船体%':+(low/total*100).toFixed(1)};
}
if(process.argv.includes('--defense')){
  console.log('难度 10 均衡战，同一批旗舰和航程，240 秒截断。');
  const [full,bare]=[false,true].map(defenseSample);
  console.table([full,bare]);
  assert.equal(full.超时,0);
  assert.ok(full.胜>bare.胜&&full['平均最低船体%']>bare['平均最低船体%']);
}

// Active pilots measure how movement and counterplay change the stationary baseline.
const challengers=[...Object.values(HULL_TYPES).map(({key,name})=>[name,start(key)]),
  ['双钳',createArenaRival('pincer')],['棱镜',createArenaRival('prism')]];
const rounds=challengers.map(([name,ship])=>{
  const stats=computeStats(ship);
  const row={挑战者:name};
  for(const {id,name:rivalName} of ARENA_OPPONENTS){
    const rival=createArenaRival(id);
    let result;
    const duel=createCombatSimulation({stats,hull:stats.maxHull,autopilot:true,
      arena:{stats:computeStats(rival),ship:rival.ship},onComplete:r=>{result=r;}});
    duel.step(90*60);
    const snap=duel.snapshot();
    assert.ok(result);
    row[rivalName]=(result.draw?'平':result.victory?'胜':'负')+Math.round(snap.elapsed);
    duel.destroy();
  }
  return row;
});
console.log('竞技场自动驾驶，显示胜负和秒数');
console.table(rounds);
