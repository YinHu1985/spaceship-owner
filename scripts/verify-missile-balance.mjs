/** Fixed arena samples. Run with node scripts/verify-missile-balance.mjs. */
import assert from 'node:assert/strict';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { COMBAT_STEP } from '../src/combat-world.js';
import { ARENA_SECONDS } from '../src/arena-combat.js';
import { createArenaRival } from '../src/arena-roster.js';
import { computeStats } from '../src/ship-stats.js';
import { enemyModule } from '../src/enemy-loadouts.js';
import { canPlace } from '../src/ship-layout.js';
import { hullDimensions } from '../src/ship-config.js';
import { HULL_TYPES } from '../src/hull-types.js';

// Keep the real Pincer, including its initial reserve volley. Its target has
// the same drive, a test hull that lasts the full 20 s and no offensive fire.
const pincer=createArenaRival('pincer');
const attack=computeStats(pincer);
function strafe(phase,defense){
  const guns=computeStats({ship:pincer.ship,items:defense?
    [enemyModule(defense,{id:'pd',x:0,y:1,rotation:0},0)]:[]});
  const stats={...attack,maxHull:10000,weapons:[],pointDefenses:guns.pointDefenses,
    antiAir:guns.antiAir,antiAirReduction:guns.antiAirReduction,
    interceptRange:guns.interceptRange,interceptDps:guns.interceptDps};
  const sim=createCombatSimulation({stats,hull:stats.maxHull,arena:{ship:pincer.ship,stats:attack}});
  let launches=0,flying=0;
  for(let t=0;t<20/COMBAT_STEP;t++){
    if(phase!==null)sim.setControls({moveX:Math.sign(Math.sin(Math.PI*(t+.5)*COMBAT_STEP/1.5+phase))});
    sim.step();
    flying=0;
    // Count actual launches, not reserved shots or unfinished salvos.
    for(const b of sim.frame().bullets){
      if(b.friendly||b.type!=='missile')continue;
      if(b.travelled<=b.speed*COMBAT_STEP+1e-8)launches++;
      flying++;
    }
  }
  const {report}=sim.snapshot();
  sim.destroy();
  const hits=report.incoming.find(r=>r.type==='missile')?.hits??0;
  assert.ok(launches>flying&&launches-flying>=hits+report.intercepted);
  return {resolved:launches-flying,hits};
}
const phases=Array.from({length:12},(_,i)=>i*Math.PI/6);
const movement=[
  ['静止',[null]],['横移',phases],['横移 + 弹幕',phases,'pointdefense'],['横移 + 激光',phases,'pointdefense_burst'],
].map(([动作,starts,defense])=>{
  const trials=starts.map(phase=>strafe(phase,defense));
  const total=key=>trials.reduce((n,test)=>n+test[key],0);
  return {动作,场次:trials.length,已结算:total('resolved'),命中:total('hits'),
    命中率:Math.round(1000*total('hits')/total('resolved'))/10};
});
console.table(movement);
const [idle,moving,flak,laser]=movement;
assert.ok(idle.命中率>80 && moving.命中率<25,'check tracking against stationary and moving targets');
assert.ok(flak.命中率<moving.命中率&&laser.命中率<moving.命中率,'check point defense');

// Same upgrades, propulsion, power and computer. Omit defensive modules
// to expose the missile matchup itself. Intrinsic hull abilities stay on.
const armaments={
  spinal:['beam_uv','beam'], assault:['coil','magnetic'], interceptor:['coil','beam'],
  guardian:['wave_lance','beam_uv'], carrier:['drone_pair','drone_sniper'],
  phase:['magnetic','howitzer'], energy:['beam_uv','wave_lance'],
};
function equip(hullType,quality){
  const {main}=hullDimensions(hullType,3);
  const ship={name:HULL_TYPES[hullType].name,hullType,gridWidth:main.width,gridHeight:main.height,
    upgrades:{grid:3,hull:4,scanner:0}};
  const items=[],state={ship,items};
  function add(type,x,y){
    const item=enemyModule(type,{id:'g'+items.length,x:0,y:0,rotation:0},quality);
    for(let row=0;row<main.height;row++)for(let col=0;col<main.width;col++)for(let rotation=0;rotation<4;rotation++){
      const px=x??col,py=y??(items.length<2?row:main.height-row-1);
      if(canPlace(state,item,px,py,rotation)){
        items.push({...item,x:px,y:py,rotation});
        return;
      }
    }
    throw Error(hullType+' cannot fit '+type);
  }
  if(hullType==='arsenal'){
    add('swarm',0,2);add('missile',5,2);add('scanner',0,1);add('scanner',5,1);
  }else for(const type of armaments[hullType])add(type);
  for(const type of ['battery','reactor','reactor','thruster','ai_basic'])add(type);
  assert.ok(items.every(i=>canPlace(state,i,i.x,i.y)));
  const stats=computeStats(state);
  assert.ok(stats.weaponCount===2&&stats.regen>=stats.totalEnergyPerSecond);
  return {stats,ship};
}
function duel(missiles,other,swap){
  const [pilot,arena]=swap?[other,missiles]:[missiles,other];
  let result;
  const sim=createCombatSimulation({stats:pilot.stats,hull:pilot.stats.maxHull,arena,autopilot:true,
    onComplete:r=>{result=r;}});
  sim.step(Math.round(ARENA_SECONDS/COMBAT_STEP));
  sim.destroy();
  const {own,rival}=result.arena.scores;
  return {outcome:result.draw?'平':result.victory!==swap?'胜':'负',margin:Math.round((swap?rival-own:own-rival)*100)};
}
for(const [quality,label] of [[0,'白'],[.37,'蓝'],[1,'橙']]){
  const ship=equip('arsenal',quality),results=[];
  console.log(label+'装，武库舰视角。括号内为剩余船体百分比之差。');
  console.table(Object.keys(armaments).map(type=>{
    const opponent=equip(type,quality);
    const pair=[false,true].map(swap=>duel(ship,opponent,swap));
    results.push(...pair);
    const describe=r=>r.outcome+' ('+r.margin+')';
    return {对手:opponent.ship.name,玩家侧:describe(pair[0]),对手侧:describe(pair[1])};
  }));
  const count=key=>results.filter(r=>r.outcome===key).length;
  console.log(count('胜')+' 胜 / '+count('平')+' 平 / '+count('负')+' 负');
  assert.ok(count('胜')&&count('负'),'check same-tier matchups in both directions');
}
