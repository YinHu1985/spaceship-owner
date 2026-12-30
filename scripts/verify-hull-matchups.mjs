/** Run both samples with node scripts/verify-hull-matchups.mjs
 *  or select --arena, --pve --seeds=12, --rolls=purple|orange for fresh
 *  PvE affixes per seed, and --details for individual rounds.
 */
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { ARENA_SECONDS } from '../src/arena-combat.js';
import { rollAffixes } from '../src/affixes.js';
import { createArenaRival, getArenaOpponents } from '../src/arena-roster.js';
import { getSectorCount } from '../src/campaign.js';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { COMBAT_STEP } from '../src/combat-world.js';
import { createLocalEncounter } from '../src/encounter-state.js';
import { resolveItem } from '../src/equipment.js';
import { HULL_TYPES } from '../src/hull-types.js';
import { makeItemInstance } from '../src/item-instances.js';
import { hash, rng } from '../src/random.js';
import { canPlace } from '../src/ship-layout.js';
import { computeStats } from '../src/ship-stats.js';
import { generateWorld } from '../src/world.js';

const { values } = parseArgs({options:{
  arena:{type:'boolean'}, pve:{type:'boolean'}, seeds:{type:'string',default:'12'}, details:{type:'boolean'}, rolls:{type:'string'},
}});
assert.ok([undefined,'purple','orange'].includes(values.rolls),'--rolls 请选择 purple 或 orange');
const seedCount=Number(values.seeds);
assert.ok(Number.isSafeInteger(seedCount)&&seedCount>0,'--seeds 需要正整数');
const ticks=s=>Math.round(s/COMBAT_STEP);
const round=n=>Math.round(n*10)/10;
const average=ns=>ns.length?round(ns.reduce((sum,n)=>sum+n,0)/ns.length):'—';
const count=(rows,outcome)=>rows.filter(row=>row.outcome===outcome).length;
const fleet=getArenaOpponents(true).filter(entry=>entry.testOnly).map(({id})=>{
  const rival=createArenaRival(id);
  for(const item of rival.items){
    assert.ok(canPlace(rival,item,item.x,item.y),id+' '+item.type);
    assert.equal(resolveItem(item).rarity,'orange',id+' '+item.type);
  }
  const stats=computeStats(rival);
  return {id,ship:rival.ship,stats,name:HULL_TYPES[stats.hullType].name};
});
assert.equal(new Set(fleet.map(p=>p.stats.hullType)).size,Object.keys(HULL_TYPES).length);
console.log('测试舰满船体和护盾，使用各舰自带的自动驾驶，无僚舰或测试驾驶加成。');

function arenaSample(){
  const scores=new Map(fleet.map(p=>[p,[]]));
  const details=[];
  // The rival has its own steering policy. Play both assignments of each pair.
  for(const pilot of fleet)for(const arena of fleet){
    if(pilot===arena)continue;
    let result;
    const {stats}=pilot;
    const battle=createCombatSimulation({stats,hull:stats.maxHull,arena,autopilot:true,onComplete:r=>{result=r;}});
    battle.step(ticks(ARENA_SECONDS));
    battle.destroy();
    assert.ok(result?.arena,pilot.name+' / '+arena.name);
    const {own,rival}=result.arena.scores;
    const seconds=result.report.elapsed;
    const outcome=result.draw?'平':result.victory?'胜':'负';
    scores.get(pilot).push({outcome,seconds,hull:100*own});
    scores.get(arena).push({outcome:result.draw?'平':result.victory?'负':'胜',seconds,hull:100*rival});
    details.push({玩家:pilot.ship.name,对手:arena.ship.name,玩家结果:outcome,秒:round(seconds),
      '本舰%':round(100*own),'对手%':round(100*rival),结算:result.arena.reason==='time'?'时间':'击毁'});
  }
  console.log('竞技场原配橙装互换位置，共 '+details.length+' 场，每场最多 '+ARENA_SECONDS+' 秒。');
  if(values.details)console.table(details);
  console.table(fleet.map(p=>{
    const rows=scores.get(p);
    return {舰型:p.name,舰船:p.ship.name,AI:p.stats.aiLevel,胜:count(rows,'胜'),负:count(rows,'负'),平:count(rows,'平'),
      '平均剩余船体%':average(rows.map(r=>r.hull)),平均秒:average(rows.map(r=>r.seconds))};
  }));
}

// Use an actual final-sector node and its stellar context. A bare finalBoss
// flag would omit the station's surface batteries. Day fixes the encounter RNG.
function finalEncounter(seedNumber){
  const state={seed:hash(seedNumber),sector:getSectorCount(),day:100};
  const node=generateWorld(state.seed,state.sector).nodes.find(n=>n.finalBoss);
  assert.ok(node);
  return createLocalEncounter(state,node,{finalBoss:true});
}
function loadout(p,seed){
  if(!values.rolls)return p.stats;
  const rival=createArenaRival(p.id);
  const random=rng('affixes:'+p.id+':'+seed);
  rival.items=rival.items.map(item=>{
    const affixes=rollAffixes(item.type,random,{rarity:values.rolls});
    const rolled=makeItemInstance(item.type,{...item,source:{affixes}});
    assert.equal(resolveItem(rolled).rarity,values.rolls);
    return rolled;
  });
  return computeStats(rival);
}
function fightWarden(stats,encounter){
  let result,arrival,kill,low=stats.maxHull;
  const battle=createCombatSimulation({stats,hull:stats.maxHull,autopilot:true,encounter,onComplete:r=>{result=r;},
    onEvent(event){
      if(event.name==='boss-arrival'&&event.modelId==='warden')arrival=event.tick;
      if(event.name==='boss-destroyed'&&event.final)kill=event.tick;
      // Recovered repair drops can hide damage in the end-of-battle snapshot.
      if(event.type==='player-hit'&&event.hullDamage>0)low=Math.min(low,battle.snapshot().hull);
    },
  });
  battle.step(ticks(180));
  const {hull,report,scene}=battle.snapshot();
  battle.destroy();
  assert.equal(scene.surface,'station');
  if(result?.victory)assert.ok(result.finalBossDefeated&&kill>=arrival);
  return {outcome:!result?'超时':result.victory?'胜':'负',seconds:report.elapsed,
    boss:kill===undefined?null:(kill-arrival)*COMBAT_STEP,
    hull:100*hull/stats.maxHull,low:100*low/stats.maxHull};
}
function finalSample(){
  const encounters=Array.from({length:seedCount},(_,i)=>finalEncounter(i+1));
  const {sector,difficulty,danger,enemyScale}=encounters[0];
  console.log(values.rolls?'每个航程重新生成全套'+(values.rolls==='orange'?'橙':'紫')+'装词条。':'沿用竞技场原配橙装。');
  console.log('航程种子 1–'+seedCount+'，第 '+sector+' 星区，第 100 天，难度 '+difficulty+'，威胁 '+danger+'，敌舰 ×'+enemyScale+'。');
  console.log('全战计时从开场到清场，排除回收时间。首领计时从归零者登场到击毁，180 秒截断。');
  const details=[];
  const summary=fleet.map(p=>{
    const rows=encounters.map((encounter,i)=>{
      const r=fightWarden(loadout(p,i+1),encounter);
      if(values.details||r.outcome!=='胜')details.push({舰船:p.ship.name,航程种子:i+1,遭遇种子:encounter.seed,
        结果:r.outcome,'结算船体%':round(r.hull),'最低船体%':round(r.low),全战秒:round(r.seconds),首领秒:r.boss===null?'—':round(r.boss)});
      return r;
    });
    const boss=rows.map(r=>r.boss).filter(t=>t!==null);
    return {舰型:p.name,舰船:p.ship.name,AI:p.stats.aiLevel,胜:count(rows,'胜'),负:count(rows,'负'),超时:count(rows,'超时'),
      '平均结算船体%':average(rows.map(r=>r.hull)),'战中最低船体%':round(Math.min(...rows.map(r=>r.low))),
      全战平均秒:average(rows.map(r=>r.seconds)),首领平均秒:average(boss),
      首领最短秒:boss.length?round(Math.min(...boss)):'—',首领最长秒:boss.length?round(Math.max(...boss)):'—'};
  });
  if(details.length)console.table(details);
  console.table(summary);
  if(summary.some(row=>row.胜!==seedCount))process.exitCode=1;
}

if(values.arena||!values.pve)arenaSample();
if(values.pve||!values.arena)finalSample();
