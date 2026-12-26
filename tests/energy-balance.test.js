import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,computeStats,canPlace,CATALOG,resolveItem,hullDimensions} from '../src/game.js';
import {getBaseWeaponProfile} from '../src/weapon-profiles.js';
import { startCombat, DEFAULT_COMBAT_PACE } from '../src/combat.js';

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

function loadout(rarity='white',guns=2,reactors=1){
  const state=createGame(31),suffix=rarity==='white'?'':`_${rarity}`;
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
  for(const item of state.items)item.type+=suffix;
  for(const item of state.items)assert.equal(canPlace(state,item,item.x,item.y),true,item.type);
  return computeStats(state);
}

function endurance(stats){
  return withCombat(({canvas,advance})=>{
    // No kills/pickups: this measures supply and firing through the actual 60 Hz
    // combat loop, without a second approximation of the weapon scheduler.
    const isolated={...stats,maxHull:1e8,shield:0,weapons:stats.weapons.map(w=>({...w,damage:.0001,mode:'auto'}))};
    const battle=startCombat(canvas,{stats:isolated,hull:1e8,encounter:{seed:42,supplyRun:false}});
    let firstStarved=null;
    for(let second=1;second<=60;second++){
      advance(1);const hud=battle.snapshot();
      if(firstStarved===null&&hud.weaponStatus.some(w=>w.ready&&hud.energy+1e-9<w.energyCost))firstStarved=second;
    }
    const result={firstStarved,...battle.snapshot()};
    const off={...isolated,weapons:isolated.weapons.map(w=>({...w,mode:'off'}))};
    assert.equal(battle.updateLoadout(off).ok,true);advance(5);
    result.recovered=battle.snapshot().energy;result.shotsAfterOff=battle.snapshot().shotsFired;
    battle.destroy();return result;
  });
}

test('higher technology draws more energy and heavy mounts pay for their stronger shots',()=>{
  for(const family of ['beam','cannon','railgun','missile','drone']){
    let previous=0;
    for(const rarity of ['white','green','blue','purple','orange','red']){
      const def=CATALOG[family+(rarity==='white'?'':`_${rarity}`)],profile=getBaseWeaponProfile(def);
      assert.ok(profile.energyCost>previous);previous=profile.energyCost;
    }
  }
  assert.ok(getBaseWeaponProfile(CATALOG.railgun).energyCost>getBaseWeaponProfile(CATALOG.cannon).energyCost*2);
  const special=getBaseWeaponProfile(CATALOG.siegebeam);assert.equal(special.energyCost,0);special.interval=1;assert.equal(CATALOG.siegebeam.weapon.interval,45);
});

test('starter weapons exhaust one supported battery during sustained combat and recharge after switching off',()=>{
  const stats=loadout();assert.equal(stats.regen,4);assert.ok(stats.fireEnergyPerSecond>stats.regen);
  const result=endurance(stats);
  assert.ok(result.firstStarved>=30&&result.firstStarved<=45,`first power shortage: ${result.firstStarved}`);
  assert.ok(result.energy<2);assert.ok(Math.abs(result.recovered-result.energy-stats.regen*5)<1e-7);
  assert.deepEqual(result.shotsAfterOff,result.shotsFired,'switched-off guns consume no power and resume no firing');
  assert.ok(result.shotsFired.every(w=>w.shots>0),'low charge continues sharing power between independent guns');
});

test('additional same-tier guns strain supply at all rarities while a second reactor restores a sustainable pair',()=>{
  const report=[];
  for(const rarity of ['white','blue','orange','red']){
    const two=endurance(loadout(rarity,2)),three=endurance(loadout(rarity,3)),four=endurance(loadout(rarity,4)),supported=endurance(loadout(rarity,2,2));
    assert.ok(two.firstStarved>=30&&two.firstStarved<=45,`${rarity}: tier upgrades must not bypass the power budget`);
    assert.ok(three.firstStarved<two.firstStarved&&four.firstStarved<three.firstStarved,`${rarity}: each extra gun costs real endurance`);
    assert.equal(supported.firstStarved,null,`${rarity}: giving up slots for a second reactor pays off`);
    assert.ok(supported.energy>loadout(rarity).energy*.9);
    report.push({rarity,twoGuns:two.firstStarved,threeGuns:three.firstStarved,fourGuns:four.firstStarved,twoReactors:supported.firstStarved});
  }
  if(process.env.REPORT_ENERGY)console.log('Power endurance, seconds until energy-limited:',JSON.stringify(report));
});

test('without a reactor the same battery supplies a short burst rather than unlimited fire',()=>{
  const result=endurance(loadout('white',2,0));assert.ok(result.firstStarved>=10&&result.firstStarved<=20);
  assert.equal(result.recovered,result.energy,'turning weapons off cannot recharge a reactorless battery');
});

test('collected energy drops help normal firefights without sustaining overloaded auto-fire',()=>{
  const results=[];
  for(const seed of [7,19,42,81])for(const guns of [2,3,4])withCombat(({canvas,advance})=>{
    const stats={...loadout('white',guns),maxHull:100000,aiLevel:2};
    let complete=null,minEnergy=stats.energy,starvedSeconds=0;
    const battle=startCombat(canvas,{stats,hull:stats.maxHull,autopilot:true,encounter:{seed,danger:3,bossCount:2,majorBoss:false,supplyRun:false},onComplete:result=>{complete=result;}});
    for(let second=0;second<90&&!complete;second++){
      advance(1);const hud=battle.snapshot();minEnergy=Math.min(minEnergy,hud.energy);
      if(hud.weaponStatus.some(w=>w.ready&&hud.energy+1e-9<w.energyCost))starvedSeconds++;
    }
    const result=battle.snapshot();
    results.push({seed,guns,minEnergy:Number(minEnergy.toFixed(2)),starvedSeconds,kills:result.kills,elapsed:Number(result.elapsed.toFixed(1)),victory:complete?.victory??null});
    battle.destroy();
  });
  assert.ok(results.filter(r=>r.guns>=3).every(r=>r.starvedSeconds>=8),'regular pickups must not power three or four guns indefinitely');
  assert.ok(results.filter(r=>r.guns===2).every(r=>r.minEnergy<50),'a reactor must not keep a sustained loadout near full charge');
  if(process.env.REPORT_ENERGY)console.log('Actual battles with ordinary energy drops:',JSON.stringify(results));
});

test('every cooldown refit level increases actual fire rate and fractional cadence is deterministic at different speeds',()=>{
  function sample(level,speed=1){
    return withCombat(({canvas,advance})=>{
      const module=resolveItem({id:'beam-test',type:'beam',enhancements:{cooldown:level}}),ticks=[];
      const weapon={...module.weapon,id:'beam-test',family:'beam',damage:.0001,mode:'auto'};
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
  const weapon={...resolveItem({type:'beam',enhancements:{cooldown:1}}).weapon,id:'beam-test',family:'beam',damage:.0001,mode:'manual'};
  const stats={...loadout(),maxHull:1e8,energy:100,regen:0,weapons:[weapon]};
  const battle=startCombat(canvas,{stats,hull:stats.maxHull,encounter:{seed:42,supplyRun:false}});
  assert.equal(battle.manualFire(weapon.id).ok,true);advance(15/60);assert.equal(battle.manualFire(weapon.id).ok,true);
  advance(2);assert.equal(battle.manualFire(weapon.id).ok,true);
  assert.ok(Math.abs(battle.snapshot().weaponStatus[0].cooldownRemaining-weapon.interval)<1e-9,'a late manual shot begins one complete new cooldown');
  assert.equal(battle.manualFire(weapon.id).ok,false);advance(14/60);assert.equal(battle.manualFire(weapon.id).ok,false);
  const remaining=battle.snapshot().weaponStatus[0].cooldownRemaining;
  assert.equal(battle.updateLoadout({...stats,weapons:[{...weapon,mode:'off'}]}).ok,true);
  assert.equal(battle.updateLoadout(stats).ok,true);
  assert.equal(battle.snapshot().weaponStatus[0].cooldownRemaining,remaining,'mode toggling cannot reset a running cooldown');
  advance(1/60);assert.equal(battle.manualFire(weapon.id).ok,true);
  const auto={...stats,energy:weapon.energyCost,regen:0,weapons:[{...weapon,mode:'auto'}]};
  battle.updateLoadout(auto);advance(3);const depleted=battle.snapshot().shotsFired[0].shots;
  battle.updateLoadout({...auto,regen:100});advance(1/60);
  assert.equal(battle.snapshot().shotsFired[0].shots,depleted+1,'recovered energy enables one shot');
  advance(13/60);assert.equal(battle.snapshot().shotsFired[0].shots,depleted+1,'energy recovery cannot unload a backlog');
  battle.updateLoadout({...auto,regen:100,weapons:[{...weapon,mode:'off'}]});advance(2);
  const offShots=battle.snapshot().shotsFired[0].shots;
  battle.updateLoadout({...auto,regen:100});advance(1/60);
  assert.equal(battle.snapshot().shotsFired[0].shots,offShots+1);advance(13/60);
  assert.equal(battle.snapshot().shotsFired[0].shots,offShots+1,'resuming auto fire after idle starts a fresh cadence');
  battle.destroy();
}));
