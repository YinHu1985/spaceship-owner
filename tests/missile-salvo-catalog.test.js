import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG, RARITIES } from '../src/catalog.js';
import { getBaseWeaponProfile } from '../src/weapon-profiles.js';
import { resolveItem, normalizeItemInstance, isItemModeAllowed, rollAffixes } from '../src/equipment.js';
import { createOwnedItem } from '../src/item-instances.js';
import { getRefitInfo, rerollAffix } from '../src/refit.js';
import { getShop, transact } from '../src/commerce.js';
import { getCommercialNpcs, getNpcRecord, npcStockKey } from '../src/npcs.js';
import { createGame, moveTo, completeBattle, autoArrangeCargo, collectLoot, validateState } from '../src/domain.js';
import { moduleArt } from '../src/art.js';
import { renderCargoGrid } from '../src/cargo-ui.js';

const modifierFamilies=['missile_side','beam_charge','swing_mount','servo_mount','linked_fire','drone_autonomy'];
const qualities=Object.keys(RARITIES).filter(key=>key!=='red');

test('missile and wing drone profiles keep damage types and trajectories at every rolled quality', () => {
  for (const rarity of qualities) for (const [type,attack,count] of [
    ['missile','missile',1],['swarm','missile',5],['drone','beam',1],['drone_pair','beam',2],
    ['drone_fighter','kinetic',3],['drone_missile','missile',2]]){
    const affixes=rollAffixes(type,()=>.43,{rarity});
    const def=resolveItem({type,affixes});
    assert.equal(def.rarity,rarity);
    assert.equal(def.weapon.attackType,attack);
    assert.equal(def.weapon.projectileCount||1,count);
    assert.ok(def.stats[attack]>=CATALOG[type].stats[attack]);
    assert.ok(def.weapon.energyCost<=CATALOG[type].weapon.energyCost);
    assert.ok(def.weapon.interval<=CATALOG[type].weapon.interval);
  }
});

test('distinct mounts can reroll their own affixes and remain independently switchable', () => {
  const active=Object.entries(CATALOG).filter(([,def])=>!def.legacy&&def.weaponModifier);
  assert.deepEqual(active.map(([k])=>k).sort(),[...modifierFamilies].sort());
  for(const [type,definition] of active){
    const state=createGame(42);
    assert.equal(definition.category,'utility');
    assert.deepEqual(definition.stats,{});
    assert.equal(definition.weaponModifier.kind,type);
    assert.equal(getBaseWeaponProfile(definition),null);
    assert.match(definition.synergy,/共边/);
    const affixes=rollAffixes(type,()=>.71,{rarity:'purple'});
    const item=createOwnedItem(state,type,null,null,0,{affixes}),sibling=createOwnedItem(state,type);
    assert.equal(resolveItem(item).rarity,'purple');
    assert.equal(resolveItem(sibling).rarity,'white');
    state.items=[item,sibling];assert.equal(autoArrangeCargo(state).ok,true);
    assert.equal(item.mode,'on');item.mode='off';assert.equal(sibling.mode,'on');
    assert.equal(isItemModeAllowed(type,'off'),true);assert.equal(isItemModeAllowed(type,'manual'),false);
    const info=getRefitInfo(state,item.id);
    assert.equal(info.eligible,true);
    assert.equal(getRefitInfo(state,sibling.id).eligible,false);
    const before=JSON.stringify(state);
    assert.equal(rerollAffix(state,item.id,'power').ok,false);
    assert.equal(JSON.stringify(state),before);
    assert.ok(rerollAffix(state,item.id,info.rerolls.find(row=>row.ok).key).ok);
    assert.equal(item.mode,'off');
    assert.equal(sibling.mode,'on');
    assert.equal(sibling.refit,undefined);
    assert.equal(normalizeItemInstance({...item,enhancements:{power:1}}),false);
    assert.equal(validateState(JSON.parse(JSON.stringify(state))),true);
  }
});

test('ripple, spread, cluster and salvo are intrinsic weapon characteristics',()=>{
  assert.equal(CATALOG.wave_fan.weapon.rippleMaxWidth,450);
  assert.equal(CATALOG.wave_fan.weapon.rippleGrowthDistance,360);
  assert.equal(CATALOG.wave_fan.weapon.rippleMaxTargets,undefined);
  assert.equal(CATALOG.shotgun.weapon.projectileCount,5);
  assert.equal(CATALOG.flak.weapon.projectileCount,7);
  assert.equal(CATALOG.cluster.weapon.clusterCount,6);
  assert.equal(CATALOG.swarm.weapon.projectileCount,5);
  assert.equal(CATALOG.missile_side.weaponModifier.sideDistance,90);
  assert.equal(CATALOG.drone_autonomy.weaponModifier.droneSeekRadius,500);
  for(const def of Object.values(CATALOG).filter(d=>d.weaponModifier&&!d.legacy)){
    assert.ok(def.affixPool.length>=5);
    assert.ok(!('projectileCount' in def.weaponModifier));
  }
});

test('every normal shop offers distinct mounts and a rolled missile launcher', () => {
  for (const level of [1,5,9]) {
    const state = createGame(17), npc = getCommercialNpcs(state).find(person => person.kind === 'standard');
    getNpcRecord(state, npc.id).level = level; delete state.shops[npcStockKey(npc)];
    const stock = getShop(state, npc.id), controller = stock.find(item => item.type === 'missile_side');
    assert.ok(controller); assert.ok(stock.some(item => item.type === 'missile'));
    for (const family of modifierFamilies) assert.ok(stock.some(item => item.type === family));
    assert.ok(stock.filter(item => !CATALOG[item.type].cargoOnly).every(item => RARITIES[resolveItem(item).rarity].order <= 2));
    const result = transact(state, { npcId: npc.id, buyIds: [controller.id] });
    assert.equal(result.ok, true); assert.equal(result.buyTotal,controller.price);assert.deepEqual(result.bought[0].affixes,controller.affixes); assert.equal(result.bought[0].mode, 'on');
    assert.equal(validateState(state), true);
  }
});

test('normal and adventurer random inventories expose blue and purple versions of every attachment family', () => {
  const blue = new Set(), purple = new Set();
  for (let seed = 0; seed < 400 && (blue.size < modifierFamilies.length || purple.size < modifierFamilies.length); seed++) {
    const state = createGame(seed), npcs = getCommercialNpcs(state), shopkeeper = npcs.find(npc => npc.kind === 'standard');
    getNpcRecord(state, shopkeeper.id).level = 9; delete state.shops[npcStockKey(shopkeeper)];
    for (const item of getShop(state, shopkeeper.id)) {
      const def = resolveItem(item); if (def.weaponModifier && def.rarity === 'blue') blue.add(def.family);
    }
    for (const npc of npcs.filter(npc => npc.kind === 'traveler')) for (const item of getShop(state, npc.id)) {
      const def = resolveItem(item); if (def.weaponModifier && def.rarity === 'purple') purple.add(def.family);
    }
  }
  assert.deepEqual([...blue].sort(), [...modifierFamilies].sort());
  assert.deepEqual([...purple].sort(), [...modifierFamilies].sort());
});

test('existing deterministic battle rewards include every attachment model and preserve physical loot', () => {
  // All attachments fit alongside the initial cargo.
  const state = createGame(42,{pressure:{preset:'off'}});
  const initial=state.items.filter(i=>i.x===null).map(i=>i.id);
  const found = new Set();
  for (let seed = 0; seed < 4000 && found.size < modifierFamilies.length; seed++) {
    // Let the previous patrol recover before sampling another loot seed.
    if (seed) for (const id of ['n0','n1','n0']) assert.ok(moveTo(state,id).ok);
    assert.ok(moveTo(state,'n2').ok);
    Object.assign(state.encounter, { danger:3, seed });
    const result = completeBattle(state, { victory: true, hull: 80, kills: 20, bosses: 1 });
    assert.ok(result.ok,result.message);
    const controller = result.loot.find(item => CATALOG[item.type].weaponModifier && !found.has(item.type));
    if (controller) {
      assert.equal(state.pendingLoot.includes(controller), true);
      assert.equal(collectLoot(state, controller.id).ok, true);
      assert.equal(state.items.includes(controller), true); found.add(controller.type);
    }
    state.pendingLoot = [];
  }
  assert.deepEqual([...found].sort(), [...modifierFamilies].sort());
  assert.ok(initial.every(id=>state.items.some(i=>i.id===id&&i.x===null)));
  assert.equal(validateState(JSON.parse(JSON.stringify(state))), true);
});

test('all attachment silhouettes are distinct and render in cargo at every rarity', () => {
  const silhouettes = new Set();
  for (const family of modifierFamilies) for (const rarity of qualities) {
    const type=family,state=createGame(0),item=createOwnedItem(state,type,null,null,0,{affixes:rollAffixes(type,()=>.41,{rarity})});
    const columns=type==='linked_fire'?2:1;
    item.cargoX=8-columns; item.cargoY = 6;
    const art = moduleArt(type), html = renderCargoGrid({ id: 'controller-cargo', items: [item] });
    assert.match(html,/data-cols="8" data-rows="8"/);
    assert.ok(html.includes(`grid-column:${9-columns}/span ${columns};grid-row:7/span 2;`));
    assert.ok(art.includes(`viewBox="0 0 ${60*columns} 120"`));
    assert.ok(art.includes(CATALOG[type].color));
    assert.ok(html.includes(`viewBox="0 0 ${60*columns} 120"`));
    assert.ok(html.includes(CATALOG[type].name));
    if (rarity === 'green') silhouettes.add(art.replace(/mod-\d+/g, 'mod-ID'));
  }
  assert.equal(silhouettes.size, modifierFamilies.length);
});
