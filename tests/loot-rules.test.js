import test from 'node:test';
import assert from 'node:assert/strict';
import { isLootType, rollLoot, rollLootAffixes, matchesLootProfile, lootRarityRates } from '../src/loot-rules.js';
import { resolveItem } from '../src/equipment.js';
import { createGame, moveTo, completeBattle } from '../src/voyage.js';
import { CATALOG, RARITIES } from '../src/catalog.js';
import { LOOT_PROFILES } from '../src/location-profiles.js';
import { rng } from '../src/random.js';

const cores = ['refit_core','refit_singularity'];

test('all reward sources share deterministic, legal, non-red physical loot with useful material and commodity drops', () => {
  for (const source of ['battle', 'salvage', 'courier']) for (const difficulty of [1, 5, 10]) {
    const a = rng(`${source}:${difficulty}`), b = rng(`${source}:${difficulty}`), categories = new Set();
    for (let i = 0; i < 1000; i++) {
      const options = { source, difficulty, danger: 3, profile: 'research' };
      const type = rollLoot(a, options);
      assert.equal(type, rollLoot(b, options));
      assert.ok(!cores.includes(type));
      assert.ok(CATALOG[type]); assert.equal(!!CATALOG[type].untradeable, false);
      assert.notEqual(CATALOG[type].rarity, 'red'); categories.add(CATALOG[type].category);
    }
    assert.ok(categories.has('commodity')); assert.ok(categories.has('material')); assert.ok(categories.has('weapon') || categories.has('energy'));
  }
});

test('all direct material rolls keep their category share and normalize over the four ordinary materials',()=>{
  for(const type of cores){
    assert.equal(CATALOG[type].category,'material');
    assert.equal(isLootType(type),false);
    for(const profile of Object.keys(LOOT_PROFILES))assert.equal(matchesLootProfile(type,profile),false);
  }
  const ordinary=['refit_conductor','refit_optics','refit_actuator','refit_weave'];
  for(const type of ordinary)assert.ok(isLootType(type));
  for(const [source,equipment,materials] of [['battle',75,18],['salvage',55,35],['courier',65,5]]){
    for(const [difficulty,whiteShare] of [[1,65/95],[10,.5]]){
      const draw=(category,grade,selection)=>{
        const rolls=[category,grade,.99,selection];
        return rollLoot(()=>rolls.shift(),{source,difficulty});
      };
      for(let i=0;i<100;i++){
        const item=CATALOG[draw((i+.5)/100,.99,.99)];
        if(i<equipment)assert.ok(!item.cargoOnly);
        else assert.equal(item.category,i<equipment+materials?'material':'commodity');
      }
      const materialRoll=(equipment+.5)/100;
      const white=Array.from({length:3},(_,i)=>draw(materialRoll,whiteShare-1e-7,(i+.5)/3));
      const green=draw(materialRoll,whiteShare+1e-7,.5);
      assert.equal(green,'refit_optics');
      assert.deepEqual(new Set([...white,green]),new Set(ordinary));
    }
  }
});

test('location profiles produce a measurable preference while retaining off-profile discoveries', () => {
  for (const profile of Object.keys(LOOT_PROFILES)) {
    const random = rng(`profile:${profile}`); let preferred = 0, other = 0;
    for (let i = 0; i < 4000; i++) {
      if (matchesLootProfile(rollLoot(random, { source: 'battle', difficulty: 5, profile }), profile)) preferred++;
      else other++;
    }
    assert.ok(preferred > 2500, `${profile}: ${preferred}`);
    assert.ok(other > 200, `${profile} still has generic loot`);
  }
});

test('difficulty increases equipment quality across all sources without adding event-only red items', () => {
  for (const source of ['battle', 'salvage', 'courier']) {
    let previous = -1;
    for (let difficulty = 1; difficulty <= 10; difficulty++) {
      const rates = lootRarityRates({ source, difficulty, danger: 1 });
      assert.ok(Math.abs(Object.values(rates).reduce((a, b) => a + b, 0) - 1) < 1e-9);
      const expected = Object.entries(rates).reduce((sum, [rarity, chance]) => sum + RARITIES[rarity].order * chance, 0);
      assert.ok(expected > previous); previous = expected; assert.equal(rates.red, undefined);
    }
  }
});

test('green and blue cover the middle equipment grades without changing white, purple or orange odds', () => {
  for (const [source, danger, low, high] of [
    ['battle', 1, [55, 36, 8, 1, 0], [8, 31, 40, 17, 4]],
    ['battle', 3, [26, 44.5, 21.5, 7, 1], [8, 31, 40, 17, 4]],
    ['salvage', 1, [70, 27, 3, 0, 0], [18, 43, 29, 9, 1]],
    ['courier', 1, [0, 74.5, 22.5, 2.5, .5], [0, 25.5, 45.5, 25, 4]],
  ]) {
    for (const [difficulty, expected] of [[1, low], [10, high]]) {
      const rates = lootRarityRates({source, danger, difficulty});
      assert.deepEqual(Object.keys(rates), ['white', 'green', 'blue', 'purple', 'orange']);
      assert.deepEqual(Object.values(rates).map(p => Math.round(p * 1000) / 10), expected);
    }
  }
});

test('seeded affix distributions improve with difficulty on every source without changing the model', () => {
  for (const source of ['salvage','battle','courier']) {
    const series = difficulty => {
      const random = rng(source);
      return Array.from({length:700},()=> {
        const affixes = rollLootAffixes('shield',random,{source,difficulty});
        const item = resolveItem({type:'shield',affixes});
        assert.notEqual(item.rarity,'red');
        if (source === 'courier') assert.notEqual(item.rarity,'white');
        return item.affixScore;
      });
    };
    const low = series(1), high = series(10);
    assert.deepEqual(series(10),high);
    assert.ok(high.reduce((a,b)=>a+b) > low.reduce((a,b)=>a+b));
    assert.ok(Math.max(...high)>2);
  }
  for(const type of cores)assert.deepEqual(rollLootAffixes(type,rng(1)),{});
});

test('battle recovery accepts ordinary model IDs only and rolls fresh affixes per drop', () => {
  const state=createGame(6);
  assert.ok(moveTo(state,'n2').ok);
  const enemy={type:'beam',affixes:{power:1,rate:1,efficiency:.5}};
  const settle = recoveredDrops => completeBattle(structuredClone(state),{victory:true,hull:85,kills:10,recoveredDrops});
  const awarded=settle([enemy,'beam','refit_core','beam','beam_green','beam_red','siegebeam','refit_weave','refit_singularity']);
  const expected=settle(['beam','beam','refit_weave']);
  assert.ok(awarded.ok);
  assert.deepEqual(awarded.loot,expected.loot);
  assert.deepEqual(awarded.recoveredLoot.map(i=>i.type), ['beam','beam','refit_weave']);
  assert.deepEqual(settle(cores).recoveredLoot,[]);
  const [a,b] = awarded.recoveredLoot;
  assert.notDeepEqual(a.affixes,enemy.affixes);
  assert.notDeepEqual(a.affixes,b.affixes);
  assert.deepEqual(settle([]).loot[0],awarded.loot[0]);
});
