import test from 'node:test';
import assert from 'node:assert/strict';
import { investigate } from '../src/investigation.js';
import { CATALOG, RARITIES, createGame, computeStats, getShop, quoteTrade, transact, moveTo, completeBattle, validateState, autoArrangeCargo } from '../src/game.js';
import { getCommercialNpcs, ADVENTURER_STOCK } from '../src/npcs.js';
import { resolveItem, rollAffixes } from '../src/equipment.js';
import { affixCountRange, affixScore, scoreRange, validAffixes } from '../src/affixes.js';
import { equipmentPool } from '../src/loot-rules.js';
import { rng } from '../src/random.js';
import { createOwnedItem } from '../src/item-instances.js';
import { validAttachments } from '../src/combat-volley.js';

test('every ordinary model can roll five qualities without changing its identity, cells or mechanism', () => {
  assert.deepEqual(Object.keys(RARITIES), ['white','green','blue','purple','orange','red']);
  const current = Object.keys(CATALOG).filter(type => !CATALOG[type].legacy && !CATALOG[type].cargoOnly);
  assert.equal(new Set(current.map(type => CATALOG[type].name)).size, current.length);
  assert.deepEqual(current.filter(type => !equipmentPool.includes(type)), ['beam_red']);
  assert.equal(resolveItem('beam_red').rarity, 'red');
  assert.deepEqual(rollAffixes('beam_red', rng(1), {rarity:'orange'}), {});
  for (const type of equipmentPool) {
    const def = CATALOG[type];
    assert.equal(def.rarity, 'white', type);
    assert.ok(def.description && new Set(def.affixPool).size >= 5, type);
    assert.doesNotMatch(def.name, /等级\s*\d/);
    for (const rarity of Object.keys(RARITIES).slice(0, -1)) {
      const affixes = rollAffixes(type, rng(type + rarity), {rarity});
      const item = resolveItem({type, affixes});
      assert.equal(item.rarity, rarity, type);
      assert.equal(item.color, RARITIES[rarity].color);
      assert.equal(item.name, def.name);
      assert.deepEqual(item.shape, def.shape);
      assert.equal(item.weaponModifier?.kind, def.weaponModifier?.kind);
      assert.deepEqual(item.weapon?.compatible, def.weapon?.compatible);
      assert.ok(Object.keys(affixes).every(key => def.affixPool.includes(key)));
      assert.ok(Object.values(affixes).every(part => Number.isInteger(part*20)&&part>=.05&&part<=1),type);
      assert.ok(item.affixScore <= 2.5);
    }
  }
});

test('all models respect both ends of the score and affix count ranges, including specialist stock',()=>{
  assert.equal(scoreRange('yellow'),null);
  assert.equal(affixCountRange('red'),null);
  const ranges=[
    ['white',0,0,0,0],['green',25,75,1,2],['blue',80,150,2,3],
    ['purple',155,200,2,4],['orange',205,250,3,4],
  ];
  for (const [rarity,lo,hi,min,max] of ranges) {
    assert.deepEqual(scoreRange(rarity),[lo,hi]);
    assert.deepEqual(affixCountRange(rarity),[min,max]);
    for (const type of equipmentPool) {
      const def=CATALOG[type], preferred=def.affixPool.slice(0,2);
      for(const [value,score,count] of [[0,lo,min],[.999999,hi,max]]) {
        const rolls=rollAffixes(type,()=>value,{rarity,preferred});
        assert.ok(validAffixes(def,rolls),type);
        assert.equal(affixScore(rolls),score/100,type);
        assert.equal(Object.keys(rolls).length,Math.min(count,def.affixPool.length),type);
      }
    }
  }
});

test('refitted saves separate current strength from quality and reject invalid overlimits',()=>{
  const state=createGame(7);
  const refit={baseRarity:'purple',baseScore:1.6,rollCount:3,promoted:false,overlimit:null};
  const target=createOwnedItem(state,'beam',null,null,0,{affixes:{power:.05,rate:.05,efficiency:.05},refit});
  state.items.push(target);
  assert.ok(autoArrangeCargo(state).ok);
  const load=()=>JSON.parse(JSON.stringify(state));
  const loaded=load();
  assert.equal(validateState(loaded),true);
  const beam=resolveItem(loaded.items.find(i=>i.id===target.id));
  assert.equal(beam.rarity,'purple');
  assert.equal(beam.affixCap,2);
  assert.equal(beam.affixScore,.15);
  assert.equal(beam.price,resolveItem({type:'beam',affixes:{power:.8,rate:.6,efficiency:.2}}).price);
  for(const [changes,affixes] of [
    [{baseScore:2.6}], [{baseRarity:'red'}], [{baseRarity:'green'}],
    [{rollCount:0}], [{rollCount:-1}], [{promoted:1}], [{overlimit:'power'}],
    [{overlimit:'range'}], [{},{power:1.2,rate:.05,efficiency:.05}],
    [{overlimit:'power'},{power:1.2,rate:1.2,efficiency:.05}],
    [{overlimit:'power'},{power:1.2,rate:1,efficiency:.05}],
    [{promoted:true},{power:.8,rate:.8}],
  ]){
    const invalid=load(),item=invalid.items.find(i=>i.id===target.id);
    Object.assign(item.refit,changes);
    if(affixes)item.affixes=affixes;
    assert.equal(validateState(invalid),false,JSON.stringify([changes,affixes]));
  }
});

test('every model accepts a single overlimit on each of its affixes and retains a usable profile',()=>{
  for(const type of equipmentPool)for(const key of CATALOG[type].affixPool){
    const refit={baseRarity:'blue',baseScore:1.25,rollCount:0,promoted:false,overlimit:key};
    const other=CATALOG[type].affixPool.find(candidate=>candidate!==key);
    const def=resolveItem({type,affixes:{[key]:1.2,[other]:.25},refit});
    assert.equal(def?.affixScore,1.45,type+' '+key);
    assert.ok(!def.weapon||validAttachments(def.weapon),type+' '+key);
    for(const fields of [def.stats,def.weapon,def.weaponModifier]){
      assert.ok(Object.values(fields??{}).every(v=>typeof v!=='number'||Number.isFinite(v)),type+' '+key);
    }
  }
});

test('adjacency uses rolled output, supply and capacity without multiplying quality twice', () => {
  const state = createGame(91);
  state.items = state.items.filter(i => i.type !== 'ai_basic');
  for (const item of state.items) {
    item.affixes = {beam:{power:.8}, battery:{supply:.5}, reactor:{loop:.5}, shield:{capacity:1,crossGuard:.5}}[item.type] || {};
  }
  const stats = computeStats(state);
  const near = (a,b) => assert.ok(Math.abs(a-b)<.0001, a + ' != ' + b);
  near(stats.beam, CATALOG.beam.stats.beam * (1 + .8*.35) * (1 + .20 + .5*.08));
  near(stats.regen, CATALOG.reactor.stats.regen * (1 + .25 + .5*.18));
  near(stats.shield, CATALOG.shield.stats.shield * 1.4 * 1.2);
  near(stats.shieldKineticReduction, 1);
  assert.ok(stats.synergies.some(s => s.name === '闭环供电'));
  assert.ok(validateState(state));
});

test('station shops stock twenty staples and four rotating models with independently rolled grades up to blue', () => {
  const beams = new Set(), variants = new Set();
  for (let seed = 0; seed < 40; seed++) {
    const state = createGame(seed), npc = getCommercialNpcs(state).find(n => n.stockRule === 'standard');
    const offers = getShop(state,npc.id),stock = offers.filter(i => !CATALOG[i.type].cargoOnly);
    assert.equal(stock.length,24);
    assert.equal(new Set(stock.map(i => i.type)).size, 24);
    assert.ok(stock.every(i => equipmentPool.includes(i.type) && RARITIES[resolveItem(i).rarity].order <= 2));
    for (const type of ['beam','cannon','thruster','shield','battery','reactor','armor','ai_basic','ai_tactical','emp','missile','drone','scanner','prism','swing_mount','servo_mount','linked_fire','missile_side','beam_charge','drone_autonomy']) {
      assert.ok(stock.some(i => i.type === type), type);
    }
    beams.add(JSON.stringify(stock.find(i => i.type === 'beam').affixes));
    for (const item of stock.slice(-4)) variants.add(item.type);
    assert.strictEqual(getShop(state,'standard'),offers);
  }
  assert.ok(beams.size > 8);
  assert.ok(variants.size > 35);
});

test('adventurers offer two specialty models, broad variety, rare orange items and no red equipment', () => {
  const counts = {}, seen = new Set(), models = new Set();
  for (let seed = 0; seed < 100; seed++) {
    const state = createGame(seed);
    for (const npc of getCommercialNpcs(state).filter(n => n.kind === 'traveler')) {
      const stock = getShop(state,npc.id).filter(i => !CATALOG[i.type].cargoOnly);
      assert.equal(stock.length, 8);
      assert.equal(new Set(stock.map(i => i.type)).size, 8);
      const spec = ADVENTURER_STOCK[npc.profileId];
      assert.equal(npc.stockLabel, spec.label);
      seen.add(npc.profileId);
      const matches = stock.filter(({type}) => {
        const def = CATALOG[type];
        return spec.compact && def.shape.length <= 2 || spec.fittings && def.weaponModifier ||
          spec.families?.includes(def.family) || spec.types?.includes(type);
      });
      assert.ok(matches.length >= 2, npc.profileId);
      for (const item of stock) {
        const rarity = resolveItem(item).rarity;
        counts[rarity] = (counts[rarity] || 0) + 1;
        models.add(item.type);
      }
    }
  }
  assert.deepEqual(seen, new Set(Object.keys(ADVENTURER_STOCK)));
  assert.deepEqual(models, new Set(equipmentPool));
  assert.equal(counts.red, undefined);
  assert.ok(counts.orange > 10 && counts.orange < 120);
  assert.ok(counts.purple > counts.orange && counts.blue > counts.purple);
});

test('NPC stock is deterministic, separate, and cannot refresh through aliases or unavailable NPC IDs',()=>{
  const s=createGame(6),copy=createGame(6),roster=getCommercialNpcs(s),supplier=roster[0],traveler=roster.find(n=>n.kind==='traveler');
  assert.deepEqual(getShop(s,supplier.id),getShop(copy,supplier.id));
  const stock=getShop(s,supplier.id),buy=stock[0];s.credits=10000;
  assert.equal(transact(s,{npcId:supplier.id,buyIds:[buy.id]}).ok,true);
  assert.equal(getShop(s,'standard').some(i=>i.id===buy.id),false);
  getShop(s,traveler.id);assert.equal(getShop(s,supplier.id).some(i=>i.id===buy.id),false);
  const visitorStock=getShop(s,traveler.id);assert.notDeepEqual(visitorStock,getShop(s,roster[3].id));
  assert.strictEqual(getShop(s,'traveler'),visitorStock);
  const before=JSON.stringify(s.items),credits=s.credits;
  assert.equal(transact(s,{npcId:traveler.id,buyIds:[stock[0].id]}).ok,false);assert.equal(JSON.stringify(s.items),before);assert.equal(s.credits,credits);
  s.day++;assert.strictEqual(getShop(s,supplier.id),stock,'calendar changes do not replace a persistent NPC');assert.equal(transact(s,{npcId:supplier.id,sellIds:[s.items[0].id]}).ok,false);
  assert.equal(quoteTrade(s,{npcId:supplier.id}).ok,true);
  moveTo(s,'n2');assert.deepEqual(getShop(s,'standard'),[]);assert.deepEqual(getShop(s,traveler.id),[]);
});
test('survey and patrol equipment rewards draw affixes by difficulty and exclude the unique reward', () => {
  const battle = new Set(), salvage = new Set();
  for (let seed = 0; seed < 80; seed++) {
    const state = createGame(seed), survey = structuredClone(state);
    moveTo(survey, 'n1');
    investigate(survey);
    for (const item of survey.pendingLoot) if (!CATALOG[item.type].cargoOnly) {
      salvage.add(resolveItem(item).rarity);
      assert.ok(RARITIES[resolveItem(item).rarity].order <= 2);
    }
    moveTo(state,'n2');
    for (const danger of [1,3]) {
      const run = structuredClone(state);
      run.encounter.danger = danger;
      const result = completeBattle(run,{victory:true,hull:80,kills:20,bosses:1});
      assert.ok(result.ok);
      for (const item of result.loot) if (!CATALOG[item.type].cargoOnly) {
        assert.ok(equipmentPool.includes(item.type));
        battle.add(resolveItem(item).rarity);
      }
    }
  }
  assert.ok(salvage.has('green'));
  assert.ok(battle.has('blue') && battle.has('purple'));
  assert.ok(!battle.has('red'));
});
