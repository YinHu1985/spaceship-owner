import test from 'node:test';
import assert from 'node:assert/strict';
import { abilityProfile } from '../src/hull-abilities.js';
import { createHullController } from '../src/combat-hulls.js';
import { createPhaseProjector } from '../src/combat-projections.js';
import { createDroneWing } from '../src/combat-drones.js';
import { createCombatTelemetry } from '../src/combat-telemetry.js';
import { COMBAT_STEP } from '../src/combat-world.js';

const ticks=seconds=>Math.round(seconds/COMBAT_STEP);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' ≉ '+b);
const gun={id:'gun',attackType:'kinetic',damage:100,offset:0,energyCost:10,intervalTicks:60,mode:'manual'};
const fighter={id:'fighter',family:'drone',mode:'auto'};
function pilot(hullType,abilityLevel,extra={}){
  const player={x:320,y:500,energy:0}, shots=[], telemetry=createCombatTelemetry();
  const stats={hullType,abilityLevel,energy:100,...extra};
  const projector=hullType==='phase'?createPhaseProjector({
    telemetry,counts:{reserved:0},canFitShots:()=>true,bullet:b=>shots.push(b),
  }):null;
  const hull=createHullController(stats,player,false,1,'wing/',()=>true,projector);
  const activate=(weapons=[])=>hull.activate({weapons,telemetry,direction:{x:0,y:-1},sound(){}});
  return {player,hull,activate,projector,shots};
}

test('spinal training scales the actual beam before the existing damage bonus and reduces cooldown',()=>{
  for(let n=0;n<=5;n++){
    const {activate,hull}=pilot('spinal',n,{aiDamageBonus:.2});
    assert.ok(activate().ok);
    const status=hull.status([]);
    assert.equal(status.level,n);
    near(hull.beam.damage,(30+n*6)*1.2);
    assert.equal(hull.beam.width,n>=3?84:64);
    assert.equal(hull.speedScale(),n===5?1:.65);
    const ready=ticks(45-3*n);
    hull.update(ready-1,[]);
    assert.equal(hull.status([]).canUse,false);
    hull.update(ready,[]);
    assert.ok(hull.status([]).canUse);
  }
});

test('assault scales only the outbound impact and refills a full rack sequentially',()=>{
  for(let n=0;n<=5;n++){
    const {activate,hull}=pilot('assault',n,{armor:25,speed:100});
    const count=n===5?3:2, cooldown=ticks(8-.2*n);
    const target={id:1,x:320,y:350,r:12}, hits=[];
    assert.ok(hull.plan({enemies:[target],weapons:[]}));
    for(let use=0;use<count;use++){
      assert.ok(activate().ok);
      for(let i=1;i<=ticks(.7);i++){
        hull.update(use*ticks(.7)+i,[]);
        hull.moveDash();
        hull.impact([target],(_,shot)=>hits.push(shot.damage));
      }
      assert.equal(hull.speedScale(),n>=3?1:.5);
    }
    assert.equal(hits.length,count);
    for(const damage of hits)near(damage,(85+30+160)*(1+n*.1));
    assert.equal(activate().ok,false);
    for(let i=1;i<=count;i++){
      hull.update(i*cooldown-1,[]);
      assert.equal(hull.status([]).charges,i-1);
      hull.update(i*cooldown,[]);
      assert.equal(hull.status([]).charges,i);
    }
  }
});

test('interceptor graze energy has a rolling limit independent of cooldown credit',()=>{
  for(const n of [2,3,5]){
    const {hull,player,activate}=pilot('interceptor',n);
    assert.ok(activate().ok);
    const pass=()=>{
      const shot={x:350,y:503,r:4};
      for(let i=0;i<2;i++)hull.graze(shot,{x:350,y:497});
    };
    hull.update(59,[]);
    for(let i=0;i<4;i++)pass();
    assert.equal(hull.status([]).grazes,4);
    near(hull.status([]).cooldownRemaining,18-4-59*COMBAT_STEP);
    hull.update(60,[]);
    pass();
    assert.equal(player.energy,n>=3?3:0);
    hull.update(119,[]);
    pass();
    assert.equal(player.energy,n>=3?4:0);
    player.energy=99.8;
    pass();
    assert.equal(player.energy,n>=3?100:99.8);
    hull.update(ticks(3),[]);
    assert.equal(hull.slowing(),n===5);
    hull.update(ticks(3.5),[]);
    assert.equal(hull.slowing(),false);
  }
});

test('guardian training rebuilds broken shields and heals damaged shields on a max-level activation',()=>{
  for(let n=0;n<=5;n++){
    const {activate,hull}=pilot('guardian',n,{shield:100});
    const panels=()=>hull.status([]).panels;
    const [a,b]=panels();
    near(a.max,62*(1+.1*n));
    hull.absorb({...a,damage:200});
    hull.absorb({...b,damage:8});
    assert.ok(activate().ok);
    const rightAfter=panels();
    near(rightAfter[0].hp,n===5?a.max:0);
    near(rightAfter[1].hp,n===5?b.max:b.max-8);
    if(n===5)hull.absorb({...a,damage:200});
    const repair=ticks(n>=3?4:5);
    hull.update(repair-1,[]);hull.updatePanels();
    assert.equal(panels()[0].hp,0);
    hull.update(repair,[]);hull.updatePanels();
    near(panels()[0].hp,a.max);
    near(hull.status([]).duration,4+.2*n);
  }
});

test('carrier trains mounted and built-in aircraft, including replacement airframes',()=>{
  for(let n=0;n<=5;n++){
    const {hull,player,activate}=pilot('carrier',n);
    const wing=createDroneWing(0,undefined,abilityProfile('carrier',n));
    const weapons=hull.mount([fighter]);
    assert.equal(new Set(weapons.map(w=>w.id)).size,n===5?3:2);
    assert.ok(weapons.slice(1).every(w=>w.id.startsWith('wing/')&&!w.energyCost));
    wing.sync(weapons,player,0);
    assert.ok(activate(weapons).ok);
    const sortie={sortie:true,enemies:[{x:320,y:100}]};
    wing.update(player,.2,sortie);
    for(const drone of wing.snapshot())assert.equal(drone.hp,24+4*n);
    for(const w of weapons)near(hull.delayScale(w),.60-.01*n);
    assert.equal(hull.delayScale(gun),1);
    const downed=wing.get(fighter.id);
    assert.ok(wing.absorb({...downed,r:1,damage:44},.2));
    const repair=.2+(n>=3?3:4);
    wing.update(player,repair-COMBAT_STEP,sortie);
    assert.equal(wing.ready(fighter.id,repair-COMBAT_STEP).length,0);
    wing.update(player,repair,sortie);
    assert.equal(wing.ready(fighter.id,repair)[0].hp,24+4*n);
    hull.update(ticks(6+.4*n),weapons);
    assert.equal(hull.delayScale(fighter),1);
  }
});

test('arsenal stocks each round exactly on its reload tick and keeps the held-gun bonus',()=>{
  for(let n=0;n<=5;n++){
    const {hull,activate}=pilot('arsenal',n), limit=n===5?3:2;
    const loading={...gun,nextTick:Infinity,reserve:0};
    const held={...gun,id:'held',nextTick:0,reserve:0};
    const weapons=[loading,held];
    const interval=ticks(8-.6*n);
    for(let tick=1;tick<=interval*limit;tick++){
      hull.update(tick,weapons);
      assert.equal(Math.floor(loading.reserve),Math.floor(tick/interval));
      assert.equal(Math.floor(held.reserve),Math.min(limit,Math.floor(tick*4/interval)));
    }
    assert.equal(hull.status(weapons).reserve,2*limit);
    assert.ok(activate(weapons).ok);
    near(hull.status(weapons).remaining,1+.1*n);
  }
});

test('independent phase copies use trained damage, lifetime, and sequential charges',()=>{
  for(let n=0;n<=5;n++){
    const {hull,activate,projector,shots,player}=pilot('phase',n);
    const count=n===5?3:2, cooldown=ticks(n>=3?11:12);
    for(let i=0;i<count;i++){
      player.x+=30;
      assert.ok(activate([gun]).ok);
    }
    assert.equal(activate([gun]).ok,false);
    projector.fire(1,COMBAT_STEP,[]);
    assert.equal(new Set(shots.map(b=>b.x)).size,count);
    for(const shot of shots)near(shot.damage,50+4*n);
    const expiry=ticks(4+n*.2);
    hull.update(expiry-1,[gun]);
    assert.equal(hull.status([gun]).projections.length,count);
    hull.update(expiry,[gun]);
    assert.equal(hull.status([gun]).projections.length,0);
    for(let i=1;i<=count;i++){
      hull.update(i*cooldown-1,[gun]);
      assert.equal(hull.status([gun]).charges,i-1);
      hull.update(i*cooldown,[gun]);
      assert.equal(hull.status([gun]).charges,i);
    }
  }
});

test('overdrive restores battery on activation and boosts supply and eligible weapons until expiry',()=>{
  for(let n=0;n<=5;n++){
    const {hull,activate,player}=pilot('energy',n);
    player.energy=n===5?98:30;
    assert.ok(activate().ok);
    assert.equal(player.energy,n===5?100:n>=3?40:30);
    assert.equal(activate().ok,false);
    const end=ticks(6+n*.4);
    hull.update(end-1,[]);
    near(hull.regenScale(),2+.1*n);
    near(hull.delayScale(gun),.6-.01*n);
    near(hull.delayScale(fighter),.6-.01*n);
    assert.equal(hull.delayScale({behavior:'emp'}),1);
    hull.update(end,[]);
    assert.equal(hull.regenScale(),1);
    assert.equal(hull.delayScale(gun),1);
  }
});
