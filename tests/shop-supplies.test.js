import { advanceWorldTime } from '../src/campaign-operations.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG, HULL_TYPES, createGame, autoArrangeCargo, buyShip, validateState } from '../src/game.js';
import { getShop, getShopCargoSize, readShop, quoteTrade, transact } from '../src/commerce.js';
import { getCommercialNpcs, getNpcRecord, npcStockKey, NPC_REFRESH_STEPS } from '../src/npcs.js';
import { createOwnedItem } from '../src/item-instances.js';
import { isLootType } from '../src/loot-rules.js';

const isPart = item => !!CATALOG[item.type].hullPart;
const isMaterial = item => !!CATALOG[item.type].material;
const corePrices = {refit_core:150,refit_singularity:300};

test('supplementary supplies are rare, independent of the equipment count and never include cores',()=>{
  const parts=new Set(),materials=new Set(),rates={standard:[0,0,0],adventurer:[0,0,0]};
  for(let seed=0;seed<100;seed++){
    const state=createGame(seed);
    for(const npc of getCommercialNpcs(state)){
      const shop=getShop(state,npc.id);
      if(npc.stockRule==='commodity'){
        assert.ok(shop.every(item=>CATALOG[item.type].category==='commodity'));
        continue;
      }
      assert.equal(shop.filter(item=>!CATALOG[item.type].cargoOnly).length,npc.kind==='standard'?24:8);
      const lots=shop.filter(isMaterial),offers=shop.filter(isPart),counts=rates[npc.stockRule];
      assert.ok(lots.length<=1&&offers.length<=1);
      counts[0]+=lots.length;
      counts[1]+=offers.length;
      counts[2]++;
      for(const item of lots){
        materials.add(item.type);
        assert.ok(item.quantity>=1&&item.quantity<=3);
        assert.equal(item.price,item.quantity*CATALOG[item.type].price);
      }
      for(const item of offers){
        parts.add(CATALOG[item.type].hullPart);
        assert.equal(isLootType(item.type),false);
        if(npc.kind==='standard')assert.equal(item.price,1000);
        else assert.ok(item.price>=780&&item.price<=1060);
      }
    }
  }
  assert.deepEqual(parts,new Set(Object.keys(HULL_TYPES)));
  assert.deepEqual(materials,new Set(['refit_conductor','refit_optics','refit_actuator','refit_weave']));
  for(const [materials,parts,count] of Object.values(rates)){
    assert.ok(materials/count>.10&&materials/count<.30);
    assert.ok(parts/count>.04&&parts/count<.18);
  }
});

test('a stocked fleet part and a stack of supplies can be bought together, then used at the dock',()=>{
  const state=createGame(31),npc=getCommercialNpcs(state)[0];
  const shop=getShop(state,npc.id),part=shop.find(isPart),lot=shop.find(isMaterial);
  assert.equal(part.type,'hull_part_spinal');
  assert.equal(lot.quantity,3);
  const stack=createOwnedItem(state,lot.type,null,null,0,{quantity:2});
  state.items.push(stack);
  assert.ok(autoArrangeCargo(state,[stack.id]).ok);
  const nextId=state.nextId,proposal={npcId:npc.id,buyIds:[lot.id,part.id]};
  state.credits=part.price+lot.price+3800;
  const snapshot=structuredClone(state),quote=quoteTrade(state,proposal);
  assert.deepEqual(state,snapshot);
  assert.deepEqual(quote.hullParts,{spinal:1});
  assert.deepEqual(quote.cargoPlacements,[]);
  assert.equal(quote.buyTotal,part.price+lot.price);
  const purchase=transact(state,proposal);
  assert.ok(purchase.ok);
  assert.deepEqual(purchase.hullParts,{spinal:1});
  assert.deepEqual(purchase.bought,state.storedMaterials);
  assert.equal(purchase.bought[0].type,lot.type);
  assert.equal(purchase.bought[0].quantity,3);
  assert.equal(stack.quantity,2);
  assert.equal(state.fleet.parts.spinal,3);
  assert.equal(state.nextId,nextId+1);
  assert.equal(state.credits,3800);
  assert.equal(getNpcRecord(state,npc.id).credits,npc.credits+quote.buyTotal);
  const loaded=JSON.parse(JSON.stringify(state));
  assert.ok(validateState(loaded));
  assert.ok(!readShop(loaded,npc.id).some(item=>isPart(item)||isMaterial(item)));
  assert.equal(transact(loaded,proposal).ok,false);
  assert.ok(buyShip(loaded,'spinal').ok);
  assert.equal(loaded.fleet.parts.spinal,0);
  assert.equal(loaded.credits,0);
  assert.ok(validateState(loaded));
});

test('part-only purchases need neither a cargo cell nor an instance ID, and all rejections are atomic',()=>{
  const state=createGame(31);
  state.items=state.items.filter(item=>item.x!==null);
  for(let i=0;i<state.cargo.width*state.cargo.height;i++)state.items.push(createOwnedItem(state,'ai_basic'));
  assert.ok(autoArrangeCargo(state).ok);
  const stock=getShop(state),part=stock.find(isPart),lot=stock.find(isMaterial);
  state.nextId=Number.MAX_SAFE_INTEGER;
  const refused=(ids,pattern)=>{
    const before=structuredClone(state);
    const result=transact(state,{buyIds:ids});
    assert.equal(result.ok,false);
    assert.match(result.message,pattern);
    assert.deepEqual(state,before);
  };
  state.credits=part.price+lot.price;
  refused([part.id,lot.id],/物品实例/);
  refused([part.id,part.id],/重复/);
  state.credits=part.price-1;
  refused([part.id],/信用点不足/);
  state.credits=part.price;
  state.fleet.parts.spinal=1e12;
  refused([part.id],/零件/);
  state.fleet.parts.spinal=0;
  const result=transact(state,{buyIds:[part.id]});
  assert.ok(result.ok);
  assert.deepEqual(result.bought,[]);
  assert.equal(state.fleet.parts.spinal,1);
  assert.ok(!state.items.some(isPart));
  assert.equal(state.nextId,Number.MAX_SAFE_INTEGER);
  assert.equal(state.credits,0);
  assert.ok(validateState(state));
});

test('a traveler keeps unsold supplements through reload and sold slots remain empty until restocking',()=>{
  const state=createGame(26);
  const npc=getCommercialNpcs(state).find(n=>n.kind==='traveler'&&readShop(state,n.id).some(isPart)&&readShop(state,n.id).some(isMaterial));
  const offers=readShop(state,npc.id),part=offers.find(isPart);
  const loaded=JSON.parse(JSON.stringify(state));
  assert.ok(validateState(loaded));
  assert.deepEqual(readShop(loaded,npc.id),offers);
  const previous=loaded.fleet.parts[CATALOG[part.type].hullPart];
  assert.ok(transact(loaded,{npcId:npc.id,buyIds:[part.id]}).ok);
  assert.equal(loaded.fleet.parts[CATALOG[part.type].hullPart],previous+1);
  assert.deepEqual(readShop(loaded,npc.id),offers.filter(item=>item.id!==part.id));
  const key=npcStockKey(npc);
  for(let step=1;step<NPC_REFRESH_STEPS;step++){
    advanceWorldTime(loaded);
    assert.ok(!loaded.shops[key].some(isPart));
  }
  advanceWorldTime(loaded);
  assert.equal(loaded.shops[key],undefined);
});

test('multiple part offers of the same type count towards the cap as a group',()=>{
  const state=createGame(31),shop=getShop(state),part=shop.find(isPart);
  const second={...part,id:'second-spinal-part',cargoX:null,cargoY:null};
  shop.push(second);
  state.fleet.parts.spinal=1e12-1;
  state.credits=2000;
  const proposal={buyIds:[part.id,second.id]},before=structuredClone(state);
  assert.equal(transact(state,proposal).ok,false);
  assert.deepEqual(state,before);
  state.fleet.parts.spinal=0;
  assert.deepEqual(transact(state,proposal).hullParts,{spinal:2});
  assert.equal(state.fleet.parts.spinal,2);
  assert.equal(state.credits,0);
  assert.ok(validateState(state));
});

test('every merchant keeps player-sold cores available for buyback across saves until the next restock',()=>{
  for(const [type,price] of Object.entries(corePrices))for(const npcId of ['standard','traveler','commodity']){
    const state=createGame(31);
    const stack=createOwnedItem(state,type,null,null,0,{quantity:2});
    state.items.push(stack);
    assert.ok(autoArrangeCargo(state).ok);
    const sale={npcId,sellIds:[stack.id]};
    const quote=quoteTrade(state,sale);
    assert.ok(quote.ok);
    assert.deepEqual(quote.discardedByShop,[]);
    const record=getNpcRecord(state,quote.npcId),funds=record.credits;
    record.credits=quote.sellTotal-1;
    const unchanged=structuredClone(state);
    assert.equal(transact(state,sale).ok,false);
    assert.deepEqual(state,unchanged);
    record.credits=funds;
    const before=state.credits;
    assert.ok(transact(state,sale).ok);
    assert.equal(state.credits,before+2*Math.floor(price*.6));
    const shop=getShop(state,npcId),offer=shop.find(item=>item.id===stack.id);
    assert.equal(offer.type,type);
    assert.equal(offer.quantity,2);
    assert.equal(offer.price,2*price);
    const loaded=JSON.parse(JSON.stringify(state));
    loaded.shopCatalogVersion=6;
    assert.ok(validateState(loaded));
    assert.deepEqual(getShop(loaded,npcId).find(item=>item.id===stack.id),offer);
    const repurchase=transact(loaded,{npcId,buyIds:[stack.id]});
    assert.ok(repurchase.ok);
    assert.equal(repurchase.buyTotal,2*price);
    assert.equal(repurchase.bought[0].type,type);
    assert.equal(repurchase.bought[0].quantity,2);
    assert.ok(!getShop(loaded,npcId).some(item=>Object.hasOwn(corePrices,item.type)));
    for(let step=0;step<NPC_REFRESH_STEPS;step++){
      advanceWorldTime(state);
    }
    assert.equal(state.shops[npcStockKey(record)],undefined);
    assert.ok(!readShop(state,npcId).some(item=>Object.hasOwn(corePrices,item.type)));
  }
});

test('buying back both core grades after saving leaves ordinary cargo stacks in place',()=>{
  const state=createGame(31),types=Object.keys(corePrices);
  const add=(type,quantity)=>createOwnedItem(state,type,null,null,0,{quantity});
  const sold=types.map((type,i)=>add(type,i+1));
  state.items.push(...sold);
  assert.ok(autoArrangeCargo(state).ok);
  const ids=sold.map(item=>item.id);
  const sale=transact(state,{sellIds:ids});
  assert.ok(sale.ok);
  assert.equal(sale.sellTotal,450);
  const cargo=types.map(type=>add(type,3));
  state.items.push(...cargo);
  assert.ok(autoArrangeCargo(state,cargo.map(item=>item.id)).ok);
  const loaded=JSON.parse(JSON.stringify(state)),nextId=loaded.nextId;
  assert.ok(validateState(loaded));
  const result=transact(loaded,{buyIds:ids});
  assert.ok(result.ok);
  assert.equal(result.buyTotal,750);
  assert.equal(loaded.nextId,nextId+2);
  assert.deepEqual(Object.fromEntries(result.bought.map(item=>[item.type,item.quantity])),{refit_core:1,refit_singularity:2});
  assert.deepEqual(loaded.items.filter(item=>types.includes(item.type)).map(item=>item.quantity),[3,3]);
  assert.equal(CATALOG.refit_core.rarity,'purple');
  assert.equal(CATALOG.refit_singularity.rarity,'orange');
  assert.ok(validateState(loaded));
});

test('full inventories apply ordinary station overflow and traveler refusal rules to cores',()=>{
  for(const [type,price] of Object.entries(corePrices))for(const npcId of ['standard','traveler','commodity']){
    const state=createGame(31),shop=getShop(state,npcId);
    const {width,height}=getShopCargoSize(state,npcId);
    const core=createOwnedItem(state,type);
    state.items.push(core);
    assert.ok(autoArrangeCargo(state).ok);
    const offers=Array.from({length:width*height},(_,index)=>({
      ...core,id:'sold-core-'+index,cargoX:index%width,cargoY:Math.floor(index/width),price,
    }));
    shop.splice(0,shop.length,...offers);
    const before=structuredClone(state);
    const result=transact(state,{npcId,sellIds:[core.id]});
    if(npcId==='traveler'){
      assert.equal(result.ok,false);
      assert.match(result.message,/对方货仓/);
      assert.deepEqual(state,before);
    }else{
      assert.ok(result.ok);
      assert.deepEqual(result.discardedByShop,[core.id]);
      assert.equal(shop.length,width*height);
    }
  }
});
