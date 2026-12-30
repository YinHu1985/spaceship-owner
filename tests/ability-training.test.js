import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/domain.js';
import { createCombatSimulation } from '../src/combat-simulation.js';

function pair() {
  const state=G.createGame(42,undefined,{hullType:'phase'});
  state.credits=3800;
  state.fleet.parts.phase=3;
  assert.ok(G.buyShip(state,'phase').ok);
  state.scrap=500;
  return state;
}

test('five guaranteed training steps spend exactly 500 logs without parts, credits or equipment',()=>{
  for(const hullType of Object.keys(G.HULL_TYPES)){
    const state=G.createGame(42,undefined,{hullType});
    state.credits=0;
    state.fleet.parts[hullType]=0;
    state.scrap=500;
    const before=structuredClone(state),initial=G.computeStats(state);
    assert.equal(state.ship.upgrades.ability,0);
    let remaining=500;
    for(const [level,price] of [20,40,80,140,220].entries()){
      const info=G.getUpgradeInfo(state,'ability');
      assert.deepEqual([info.level,info.max,info.maxed,info.scrap,info.ownedScrap],[level,5,false,price,remaining]);
      assert.ok(G.upgrade(state,'ability').ok);
      remaining-=price;
      assert.equal(state.scrap,remaining);
      assert.equal(state.ship.upgrades.ability,level+1);
      const stats=G.computeStats(state);
      assert.equal(stats.abilityLevel,level+1);
      assert.deepEqual([stats.aiLevel,stats.aiDamageBonus],[initial.aiLevel,initial.aiDamageBonus]);
      assert.ok(state.log[0].message.includes(G.HULL_TYPES[hullType].abilityName));
    }
    assert.deepEqual(state.items,before.items);
    assert.deepEqual(state.fleet,before.fleet);
    assert.equal(state.credits,0);
    assert.equal(state.scrap,0);
    assert.ok(G.getUpgradeInfo(state,'ability').maxed);
    state.scrap=500;
    const maxed=structuredClone(state);
    assert.equal(G.upgrade(state,'ability').ok,false);
    assert.deepEqual(state,maxed);
  }
});

test('two ships of one model share a log balance and keep independent training across duty changes and reload',()=>{
  const state=pair(),first=state.ship,second=state.fleet.ships[0].ship;
  const train=()=>G.runShipCommand(state,second.id,G.upgrade,'ability');
  assert.ok(train().ok);
  assert.equal(state.scrap,480);
  assert.deepEqual(state.fleet.wingIds,[]);
  assert.ok(G.toggleEscort(state,second.id).ok);
  assert.equal(G.getUpgradeInfo(G.getShipLoadout(state,second.id),'ability').ownedScrap,480);
  assert.ok(train().ok);
  assert.equal(G.getBattleEscorts(state)[0].stats.abilityLevel,2);
  assert.equal(G.computeStats(state).abilityLevel,0);
  assert.ok(G.pilotShip(state,second.id).ok);
  assert.ok(train().ok);
  const restored=JSON.parse(JSON.stringify(state));
  assert.ok(G.validateState(restored));
  assert.equal(restored.scrap,360);
  assert.deepEqual(G.getFleet(restored).map(v=>[v.ship.id,v.stats.abilityLevel]),[[second.id,3],[first.id,0]]);
  assert.equal(G.getBattleEscorts(restored)[0].stats.abilityLevel,0);
});

test('training checks the live log balance and port restrictions before writing anything',()=>{
  const original=pair();
  for(const block of [
    s=>{s.scrap=19;},s=>{s.docked=false;},s=>{s.pendingLoot=[{id:'waiting'}];},
    s=>{s.encounter={phase:'preparation'};},s=>{s.encounter={phase:'combat'};},
    s=>{s.campaign.emergencyShelter=true;},
  ]){
    const state=structuredClone(original);
    block(state);
    const before=structuredClone(state);
    for(const id of [state.ship.id,state.fleet.ships[0].ship.id]){
      assert.equal(G.runShipCommand(state,id,G.upgrade,'ability').ok,false);
      assert.deepEqual(state,before);
    }
  }
});

test('only missing training fields migrate to zero, preserving legacy logs',()=>{
  const state=pair();
  delete state.ship.upgrades.ability;
  delete state.fleet.ships[0].ship.upgrades.ability;
  assert.ok(G.validateState(state));
  assert.equal(state.scrap,500);
  assert.deepEqual(G.getFleet(state).map(v=>v.ship.upgrades.ability),[0,0]);
  for(const id of [state.ship.id,state.fleet.ships[0].ship.id]){
    for(const value of [-1,1.5,6,null,'2']){
      const invalid=structuredClone(state);
      G.getShipLoadout(invalid,id).ship.upgrades.ability=value;
      assert.equal(G.validateState(invalid),false);
    }
  }
});

test('the level five passive boosts only active reactors, including their adjacency bonus',()=>{
  const items=[
    {id:'core',type:'reactor',x:0,y:0},
    {id:'cell',type:'capacitor',x:0,y:2},
    {id:'engine',type:'thruster_ion',x:3,y:1},
  ];
  const supply=ability=>G.computeStats({ship:{hullType:'energy',upgrades:{ability}},items}).regen;
  assert.equal(supply(4),4*1.25*1.25+.45);
  assert.equal(supply(5),4*1.25*1.35+.45);
  items[0].mode='off';
  assert.equal(supply(5),.45);
});

test('the arena clones the trained player and resolves the rival independently',()=>{
  const state=pair();
  state.credits=100;
  assert.ok(G.upgrade(state,'ability').ok);
  const {match}=G.beginArenaMatch(state,'kestrel');
  assert.equal(G.computeStats(match.player).abilityLevel,1);
  assert.equal(match.arena.stats.abilityLevel,0);
  const rival=G.createArenaRival('kestrel',{abilityLevel:4});
  assert.equal(G.computeStats(rival).abilityLevel,4);
  assert.equal(G.createArenaRival('kestrel').ship.upgrades.ability,0);
  assert.equal(G.createArenaRival('kestrel',{abilityLevel:6}),null);
});

test('a trained phase ship and three projections fire four missiles for the cost of one',()=>{
  const state=G.createGame(42,undefined,{hullType:'phase'});
  state.scrap=500;
  for(let n=0;n<5;n++)assert.ok(G.upgrade(state,'ability').ok);
  const {match}=G.beginArenaMatch(state,'kestrel');
  const stats=G.computeStats(match.player);
  const sim=createCombatSimulation({stats,hull:match.player.hull,arena:match.arena});
  const rack=stats.weapons.find(w=>w.attackType==='missile');
  for(let i=0;i<3;i++)assert.ok(sim.activateAbility().ok);
  assert.equal(sim.activateAbility().ok,false);
  sim.step();
  const {ability,bullets}=sim.frame();
  assert.equal(ability.projections.length,3);
  assert.equal(ability.charges,0);
  const damage=id=>bullets.filter(b=>b.weaponId===id).map(b=>b.damage);
  assert.deepEqual(damage(rack.id),[rack.damage]);
  assert.deepEqual(damage(rack.id+'/phase'),Array(3).fill(rack.damage*.7));
  assert.equal(sim.snapshot().energy,stats.energy-rack.energyCost);
});
