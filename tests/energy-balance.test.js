import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,computeStats,canPlace,CATALOG,resolveItem,hullDimensions} from '../src/game.js';
import {getBaseWeaponProfile} from '../src/weapon-profiles.js';
import { startCombat, DEFAULT_COMBAT_PACE } from '../src/combat.js';
import { createCombatSimulation } from '../src/combat-simulation.js';

function withCombat(run){
  const keys=['window','document','requestAnimationFrame','cancelAnimationFrame','ResizeObserver','performance'];
  const previous=new Map(keys.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  const noop=()=>{},events={addEventListener:noop,removeEventListener:noop};
  let scheduled=null,clock=0;
  const ctx=new Proxy({}, {get:(o,key)=>key==='createRadialGradient'?()=>({addColorStop:noop}):o[key]??noop,set:(o,key,value)=>{o[key]=value;return true;}});
  const canvas={...events,style:{},getContext:()=>ctx,getBoundingClientRect:()=>({left:0,top:0,width:600,height:700}),setAttribute:noop,focus:noop};
  Object.defineProperties(globalThis,{
    window:{configurable:true,value:{...events,devicePixelRatio:1}},document:{configurable:true,value:{...events,hidden:false}},
    performance:{configurable:true,value:{now:()=>clock}},ResizeObserver:{configurable:true,value:undefined},
    requestAnimationFrame:{configurable:true,value:fn=>{scheduled=fn;return 1;}},cancelAnimationFrame:{configurable:true,value:()=>{scheduled=null;}},
  });
  const advance=seconds=>{for(let i=0;i<seconds*60;i++){clock+=1000/60/DEFAULT_COMBAT_PACE;const next=scheduled;scheduled=null;next?.(clock);}};
  try{return run({canvas,advance});}finally{for(const [key,desc]of previous){if(desc)Object.defineProperty(globalThis,key,desc);else delete globalThis[key];}}
}

function loadout(affixes={},guns=2,reactors=1){
  const state=createGame(31);
  state.items=state.items.filter(i=>['beam','cannon','battery','reactor'].includes(i.type));
  // Keep the power and adjacency experiment independent of starter packing.
  state.ship.upgrades.grid=3;
  state.ship.gridHeight=hullDimensions(state.ship.hullType,3).main.height;
  const cells={beam:[1,1],cannon:[6,1],battery:[2,1],reactor:[2,3]};
  for(const item of state.items)[item.x,item.y,item.rotation]=[...cells[item.type],0];
  const beam=state.items.find(i=>i.type==='beam'),reactor=state.items.find(i=>i.type==='reactor');
  for(let i=2;i<guns;i++)state.items.push({...beam,id:`extra-gun-${i}`,x:5+i-2,y:4});
  if(reactors===0)state.items=state.items.filter(i=>i!==reactor);
  if(reactors===2)state.items.push({...reactor,id:'extra-reactor',x:4,y:1});
  for(const item of state.items)if(CATALOG[item.type].weapon)item.affixes={...affixes};
  for(const item of state.items)assert.equal(canPlace(state,item,item.x,item.y),true,item.type);
  return computeStats(state);
}

function endurance(stats){
    // Unlimited target envelope, no kills or pickups. Test the real 60 Hz
    // scheduler under unbroken load independently of individual flight paths.
    const isolated={...stats,maxHull:1e8,shield:0,weapons:stats.weapons.map(w=>({...w,damage:.0001,range:undefined,mode:'auto'}))};
    const battle=createCombatSimulation({stats:isolated,hull:1e8,encounter:{seed:42,supplyRun:false}});
    let firstStarved=null;
    for(let second=1;second<=100;second++){
      battle.step(60);const hud=battle.snapshot();
      if(firstStarved===null&&hud.report.totals.energyStarvedSeconds>0)firstStarved=second;
    }
    const result={firstStarved,...battle.snapshot()};
    const off={...isolated,weapons:isolated.weapons.map(w=>({...w,mode:'off'}))};
    assert.equal(battle.updateLoadout(off).ok,true);battle.step(300);
    result.recovered=battle.snapshot().energy;result.shotsAfterOff=battle.snapshot().shotsFired;
    battle.destroy();return result;
}

test('the model sets power draw, independently of rolled color and damage',()=>{
  for(const type of ['beam','cannon','railgun','missile','drone']){
    const base=getBaseWeaponProfile(CATALOG[type]);
    const strong=resolveItem({type,affixes:{power:1}});
    assert.equal(strong.weapon.energyCost,base.energyCost);
    assert.ok(strong.stats[base.attackType]>CATALOG[type].stats[base.attackType]);
    const efficient=resolveItem({type,affixes:{efficiency:1}});
    assert.ok(efficient.weapon.energyCost<base.energyCost);
    assert.equal(efficient.rarity,strong.rarity);
  }
  assert.ok(getBaseWeaponProfile(CATALOG.railgun).energyCost>getBaseWeaponProfile(CATALOG.cannon).energyCost*2);
  const special=getBaseWeaponProfile(CATALOG.emp);assert.equal(special.energyCost,0);special.interval=1;assert.equal(CATALOG.emp.weapon.interval,60);
});

test('adding a third weapon exhausts one supported battery and switching off permits a recharge',()=>{
  const stats=loadout({},3);assert.equal(stats.regen,5);assert.ok(stats.fireEnergyPerSecond>stats.regen);
  const result=endurance(stats);
  assert.ok(result.firstStarved>=32&&result.firstStarved<=35,`first power shortage: ${result.firstStarved}`);
  assert.ok(result.energy<2);assert.ok(Math.abs(result.recovered-result.energy-stats.regen*5)<1e-7);
  assert.deepEqual(result.shotsAfterOff,result.shotsFired,'switched-off guns consume no power and resume no firing');
  assert.ok(result.shotsFired.every(w=>w.shots>0),'low charge continues sharing power between independent guns');
});

test('extra guns strain supply at every power roll while a second reactor restores a sustainable pair',()=>{
  for(const affixes of [{},{power:.5},{power:1},{power:1,velocity:1}]){
    const two=endurance(loadout(affixes,2)),three=endurance(loadout(affixes,3));
    const four=endurance(loadout(affixes,4)),supported=endurance(loadout(affixes,2,2));
    assert.equal(two.firstStarved,null);
    assert.ok(two.energy>70&&two.energy<80);
    assert.ok(three.firstStarved>0&&four.firstStarved>0&&four.firstStarved<three.firstStarved);
    assert.equal(supported.firstStarved,null);
    assert.ok(supported.energy>loadout(affixes).energy*.9);
  }
  assert.equal(endurance(loadout({efficiency:1})).firstStarved,null);
  const accelerated=endurance(loadout({rate:1}));
  assert.ok(accelerated.firstStarved>=62&&accelerated.firstStarved<=66);
});

test('without a reactor the same battery supplies a short burst rather than unlimited fire',()=>{
  const result=endurance(loadout({},2,0));assert.ok(result.firstStarved>=10&&result.firstStarved<=20);
  assert.equal(result.recovered,result.energy,'turning weapons off cannot recharge a reactorless battery');
});

test('collected energy drops help normal firefights without sustaining overloaded auto-fire',()=>{
  const results=[];
  for(const seed of [7,19,42,81])for(const guns of [2,3,4,5]){
    const stats={...loadout({},guns),maxHull:100000,aiLevel:2};
    let complete=null,minEnergy=stats.energy,starvedSeconds=0;
    const battle=createCombatSimulation({stats,hull:stats.maxHull,autopilot:true,encounter:{seed,danger:3,bossCount:2,majorBoss:false,supplyRun:false},onComplete:result=>{complete=result;}});
    for(let second=0;second<90&&!complete;second++){
      battle.step(60);const hud=battle.snapshot();minEnergy=Math.min(minEnergy,hud.energy);
      starvedSeconds=hud.report.totals.energyStarvedSeconds;
    }
    const result=battle.snapshot();
    results.push({seed,guns,minEnergy:Number(minEnergy.toFixed(2)),starvedSeconds,kills:result.kills,elapsed:Number(result.elapsed.toFixed(1)),victory:complete?.victory??null});
    battle.destroy();
  }
  for(const seed of [7,19,42,81]){
    const [two,three,four,five]=results.filter(r=>r.seed===seed);
    assert.ok(two.victory&&two.kills>0);
    assert.ok(two.minEnergy>0&&two.starvedSeconds===0,'a pair can sustain normal target-gated combat');
    assert.ok(five.minEnergy<four.minEnergy&&four.minEnergy<two.minEnergy&&three.minEnergy<two.minEnergy);
  }
  assert.ok(results.filter(r=>r.guns===5).some(r=>r.starvedSeconds>0),'pickups need not sustain overloaded guns');
  if(process.env.REPORT_ENERGY)console.log('Actual battles with ordinary energy drops:',JSON.stringify(results));
});

test('every cooldown refit level increases actual fire rate and fractional cadence is deterministic at different speeds',()=>{
  function sample(level,speed=1){
    return withCombat(({canvas,advance})=>{
      const module=resolveItem({id:'beam-test',type:'beam',enhancements:{cooldown:level}}),ticks=[];
      const weapon={...module.weapon,id:'beam-test',family:'beam',damage:.0001,range:undefined,mode:'auto'};
      const stats={...loadout(),maxHull:1e8,energy:100000,regen:0,weapons:[weapon]};
      const battle=startCombat(canvas,{stats,hull:stats.maxHull,autopilot:true,simulationSpeed:speed,encounter:{seed:42,supplyRun:false},onSound:event=>{if(event.type==='weapon'&&event.weaponId===weapon.id)ticks.push(event.tick);}});
      advance(60/speed);assert.equal(battle.snapshot().simTick,3600);battle.destroy();
      return {ticks,interval:weapon.interval};
    });
  }
  let previous=0;
  for(let level=0;level<=5;level++){
    const {ticks,interval}=sample(level),average=(ticks.at(-1)-ticks[0])/60/(ticks.length-1);
    assert.ok(ticks.length>previous,`cooldown +${level} must improve actual shots, not just the preview`);previous=ticks.length;
    assert.ok(Math.abs(average-interval)<=1/60/(ticks.length-1)+1e-9,`cooldown +${level}: real cadence must match the preview average`);
    for(let i=1;i<ticks.length;i++)assert.ok(ticks[i]-ticks[i-1]>=Math.floor(interval*60),'a sub-tick remainder cannot create rapid catch-up shots');
    if(level===1)assert.deepEqual(sample(level,4).ticks,ticks,'the same simulation ticks fire at 1× and 4×');
  }
});

test('late manual fire, mode changes and energy recovery do not bank old cooldowns into a burst',()=>withCombat(({canvas,advance})=>{
  const weapon={...resolveItem({type:'beam',enhancements:{cooldown:1}}).weapon,id:'beam-test',family:'beam',damage:.0001,range:undefined,mode:'manual'};
  const stats={...loadout(),maxHull:1e8,energy:100,regen:0,weapons:[weapon]};
  const battle=startCombat(canvas,{stats,hull:stats.maxHull,encounter:{seed:42,supplyRun:false}});
  assert.equal(battle.manualFire(weapon.id).ok,true);advance(15/60);assert.equal(battle.manualFire(weapon.id).ok,true);
  advance(2);assert.equal(battle.manualFire(weapon.id).ok,true);
  assert.ok(Math.abs(battle.snapshot().weaponStatus[0].cooldownRemaining-weapon.interval)<1e-9,'a late manual shot begins one complete new cooldown');
  assert.equal(battle.manualFire(weapon.id).ok,false);advance(11/60);assert.equal(battle.manualFire(weapon.id).ok,false);
  const remaining=battle.snapshot().weaponStatus[0].cooldownRemaining;
  assert.equal(battle.updateLoadout({...stats,weapons:[{...weapon,mode:'off'}]}).ok,true);
  assert.equal(battle.updateLoadout(stats).ok,true);
  assert.equal(battle.snapshot().weaponStatus[0].cooldownRemaining,remaining,'mode toggling cannot reset a running cooldown');
  advance(1/60);assert.equal(battle.manualFire(weapon.id).ok,true);
  const auto={...stats,energy:weapon.energyCost,regen:0,weapons:[{...weapon,mode:'auto'}]};
  battle.updateLoadout(auto);advance(3);const depleted=battle.snapshot().shotsFired[0].shots;
  battle.updateLoadout({...auto,regen:100});advance(1/60);
  assert.equal(battle.snapshot().shotsFired[0].shots,depleted+1,'recovered energy enables one shot');
  advance(10/60);assert.equal(battle.snapshot().shotsFired[0].shots,depleted+1,'energy recovery cannot unload a backlog');
  battle.updateLoadout({...auto,regen:100,weapons:[{...weapon,mode:'off'}]});advance(2);
  const offShots=battle.snapshot().shotsFired[0].shots;
  battle.updateLoadout({...auto,regen:100});advance(1/60);
  assert.equal(battle.snapshot().shotsFired[0].shots,offShots+1);advance(10/60);
  assert.equal(battle.snapshot().shotsFired[0].shots,offShots+1,'resuming auto fire after idle starts a fresh cadence');
  battle.destroy();
}));
