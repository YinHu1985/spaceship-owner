import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buyShip, createGame, getShipOffer, getUpgradeInfo, HULL_TYPES, withdrawSpecial,
  placeCargoItem, getCargoItems, pilotShip, toggleEscort, upgrade, computeStats,
} from '../src/domain.js';
import { HULL_BAYS,hullRows,canExpandCell } from '../src/ship-config.js';
import { CATALOG } from '../src/catalog.js';
import { getCommercialNpcs } from '../src/npcs.js';
import { renderUpgradePage, renderTradePage, renderRefitPage } from '../src/ui/views/commerce.js';
import { renderHangar } from '../src/ui/views/hangar.js';
import { renderBattleBay } from '../src/battle-bay.js';
import { renderShipSetup } from '../src/main-menu.js';
import { renderHullPreview } from '../src/ui/views/hull-selector.js';
import { renderFleetPage } from '../src/ui/views/fleet.js';
import { renderLoot, renderUpgrade } from '../src/ui/views/dialogs.js';

function funded(hullType='spinal') {
  const state=createGame(940,undefined,{hullType});
  state.credits=500000;
  state.scrap=1000;
  for(const key of Object.keys(HULL_TYPES))state.fleet.parts[key]=20;
  return state;
}

function page(state,options={}) {
  return renderFleetPage({state,ui:{page:'fleet',...options}});
}

function control(html,action) {
  const button=html.match(new RegExp('<button[^>]*data-action="'+action+'"[^>]*>'))?.[0];
  assert.ok(button,'missing '+action);
  return button;
}

test('registration projects every real bay shape and the purchase gallery previews the matching hull',()=>{
  const state=funded(),before=structuredClone(state);
  for(const [key,type] of Object.entries(HULL_TYPES)) {
    const setup=renderShipSetup({hullType:key});
    assert.ok(setup.includes('data-hull-model="'+key+'"'));
    assert.ok(setup.includes('data-hull-type="'+key+'" aria-pressed="true"'));
    assert.ok(setup.includes(HULL_BAYS[key].name));
    const fresh=createGame(940,undefined,{hullType:key});
    const guns=computeStats(fresh).weapons;
    const caption='初始武装 · '+[...new Set(guns.map(w=>w.type))].map(type=>{
      const count=guns.filter(w=>w.type===type).length;
      return CATALOG[type].name+(count>1?' ×'+count:'');
    }).join(' · ');
    assert.ok(setup.includes(caption));
    assert.match(setup,/主仓 28 格 · 舰队货仓 8×8/);
    for(let grid=0;grid<=3;grid++) {
      const html=grid===0?setup:renderHullPreview({hullType:key,upgrades:{grid}},[]);
      const outline=html.match(/<svg class="hull-bay-outline"[\s\S]*?<\/svg>/)[0];
      const active=[...outline.matchAll(/<path fill="(?:currentColor|#e6c483)" d="([^"]*)"/g)].map(m=>m[1]).join('');
      const rows=hullRows(key,grid);
      for(const [y,row] of rows.entries()) for(const [x,cell] of [...row].entries()) {
        assert.equal(active.includes('M'+10*x+','+10*y+'h'),cell==='#',key+' '+grid+' '+x+','+y);
      }
    }
    const shop=page(state,{fleetOffer:key});
    assert.match(shop,/主格仓<strong>28 格/);
    assert.ok(shop.includes('初装<strong>'+getShipOffer(state,key).moduleCount+' 件'));
    assert.ok(shop.includes(caption));
    const outline=renderHullPreview(fresh.ship,fresh.items).match(/<svg class="hull-bay-outline"[\s\S]*?<\/svg>/)[0];
    assert.ok(shop.includes(outline) && setup.includes(outline));
    assert.ok(shop.includes(type.abilityName)&&shop.includes(type.description));
    assert.ok(shop.includes(type.cooldown?'冷却 '+type.cooldown+' 秒':'自由切换'));
    assert.ok(shop.includes(getShipOffer(state,key).sources));
    assert.match(control(shop,'fleet-buy'),new RegExp('data-hull-type="'+key+'"'));
    assert.doesNotMatch(control(shop,'fleet-buy'),/disabled/);
  }
  assert.deepEqual(state,before);
});

test('all bay captions and previews count usable cells and every expansion preserves fleet cargo',()=>{
  for(const type of ['spinal','carrier','interceptor']){
    const state=funded(type);
    const npcId=getCommercialNpcs(state)[0].id;
    const cells=Array.from({length:80},(_,i)=>i).filter(i=>canExpandCell(state.ship,i));
    for(const count of [28,29,36,44,52]){
      while(28+(state.ship.expandedCells?.length||0)<count)assert.ok(upgrade(state,'grid',cells.shift()).ok);
      const stats=computeStats(state);
      const ui={page:'hangar',selected:null,rotation:0};
      const hangar=renderHangar({state,ui,stats});
      assert.ok(hangar.includes('格，共 '+count+' 格'));
      assert.ok(hangar.includes('格，共 64 格'));
      const trade=renderTradePage({state,stats,ui:{page:'trade',npcId,facility:'shop',tradeInspection:{},buy:[],sell:[]}});
      assert.ok(trade.includes('主格仓 · '+count+' 格'));
      assert.ok(renderBattleBay(state).includes('主格仓 · '+count+' 格'));
      assert.ok(page(state).includes('主仓 '+count+' 格 · 舰队货仓 8×8'));
      const yard=renderUpgradePage({state,stats,ui:{page:'upgrade'}});
      assert.ok(yard.includes('主格仓 <b>'+count+' 格'));
      const preview=renderUpgrade({state,key:'grid'});
      assert.equal([...preview.matchAll(/data-action="select-expansion"/g)].length,52-count);
      assert.match(control(preview,'buy-upgrade'),/disabled/);
      if(count===52){assert.match(preview,/已达上限/);break;}
      assert.ok(preview.includes('已选 0 格'));
      const selected=renderUpgrade({state,key:'grid',index:cells[0]});
      assert.ok(selected.includes('<strong>'+(count+1)+' 格'));
      assert.doesNotMatch(control(selected,'buy-upgrade'),/disabled/);
    }
  }
});

test('the shared hold includes its bottom-right item in hangar, trade, refit and loot',()=>{
  const state=funded();
  const armor=state.items.find(i=>i.type==='armor');
  assert.ok(placeCargoItem(state,armor.id,5,7,0).ok);
  const stats=computeStats(state);
  const ui={selected:null,rotation:0,refitSelected:armor.id,npcId:getCommercialNpcs(state)[0].id,facility:'shop',buy:[],sell:[]};
  for(const [gridId,html] of [
    ['cargo-grid',renderHangar({state,stats,ui:{...ui,page:'hangar'}})],
    ['own-trade-grid',renderTradePage({state,stats,ui:{...ui,page:'trade'}})],
    ['refit-cargo-grid',renderRefitPage({state,stats,ui:{...ui,page:'refit'}})],
    ['loot-cargo-grid',renderLoot({state,ui})],
  ]) {
    assert.ok(new RegExp('id="'+gridId+'"[^>]*data-cols="8" data-rows="8"').test(html),gridId);
    assert.ok(html.includes('grid-column:6/span 3;grid-row:8/span 1'),gridId);
  }
});

test('buying and upgrading display the selected type’s parts separately and reflect service restrictions',()=>{
  const state=funded('carrier');
  state.fleet.parts.carrier=0;
  const selected=()=>page(state,{fleetOffer:'carrier'});
  assert.match(control(selected(),'fleet-buy'),/disabled/);
  assert.ok(selected().includes(getShipOffer(state,'carrier').reason));
  assert.match(renderUpgrade({state,key:'scanner'}),/舰载机母舰零件/);
  assert.match(control(renderUpgrade({state,key:'scanner'}),'buy-upgrade'),/disabled/);
  state.fleet.parts.carrier=getUpgradeInfo(state,'scanner').parts;
  assert.doesNotMatch(control(renderUpgrade({state,key:'scanner'}),'buy-upgrade'),/disabled/);
  assert.match(control(selected(),'fleet-buy'),/disabled/);
  state.fleet.parts.carrier=10;
  state.map.currentId=state.map.nodes.find(n=>n.type!=='station').id;
  assert.match(control(selected(),'fleet-buy'),/disabled/);
  assert.match(selected(),/停靠空间站/);
});

test('fleet, purchase and upgrade panels all count parts moved to regular cargo',()=>{
  const state=funded('carrier');
  assert.ok(withdrawSpecial(state,'hull_part_carrier',19).ok);
  assert.equal(state.fleet.parts.carrier,1);
  assert.match(page(state),/舰载机母舰零件 <b>20<\/b>/);
  const shop=page(state,{fleetOffer:'carrier'});
  assert.match(shop,/舰载机母舰零件<\/small><b>20 \/ 3<\/b>/);
  assert.doesNotMatch(control(shop,'fleet-buy'),/disabled/);
  assert.match(renderUpgrade({state,key:'scanner'}),/舰载机母舰零件<\/small>[^]*20 \/ 1/);
});

test('duplicate models retain their own formation seats, equipment and repair controls',()=>{
  const state=funded();
  const [a,b,c]=Array.from({length:3},()=>buyShip(state,'guardian').shipId);
  toggleEscort(state,b);toggleEscort(state,a);
  state.fleet.ships[0].hull=15;
  const before=structuredClone(state),first=page(state,{shipId:a});
  assert.ok(control(first,'fleet-repair').includes('data-ship-id="'+a+'"'));
  assert.match(first,/撤下僚舰/);
  const placements=[...first.matchAll(/data-cell="(\d)" data-member="(\d)" data-ship-id="([^"]+)"/g)];
  assert.deepEqual(placements.map(([,cell,member,id])=>[cell,member,id]),[
    ['3','1',b],['5','2',a],['7','0',state.ship.id],
  ]);
  assert.match(first,/data-member="2"[^>]*aria-pressed="true"/);
  const third=page(state,{shipId:c});
  assert.equal((third.match(/data-action="formation-cell"[^>]* disabled/g)||[]).length,6);
  assert.doesNotMatch(third,/data-action="formation-(tactic|mode)"/);
  assert.match(control(third,'fleet-escort'),/disabled/);
  assert.doesNotMatch(control(third,'fleet-pilot'),/disabled/);
  assert.match(third,/护航位已满/);
  assert.doesNotMatch(third,/data-action="fleet-repair"/);
  assert.deepEqual(state,before);
});

test('fleet cargo remains in the same cells when a ship with a different silhouette becomes flagship',()=>{
  const state=funded(),shipId=buyShip(state,'energy').shipId;
  state.fleet.ships[0].hull=42;
  const item=state.items.find(i=>i.type==='armor');
  assert.ok(placeCargoItem(state,item.id,0,7,0).ok);
  const cargo=structuredClone(getCargoItems(state));
  const html=page(state,{shipId});
  assert.doesNotMatch(control(html,'fleet-pilot'),/disabled/);
  assert.match(html,/舰队货仓 8×8/);
  assert.doesNotMatch(control(html,'fleet-escort'),/disabled/);
  assert.doesNotMatch(control(html,'fleet-repair'),/disabled/);
  assert.ok(pilotShip(state,shipId).ok);
  assert.deepEqual(getCargoItems(state),cargo);
});

test('the fleet page shows a live formation with the flagship selected and keeps the yard return contextual',()=>{
  const state=funded('arsenal');
  const first=page(state);
  assert.match(first,/<h1>出战编队<\/h1>/);
  assert.equal((first.match(/data-action="formation-cell"/g)||[]).length,9);
  assert.equal((first.match(/data-member="/g)||[]).length,1);
  assert.match(first,/data-cell="7" data-member="0"[^>]*aria-pressed="true"/);
  assert.equal((first.match(/data-action="formation-tactic"/g)||[]).length,6);
  assert.equal((first.match(/data-action="formation-policy"/g)||[]).length,3);
  assert.doesNotMatch(first,/data-action="(fleet-tactics|formation-save|formation-mode)"/);
  assert.match(first,/出战 <b>1 \/ 3<\/b>待命 <b>0<\/b>/);
  assert.match(control(first,'context-help'),/data-topic="hulls"/);
  assert.doesNotMatch(first,/fleet-modal|data-action="visit-facility"|data-action="fleet-pilot"|data-action="fleet-escort"/);
  const yard=page(state,{facility:'yard',serviceOrigin:{page:'commercial'}});
  assert.match(yard,/data-action="service-return"[^]*返回船坞/);
  assert.doesNotMatch(yard,/返回星图/);
  assert.match(control(first,'fleet-offer'),/data-hull-type="arsenal"/);
  const stale=page(state,{shipId:'gone'});
  for(const action of ['fleet-outfit','fleet-upgrades']) {
    assert.ok(control(stale,action).includes('data-ship-id="'+state.ship.id+'"'));
  }
});

test('the grid and orders follow the roster selection, including a reserve awaiting deployment',()=>{
  const state=funded();
  const guard=buyShip(state,'guardian').shipId,waiting=buyShip(state,'carrier').shipId;
  toggleEscort(state,guard);
  state.fleet.orders={
    [guard]:{cell:1,tactic:'guard',abilityMode:'manual'},
    [state.ship.id]:{cell:6,tactic:'focus',abilityMode:'auto'},
  };
  state.fleet.manualEscortPolicy='independent';
  const before=structuredClone(state),active=page(state,{shipId:guard});
  assert.match(active,/data-cell="1" data-member="1"[^>]*aria-pressed="true"/);
  assert.match(active,/data-mode="manual" aria-pressed="true"/);
  assert.match(active,/data-tactic="guard" aria-pressed="true"/);
  assert.match(active,/data-policy="independent" aria-pressed="true"/);
  assert.match(active,/自动 · 僚舰 1 掩护 <strong>旗舰<\/strong>/);
  assert.match(active,/手操 · 僚舰 1 不执行掩护/);
  const reserve=page(state,{shipId:waiting});
  assert.match(reserve,/点选上方空格/);
  assert.doesNotMatch(reserve,/data-action="formation-cell"[^>]* disabled|data-action="formation-(tactic|mode)"/);
  assert.deepEqual(state,before);
});

test('formation order leads the roster and every ship can open its own outfit and upgrades',()=>{
  const state=funded();
  const standby=buyShip(state,'energy').shipId;
  const second=buyShip(state,'interceptor').shipId;
  const first=buyShip(state,'carrier').shipId;
  toggleEscort(state,first);
  toggleEscort(state,second);
  const before=structuredClone(state);
  const order=[state.ship.id,first,second,standby];
  for(const shipId of order){
    const html=page(state,{shipId});
    const roster=html.match(/<div class="fleet-roster"[^>]*>([\s\S]*?)<\/div>/)[1];
    assert.deepEqual([...roster.matchAll(/data-ship-id="([^"]+)"/g)].map(m=>m[1]),order);
    assert.ok(roster.includes('data-ship-id="'+shipId+'" aria-pressed="true"'));
    assert.match(html,/出战 <b>3 \/ 3<\/b>待命 <b>1<\/b>/);
    for(const action of ['fleet-outfit','fleet-upgrades']) {
      assert.ok(control(html,action).includes('data-ship-id="'+shipId+'"'));
      assert.doesNotMatch(control(html,action),/disabled/);
    }
  }
  const view=page(state,{shipId:standby});
  assert.match(control(view,'fleet-offer'),/data-hull-type="energy"/);
  const offers=page(state,{shipId:standby,fleetOffer:'assault'});
  assert.ok(offers.includes('data-action="fleet" data-ship-id="'+standby+'" aria-pressed="false"'));
  assert.match(control(offers,'fleet-buy'),/data-hull-type="assault"/);
  assert.doesNotMatch(offers,/data-action="formation-/);
  assert.doesNotMatch(offers,/data-action="fleet-(outfit|pilot|upgrades)"/);
  assert.deepEqual(state,before);
});

test('repairs quote only the selected hull and respect credit and port restrictions',()=>{
  const state=funded();
  const shipId=buyShip(state,'phase').shipId;
  state.fleet.ships[0].hull=100;
  state.fleet.ships[0].ship.name='<巡航&>';
  const view=()=>page(state,{shipId});
  assert.doesNotMatch(page(state),/data-action="fleet-repair"/);
  assert.match(control(view(),'fleet-repair'),/维修&lt;巡航&amp;&gt;号，26 信用点/);
  assert.doesNotMatch(view(),/<巡航&>/);
  state.credits=25;
  assert.match(control(view(),'fleet-repair'),/disabled/);
  assert.match(view(),/维修信用点不足/);
  state.credits=26;
  assert.doesNotMatch(control(view(),'fleet-repair'),/disabled/);
  state.map.currentId=state.map.nodes.find(n=>n.type!=='station').id;
  for(const action of ['fleet-repair','fleet-pilot','fleet-escort']) {
    assert.match(control(view(),action),/disabled/);
  }
  assert.match(view(),/停靠空间站/);
});
