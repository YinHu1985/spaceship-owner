import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/domain.js';
import { ARENA_OPPONENTS, createArenaRival } from '../src/arena-roster.js';
import { ARENA_SECONDS } from '../src/arena-combat.js';
import { canVisit } from '../src/location-access.js';
import { itemDisplayName } from '../src/item-presentation.js';
import { renderCommercialPage } from '../src/ui/views/port.js';

const view = (state,arenaOpponentId) => renderCommercialPage({
  state, ui:{ page:'commercial', facility:'arena', arenaOpponentId },
});
const launchButton = html => html.match(/<button[^>]*data-action="arena-start"[^>]*>/)?.[0];

test('the port chart links directly to the arena only while the station is accessible', () => {
  const state=createGame(42);
  assert.ok(canVisit(state,'arena'));
  assert.match(renderCommercialPage({state,ui:{page:'commercial'}}),/data-action="visit-facility" data-facility="arena"/);
  state.encounter={};
  assert.equal(canVisit(state,'arena'),false);
  assert.doesNotMatch(view(state),/data-facility="arena"|data-action="arena-start"/);
  state.encounter=null;
  state.map.currentId=state.map.nodes.find(node=>node.type==='gate').id;
  assert.equal(canVisit(state,'arena'),false);
  assert.doesNotMatch(view(state),/data-facility="arena"|data-action="arena-start"/);
});

test('the duelling preview follows the chosen rival, exposes real equipment and leaves both ships untouched', () => {
  const state=createGame(42);
  state.ship.name='<星港>';
  state.hull=3;
  const before=structuredClone(state);
  for(const opponent of ARENA_OPPONENTS) {
    const html=view(state,opponent.id);
    assert.equal(html.match(/data-action="arena-select"/g).length,ARENA_OPPONENTS.length);
    assert.ok(html.includes(`限时 ${ARENA_SECONDS} 秒`));
    assert.ok(html.includes('&lt;星港&gt;号'));
    assert.ok(html.includes(opponent.name+'号'));
    assert.ok(html.includes(opponent.description));
    assert.ok(launchButton(html).includes(`data-opponent="${opponent.id}"`));
    for (const item of createArenaRival(opponent.id).items) assert.ok(html.includes(itemDisplayName(item)));
    assert.doesNotMatch(html,/data-action="npc-talk"|data-action="rotate"|data-trade-id=/);
  }
  assert.deepEqual(state,before);
});

test('a stale selection falls back to the first ship and entry requires its actual fee', () => {
  const state=createGame(42),first=ARENA_OPPONENTS[0];
  state.credits=first.fee-1;
  const start=launchButton(view(state,'not-a-rival'));
  assert.ok(start.includes(`data-opponent="${first.id}"`));
  assert.match(start,/ disabled/);
  state.credits=first.fee;
  assert.doesNotMatch(launchButton(view(state)),/ disabled/);
});

test('arena entry offers the same flight modes and speeds before charging for the duel',()=>{
  const state=createGame(42);
  const render=autoPreferred=>renderCommercialPage({
    state,ui:{page:'commercial',facility:'arena',autoPreferred,battleSpeed:4},
  });
  const auto=render(true),manual=render(false);
  assert.match(auto,/data-mode="auto" aria-pressed="true"[^]*data-speed="4" aria-pressed="true"[^]*data-action="arena-start"/);
  assert.deepEqual([...auto.matchAll(/data-action="flight-speed" data-speed="(\d+)"/g)].map(m=>m[1]),['1','2','4']);
  assert.doesNotMatch(auto,/data-action="flight-speed"[^>]*disabled/);
  assert.match(manual,/data-mode="manual" aria-pressed="true"[^]*data-speed="1" aria-pressed="true"/);
  assert.equal(manual.match(/data-action="flight-speed"[^>]*disabled/g).length,3);
});
