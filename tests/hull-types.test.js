import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/domain.js';
import { renderShipSetup } from '../src/main-menu.js';

const hulls=['spinal','assault','interceptor','guardian','carrier','arsenal','phase','energy'];

test('each starting hull has distinct weapons, equal starting funds and a 64-cell fleet hold',()=>{
  assert.deepEqual(Object.keys(G.HULL_TYPES),hulls);
  const base=G.createGame(901);
  const armaments=new Set();
  for(const hullType of hulls){
    const state=G.createGame(901,undefined,{hullType,color:'violet',name:'试航'});
    assert.equal(state.ship.hullType,hullType);
    assert.equal(state.ship.id,'ship-1');
    assert.equal('configuration' in state.ship,false);
    assert.equal(state.credits,base.credits);
    assert.equal(state.scrap,base.scrap);
    assert.deepEqual(state.cargo,{version:1,width:8,height:8});
    const stats=G.computeStats(state);
    assert.equal(stats.hullType,hullType);
    armaments.add(stats.weapons.map(w=>w.type).sort().join(','));
    assert.equal(G.hullDimensions(hullType).main.usable,28);
    const restored=JSON.parse(JSON.stringify(state));
    assert.ok(G.validateState(restored));
    assert.deepEqual(restored.ship,state.ship);
    assert.deepEqual(restored.fleet,state.fleet);
  }
  assert.equal(armaments.size,hulls.length);
});

test('ships retain their own fitted items, bindings, upgrades, paint and damage when piloted again',()=>{
  const s=G.createGame(902,undefined,{color:'red'});
  s.credits=15000;s.scrap=300;s.fleet.parts.phase=6;
  assert.ok(G.upgrade(s,'grid',32).ok);
  s.hull=71;
  s.weaponBindings.r=s.items.find(i=>i.type==='beam').id;
  const flagship=structuredClone(G.getFleet(s)[0]);
  const blueprints=G.getShipOffer(s,'phase');
  const purchased=[G.buyShip(s,'phase'),G.buyShip(s,'phase')];
  assert.ok(purchased.every(r=>r.ok));
  assert.notEqual(purchased[0].shipId,purchased[1].shipId);
  assert.equal(blueprints.parts*2,6);
  const cash=s.credits,parts=structuredClone(s.fleet.parts);
  for(const {shipId} of purchased){
    assert.ok(G.pilotShip(s,shipId).ok);
    assert.equal(s.ship.hullType,'phase');
    assert.equal(s.hull,120);
    assert.equal(s.weaponBindings.r,null);
    assert.equal(s.ship.upgrades.grid,0);
    assert.equal(G.pilotShip(s,shipId).ok,false);
    assert.ok(G.validateState(JSON.parse(JSON.stringify(s))));
  }
  assert.equal(G.pilotShip(s,flagship.ship.id).ok,true);
  assert.deepEqual(G.getFleet(s)[0],flagship);
  assert.deepEqual(s.fleet.parts,parts);
  assert.equal(s.credits,cash);
  assert.equal(G.validateState(s),true);
});

test('blocked ports, pending rewards, open encounters and invalid identifiers cannot change the fleet',()=>{
  for(const change of [
    s=>{s.map.currentId=s.map.nodes.find(n=>n.type!=='station').id;},
    s=>{s.campaign.emergencyShelter=true;},
    s=>{s.npcs.steps=100000;},
    s=>{s.pendingLoot=[{id:'pending',type:'emp'}];},
    s=>{s.encounter={phase:'preparation'};},
    s=>{s.encounter={phase:'combat'};},
  ]){
    const s=G.createGame(903);
    s.credits=15000;s.scrap=100;s.fleet.parts.phase=8;
    const {shipId}=G.buyShip(s,'phase');
    change(s);
    const before=structuredClone(s);
    for(const [action,arg] of [[G.getShipOffer,'phase'],[G.buyShip,'phase'],[G.pilotShip,shipId],[G.toggleEscort,shipId]]){
      assert.equal(action(s,arg).ok,false);
    }
    assert.deepEqual(s,before);
  }
  for(const key of ['__proto__','constructor','not-a-hull',null,false,42,{},['energy']]){
    const s=G.createGame(904,undefined,{hullType:'phase'}),before=structuredClone(s);
    assert.equal(G.normalizeHullType(key),'spinal');
    assert.equal(G.buyShip(s,key).ok,false);
    assert.equal(G.pilotShip(s,key).ok,false);
    assert.deepEqual(s,before);
    s.ship.hullType=key;
    assert.equal(G.validateState(s),false);
  }
});

test('new game presents the eight hull abilities without a secondary layout selector',()=>{
  for(const key of hulls){
    const type=G.HULL_TYPES[key],html=renderShipSetup({hullType:key});
    assert.equal(html.match(/data-hull-type="\w+" aria-pressed=/g).length,hulls.length);
    assert.ok(html.includes('data-hull-type="'+key+'" aria-pressed="true"'));
    assert.ok(html.includes(type.abilityName));
    assert.ok(html.includes(type.description));
    assert.ok(html.includes(type.cooldown?'冷却 '+type.cooldown+' 秒':'自由切换'));
    assert.equal(html.match(/data-hull-model="(\w+)"/)[1],key);
    assert.doesNotMatch(html,/构型|new-ship-configuration/);
  }
});
