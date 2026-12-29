import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARENA_OPPONENTS, HULL_TYPES, getArenaOpponents, createArenaRival, beginArenaMatch,
  createGame, computeStats, resolveItem, canPlace, hullDimensions,
} from '../src/domain.js';
import { createCombatSimulation } from '../src/combat-simulation.js';
import { COMBAT_STEP } from '../src/combat-world.js';
import { createBattleController } from '../src/ui/controllers/battle-controller.js';
import { renderArena } from '../src/ui/views/arena.js';

const fixtures=getArenaOpponents(true).filter(entry=>entry.testOnly);

test('test arena adds one reproducible full orange loadout per player hull',()=>{
  assert.equal(getArenaOpponents(),ARENA_OPPONENTS);
  assert.deepEqual(getArenaOpponents(true),[...ARENA_OPPONENTS,...fixtures]);
  assert.deepEqual(fixtures.map(op=>op.hullType).sort(),Object.keys(HULL_TYPES).sort());
  for(const {id,hullType} of fixtures){
    const rival=createArenaRival(id), {ship,items}=rival;
    assert.equal(ship.hullType,hullType);
    assert.ok(!ship.enemyBay);
    const {main}=hullDimensions(hullType,ship.upgrades.grid);
    assert.deepEqual([ship.gridWidth,ship.gridHeight],[main.width,main.height]);
    assert.deepEqual(rival,createArenaRival(id));
    for(const item of items){
      assert.equal(resolveItem(item).rarity,'orange',id+' / '+item.type);
      assert.ok(canPlace(rival,item,item.x,item.y),id+' / '+item.type);
    }
    const stats=computeStats(rival);
    assert.ok(stats.autoWeaponCount>=2 && stats.energy>=stats.maxShotCost,id);
    assert.ok(stats.regen>=stats.totalEnergyPerSecond,id);
    const target={maxHull:1e5,weapons:[]};
    const duel=createCombatSimulation({stats:target,hull:target.maxHull,arena:{stats,ship}});
    duel.step(Math.round(20/COMBAT_STEP));
    assert.ok(duel.snapshot().hull<target.maxHull,id);
    duel.destroy();
  }
});

test('only an explicit test match can use a test opponent, without a fee or winnings',()=>{
  const state=createGame(42);
  state.credits=0;
  for(const {id} of fixtures){
    assert.equal(beginArenaMatch(state,id).ok,false);
    const {match}=beginArenaMatch(state,id,{testMode:true});
    assert.equal(match.opponent.fee,0);
    assert.equal(match.opponent.prize,0);
    assert.deepEqual(match.arena.stats,computeStats(createArenaRival(id)));
    assert.equal(match.settle('victory').paid,0);
    assert.equal(state.credits,0);
  }
  assert.equal(beginArenaMatch(state,ARENA_OPPONENTS[0].id,{testMode:true}).ok,false);
});

test('lobby, selection and launch agree after test mode is disabled and re-enabled',()=>{
  const state=createGame(42), first=ARENA_OPPONENTS[0], testRival=fixtures.at(-1);
  const ui={screen:'game',page:'commercial',facility:'arena',testMode:true};
  const controller=createBattleController({
    getState:()=>state,getUI:()=>ui,render(){},persist(){},clearToast(){},closeModal(){},
    document:{querySelector:()=>({focus(){}})},flightSettings:{getSettings:()=>({})},
    startCombat(_canvas,{arena}){
      assert.equal(arena.ship.name,testRival.name);
      return {setQuality(){},destroy(){}};
    },
  });
  controller.selectOpponent(testRival.id);
  const enabled=renderArena({state,ui});
  assert.match(enabled,/测试对战/);
  assert.ok(enabled.includes(testRival.description));
  ui.testMode=false;
  const disabled=renderArena({state,ui});
  assert.ok(!disabled.includes(testRival.name));
  assert.ok(disabled.includes(first.description));
  assert.equal(controller.challenge(testRival.id),false);
  controller.selectOpponent(first.id);
  controller.selectOpponent(testRival.id);
  assert.equal(ui.arenaOpponentId,first.id);
  ui.testMode=true;
  controller.selectOpponent(testRival.id);
  assert.equal(controller.challenge(testRival.id),true);
  controller.destroy();
});
