import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/domain.js';
import { ARENA_OPPONENTS, createArenaRival } from '../src/arena-roster.js';
import { ARENA_SECONDS } from '../src/arena-combat.js';
import { shipArt } from '../src/art.js';
import { canVisit } from '../src/location-access.js';
import { itemDisplayName } from '../src/item-presentation.js';
import { renderCommercialPage } from '../src/ui/views/port.js';

const view = (state,arenaOpponentId) => renderCommercialPage({
  state, ui:{ page:'commercial', facility:'arena', arenaOpponentId },
});
const launchButton = html => html.match(/<button[^>]*data-action="arena-start"[^>]*>/)?.[0];
const selectedRivals = html => [...html.matchAll(/<button[^>]*data-action="arena-select"[^>]*>/g)]
  .filter(([tag])=>tag.includes('aria-pressed="true"'))
  .map(([tag])=>tag.match(/data-opponent="([^"]+)"/)?.[1]);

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

test('arena rivals share the contact list layout with ship thumbnails and duel-specific details', () => {
  const html=view(createGame(42));
  const roster=html.match(/<aside class="[^"]*\bcontact-rail\b[^"]*"[^]*?<\/aside>/)?.[0]||'';
  assert.match(roster,/contact-heading[^]*选择对手[^]*contact-list/);
  const cards=roster.match(/<button[^>]*data-action="arena-select"[^]*?<\/button>/g)||[];
  assert.equal(cards.length,ARENA_OPPONENTS.length);
  for(const opponent of ARENA_OPPONENTS) {
    const card=cards.find(row=>row.includes(`data-opponent="${opponent.id}"`));
    assert.ok(card,opponent.id);
    assert.match(card,/contact-person[^]*contact-face[^]*contact-copy/);
    assert.ok(card.includes(shipArt(createArenaRival(opponent.id).ship)),opponent.id);
    assert.ok(card.includes(opponent.name+'号'));
    assert.ok(card.includes(opponent.style));
    assert.match(card,new RegExp(`难度\\s*0?${opponent.level}\\b`));
  }
  assert.doesNotMatch(roster,/data-action="npc-talk"|data-npc=|交谈/);
});

test('the duelling preview follows the chosen rival, exposes real equipment and leaves both ships untouched', () => {
  const state=createGame(42);
  state.ship.name='<星港>';
  state.hull=3;
  const before=structuredClone(state);
  for(const opponent of ARENA_OPPONENTS) {
    const html=view(state,opponent.id);
    assert.equal(html.match(/data-action="arena-select"/g).length,ARENA_OPPONENTS.length);
    assert.deepEqual(selectedRivals(html),[opponent.id]);
    assert.ok(html.includes(`限时 ${ARENA_SECONDS} 秒`));
    assert.ok(html.includes('&lt;星港&gt;号'));
    assert.ok(html.includes(opponent.name+'号'));
    assert.ok(html.includes(opponent.description));
    assert.ok(launchButton(html).includes(`data-opponent="${opponent.id}"`));
    const loadout=html.match(/<ul aria-label="对手舰装">[^]*?<\/ul>/)[0];
    const previews=[...loadout.matchAll(/data-gear-preview="([^"]+)"/g)].map(([,encoded])=>JSON.parse(encoded.replaceAll('&quot;','"')));
    assert.doesNotMatch(loadout,/\stitle=/);
    for(const item of createArenaRival(opponent.id).items){
      assert.ok(loadout.includes(itemDisplayName(item)));
      assert.deepEqual(previews.find(p=>p.type===item.type)?.affixes,item.affixes);
    }
    assert.doesNotMatch(html,/data-action="npc-talk"|data-action="rotate"|data-trade-id=/);
  }
  assert.deepEqual(state,before);
});

test('a stale selection falls back to the first ship and entry requires its actual fee', () => {
  const state=createGame(42),first=ARENA_OPPONENTS[0];
  state.credits=first.fee-1;
  const html=view(state,'not-a-rival'),start=launchButton(html);
  assert.deepEqual(selectedRivals(html),[first.id]);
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
