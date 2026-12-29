import test from 'node:test';
import assert from 'node:assert/strict';
import {CATALOG,createGame,getShop,resolveItem} from '../src/game.js';
import {getCommercialNpcs} from '../src/npcs.js';

test('equipment prices track the continuous roll score while cargo keeps its own unit price',()=>{
  for (const [type, definition] of Object.entries(CATALOG)) {
    if (definition.legacy) continue;
    assert.equal(resolveItem(type).price, definition.price);
    if (definition.cargoOnly || !definition.affixPool?.length) continue;
    const [a,b,c]=definition.affixPool;
    const price = affixes => resolveItem({type,affixes}).price;
    const edge = price({[a]:.50});
    const over = price({[a]:.51});
    assert.ok(over >= edge && over <= edge * 1.025, type);
    assert.equal(price({[a]:.50}), price({[b]:.18,[c]:.32}), type);
    assert.ok(price({[a]:1}) > over);
    assert.ok(price({[a]:1,[b]:1,[c]:.50}) > price({[a]:1,[b]:1}));
  }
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
      const base=resolveItem(stock).price;
      assert.ok(stock.price>=Math.round(base*.78)&&stock.price<=Math.round(base*1.06));
      assert.ok(stock.price>Math.floor(base*.6),'immediate resale never exceeds the purchase quote');
    }
  }
});
