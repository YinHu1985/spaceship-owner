/** Run both samples with node scripts/verify-hull-matchups.mjs
 *  or select --arena, --pve --ships=both --seeds=21, --rolls=purple|orange for fresh
 *  PvE affixes per seed, and --details for individual rounds.
 */
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { ARENA_SECONDS } from '../src/arena-combat.js';
import { rollAffixes } from '../src/affixes.js';
import { createArenaRival, getArenaOpponents } from '../src/arena-roster.js';
import { getSectorCount } from '../src/campaign.js';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { COMBAT_STEP, COMBAT_WIDTH } from '../src/combat-world.js';
import { createLocalEncounter } from '../src/encounter-state.js';
import { resolveItem } from '../src/equipment.js';
import { HULL_TYPES } from '../src/hull-types.js';
import { makeItemInstance } from '../src/item-instances.js';
import { hash, rng } from '../src/random.js';
import { canPlace } from '../src/ship-layout.js';
import { computeStats } from '../src/ship-stats.js';
import { generateWorld } from '../src/world.js';

const { values } = parseArgs({options:{
  gaps:{type:'boolean'}, ships:{type:'string',default:'both'}, first:{type:'string',default:'1'},
  arena:{type:'boolean'}, pve:{type:'boolean'}, seeds:{type:'string',default:'12'}, details:{type:'boolean'}, rolls:{type:'string'},
}});
assert.ok([undefined,'purple','orange'].includes(values.rolls),'--rolls 请选择 purple 或 orange');
const seedCount=Number(values.seeds),first=Number(values.first);
assert.ok(Number.isSafeInteger(first)&&first>0,'--first 需要正整数');
assert.ok(['1','3','both'].includes(values.ships),'--ships 请选择 1、3 或 both');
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
console.log('测试舰满船体和护盾，不启用测试驾驶加成。竞技场使用各舰自带的自动驾驶。');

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
// For each lead, rotate through all 21 pairs of the other seven ships.
// The two escorts get real ship IDs, individual equipment rolls and batteries.
function wingmates(lead,seed){
  const others=fleet.filter(p=>p!==lead);
  const i=(seed-1)%others.length, gap=1+Math.floor((seed-1)/others.length)%3;
  return [others[i],others[(i+gap)%others.length]].map(p=>{
    const stats=loadout(p,seed);
    return {ship:{...p.ship,id:p.id},stats,hull:stats.maxHull};
  });
}
// A reproducible control experiment. Only observe visible shots five times a
// second and send normal pointer/ability commands. Never consult the generator.
function followGaps(battle){
  let side;
  for(let tick=0;tick<ticks(300)&&!battle.status().done;tick+=12){
    const {player,ability,elapsed,enemies,bullets,hazards}=battle.frame();
    const rows=new Map();
    for(const b of bullets){
      if(b.friendly||b.y<0||b.y>player.y+10||b.x<0||b.x>COMBAT_WIDTH||b.vy<=0||Math.abs(b.vx)>1)continue;
      const y=Math.round(b.y);
      if(!rows.has(y))rows.set(y,[]);
      rows.get(y).push(b.x);
    }
    const openings=[];
    for(const [y,xs] of rows){
      if(xs.length<12)continue;
      xs.sort((a,b)=>a-b);
      let width=65,center;
      for(let i=1;i<xs.length;i++){
        if(xs[i]-xs[i-1]<=width)continue;
        width=xs[i]-xs[i-1];
        center=(xs[i]+xs[i-1])/2;
      }
      if(center!==undefined)openings.push({x:center,y});
    }
    openings.sort((a,b)=>b.y-a.y);
    const boss=enemies.find(e=>e.boss&&e.y>0);
    const y=({arsenal:842,assault:400,carrier:575})[ability.type]??694;
    let x=openings[0]?.x??boss?.x??(COMBAT_WIDTH/2+141*Math.sin(elapsed*1.36));
    if(boss&&ability.canUse&&!ability.active&&(ability.type!=='phase'||Math.abs(boss.x-player.x)<135))battle.activateAbility();
    const beam=hazards.find(h=>h.phase==='locked'||h.phase==='firing');
    if(beam){
      const clearance=beam.width/2+26;
      side??=(openings.at(-1)?.x??x)>beam.x?1:-1;
      x=side<0?Math.min(x,beam.x-clearance):Math.max(x,beam.x+clearance);
    }else side=null;
    battle.setControls({target:{x,y}});
    battle.step(12);
  }
}
function fightWarden(stats,encounter,escorts){
  let result,arrival,kill,low=stats.maxHull;
  const battle=createCombatSimulation({stats,hull:stats.maxHull,escorts,autopilot:!values.gaps,encounter,onComplete:r=>{result=r;},
    onEvent(event){
      if(event.name==='boss-arrival'&&event.modelId==='warden')arrival=event.tick;
      if(event.name==='boss-destroyed'&&event.final)kill=event.tick;
      // Recovered repair drops can hide damage in the end-of-battle snapshot.
      if(event.type==='player-hit'&&!event.escortId&&event.hullDamage>0)low=Math.min(low,battle.snapshot().hull);
    },
  });
  if(values.gaps)followGaps(battle);
  else battle.step(ticks(300));
  const {hull,report,scene,escorts:wing}=battle.snapshot();
  battle.destroy();
  assert.equal(wing.length,escorts.length);
  assert.equal(scene.surface,'station');
  if(result?.victory)assert.ok(result.finalBossDefeated&&kill>=arrival);
  return {outcome:!result?'超时':result.victory?'胜':'负',seconds:report.elapsed,
    boss:kill===undefined?null:(kill-arrival)*COMBAT_STEP,
    hull:100*hull/stats.maxHull,low:100*low/stats.maxHull,lost:wing.filter(e=>e.disabled).length,
    wing:wing.map(e=>100*e.hull/e.maxHull)};
}
function finalSample(){
  const encounters=Array.from({length:seedCount},(_,i)=>finalEncounter(i+first));
  const {sector,difficulty,danger,enemyScale}=encounters[0];
  console.log(values.rolls?'每个航程重新生成全套'+(values.rolls==='orange'?'橙':'紫')+'装词条。':'沿用竞技场原配橙装。');
  console.log('航程种子 '+first+'–'+(first+seedCount-1)+'，第 '+sector+' 星区，第 100 周，难度 '+difficulty+'，威胁 '+danger+'，敌舰 ×'+enemyScale+'。');
  console.log('胜场按归零者登场至击毁计时，船体记录战中最低值。300 秒截断单独计数。');
  console.log(values.gaps?'旗舰按可见弹幕缺口模拟手操，每 0.2 秒决策一次。':'各舰使用内置自动驾驶。');
  const summary=[],details=[];
  for(const size of values.ships==='both'?[1,3]:[Number(values.ships)]){
    const all=[];
    for(const p of fleet){
      const rows=encounters.map((encounter,i)=>{
        const seed=i+first,escorts=size===1?[]:wingmates(p,seed);
        const r=fightWarden(loadout(p,seed),encounter,escorts);
        if(values.details)details.push({旗舰:p.ship.name,僚舰:escorts.map(e=>e.ship.name).join('、'),航程种子:seed,
          结果:r.outcome,'结算船体%':round(r.hull),'最低船体%':round(r.low),损失僚舰:r.lost,全战秒:round(r.seconds),首领秒:r.boss===null?'—':round(r.boss)});
        return r;
      });
      all.push(...rows);
      const wins=rows.filter(r=>r.outcome==='胜');
      summary.push({出战:size,旗舰:p.name,胜:wins.length,负:count(rows,'负'),超时:count(rows,'超时'),
        '胜率%':round(100*wins.length/rows.length),'胜场平均最低船体%':average(wins.map(r=>r.low)),
        '僚舰平均剩余%':average(rows.flatMap(r=>r.wing)),损失僚舰:rows.reduce((n,r)=>n+r.lost,0),
        胜场首领秒:average(wins.map(r=>r.boss)),败场全战秒:average(rows.filter(r=>r.outcome==='负').map(r=>r.seconds))});
    }
    const victories=all.filter(r=>r.outcome==='胜');
    console.log(size+' 舰出战共 '+all.length+' 场，胜 '+victories.length+' 场，超时 '+count(all,'超时')+
      ' 场，胜场平均最低船体 '+average(victories.map(r=>r.low))+'%，平均击杀 '+average(victories.map(r=>r.boss))+
      ' 秒，全部场次损失僚舰 '+all.reduce((n,r)=>n+r.lost,0)+' 艘。');
  }
  if(details.length)console.table(details);
  console.table(summary);
  // Solo losses are expected. A timeout can indicate a permanently stalled fight.
  if(summary.some(row=>row.超时))process.exitCode=1;
}

if(values.arena||!values.pve)arenaSample();
if(values.pve||!values.arena)finalSample();
