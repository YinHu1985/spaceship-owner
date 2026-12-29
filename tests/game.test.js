import test from 'node:test';
import assert from 'node:assert/strict';
import { investigate } from '../src/investigation.js';
import {
  createGame,resolveItem,CATALOG,getShape,getCargoSize,isCellAvailable,canPlace,placeItem,toCargo,computeStats,
  moveTo,completeBattle,escapeEncounter,getShop,transact,quoteTrade,upgrade,newSector,saveGame,loadGame,
  SAVE_KEY,validateState,getUpgradeInfo,generateMap,collectLoot,discardPendingLoot,canExpandCell,
} from '../src/game.js';

test('starter modules fit and cargo provides no active attributes',()=>{
  const s=createGame(42);
  for(const item of s.items.filter(i=>i.x!==null))assert.equal(canPlace(s,item,item.x,item.y,item.rotation),true,item.type);
  assert.equal(computeStats(s).armor,0);
  assert.equal(computeStats(s).missile,0);
  assert.ok(computeStats(s).beam>10);
  assert.equal(computeStats(s).energy,100);
});
test('rotation normalizes L shapes and placement rejects collisions and clipped corners',()=>{
  const s=createGame(42),armor=s.items.find(i=>i.type==='armor');
  assert.deepEqual(getShape('reactor',1),[[1,0],[0,0],[0,1]]);
  assert.equal(canPlace(s,armor,0,0),false);
  assert.equal(canPlace(s,armor,1,1),false);
  assert.equal(placeItem(s,armor.id,6,1,1).ok,true);
  assert.equal(computeStats(s).armor,45);assert.equal(computeStats(s).maxHull,165);assert.equal(computeStats(s).armorReduction,4);
  assert.equal(toCargo(s,armor.id).ok,true);
  assert.equal(computeStats(s).armor,0);
});
test('synergy uses orthogonal shape edges, and removal removes its bonus',()=>{
  const s=createGame(42),battery=s.items.find(i=>i.type==='battery');s.items=s.items.filter(i=>i.type!=='ai_basic');
  const before=computeStats(s);
  assert.equal(before.beam,12);
  assert.equal(before.regen,5);
  toCargo(s,battery.id);
  assert.equal(computeStats(s).beam,10);
  assert.equal(computeStats(s).regen,4);
});
test('trade is atomic, supports exchange, and rejects duplicate or stale items',()=>{
  const s=createGame(42),shop=getShop(s),buy=shop[0],sell=s.items.find(i=>i.type==='missile');
  s.credits=0;const before=JSON.stringify(s.items);
  assert.equal(transact(s,{buyIds:[buy.id]}).ok,false);
  assert.equal(JSON.stringify(s.items),before);
  assert.equal(getShop(s).some(i=>i.id===buy.id),true);
  assert.equal(quoteTrade(s,{buyIds:[buy.id,buy.id]}).ok,false);
  s.credits=1000;const quote=quoteTrade(s,{buyIds:[buy.id],sellIds:[sell.id]});
  assert.equal(transact(s,{buyIds:[buy.id],sellIds:[sell.id]}).ok,true);
  assert.equal(s.credits,1000-quote.net);
  assert.equal(s.items.some(i=>i.id===sell.id),false);
  assert.equal(s.items.at(-1).x,null);
  assert.equal(transact(s,{buyIds:[buy.id]}).ok,false);
});
test('travel respects graph, encounters block travel and active combat locks equipment, combat settles once',()=>{
  const s=createGame(42);
  assert.equal(moveTo(s,'n14').ok,false);
  assert.equal(moveTo(s,'n2').ok,true);
  assert.ok(s.encounter);
  assert.equal(moveTo(s,'n0').ok,false);
  s.encounter.phase='combat';
  assert.equal(toCargo(s,s.items[0].id).ok,false);
  const credits=s.credits,items=s.items.length;
  assert.equal(completeBattle(s,{victory:true,hull:80,kills:20,bosses:1}).ok,true);
  assert.equal(s.hull,80);
  assert.ok(s.credits>credits);
  assert.equal(s.items.length,items);assert.equal(s.pendingLoot.length,1);assert.equal(collectLoot(s,s.pendingLoot[0].id).ok,true);assert.equal(s.items.length,items+1);
  assert.equal(completeBattle(s,{victory:true,hull:120,kills:999,bosses:1}).ok,false);
  assert.equal(moveTo(s,'n0').ok,true);
  assert.equal(s.fuel,0);
});
test('operation logs start at zero, preserve the previous balance and only accumulate within save capacity',()=>{
  for(const previous of [0,18,1e12-1,1e12]){
    const s=createGame(42);
    assert.equal(s.scrap,0);
    s.scrap=previous;
    assert.ok(validateState(s));
    assert.equal(s.scrap,previous);
    assert.ok(moveTo(s,'n2').ok);
    const result=completeBattle(s,{victory:true,hull:80,kills:20,bosses:1});
    assert.ok(result.ok);
    assert.match(result.message,/运行日志/);
    assert.equal(result.income.scrap,Math.min(13,1e12-previous));
    assert.equal(s.scrap,previous+result.income.scrap);
    assert.ok(validateState(JSON.parse(JSON.stringify(s))));
  }
});
test('dormant fuel does not affect travel time and defeat preserves modules with rescue',()=>{
  const s=createGame(7);s.fuel=0;
  assert.equal(moveTo(s,'n2').ok,true);
  assert.equal(s.day,2);
  const ids=s.items.map(i=>i.id);
  completeBattle(s,{victory:false,hull:0,kills:2,bosses:0});
  assert.equal(s.map.currentId,'n0');assert.deepEqual(s.items.map(i=>i.id),ids);assert.ok(s.hull>0);
});
test('failed escape cannot be retried indefinitely',()=>{
  let checked=false;
  for(let seed=0;seed<30;seed++){
    const s=createGame(seed);moveTo(s,'n2');const result=escapeEncounter(s);
    if(!result.ok){assert.equal(escapeEncounter(s).ok,false);assert.ok(s.encounter);checked=true;break;}
  }
  assert.equal(checked,true);
});
test('global upgrades consume resources and sector transition requires gate',()=>{
  const s=createGame(42);s.credits=10000;s.scrap=1000;
  const type=s.ship.hullType;
  s.fleet.parts[type]=1;
  let usable=28;
  for(let index=0;index<64;index++){
    if(!canExpandCell(s.ship,index))continue;
    const cost=getUpgradeInfo(s,'grid');
    const credits=s.credits,scrap=s.scrap,parts=s.fleet.parts[type];
    assert.equal(cost.credits,60+(usable-28)*10);
    assert.equal(upgrade(s,'grid',index).ok,true);
    assert.equal(s.credits,credits-cost.credits);
    assert.equal(s.scrap,scrap);
    assert.equal(s.fleet.parts[type],parts);
    let count=0;
    for(let y=0;y<s.ship.gridHeight;y++)for(let x=0;x<s.ship.gridWidth;x++)if(isCellAvailable(s,x,y))count++;
    assert.equal(count,++usable);
    assert.deepEqual(getCargoSize(s),{width:8,height:8});
    assert.ok(s.items.filter(i=>i.x!==null).every(i=>canPlace(s,i,i.x,i.y)));
  }
  assert.equal(getUpgradeInfo(s,'grid').maxed,true);
  assert.equal(upgrade(s,'grid').ok,false);
  assert.equal(upgrade(s,'hull').ok,true);assert.equal(computeStats(s).maxHull,155);assert.equal(s.hull,155);
  assert.equal(newSector(s).ok,false);
  s.map.currentId='n14';assert.equal(newSector(s).ok,true);assert.equal(s.sector,2);assert.equal(s.map.currentId,'n15');
});
test('save round trips and invalid overlapping or corrupt saves are discarded',()=>{
  const values=new Map();globalThis.localStorage={setItem:(k,v)=>values.set(k,v),getItem:k=>values.get(k)};
  const s=createGame(42);getShop(s);assert.equal(saveGame(s),true);assert.deepEqual(loadGame(),s);
  values.set(SAVE_KEY,'broken');assert.equal(loadGame(),null);
  s.items[1].x=s.items[0].x;s.items[1].y=s.items[0].y;saveGame(s);assert.equal(loadGame(),null);
  delete globalThis.localStorage;
});
test('import validator rejects malformed nested state without throwing',()=>{
  const invalid=[null,{},[],{version:1}];
  for(const mutate of [s=>s.map.nodes[0]=null,s=>s.items[0]=null,s=>s.items[0].type='toString',s=>s.items[0].id='x\" onclick=\"bad',s=>s.map.nodes[0].x=999,s=>s.map.edges=[],s=>s.ship.upgrades.hull=-1,s=>s.encounter={nodeId:'n0',danger:1,seed:5,bossCount:1},s=>s.day=.5]){
    const s=createGame(42);mutate(s);invalid.push(s);
  }
  for(const s of invalid)assert.equal(validateState(s),false);
  const recovered=createGame(42);recovered.log=null;recovered.shops={bad:[{type:'__proto__',id:'bad',price:1}]};
  assert.equal(validateState(recovered),true);assert.deepEqual(recovered.log,[]);assert.deepEqual(recovered.shops,{});
});
test('upgrade info matches actual costs and maximum levels',()=>{
  const s=createGame(42),info=getUpgradeInfo(s,'hull');
  assert.equal(info.credits,260);assert.equal(info.scrap,undefined);assert.equal(info.maxed,false);assert.match(info.description,/35/);
  s.ship.upgrades.hull=5;assert.equal(getUpgradeInfo(s,'hull').maxed,true);
  assert.equal(getUpgradeInfo(s,'missing'),null);assert.equal(getUpgradeInfo(s,'__proto__'),null);
});
test('generated star positions stay inside viewport margins across seeds',()=>{
  for(let seed=0;seed<100;seed++)for(const n of createGame(seed).map.nodes){assert.ok(n.x>=8&&n.x<=92);assert.ok(n.y>=8&&n.y<=92);}
});
test('seeded maps vary routes and outer destinations while guaranteeing connected ports',()=>{
  assert.deepEqual(generateMap(12345),generateMap(12345));
  const topologies=new Set(),types=new Set();
  for(let seed=0;seed<50;seed++){
    const map=generateMap(seed),seen=new Set(['n0']);let changed=true;
    while(changed){const count=seen.size;for(const [a,b]of map.edges){if(seen.has(a))seen.add(b);if(seen.has(b))seen.add(a);}changed=count!==seen.size;}
    assert.equal(seen.size,15);
    for(const id of ['n0','n4','n10'])assert.equal(map.nodes.find(n=>n.id===id).type,'station');
    for(const edge of [['n0','n1'],['n0','n2'],['n0','n3'],['n1','n4']])assert.ok(map.edges.some(e=>e[0]===edge[0]&&e[1]===edge[1]));
    for(const n of map.nodes.filter(n=>['station','salvage','gate'].includes(n.type)))assert.equal(n.danger,0);
    topologies.add(JSON.stringify(map.edges));types.add(map.nodes.map(n=>n.type).join(','));
    assert.equal(validateState(createGame(seed)),true);
  }
  assert.ok(topologies.size>25);assert.ok(types.size>25);
});
test('anomalies yield either an ambush or resources, with resumable valid encounters',()=>{
  let ambushes=0,rewards=0;
  for(let seed=0;seed<50;seed++){
    const s=createGame(seed),before=s.scrap;
    assert.equal(moveTo(s,'n3').ok,true);
    assert.equal(s.encounter,null);assert.equal(s.scrap,before);
    const {event}=investigate(s);
    if(event){
      const free=event.choices.find(choice=>!choice.disabledReason&&!choice.cost&&!choice.battle);
      const credits=s.credits;
      assert.ok(investigate(s,'n3',{key:event.key,choiceId:free.id}).ok);
      assert.ok(s.scrap>before||s.credits>credits||s.pendingLoot.length);
    }
    if(s.encounter){ambushes++;assert.equal(s.scrap,before);assert.equal(s.encounter.nodeId,'n3');assert.equal(validateState(s),true);assert.equal(completeBattle(s,{victory:true,hull:60,kills:10,bosses:1}).ok,true);}
    else {rewards++;if(!event)assert.ok(s.scrap>before);}
    assert.equal(validateState(s),true);
  }
  assert.ok(ambushes>0&&rewards>0);
  const combat=createGame(5);moveTo(combat,'n2');assert.equal(validateState(combat),true);
});
test('defense capacities add while equal-grade fixed reduction remains unchanged',()=>{
  const s=createGame(1);
  s.items=Array.from({length:6},(_,i)=>({id:`armor-${i}`,type:'armor',x:1+(i%2)*3,y:1+Math.floor(i/2),rotation:0}));
  assert.ok(s.items.every(i=>canPlace(s,i,i.x,i.y)));
  assert.equal(computeStats(s).armor,270);assert.equal(computeStats(s).maxHull,390);assert.equal(computeStats(s).armorReduction,4);
  s.items=Array.from({length:4},(_,i)=>({id:`defense-${i}`,type:'pointdefense',x:1+(i%2)*3,y:1+Math.floor(i/2)*2,rotation:0}));
  assert.ok(s.items.every(i=>canPlace(s,i,i.x,i.y)));
  const stats=computeStats(s);
  assert.equal(stats.pointDefenses.length,4);assert.equal(stats.antiAir,16);assert.equal(stats.antiAirReduction,3);
  assert.equal(stats.interceptDps,208);assert.equal(stats.interceptRange,175);
});
test('automatic combat is innate and AI modules use highest planning and fire-control bonuses',()=>{
  const s=createGame(42);
  const before=computeStats(s);assert.equal(before.aiLevel,2);assert.equal(before.aiDamageBonus,.04);
  s.items.push({id:'test-tactical',type:'ai_tactical',x:null,y:null,rotation:0},{id:'test-advanced',type:'ai_advanced',x:null,y:null,rotation:0});
  assert.equal(computeStats(s).aiLevel,2,'cargo AI is inactive');
  assert.equal(placeItem(s,'test-tactical',6,1).ok,true);assert.equal(computeStats(s).aiLevel,3);assert.equal(computeStats(s).aiDamageBonus,.04);
  assert.equal(placeItem(s,'test-advanced',6,2,3).ok,true);assert.equal(computeStats(s).aiLevel,3);assert.equal(computeStats(s).aiDamageBonus,.14);
  assert.equal(computeStats(s).weapons.find(w=>w.type==='beam').damage,13.68);
  toCargo(s,'test-advanced');assert.equal(computeStats(s).aiDamageBonus,.04);
  for(const item of s.items.filter(i=>CATALOG[i.type].category==='ai'))toCargo(s,item.id);
  assert.equal(computeStats(s).aiLevel,1);assert.equal(computeStats(s).aiDamageBonus,0);
});
test('legacy saves receive one cargo AI gift and preserve progress and depleted shop stock',()=>{
  const s=createGame(42);getShop(s,'standard');getShop(s,'blackmarket');
  s.items=s.items.filter(i=>CATALOG[i.type].category!=='ai');delete s.aiModuleGrant;delete s.shopCatalogVersion;
  for(const stock of Object.values(s.shops))for(let i=stock.length-1;i>=0;i--)if(CATALOG[stock[i].type].category==='ai'||stock[i].type==='beam')stock.splice(i,1);
  s.credits=987;s.hull=73;
  const originalItems=structuredClone(s.items),map=structuredClone(s.map);
  assert.equal(validateState(s),true);
  const gift=s.pendingLoot.find(i=>i.type==='ai_basic');assert.ok(gift);assert.equal(gift.x,null);assert.equal(gift.y,null);
  assert.equal(s.credits,987);assert.equal(s.hull,73);assert.deepEqual(s.map,map);assert.deepEqual(s.items,originalItems);
  assert.equal(getShop(s).some(i=>i.type==='beam'),false,'sold-out legacy stock remains sold out');
  assert.equal(getShop(s).some(i=>i.type==='ai_tactical'),false,'opening a persistent inventory does not restore missing stock');
  const count=s.items.length;assert.equal(validateState(s),true);assert.equal(s.items.length,count);
  assert.equal(collectLoot(s,gift.id).ok,true);assert.equal(transact(s,{sellIds:[gift.id]}).ok,true);
  const imported=JSON.parse(JSON.stringify(s));assert.equal(validateState(imported),true);assert.equal(imported.items.some(i=>CATALOG[i.type].category==='ai'),false,'selling a granted module does not grant another on import');
  const values=new Map();globalThis.localStorage={setItem:(k,v)=>values.set(k,v),getItem:k=>values.get(k)};
  assert.equal(saveGame(imported),true);assert.equal(loadGame().items.some(i=>CATALOG[i.type].category==='ai'),false);
  delete globalThis.localStorage;
});
test('all AI models are purchasable and survive trade and persistence',()=>{
  const s=createGame(9);s.credits=50000;
  const standard=getShop(s),basic=standard.find(i=>i.type==='ai_basic'),tactical=standard.find(i=>i.type==='ai_tactical');
  assert.equal(basic.price,resolveItem(basic).price);assert.equal(tactical.price,resolveItem(tactical).price);
  assert.equal(transact(s,{buyIds:[tactical.id]}).ok,true);assert.equal(computeStats(s).aiLevel,2,'purchased AI stays in cargo');
  let advanced;
  for(let i=0;i<1000&&!advanced;i++){advanced=getShop(s,'blackmarket').find(item=>item.type==='ai_advanced');if(!advanced){assert.equal(moveTo(s,s.map.currentId==='n0'?'n1':'n0').ok,true);if(s.encounter)completeBattle(s,{victory:true,hull:80,kills:20,bosses:1});for(const item of [...s.pendingLoot])discardPendingLoot(s,[item.id]);}}
  assert.ok(advanced,'adventurer inventories can include the fire-control core');assert.ok(advanced.price>=Math.round(resolveItem(advanced).price*.78)&&advanced.price<=Math.round(resolveItem(advanced).price*1.06));
  assert.equal(transact(s,{buyIds:[advanced.id],kind:'blackmarket'}).ok,true);
  const owned=s.items.find(i=>i.type==='ai_advanced');assert.equal(placeItem(s,owned.id,6,1).ok,true);
  const values=new Map();globalThis.localStorage={setItem:(k,v)=>values.set(k,v),getItem:k=>values.get(k)};
  saveGame(s);const loaded=loadGame();assert.equal(computeStats(loaded).aiLevel,2);assert.ok(computeStats(loaded).aiDamageBonus>=.14);
  assert.equal(getShop(loaded,'blackmarket').some(i=>i.id===advanced.id),false,'loading does not restock purchased AI');
  const credits=loaded.credits;assert.equal(transact(loaded,{sellIds:[owned.id]}).ok,false);assert.equal(toCargo(loaded,owned.id).ok,true);assert.equal(transact(loaded,{sellIds:[owned.id]}).ok,true);assert.equal(loaded.credits,credits+Math.floor(resolveItem(advanced).price*.6));assert.equal(computeStats(loaded).aiLevel,2);
  saveGame(loaded);assert.equal(loadGame().items.some(i=>i.type==='ai_advanced'),false);
  delete globalThis.localStorage;
});
