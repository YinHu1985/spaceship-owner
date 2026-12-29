import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG, currentModel } from '../src/catalog.js';
import { createGame } from '../src/voyage.js';
import { getShop } from '../src/commerce.js';
import { resolveItem } from '../src/equipment.js';
import { validateState } from '../src/save-state.js';
import { getCargoItems, getCargoSize, validCargoLayout } from '../src/cargo.js';

const previous = (id,type,extra={}) => ({
  id,type,x:null,y:null,cargoX:null,cargoY:null,rotation:0,
  upgradeLevel:0,statBonuses:{},enhancements:{},mode:'on',...extra,
});

function originalSave() {
  const state = createGame(42);
  delete state.equipmentVersion;
  state.items = [
    previous('gun','beam_orange',{x:4,y:2,mode:'manual',enhancements:{power:2},statBonuses:{beam:4}}),
    previous('wave','beam_ripple_purple',{x:5,y:1}),
    previous('bot','repairbot',{cargoX:7,cargoY:0}),
    previous('nav','ai_basic',{cargoX:0,cargoY:0}),
  ];
  state.weaponBindings.q='gun';
  state.pendingLoot=[
    previous('merit','beam_red',{mode:'auto'}),
    previous('armor','armor_red',{enhancements:{capacity:1}}),
    previous('lens','prism'),
  ];
  state.fleet.nextId=3;
  state.fleet.ships.push({
    ship:{...state.ship,id:'ship-2'},hull:74,weaponBindings:{q:'wing'},
    items:[previous('wing','drone_purple',{x:2,y:1,statBonuses:{beam:3},mode:'manual'})],
  });
  const shop=getShop(state);
  shop.splice(0,shop.length,previous('stock-old','missile_side_blue',{price:1000,cargoX:2,cargoY:4}));
  state.shopCatalogVersion = 7;
  return state;
}

test('tiered inventory, pending rewards, parked vessels and depleted stock migrate once and retain their rolls', () => {
  const old = originalSave(), copy = structuredClone(old);
  assert.ok(validateState(old));
  assert.ok(validateState(copy));
  assert.deepEqual(copy,old);
  assert.equal(old.weaponBindings.q,'gun');
  assert.equal(old.fleet.ships[0].weaponBindings.q,'wing');
  const shop = getShop(old);
  assert.equal(shop.length,1);
  const all = [...old.items,...old.pendingLoot,...old.fleet.ships[0].items,...shop];
  const get = id => all.find(i=>i.id===id);
  assert.equal(all.length,9);
  for (const [id,rarity] of Object.entries({
    gun:'orange',wave:'purple',bot:'blue',nav:'green',merit:'red',armor:'orange',
    lens:'purple',wing:'purple','stock-old':'blue',
  })) {
    assert.equal(resolveItem(get(id)).rarity, rarity, id);
    assert.ok(!CATALOG[get(id).type].legacy);
  }
  assert.equal(resolveItem(get('armor')).affixScore,2.5);
  assert.deepEqual(get('gun').enhancements,{power:2});
  assert.equal(get('gun').mode,'manual');
  assert.equal(get('wave').type,currentModel('beam_ripple_purple'));
  assert.equal(get('wave').mode,'auto');
  assert.deepEqual(get('wing').statBonuses,{kinetic:3});
  assert.equal(get('wing').mode,'manual');
  const reloaded = JSON.parse(JSON.stringify(old));
  assert.ok(validateState(reloaded));
  assert.deepEqual(reloaded,old);
});

test('a full legacy hold keeps displaced items in pending loot when their physical footprints grow', () => {
  const state = originalSave();
  state.items = [previous('rail','railgun',{cargoX:0,cargoY:0,mode:'auto'})];
  for (let i=0; i<64; i++) if (i%8 !== 0 || i >= 32) {
    state.items.push(previous('tile-'+i,'prism',{cargoX:i%8,cargoY:Math.floor(i/8)}));
  }
  const ids = new Set([...state.items,...state.pendingLoot].map(i=>i.id));
  const count = state.pendingLoot.length;
  assert.ok(validateState(state));
  assert.ok(validCargoLayout(getCargoItems(state),getCargoSize(state)));
  assert.ok(state.pendingLoot.length > count);
  assert.deepEqual(new Set([...state.items,...state.pendingLoot].map(i=>i.id)),ids);
  assert.ok(state.pendingLoot.every(i=>i.x===null && i.cargoX===null));
  assert.ok(validateState(state));
});

test('current saves reject retired templates, bad affixes and overlapping modules without auto-repairing them', () => {
  for (const mutate of [
    i=>i.type='beam_purple', i=>i.affixes={power:1.01}, i=>i.affixes={guard:.5},
    i=>i.affixes={power:1,rate:1,velocity:1}, i=>i.affixes={power:NaN},
    i=>Object.assign(i,{x:3,y:0}),
  ]) {
    const state = createGame(35);
    mutate(state.items.find(i=>i.type==='beam'));
    assert.equal(validateState(state),false);
  }
});

test('previously rolled equipment keeps its stats and affixes when the color thresholds move',()=>{
  const state=createGame(35);
  const gun=state.items.find(item=>item.type==='beam');
  gun.affixes={power:.12};
  const offer=getShop(state).find(item=>item.type==='beam');
  offer.affixes={power:.25,rate:.25,efficiency:.15};
  state.pendingLoot.push(previous('former-yellow','beam',{
    mode:'auto',affixes:{power:.7,rate:.3,efficiency:.2,range:.05},
  }));
  const loaded=JSON.parse(JSON.stringify(state));
  assert.ok(validateState(loaded));
  for(const [before,after,rarity] of [
    [gun,loaded.items.find(item=>item.id===gun.id),'green'],
    [offer,getShop(loaded).find(item=>item.id===offer.id),'green'],
    [state.pendingLoot[0],loaded.pendingLoot[0],'blue'],
  ]){
    assert.deepEqual(after.affixes,before.affixes);
    assert.equal(resolveItem(after).rarity,rarity);
    assert.equal(resolveItem(after).price,resolveItem(before).price);
    assert.deepEqual(resolveItem(after).stats,resolveItem(before).stats);
  }
});
