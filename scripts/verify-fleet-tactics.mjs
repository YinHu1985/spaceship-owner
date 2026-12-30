/** Paired trials: node scripts/verify-fleet-tactics.mjs --seeds=12
 *  --scene=boss|patrol|both --case=duo|shared|split|roam|rush|focus|all
 *  --rolls=fixed|purple|orange --first=1 --details --guard-only
 */
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { rollAffixes } from '../src/affixes.js';
import { createArenaRival } from '../src/arena-roster.js';
import { getSectorCount } from '../src/campaign.js';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { COMBAT_STEP } from '../src/combat-world.js';
import { createLocalEncounter } from '../src/encounter-state.js';
import { TACTICS } from '../src/fleet-formation.js';
import { HULL_TYPES } from '../src/hull-types.js';
import { makeItemInstance } from '../src/item-instances.js';
import { hash, rng } from '../src/random.js';
import { computeStats } from '../src/ship-stats.js';
import { generateWorld } from '../src/world.js';

// Shared and split move only the arsenal ship. Controls use the old spawn
// points and free flight. Treatment includes deployment as well as orders.
const cases = {
  duo:    [['spinal',4,'free'], ['guardian',1,'guard']],
  shared: [['spinal',3,'free'], ['guardian',0,'guard'], ['arsenal',4,'hold']],
  split:  [['spinal',3,'free'], ['guardian',0,'guard'], ['arsenal',5,'hold']],
  roam:   [['spinal',3,'free'], ['guardian',0,'guard'], ['arsenal',5,'free']],
  rush:   [['interceptor',4,'free'], ['assault',1,'assault'], ['carrier',7,'support']],
  focus:  [['energy',4,'free'], ['phase',3,'focus'], ['arsenal',5,'focus']],
};
const { values } = parseArgs({options:{
  seeds:{type:'string',default:'8'}, first:{type:'string',default:'1'}, details:{type:'boolean'},
  'guard-only':{type:'boolean'},
  case:{type:'string',default:'all'}, scene:{type:'string',default:'both'}, rolls:{type:'string',default:'fixed'},
}});
const first=Number(values.first),count=Number(values.seeds);
assert.ok(Number.isSafeInteger(first)&&first>0&&Number.isSafeInteger(count)&&count>0&&Number.isSafeInteger(first+count),
  '--first 和 --seeds 需要正整数，合计不能超出安全整数范围');
assert.ok(['fixed','purple','orange'].includes(values.rolls),'--rolls 请选择 fixed、purple 或 orange');
assert.ok(['both','boss','patrol'].includes(values.scene),'--scene 请选择 both、boss 或 patrol');
assert.ok(values.case==='all'||Object.hasOwn(cases,values.case),'--case 请选择 all、'+Object.keys(cases).join('、'));
if(values['guard-only'])assert.ok(values.case==='all'||cases[values.case][1][2]==='guard','请选择含前卫的编队');

function encounterFor(seed,scene){
  const state={seed:hash(seed),sector:getSectorCount(),day:100};
  const {nodes}=generateWorld(state.seed,state.sector);
  const finalBoss=scene==='boss';
  const node=finalBoss?nodes.find(n=>n.finalBoss):nodes.filter(n=>!n.finalBoss&&n.patrolMode==='repeat')
    .sort((a,b)=>b.danger-a.danger)[0];
  assert.ok(node,'缺少对应遭遇节点，种子 '+seed);
  return createLocalEncounter(state,node,{finalBoss});
}

function loadout(type,seed){
  const id='test-'+type;
  const rival=createArenaRival(id);
  if(values.rolls!=='fixed'){
    const random=rng('affixes:'+id+':'+seed);
    rival.items=rival.items.map(item=>{
      const affixes=rollAffixes(item.type,random,{rarity:values.rolls});
      return makeItemInstance(item.type,{...item,source:{affixes}});
    });
  }
  const stats=computeStats(rival);
  return {ship:{...rival.ship,id},stats,hull:stats.maxHull};
}

function run({stats,hull},escorts,encounter,formation,expected){
  let result,arrival,kill,hullLoss=0;
  const owners=new Map(escorts.map((p,i)=>[p.ship.id,i+1]));
  const damage=Array(escorts.length+1).fill(0),covered=new Set(),hits=[],blocks=[];
  const battle=createCombatSimulation({stats,hull,escorts,encounter,formation,autopilot:true,
    onComplete:r=>{result=r;},
    onEvent(e){
      if(e.name==='boss-arrival'&&e.final)arrival=e.tick;
      if(e.name==='boss-destroyed'&&e.final)kill=e.tick;
      if(e.type==='cover')blocks.push(e);
      if(e.type!=='player-hit')return;
      const i=e.escortId?owners.get(e.escortId):0;
      damage[i]+=e.shieldDamage+e.hullDamage;
      if(i===0){
        hullLoss+=e.hullDamage;
        hits.push({tick:e.tick,loss:e.shieldDamage+e.hullDamage});
      }
    },
  });
  const wing=battle.snapshot().escorts;
  assert.deepEqual(wing.map(p=>p.tactic),escorts.map((_,i)=>formation?.[i+1].tactic??'free'));
  const limit=Math.round(300/COMBAT_STEP);
  if(formation&&expected){
    assert.deepEqual(wing[0].guardTargets,expected);
    // Observe assigned targets, not just what the pre-battle editor promises.
    for(let tick=0;tick<limit&&!result;tick+=15){
      battle.step(15);
      const guard=battle.snapshot().escorts[0];
      if(!guard.disabled&&guard.covering!=null){
        assert.ok(expected.includes(guard.covering),'掩护了阵型范围外的舰船');
        covered.add(guard.covering);
      }
    }
  }else battle.step(limit);
  const {report,scene,escorts:survivors}=battle.snapshot();
  battle.destroy();
  assert.ok(Object.values(damage).every(Number.isFinite),'受击事件的舰船编号或伤害无效');
  assert.ok(blocks.every(e=>e.guardIndex===1&&expected?.includes(e.wardIndex)),'挡弹事件的掩护对象越界');
  if(encounter.finalBoss){
    assert.equal(scene.surface,'station');
    if(result?.victory)assert.ok(result.finalBossDefeated&&kill>=arrival);
  }
  if(!result)process.exitCode=1;
  return {outcome:!result?'超时':result.victory?'胜':'负',seconds:report.elapsed,
    damage,hullLoss,hits,lost:survivors.filter(p=>p.disabled).length,covered,
    forLead:blocks.filter(e=>e.wardIndex===0).length,forWing:blocks.filter(e=>e.wardIndex===2).length};
}

const round=n=>Math.round(n*10)/10;
const mean=(rows,metric)=>rows.length?round(rows.reduce((sum,r)=>sum+metric(r),0)/rows.length):'—';
const change=(pairs,metric)=>{
  const sum=key=>pairs.reduce((n,p)=>n+metric(p[key]),0);
  return sum('free')?round(100*(sum('orders')/sum('free')-1)):'—';
};
const summary=[],details=[];
console.log('末星区第 100 天，航程种子 '+first+'–'+(first+count-1)+'，测试舰配装 '+values.rolls+'，内置自动驾驶与自动技能。');
console.log(values['guard-only']?'对照组保留相同站位及其他舰的战术，仅把前卫改为自由作战。':'对照组沿用原版出生位置，全员自由作战。');
console.log('boss 为归零者，patrol 为最高威胁的可重复巡逻。承伤为全场累计实际损失的盾和船体，未扣回补。损僚为总艘数。');
console.log('掩护按每 0.25 秒抽样统计至少一次选中该目标的场数。每对承伤变化只对比至较早结束的一场，耗时只计双方均胜的配对。负值代表降低。');
console.log('挡弹为前卫每场实际拦下飞向旗舰/二僚当前位置的弹数，导弹除外。自由作战不记录偶然挡弹。');
for(const [key,lineup] of Object.entries(cases)){
  if(values.case!=='all'&&values.case!==key)continue;
  const formation=lineup.map(([,cell,tactic])=>({cell,tactic,abilityMode:'auto'}));
  const expected=key==='shared'?[0,2]:formation[1].tactic==='guard'?[0]:null;
  if(values['guard-only']&&!expected)continue;
  const control=values['guard-only']?formation.map(o=>o.tactic==='guard'?{...o,tactic:'free'}:o):undefined;
  console.log(key+'  '+lineup.map(([type,cell,tactic])=>HULL_TYPES[type].name+' '+TACTICS[tactic]+'@'+cell).join(' / '));
  for(const scene of values.scene==='both'?['boss','patrol']:[values.scene]){
    const pairs=[];
    for(let seed=first;seed<first+count;seed++){
      const [lead,...escorts]=lineup.map(([type])=>loadout(type,seed));
      const encounter=encounterFor(seed,scene);
      const pair={free:run(lead,escorts,encounter,control),orders:run(lead,escorts,encounter,formation,expected)};
      // A fast loss must not look like an improvement just because it ended early.
      const lastTick=Math.round(Math.min(pair.free.seconds,pair.orders.seconds)/COMBAT_STEP);
      for(const r of Object.values(pair))r.matched=r.hits.reduce((n,h)=>n+(h.tick<=lastTick?h.loss:0),0);
      pairs.push(pair);
      if(values.details)for(const [mode,r] of Object.entries(pair))details.push({组合:key,遭遇:scene,种子:seed,模式:mode,
        结果:r.outcome,全战秒:round(r.seconds),各舰承伤:r.damage.map(round).join('/'),旗舰船体损伤:round(r.hullLoss),
        同时段旗舰承伤:round(r.matched),损僚:r.lost,掩护目标:[...r.covered].join('/'),挡弹:r.forLead+'/'+r.forWing});
    }
    const won=pairs.filter(p=>p.free.outcome==='胜'&&p.orders.outcome==='胜');
    for(const mode of ['free','orders']){
      const rows=pairs.map(p=>p[mode]);
      const n=fn=>rows.filter(fn).length,wins=n(r=>r.outcome==='胜');
      summary.push({组合:key,遭遇:scene,模式:mode,胜:wins,'胜率%':round(100*wins/count),超时:n(r=>r.outcome==='超时'),
        旗舰承伤:mean(rows,r=>r.damage[0]),其中船体:mean(rows,r=>r.hullLoss),一僚承伤:mean(rows,r=>r.damage[1]),
        二僚承伤:lineup.length>2?mean(rows,r=>r.damage[2]):'—',损僚:rows.reduce((sum,r)=>sum+r.lost,0),
        掩护旗舰:n(r=>r.covered.has(0)),掩护二僚:n(r=>r.covered.has(2)),
        挡弹:expected&&mode==='orders'?mean(rows,r=>r.forLead)+'/'+mean(rows,r=>r.forWing):'—',
        同胜:won.length,全战秒:mean(won,p=>p[mode].seconds),
        同时段旗舰承伤:mean(rows,r=>r.matched),'同时段旗舰承伤Δ%':mode==='orders'?change(pairs,r=>r.matched):'—',
        '耗时Δ%':mode==='orders'?change(won,r=>r.seconds):'—'});
    }
  }
}
if(details.length)console.table(details);
console.table(summary);
