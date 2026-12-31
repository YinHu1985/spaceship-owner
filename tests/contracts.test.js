import { worldSteps } from '../src/world-clock.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CATALOG, FLEET_CARGO, createGame, validateState, getContractBoard, getActiveContract, acceptContract,
  cancelContract, deliverContract, surveySite, autoArrangeCargo, discardItem, discardPendingLoot,
  moveTo, completeBattle, newSector, getTradePrice, getShop, transact, getStationProfile, getCommodityMarkets,
} from '../src/domain.js';
import { findRoute } from '../src/routes.js';
import { createOwnedItem } from '../src/item-instances.js';
import { dismantleItem } from '../src/refit.js';
import { NPC_REFRESH_STEPS } from '../src/npcs.js';
import { renderContractBoard, renderDockDispatch, renderTaskJournal } from '../src/ui/views/contracts.js';
import { renderNodeMenu } from '../src/ui/views/map-menu.js';
import { renderInitialPreview } from '../src/ui/views/hangar.js';
import { grantVisitAccess } from '../src/campaign-operations.js';
import { createSession } from '../src/ui/session.js';

const offer = (state, kind) => getContractBoard(state).offers.find(job => job.kind === kind);
const ok = result => assert.equal(result.ok, true, result.message);
function reload(state) {
  const copy = JSON.parse(JSON.stringify(state));
  assert.equal(validateState(copy), true);
  return copy;
}
function travel(state, target) {
  for (const id of findRoute(state.map, target.id).slice(1)) {
    ok(moveTo(state, id));
    if (state.encounter) ok(completeBattle(state, { victory:true, hull:120 }));
    if (state.pendingLoot.length) ok(discardPendingLoot(state));
  }
}

test('ports offer real, reachable routes with no local buy-and-deliver profit on every chart size', () => {
  for (const [mode, sizes] of [['sectors',[15,30,50,80]], ['single',[50,80,120]]]) {
    for (const sectorSize of sizes) {
      const state = createGame(301 + sectorSize, { mode, sectorSize });
      for (const node of state.map.nodes.filter(n => n.type === 'station')) {
        state.map.currentId = node.id;
        const before = JSON.stringify(state);
        const board = getContractBoard(state);
        assert.deepEqual(board.offers.slice(0,3).map(job => job.kind), ['freight','escort','purchase']);
        assert.ok(board.offers.some(job=>['mission','hunt'].includes(job.kind)));
        const [freight, escort, order] = board.offers;
        assert.ok(getStationProfile(node).specialties.includes(freight.type));
        assert.equal(freight.hops, findRoute(state.map, freight.destination.id).length - 1);
        assert.ok(!escort.site.finalBoss && escort.destination !== node);
        assert.equal(escort.hops, findRoute(state.map, escort.site.id).length +
          findRoute(state.map, escort.destination.id, escort.site.id).length - 2);
        assert.ok(getStationProfile(order.source).specialties.includes(order.type));
        assert.equal(order.hops, 2 * (findRoute(state.map, order.source.id).length - 1));
        assert.ok(order.credits > order.sourcePrice);
        assert.ok(order.credits > getTradePrice(state, order.type, 'sell'));
        assert.ok(order.credits < getTradePrice(state, order.type, 'buy'));
        assert.equal(JSON.stringify(state), before);
      }
    }
  }
});

test('freight keeps a protected physical parcel across saves and removes only that instance on delivery', () => {
  let state = createGame(101);
  const job = offer(state, 'freight');
  state.credits = 50000;
  const own = getShop(state,'commodity').find(item => item.type === job.type);
  const purchase = transact(state, { npcId:'commodity', buyIds:[own.id] });
  ok(purchase);
  ok(acceptContract(state, job.id));
  const id = getActiveContract(state).cargoId;
  assert.notEqual(id, purchase.bought[0].id);
  assert.ok(state.items.find(i => i.id === id).shipment);
  assert.deepEqual(getCommodityMarkets(state, state.items.find(i => i.id === id)), []);
  assert.equal(discardItem(state, id).ok, false);
  assert.equal(dismantleItem(state, id).ok, false);
  assert.equal(transact(state, { sellIds:[id] }).ok, false);
  assert.equal(deliverContract(state, job.id).ok, false);
  const parallel = offer(state,'escort');
  ok(acceptContract(state,parallel.id));
  assert.equal(acceptContract(state,parallel.id).ok,false);
  ok(autoArrangeCargo(state));
  state = reload(state);
  assert.equal(getActiveContract(state).cargoId, id);
  travel(state, job.destination);
  const credits = state.credits;
  const session = createSession({ state, repository:{ save:() => true } });
  const { receipt } = session.accept(deliverContract(state, job.id));
  assert.equal(receipt.title, '委托结算');
  assert.equal(receipt.gains.credits, job.credits);
  assert.equal(deliverContract(state, job.id).ok, false);
  assert.equal(state.credits, credits + job.credits);
  assert.deepEqual(state.items.filter(i => i.type === job.type).map(i => i.id), [purchase.bought[0].id]);
  assert.equal(getActiveContract(reload(state)).id,parallel.id);
  ok(cancelContract(state,parallel.id));
  assert.equal(getActiveContract(reload(state)), null);
});

test('full cargo rejects dispatch atomically and redirects to the bay', () => {
  const state = createGame(51);
  const job = offer(state, 'freight');
  state.items = state.items.filter(item => item.x !== null);
  for (let y = 0; y < state.cargo.height; y++) for (let x = 0; x < state.cargo.width; x++) {
    state.items.push({ ...createOwnedItem(state, 'refit_actuator'), cargoX:x, cargoY:y });
  }
  const before = structuredClone(state);
  assert.equal(offer(state, 'freight').full, true);
  const board=renderContractBoard(state);
  assert.match(board,/dispatch-bay/);
  assert.match(board,/<h2>港口委托<\/h2>[^]*class="dispatch-subhead"[^]*<div class="dispatch-list" role="region" aria-label="港口委托列表" tabindex="0">/);
  assert.equal(acceptContract(state, job.id).ok, false);
  assert.deepEqual(state, before);
  ok(acceptContract(state, offer(state, 'escort').id));
});

test('escort requires a survey before drop-off and resumes at the right step after load', () => {
  let state = createGame(101);
  const job = offer(state, 'escort');
  ok(acceptContract(state, job.id));
  assert.equal(surveySite(state, job.id).ok, false);
  travel(state, job.destination);
  const earlyArrival = renderNodeMenu(state, {}, job.destination);
  assert.match(earlyArrival, /先去勘测/);
  assert.doesNotMatch(earlyArrival, /data-action="deliver-contract"/);
  assert.equal(deliverContract(state, job.id).ok, false);
  travel(state, job.site);
  assert.match(renderDockDispatch(state), /开始勘测/);
  ok(surveySite(state, job.id));
  assert.equal(surveySite(state, job.id).ok, false);
  state = reload(state);
  assert.equal(getActiveContract(state).target.id, job.destination.id);
  travel(state, job.destination);
  ok(deliverContract(state, job.id));
});

test('procurement follows the actual stock, retargets on sale and consumes one unit at the issuer', () => {
  const state = createGame(201);
  state.credits = 100000;
  const job = offer(state, 'purchase');
  ok(acceptContract(state, job.id));
  assert.equal(deliverContract(state, job.id).ok, false);
  travel(state, job.source);
  const buy = () => transact(state, { npcId:'commodity', buyIds:[getShop(state,'commodity').find(item => item.type === job.type).id] });
  const result = buy();
  ok(result);
  assert.equal(result.net, job.sourcePrice);
  assert.equal(getActiveContract(state).target.id, job.originId);
  ok(transact(state, { npcId:'commodity', sellIds:[result.bought[0].id] }));
  assert.equal(getActiveContract(state).target.id, job.source.id);
  ok(buy());
  ok(buy());
  travel(state, job.origin);
  const credits = state.credits;
  ok(deliverContract(state, job.id));
  assert.equal(state.items.filter(item => item.type === job.type).length, 1);
  assert.equal(state.credits - credits, job.credits);
  assert.ok(job.credits > getTradePrice(state, job.type, 'sell'));
  assert.ok(job.credits < getTradePrice(state, job.type, 'buy'));
  assert.equal(offer(state, 'purchase'), undefined);
});

test('cancellation returns only the parcel, and board refresh invalidates stale buttons but not active jobs', () => {
  const state = createGame(111, { pressure:{preset:'off'} });
  const job = offer(state, 'freight');
  const start = structuredClone(state.items);
  ok(acceptContract(state, job.id));
  ok(cancelContract(state, job.id));
  assert.deepEqual(state.items, start);
  assert.equal(acceptContract(state, job.id).ok, false);
  const escort = offer(state, 'escort');
  ok(acceptContract(state, escort.id));
  const neighbor = state.map.nodes.find(n => findRoute(state.map, n.id).length === 2);
  for (let i = 0; i < NPC_REFRESH_STEPS; i++) travel(state, i % 2 ? job.origin : neighbor);
  assert.equal(getActiveContract(reload(state)).id, escort.id);
  ok(cancelContract(state, escort.id));
  const fresh = offer(state, 'freight');
  assert.notEqual(fresh.id, job.id);
  assert.equal(acceptContract(state, job.id).ok, false);
  ok(acceptContract(state, fresh.id));
  assert.equal(cancelContract(state, job.id).ok, false);
  assert.equal(getActiveContract(state).id, fresh.id);
});

test('a detour into another sector keeps the original destination, fee and parcel', () => {
  let state = createGame(306, { pressure:{preset:'off'} });
  const job = offer(state, 'freight');
  ok(acceptContract(state, job.id));
  travel(state, state.map.nodes.find(n => n.type === 'gate'));
  ok(newSector(state));
  state = reload(state);
  assert.equal(getActiveContract(state).sector, 1);
  assert.match(renderTaskJournal(state), /定位返程星门/);
  assert.equal(deliverContract(state, job.id).ok, false);
  ok(newSector(state));
  travel(state, job.destination);
  assert.equal(deliverContract(state, job.id).income.credits, job.credits);
});

test('locating a job in a higher sector points inward after a detour to the outer rim',()=>{
  const state=createGame(306,{pressure:{preset:'off'}});
  travel(state,state.map.nodes.find(n=>n.targetSector===2));
  ok(newSector(state));
  travel(state,state.map.nodes.find(n=>n.type==='station'));
  ok(acceptContract(state,offer(state,'freight').id));
  travel(state,state.map.nodes.find(n=>n.targetSector===1));
  ok(newSector(state));
  assert.equal(getActiveContract(state).sector,2);
  assert.match(renderTaskJournal(state),/定位内圈星门/);
});

test('occupation cannot reroll, upgrade or reprice any contract, including after the next board refresh', () => {
  const state = createGame(1, { pressure:{preset:'custom',graceSteps:1,intervalSteps:1} });
  const normal = structuredClone(state);
  normal.campaign.config.pressure.preset = 'off';
  for (const steps of [3, NPC_REFRESH_STEPS, 2 * NPC_REFRESH_STEPS]) {
    state.day = normal.day = steps + 1;
    assert.equal(getContractBoard(state).offers.length, 0);
    grantVisitAccess(state);
    const actual = getContractBoard(state);
    assert.ok(actual.offers.length>=4);
    assert.deepEqual(actual, getContractBoard(normal));
    const boardText = game => renderContractBoard(game).replace(/<[^>]*>/g, '');
    assert.equal(boardText(state), boardText(normal));
    assert.ok(actual.offers.every(job => Math.abs(job.difficulty-2)<=1));
  }
});

test('a new blockade requires victory and loot handling but does not change an accepted fee', () => {
  const state = createGame(1, { pressure:{preset:'custom',graceSteps:1,intervalSteps:1} });
  const job = offer(state, 'freight');
  assert.equal(job.hops, 2);
  assert.equal(job.difficulty,2);
  assert.match(renderContractBoard(state), /委托难度 2/);
  assert.doesNotMatch(renderContractBoard(state), /沦陷|占领|封锁/);
  ok(acceptContract(state, job.id));
  const route = findRoute(state.map, job.destination.id);
  const midway=state.map.nodes.find(n=>n.id===route[1]);
  travel(state,midway);
  // Use both protected hops before entering the now blockaded destination.
  ok(moveTo(state,route[0]));
  ok(moveTo(state,midway.id));
  assert.equal(state.campaign.invasion.passageUntil,worldSteps(state));
  ok(moveTo(state, job.destination.id));
  assert.equal(state.encounter.occupation, true);
  assert.equal(deliverContract(state, job.id).ok, false);
  ok(completeBattle(state, { victory:true, hull:120 }));
  assert.equal(deliverContract(state, job.id).ok, false);
  ok(discardPendingLoot(state));
  assert.equal(deliverContract(state, job.id).income.credits, job.credits);
});

test('cargo quotes match each port’s actual price, with no effect on NPC stock or visit status', () => {
  const state = createGame(28, { mode:'single', sectorSize:80 });
  const item = createOwnedItem(state, 'ore_titanium');
  const before = structuredClone(state);
  const markets = getCommodityMarkets(state, item);
  assert.ok(markets.length >= 4);
  const view = renderInitialPreview({ state, item });
  assert.match(view, /本区其他港口/);
  assert.equal(view.match(/data-action="locate-market"/g).length, 3);
  assert.deepEqual(state, before);
  for (const [index, {node,price,buyPrice,hops}] of markets.entries()) {
    const previous = markets[index - 1];
    assert.ok(!previous || previous.price > price || (previous.price === price && previous.hops <= hops));
    state.map.currentId = node.id;
    assert.equal(price, getTradePrice(state, item, 'sell'));
    assert.equal(buyPrice, getTradePrice(state, item, 'buy'));
  }
});

test('imports reject orphaned, duplicate or unprotected parcels and inconsistent board history', () => {
  const state = createGame(82);
  ok(acceptContract(state, offer(state, 'freight').id));
  const edits = [
    s => { delete s.contracts; },
    s => { s.contracts.active[0].parcelId = 'bogus'; },
    s => { s.contracts.taken.push(s.contracts.taken[0]); },
    s => { s.contracts.taken.push('1:n900:0:escort'); },
    s => { s.contracts.taken.push('1:n0:2:purchase'); },
    s => { delete s.items.at(-1).untradeable; },
    s => { s.pendingLoot.push({ ...s.items.pop(), cargoX:null, cargoY:null }); },
    s => { s.items[0].shipment = true; },
    s => {
      delete s.cargo;
      for (let i = 0; i < FLEET_CARGO.usable; i++) s.items.unshift(createOwnedItem(s, 'refit_actuator'));
    },
  ];
  for (const edit of edits) {
    const copy = structuredClone(state);
    edit(copy);
    assert.equal(validateState(copy), false, edit.toString());
  }
});
