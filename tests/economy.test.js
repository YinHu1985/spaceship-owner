import test from 'node:test';
import assert from 'node:assert/strict';
import {CATALOG,RARITIES,createGame,getShop,transact,validateState,saveGame,loadGame} from '../src/game.js';
import {getCommercialNpcs,getNpc} from '../src/npcs.js';

test('all catalog prices declare the exact six-tier multiplier, including single-tier special modules',()=>{
  const multipliers=[1,2,4,20,100,1000];
  for(const definition of Object.values(CATALOG)){
    const multiplier=multipliers[RARITIES[definition.rarity].order];
    assert.equal(definition.priceMultiplier,multiplier);
    assert.equal(definition.price,definition.whiteBasePrice*multiplier,definition.name);
  }
  assert.deepEqual(['beam','beam_green','beam_blue','beam_purple','beam_orange','beam_red'].map(type=>CATALOG[type].price),[290,580,1160,5800,29000,290000]);
  assert.deepEqual(['scanner','repairbot','prism','ai_basic','ai_tactical','ai_advanced'].map(type=>CATALOG[type].price),[420,1120,3800,360,1680,15200]);
});

test('legacy blackmarket API addresses the fourth normal adventurer without a separate surcharge',()=>{
  for(let seed=0;seed<100;seed++){
    const s=createGame(seed),roster=getCommercialNpcs(s);
    const travelers=roster.filter(n=>n.kind==='traveler');
    assert.equal(roster.filter(n=>n.kind==='standard').length,2);
    assert.equal(travelers.length,4);
    assert.ok(roster.every(n=>n.kind!=='blackmarket'));
    assert.strictEqual(getShop(s,'blackmarket'),getShop(s,travelers[3].id));
    assert.strictEqual(getShop(s,'traveler'),getShop(s,travelers[0].id));
    for(const npc of travelers)for(const stock of getShop(s,npc.id).filter(item=>!CATALOG[item.type].cargoOnly)){
      const base=CATALOG[stock.type].price;
      assert.ok(stock.price>=Math.round(base*.78)&&stock.price<=Math.round(base*1.06));
      assert.ok(stock.price>Math.floor(base*.6),'immediate resale never exceeds the purchase quote');
    }
  }
});
