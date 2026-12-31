import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, computeStats, moveTo, validateState } from '../src/domain.js';
import { configureTroops } from '../src/troops.js';
import { getEncounterPlan } from '../src/encounter-plan.js';
import { WILD_MODELS } from '../src/enemy-types.js';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { createCombatRenderer } from '../src/combat-renderer.js';
import { distanceToLane } from '../src/combat-wildlife.js';
import { planAutopilot } from '../src/autopilot.js';
import { renderEncounterIntel } from '../src/ui/views/encounter-intel.js';
import { renderEnemyGuide } from '../src/enemy-guide.js';
import { drawEnemyHull, enemyArt } from '../src/enemy-art.js';
import { drawWildBurst } from '../src/wildlife-art.js';

const groups = [
  {template:'beasts', factionId:'beasts', boss:'leviathan', weak:'skate', warning:'扑击'},
  {template:'crystal', factionId:'crystals', boss:'geode', weak:'shard', warning:'折射'},
];
const stationary = (template,events) => createCombatSimulation({stats:{maxHull:1e5,weapons:[]},
  hull:1e5,encounter:{template,seed:44,danger:1},onEvent:event=>events.push(event)});

test('the template sets the body and telegraphs regardless of diplomacy, final and occupation stay mechanical',()=>{
  const guide=renderEnemyGuide(2,{embedded:true});
  for(const {template,factionId,boss,weak,warning} of groups){
    const s=createGame(99);
    assert.ok(configureTroops(s.map.nodes[2],[{id:'intruder',template,factionId}],s));
    assert.ok(moveTo(s,'n2').ok);
    assert.equal(s.encounter.template,template);
    const copy=JSON.parse(JSON.stringify(s));
    assert.ok(validateState(copy));
    assert.deepEqual(copy.encounter,s.encounter);
    const plan=getEncounterPlan(s.encounter);
    assert.equal(plan.bosses[0].modelId,boss);
    assert.deepEqual(getEncounterPlan({...s.encounter,factionId:'ai'}),plan);
    assert.ok(!getEncounterPlan({...s.encounter,template:'patrol'}).family);
    assert.equal(getEncounterPlan({...s.encounter,finalBoss:true}).bosses[0].modelId,'warden');
    assert.ok(!getEncounterPlan({...s.encounter,occupation:true}).family);
    const html=renderEncounterIntel(copy.encounter,{state:copy});
    assert.ok(html.includes(WILD_MODELS[boss].name) && html.includes(warning));
    assert.doesNotMatch(html,/舰装扫描|可回收|个部件|undefined/);
    for(const id of [weak,boss]){
      assert.ok(guide.includes(WILD_MODELS[id].name));
      assert.ok(guide.includes('data-enemy-model="'+id+'"'));
      assert.doesNotMatch(guide,new RegExp('data-inspect-enemy="'+id+'"'));
      assert.doesNotMatch(enemyArt(id),/NaN|undefined|\.png/);
    }
    const bad=structuredClone(copy);
    bad.encounter.template='patrol';
    assert.equal(validateState(bad),false);
  }
});

test('a hunting pack locks before pouncing, generates no projectiles and damages a stationary ship by collision',()=>{
  const events=[],sim=stationary('beasts',events);
  let lock,charge;
  const phases=new Set();
  for(let tick=1;tick<=1500;tick++){
    sim.step();
    if (tick%2) continue;
    const {enemies,hazards,bullets}=sim.frame();
    assert.equal(bullets.length,0);
    for(const e of enemies){
      assert.equal(e.family,'beasts');
      if(e.boss)phases.add(e.attackPhase);
    }
    for(const h of hazards){
      assert.equal(h.kind,'pounce');
      if(h.phase==='locked')lock??=tick;
      else charge??=tick;
    }
  }
  assert.ok(charge-lock>=54);
  assert.ok(events.find(e=>e.type==='player-hit').tick>charge);
  assert.ok(['pounceLock','pounce','cooling','return'].every(p=>phases.has(p)));
  assert.equal(sim.snapshot().enemyActivity.shots,0);
  sim.destroy();
});

test('crystal fans precede one clearly signalled fork whose two branches share a single damage clock',()=>{
  const events=[],sim=stationary('crystal',events);
  let cue,shot,lock,beam,locked;
  const points=h=>[h.x,h.y,h.toX,h.toY];
  for(let tick=1;tick<=1400;tick++){
    sim.step();
    const {enemies,hazards,bullets,player}=sim.frame();
    if (enemies.some(e=>e.attackPhase==='spikes'))cue??=tick;
    if (bullets.length){
      shot??=tick;
      assert.ok(bullets.every(b=>b.crystalSpike&&b.type==='kinetic'));
    }
    if(!hazards.length)continue;
    assert.equal(hazards.length,3);
    assert.ok(hazards.every(h=>h.kind==='split'));
    const [stem,left,right]=hazards;
    assert.equal(left.x,stem.toX);assert.equal(right.y,stem.toY);
    assert.ok(left.toX<stem.toX && right.toX>stem.toX);
    if(stem.phase==='locked'){lock??=tick;locked??=hazards.map(points);}
    else beam??=tick;
    assert.deepEqual(hazards.map(points),locked);
    assert.ok(hazards.some(h=>distanceToLane(player,h)<h.width/2));
  }
  assert.ok(shot-cue>=44);
  assert.ok(beam-lock>=80);
  const hits=events.filter(e=>e.type==='player-hit' && e.attackType==='beam');
  assert.equal(hits.length,3);
  assert.ok(hits.every(e=>e.tick>=beam && e.tick<=beam+44));
  sim.destroy();
});

test('even the first autopilot tier plans a feasible sidestep from visible locks near a screen edge',()=>{
  for(const kind of ['pounce','split'])for(const level of [1,2,3]){
    const player={x:42,y:810};
    const lane={kind,phase:'locked',x:42,y:210,toX:42,toY:940,width:kind==='pounce'?110:24};
    const goal=planAutopilot({level,player,hazards:[lane]});
    assert.ok(goal.evading && goal.x>player.x);
    assert.ok(distanceToLane(goal,lane)>lane.width/2+16);
  }
});

function recorder(){
  const trace=[];
  let depth=0;
  const ctx=new Proxy({globalAlpha:1,save(){depth++;},restore(){depth--;assert.ok(depth>=0);},
    createRadialGradient(){return {addColorStop(){}};}},{
    get:(o,key)=>key in o?o[key]:(...args)=>{
      assert.ok(args.every(v=>typeof v!=='number'||Number.isFinite(v)),String(key));
      trace.push([key,...args]);
    },
  });
  return {ctx,trace,depth:()=>depth};
}

test('fins and orbiting crystals animate at both quality settings; each has a distinct breakup',()=>{
  for(const quality of [true,false]){
    const bursts=new Set();
    for(const {template,boss,weak} of groups){
      for(const modelId of [weak,boss]){
        const draw=age=>{
          const {ctx,trace,depth}=recorder();
          drawEnemyHull(ctx,{modelId,rank:2,age,family:template,boss:modelId===boss},{quality});
          assert.equal(depth(),0);
          return trace;
        };
        assert.notDeepEqual(draw(.1),draw(.7));
      }
      const {ctx,trace,depth}=recorder();
      drawWildBurst(ctx,{x:35,y:60,duration:1,life:.5,family:template,boss:true},quality);
      assert.equal(depth(),0); bursts.add(JSON.stringify(trace));
      const renderer=createCombatRenderer({width:864,height:1080,getContext:()=>ctx});
      renderer.setQuality(quality);
      const events=[],sim=stationary(template,events);
      sim.step(template==='beasts'?185:1230);
      const f=sim.frame(),before=structuredClone(f);
      for(const e of events)renderer.acceptEvent(e);
      renderer.draw(f);
      assert.deepEqual(f,before);
      assert.equal(depth(),0);
      assert.ok(trace.some(([op,args])=>op==='setLineDash'&&args.length));
      renderer.destroy();
      sim.destroy();
    }
    assert.equal(bursts.size,2);
  }
});

for (const {template} of groups) test(template+' starter flight can finish and gives the same result at 1× and 4×',()=>{
  const stats=computeStats(createGame(42));
  function run(simulationSpeed){
    let result;
    const deaths=[];
    const sim=createCombatSimulation({stats,encounter:{template,seed:42,difficulty:1,danger:1},
      simulationSpeed,autopilot:true,onComplete:r=>{result=r;},
      onEvent:e=>{if(e.type==='enemy-destroyed')deaths.push(e);}});
    sim.step(90*60);
    assert.ok(result?.victory);
    assert.equal(result.bosses,1);
    assert.ok(deaths.length>1 && deaths.some(e=>e.boss));
    assert.ok(deaths.every(e=>e.family===template));
    assert.deepEqual(result.hullParts,{});
    assert.deepEqual(result.recoveredDrops,[]);
    sim.destroy();
    return result;
  }
  assert.deepEqual(run(1),run(4));
});
