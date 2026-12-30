import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/domain.js';
import { guardTargets, deployedShips } from '../src/fleet-formation.js';
import { deployEscortAt } from '../src/fleet.js';
import { createFormationController } from '../src/ui/actions/formation-actions.js';
import { createSaveRepository } from '../src/platform/save-storage.js';

function squad() {
  const state=G.createGame(45);
  state.credits=50000;
  for(const type of ['guardian','carrier','phase']){
    state.fleet.parts[type]=3;
    const {shipId}=G.buyShip(state,type);
    if(type!=='phase')assert.ok(G.toggleEscort(state,shipId).ok);
  }
  return state;
}
const layout=state=>deployedShips(state).map(({id},i)=>({
  shipId:id,cell:[3,0,4][i],tactic:['free','guard','hold'][i],abilityMode:i===1?'manual':'auto',
}));

test('guard preview counts all rows behind it but only the same and adjacent columns',()=>{
  const targets=(...cells)=>guardTargets(cells.map(cell=>({cell})),0);
  assert.deepEqual(targets(0,3,5),[1]);
  assert.deepEqual(targets(0,3,4),[1,2]);
  assert.deepEqual(targets(1,6,8),[1,2]);
  assert.deepEqual(targets(2,3,4),[2]);
  assert.deepEqual(targets(4,2,5),[]);
  const pair=[{cell:3},{cell:1},{cell:4}];
  assert.deepEqual(guardTargets(pair,1,'follow'),[0,2]);
  assert.deepEqual(guardTargets(pair,1,'independent'),[2]);
  assert.deepEqual(guardTargets(pair,1,'free'),[]);
});

test('old saves retain independent flight and per-hull orders follow flagship and escort swaps',()=>{
  const state=squad(),original=structuredClone(state);
  assert.deepEqual(G.getBattleFormation(state),[7,3,5].map(cell=>({cell,tactic:'free',abilityMode:'auto'})));
  assert.deepEqual(state,original);
  const orders=layout(state);
  assert.ok(G.setBattleFormation(state,orders).ok);
  orders[1].cell=8;
  const [a,b,c]=G.getBattleFormation(state);
  assert.deepEqual(b,{cell:0,tactic:'guard',abilityMode:'manual'});
  assert.ok(G.pilotShip(state,orders[1].shipId).ok);
  assert.deepEqual(G.getBattleFormation(state),[b,a,c]);
  const parked=state.fleet.ships[2].ship.id;
  assert.ok(G.toggleEscort(state,orders[0].shipId).ok);
  assert.ok(G.toggleEscort(state,parked).ok);
  assert.deepEqual(G.getBattleFormation(state),[b,c,{cell:5,tactic:'free',abilityMode:'auto'}]);
  let stored;
  const repo=createSaveRepository({setItem(_,v){stored=v;},getItem(){return stored;}});
  assert.ok(repo.save(state));
  assert.deepEqual(repo.load().fleet.orders,state.fleet.orders);
});

test('colliding preferences of reserve ships yield a unique deployed layout without rewriting their orders',()=>{
  const state=squad(),orders=layout(state);
  G.setBattleFormation(state,orders);
  state.fleet.orders[orders[2].shipId].cell=0;
  const before=structuredClone(state);
  assert.deepEqual(G.getBattleFormation(state).map(o=>o.cell),[3,0,5]);
  assert.deepEqual(state,before);
});

test('invalid orders, stale lineups and in-flight edits cannot partially apply',()=>{
  const state=squad();
  for(const patch of [{cell:-1},{cell:9},{cell:4},{tactic:'__proto__'},{abilityMode:'bad'},{shipId:'ship-5'}]){
    const draft=layout(state);
    Object.assign(draft[1],patch);
    assert.equal(G.setBattleFormation(state,draft).ok,false);
    assert.equal(state.fleet.orders,undefined);
  }
  for(const id of [state.ship.id,'ship-99']){
    const save=structuredClone(state);
    save.fleet.orders={[id]:{cell:0,tactic:'hold',abilityMode:id===state.ship.id?'bad':'manual'}};
    assert.equal(G.validateState(save),false);
  }
  state.encounter={phase:'combat'};
  assert.equal(G.setBattleFormation(state,layout(state)).ok,false);
  assert.equal(state.fleet.orders,undefined);
});

test('manual escort policy is fleet-wide, defaults to follow and validates atomically with the formation',()=>{
  const state=squad(),orders=layout(state);
  assert.equal(G.getManualEscortPolicy(state),'follow');
  assert.equal(state.fleet.manualEscortPolicy,undefined);
  const before=structuredClone(state);
  for(const invalid of [null,'hold','constructor',{},['follow']]){
    assert.equal(G.setBattleFormation(state,orders,invalid).ok,false);
    const save=structuredClone(state);
    save.fleet.manualEscortPolicy=invalid;
    assert.equal(G.validateState(save),false);
  }
  assert.deepEqual(state,before);
  for(const policy of ['free','independent','follow']){
    assert.ok(G.setBattleFormation(state,orders,policy).ok);
    const snapshot=structuredClone(state);
    assert.equal(G.setBattleFormation(state,orders.slice(1),'free').ok,false);
    assert.deepEqual(state,snapshot);
    assert.ok(G.validateState(snapshot));
    assert.equal(G.getManualEscortPolicy(snapshot),policy);
    assert.ok(G.setBattleFormation(state,orders).ok);
    assert.equal(G.getManualEscortPolicy(state),policy);
  }
  assert.ok(G.setBattleFormation(state,orders,'independent').ok);
  assert.ok(G.pilotShip(state,orders[1].shipId).ok);
  assert.equal(G.getManualEscortPolicy(state),'independent');
  let saved;
  const repo=createSaveRepository({setItem(_,value){saved=value;},getItem(){return saved;}});
  assert.ok(repo.save(state));
  assert.equal(G.getManualEscortPolicy(repo.load()),'independent');
});

test('deploying to an empty cell obeys docking and roster limits and remembers the parked ship’s orders',()=>{
  const state=squad(),[wing,other]=state.fleet.wingIds;
  const reserve=state.fleet.ships[2].ship.id;
  assert.ok(G.setBattleFormation(state,layout(state)).ok);
  function reject(shipId,cell){
    const before=structuredClone(state);
    assert.equal(deployEscortAt(state,shipId,cell).ok,false);
    assert.deepEqual(state,before);
  }
  reject(reserve,8);
  assert.ok(G.toggleEscort(state,wing).ok);
  for(const id of [state.ship.id,other,'ship-99'])reject(id,8);
  for(const cell of [-1,2.5,3,4,9])reject(wing,cell);
  state.docked=false;reject(wing,8);state.docked=true;
  state.encounter={phase:'preparation'};reject(wing,8);state.encounter=null;
  state.pendingLoot=[{}];reject(wing,8);state.pendingLoot=[];
  assert.ok(deployEscortAt(state,wing,8).ok);
  assert.deepEqual(state.fleet.wingIds,[other,wing]);
  assert.deepEqual(G.getBattleFormation(state),[
    {cell:3,tactic:'free',abilityMode:'auto'},
    {cell:4,tactic:'hold',abilityMode:'auto'},
    {cell:8,tactic:'guard',abilityMode:'manual'},
  ]);
});

test('briefing drag swaps positions and keeps edits in the draft until explicitly saved',()=>{
  const state=squad(),ui={screen:'game',modal:'encounter-modal'},listeners={};
  state.encounter={phase:'preparation'};
  const board={addEventListener(type,handler){listeners[type]=handler;}};
  const modal={querySelector:q=>q==='.formation-map'?board:null};
  const destination={dataset:{cell:'7'},classList:{add(){},remove(){}}};
  const source={dataset:{member:'1',shipId:'ship-2'},setPointerCapture(){},querySelector:()=>({style:{}})};
  const document={querySelector:()=>modal,elementFromPoint:()=>({closest:()=>destination})};
  const {actions}=createFormationController({getState:()=>state,getUI:()=>ui,document,act:r=>r.ok,
    host:{show(_,kind){ui.modal=kind;}},dialogs:{requestClose(){ui.modal=null;}}});
  actions['fleet-tactics']();
  listeners.pointerdown({target:{closest:()=>source},pointerId:1,button:0,clientX:0,clientY:0});
  listeners.pointermove({pointerId:1,clientX:50,clientY:50});
  listeners.pointerup({type:'pointerup',pointerId:1,clientX:50,clientY:50});
  actions['formation-mode']({dataset:{mode:'manual'}});
  assert.equal(state.fleet.orders,undefined);
  actions['formation-save']();
  assert.deepEqual(G.getBattleFormation(state).map(o=>o.cell),[3,7,5]);
  assert.deepEqual(G.getBattleFormation(state).map(o=>o.abilityMode),['auto','manual','auto']);
  assert.deepEqual(state.fleet.wingIds,['ship-2','ship-3']);
});

test('inline drag supports both the roster and board, retains ship identity, and never replaces an escort',()=>{
  const state=squad(),ui={screen:'game',page:'fleet'},listeners={};
  const [guard,carrier]=state.fleet.wingIds,parked=state.fleet.ships[2].ship.id;
  G.setBattleFormation(state,layout(state));
  G.toggleEscort(state,carrier);
  let saves=0,ghosts=0;
  const root={addEventListener(type,handler){listeners[type]=handler;},append(){ghosts++;}};
  const destination={classList:{add(){},remove(){}}};
  const document={querySelector:q=>q==='.page-fleet'?root:null,elementFromPoint:()=>({closest:()=>destination})};
  const controller=createFormationController({getState:()=>state,getUI:()=>ui,document,render(){},
    act(result,{quiet}){assert.ok(result.ok&&quiet);saves++;return true;}});
  controller.bind();
  function drag(shipId,cell,member){
    const occupant=G.getBattleFormation(state).findIndex(order=>order.cell===cell);
    destination.dataset={cell:String(cell),member:occupant<0?undefined:String(occupant)};
    const source={dataset:{shipId,member},setPointerCapture(){},querySelector:()=>({
      style:{},cloneNode:()=>({style:{},remove(){ghosts--;}}),
    })};
    listeners.pointerdown({target:{closest:()=>source},pointerId:1,button:0,clientX:0,clientY:0});
    listeners.pointermove({pointerId:1,clientX:50,clientY:50});
    listeners.pointerup({type:'pointerup',pointerId:1,clientX:50,clientY:50});
    assert.equal(ghosts,0);
  }
  drag(parked,0); // A reserve cannot push a deployed ship out.
  assert.equal(saves,0);
  drag(guard,3);
  assert.equal(saves,1);
  assert.equal(ui.shipId,guard);
  assert.deepEqual(state.fleet.orders[guard],{cell:3,tactic:'guard',abilityMode:'manual'});
  assert.equal(state.fleet.orders[state.ship.id].cell,0);
  drag(state.ship.id,3,'0');
  assert.equal(saves,2);
  assert.equal(ui.shipId,state.ship.id);
  assert.deepEqual(state.fleet.orders[guard],{cell:0,tactic:'guard',abilityMode:'manual'});
  drag(parked,8);
  assert.equal(saves,3);
  assert.equal(ui.shipId,parked);
  assert.deepEqual(state.fleet.wingIds,[guard,parked]);
  assert.deepEqual(state.fleet.orders[parked],{cell:8,tactic:'free',abilityMode:'auto'});
  drag(carrier,5);
  assert.equal(saves,3);
  assert.deepEqual(state.fleet.wingIds,[guard,parked]);
});
