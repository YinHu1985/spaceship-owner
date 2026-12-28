import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/game.js';
import { familyVariant } from '../src/catalog.js';
import { createOwnedItem } from '../src/item-instances.js';

const snapshot=state=>JSON.stringify(state);
const installed=(id,type,x=1,y=1)=>({id,type,x,y,cargoX:null,cargoY:null,rotation:0,upgradeLevel:0,statBonuses:{},mode:G.defaultItemMode(type)});

function legacyShip(seed) {
  const state=G.createGame(seed);
  delete state.ship.hullType;
  const gift=createOwnedItem(state,'siegebeam',6,1);
  state.items.push(gift);
  state.siegebeamGrant=true;
  state.weaponBindings.q=gift.id;
  return {state,gift};
}

test('EMP grades share the same screen-clear damage and independently shorten long recharge',()=>{
  const intervals=[];
  for(const [index,rarity] of Object.keys(G.RARITIES).entries()){
    const type=familyVariant('emp',rarity),definition=G.CATALOG[type],s=G.createGame(91);
    s.items=[installed('pulse',type)];
    const weapon=G.computeStats(s).weapons[0];
    assert.equal(definition.rarity,rarity);assert.equal(definition.price,300*[1,2,4,20,100,1000][index]);
    assert.equal(weapon.behavior,'emp');assert.equal(weapon.attackType,'beam');assert.equal(weapon.damage,180);assert.equal(weapon.energyCost,0);assert.equal(weapon.mode,'manual');
    intervals.push(weapon.interval);
  }
  assert.deepEqual(intervals,[60,52,44,36,28,20]);
});

test('legacy lance instances have independent profiles and immutable template protections before migration',()=>{
  const {state:s,gift}=legacyShip(92),definition=G.resolveItem(gift),weapon=G.computeStats(s).weapons.find(w=>w.id===gift.id);
  assert.equal(s.items.filter(i=>i.type==='siegebeam').length,1);assert.equal(s.pendingLoot.length,0);
  assert.equal(definition.rarity,'red');assert.equal(definition.untradeable,true);assert.equal(definition.protected,true);
  assert.equal(G.canPlace(s,gift,gift.x,gift.y,gift.rotation),true);assert.equal(s.weaponBindings.q,gift.id);assert.equal(gift.mode,'manual');
  assert.equal(weapon.behavior,'sustained');assert.equal(weapon.duration,3);assert.equal(weapon.tickInterval,.15);assert.equal(weapon.interval,45);assert.equal(weapon.energyCost,0);
  const second=legacyShip(93).gift;assert.notEqual(second.id,gift.id);
  gift.statBonuses.beam=5;assert.equal(G.resolveItem(gift).stats.beam,35);assert.equal(G.resolveItem(second).stats.beam,30);assert.equal(G.CATALOG.siegebeam.stats.beam,30);
  definition.weapon.duration=99;assert.equal(G.CATALOG.siegebeam.weapon.duration,3);
});

test('customized tactical weapon descriptions use each resolved instance damage and profile',()=>{
  const emp=G.resolveItem({...installed('custom-emp','emp_blue'),upgradeLevel:1,statBonuses:{beam:7}});
  assert.equal(emp.stats.beam,205);assert.match(emp.description,/205 点光束伤害/);assert.match(emp.description,/44 秒/);
  const lance=G.resolveItem({...installed('custom-lance','siegebeam'),upgradeLevel:2,statBonuses:{beam:5}});
  assert.equal(lance.stats.beam,41);assert.match(lance.description,/0\.15 秒独立结算 41 点光束伤害/);assert.match(lance.description,/持续照射 3 秒/);assert.match(lance.description,/45 秒/);
  assert.equal(G.CATALOG.emp_blue.stats.beam,180);assert.equal(G.CATALOG.siegebeam.stats.beam,30);
});

test('the built-in spinal hull replaces installed and stored lances, preserving other bindings and all cargo',()=>{
  for(const stored of [false,true]){
    const {state:s,gift}=legacyShip(94),beam=s.items.find(i=>i.type==='beam');
    assert.ok(G.bindWeapon(s,'e',beam.id).ok);
    if(stored)assert.ok(G.toCargo(s,gift.id).ok);
    const original=s.items.filter(i=>i.id!==gift.id).map(i=>i.id),resources=[s.credits,s.scrap,s.hull,s.fuel];
    for(let i=0;i<46;i++){
      const extra=installed(`full-${i}`,'ai_basic',null,null);s.items.push(extra);original.push(extra.id);
    }
    delete s.cargo;
    assert.equal(G.validateState(s),true);
    assert.equal(s.ship.hullType,'spinal');assert.equal(s.siegebeamGrant,undefined);
    assert.deepEqual(s.weaponBindings,{q:null,e:beam.id,r:null,t:null});
    assert.deepEqual([...s.items,...s.pendingLoot].map(i=>i.id).sort(),original.sort());
    assert.deepEqual([s.credits,s.scrap,s.hull,s.fuel],resources);
    const stable=snapshot(s);assert.equal(G.validateState(s),true);assert.equal(snapshot(s),stable);
    const imported=JSON.parse(stable);assert.equal(G.validateState(imported),true);assert.equal(snapshot(imported),stable);
  }
});

test('an old in-progress encounter retains other rewards while removing a deferred lance',()=>{
  const s=G.createGame(941);G.moveTo(s,'n2');delete s.ship.hullType;delete s.weaponBindings;
  const gift=createOwnedItem(s,'siegebeam'),pending=createOwnedItem(s,'emp');
  s.pendingLoot.push(gift,pending);
  const encounter=snapshot(s.encounter);assert.equal(G.validateState(s),true);assert.equal(snapshot(s.encounter),encounter);
  assert.equal(s.ship.hullType,'spinal');assert.deepEqual(s.pendingLoot,[pending]);
  const before=snapshot(s);
  assert.equal(G.bindWeapon(s,'q',gift.id).ok,false);assert.equal(snapshot(s),before);assert.equal(G.collectLoot(s,gift.id).ok,false);
  const beam=s.items.find(i=>i.type==='beam');assert.equal(G.bindWeapon(s,'e',beam.id).ok,true);assert.equal(beam.mode,'manual');assert.equal(G.validateState(s),true);
  G.completeBattle(s,{victory:false,hull:0});assert.equal(G.collectLoot(s,gift.id).ok,false);assert.equal(G.collectLoot(s,pending.id).ok,true);
});

test('untradeable markers reject atomic sales and protected unique gifts cannot be discarded',()=>{
  const {state:s,gift}=legacyShip(95);G.getShop(s);assert.equal(G.toCargo(s,gift.id).ok,true);
  const before=snapshot(s),offer=G.getShop(s)[0];
  assert.equal(G.getTradePrice(s,gift,'sell'),0);assert.equal(G.transact(s,{buyIds:[offer.id],sellIds:[gift.id]}).ok,false);assert.equal(snapshot(s),before);
  assert.equal(G.discardItem(s,gift.id).ok,false);assert.equal(snapshot(s),before);
  gift.untradeable=false;gift.protected=false;assert.equal(G.resolveItem(gift).untradeable,true);assert.equal(G.resolveItem(gift).protected,true);
  const normal=s.items.find(i=>i.type==='armor');normal.untradeable=true;const marked=snapshot(s);
  assert.equal(G.quoteTrade(s,{sellIds:[normal.id]}).ok,false);assert.equal(snapshot(s),marked);
  assert.equal(G.discardItem(s,normal.id).ok,false);assert.equal(snapshot(s),marked);
  assert.ok(G.moveToLootBuffer(s,normal.id).ok);
  assert.ok(G.discardPendingLoot(s,[normal.id]).ok,'an untradeable item without protection can be discarded from the loot buffer');
  const old=G.createGame(96);old.pendingLoot.push(createOwnedItem(old,'emp',null,null,0,{protected:true}));
  assert.equal(G.validateState(old),true);
  const pending=snapshot(old.pendingLoot);assert.equal(G.discardPendingLoot(old).ok,false);assert.equal(snapshot(old.pendingLoot),pending);
});

test('shortcut rebinding uses physical IDs, toggles manual mode, persists, and rejects invalid targets',()=>{
  const s=G.createGame(97),beam=s.items.find(i=>i.type==='beam'),cannon=s.items.find(i=>i.type==='cannon'),cargo=s.items.find(i=>i.type==='missile');
  assert.equal(G.bindWeapon(s,'e',beam.id).ok,true);assert.equal(beam.mode,'manual');
  assert.equal(G.bindWeapon(s,'q',beam.id).ok,true);assert.equal(s.weaponBindings.e,null);assert.equal(s.weaponBindings.q,beam.id);
  const before=snapshot(s);for(const [key,id]of [['x',beam.id],['r',cargo.id],['t','missing'],['e',s.items.find(i=>i.type==='shield').id]]){assert.equal(G.bindWeapon(s,key,id).ok,false);assert.equal(snapshot(s),before);}
  assert.equal(G.toCargo(s,beam.id).ok,true);assert.equal(s.weaponBindings.q,beam.id,'unloading preserves identity but runtime has no installed weapon');assert.ok(!G.computeStats(s).weapons.some(w=>w.id===beam.id));
  const imported=JSON.parse(snapshot(s));assert.equal(G.validateState(imported),true);assert.deepEqual(imported.weaponBindings,s.weaponBindings);
  assert.equal(G.transact(s,{sellIds:[beam.id]}).ok,true);assert.equal(s.weaponBindings.q,null);
  assert.equal(G.bindWeapon(s,'r',cannon.id).ok,true);
  assert.equal(G.discardItem(s,cannon.id).ok,false);assert.equal(s.weaponBindings.r,cannon.id);
  assert.ok(G.toCargo(s,cannon.id).ok);assert.ok(G.moveToLootBuffer(s,cannon.id).ok);
  assert.equal(s.weaponBindings.r,cannon.id);
  assert.ok(G.discardPendingLoot(s,[cannon.id]).ok);assert.equal(s.weaponBindings.r,null);
  assert.equal(G.bindWeapon(s,'t',null).ok,true);
});

test('save validation rejects malformed shortcut maps and item flags, while clearing stale references',()=>{
  for(const bindings of [null,[],false,42,'q',{q:42},{e:false},{r:{}},{t:[]},{q:'invalid key'},{z:null}]){
    const s=G.createGame(971);s.weaponBindings=bindings;assert.equal(G.validateState(s),false,JSON.stringify(bindings));
  }
  for(const key of ['untradeable','protected'])for(const value of [null,0,1,'true',{},[]]){
    const s=G.createGame(972);s.items[0][key]=value;assert.equal(G.resolveItem(s.items[0]),null);assert.equal(G.validateState(s),false,`${key}: ${JSON.stringify(value)}`);
  }
  const s=G.createGame(973),beam=s.items.find(i=>i.type==='beam'),shield=s.items.find(i=>i.type==='shield');
  s.weaponBindings={q:beam.id,e:beam.id,r:shield.id,t:'stale-instance'};assert.equal(G.validateState(s),true);assert.deepEqual(s.weaponBindings,{q:beam.id,e:null,r:null,t:null});
});

test('AI fire control applies once in manual and automatic weapon modes and highest module wins',()=>{
  const s=G.createGame(98);s.items=[installed('gun','beam'),installed('basic','ai_basic',5,0),installed('tactical','ai_tactical',6,0),installed('advanced','ai_advanced',5,4)];
  for(const mode of ['auto','manual']){
    G.setItemMode(s,'gun',mode);const stats=G.computeStats(s);assert.equal(stats.aiLevel,3);assert.equal(stats.aiDamageBonus,.25);assert.equal(stats.beam,22.5);assert.equal(stats.weapons[0].damage,22.5);
  }
  G.setItemMode(s,'advanced','off');assert.equal(G.computeStats(s).aiDamageBonus,.16);
  G.setItemMode(s,'tactical','off');assert.equal(G.computeStats(s).aiDamageBonus,.08);
  G.setItemMode(s,'basic','off');const stats=G.computeStats(s);assert.equal(stats.aiLevel,1);assert.equal(stats.aiDamageBonus,0);assert.equal(stats.weapons[0].damage,18);
});

test('recovered special-enemy drops become independent pending items once, only on victory',()=>{
  const s=G.createGame(99);G.moveTo(s,'n2');
  const before=s.items.length,result=G.completeBattle(s,{victory:true,hull:80,kills:10,bosses:1,recoveredDrops:['emp','ore_titanium','emp','siegebeam','beam_red','unknown']});
  assert.equal(result.ok,true);assert.equal(result.recoveredLoot.length,3);assert.equal(result.loot.length,4);assert.equal(s.pendingLoot.length,4);assert.equal(s.items.length,before);
  assert.notEqual(result.recoveredLoot[0].id,result.recoveredLoot[2].id);assert.notStrictEqual(result.recoveredLoot[0].statBonuses,result.recoveredLoot[2].statBonuses);
  assert.equal(G.validateState(s),true);assert.equal(G.completeBattle(s,{victory:true,recoveredDrops:['emp']}).ok,false);assert.equal(s.pendingLoot.length,4);
  for(const outcome of [{victory:false},{escaped:true}]){
    const other=G.createGame(100);G.moveTo(other,'n2');G.completeBattle(other,{...outcome,hull:80,recoveredDrops:['emp']});assert.equal(other.pendingLoot.length,0);
  }
});
