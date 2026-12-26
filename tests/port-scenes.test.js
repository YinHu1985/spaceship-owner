import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/voyage.js';
import { renderCommercialPage } from '../src/ui/views/port.js';
import { contactsAt } from '../src/location-access.js';

const visit = (state,facility) => renderCommercialPage({state,ui:{page:'commercial',facility}});

test('only reachable destinations receive leaders on the painted port chart', () => {
  const state=createGame(42);
  const hub=visit(state);
  assert.match(hub,/src="\.\/src\/assets\/scenes\/port\.webp"/);
  assert.equal(hub.match(/class="facility-leader"/g).length,5);
  assert.equal(hub.match(/data-action="visit-facility"/g).length,4);
  assert.match(hub,/data-action="contracts"/);
  assert.doesNotMatch(hub,/data-action="npc-talk"/);
  state.encounter={};
  const locked=visit(state);
  assert.match(locked,/port-lock/);
  assert.doesNotMatch(locked,/facility-leader|data-action="(?:visit-facility|contracts|npc-talk)"/);
});

test('a location requests just its own scene and retains the local radio contacts', () => {
  const state=createGame(42);
  for (const [facility,art] of [['shop','market'],['market','market'],['yard','yard'],['gate','gate']]) {
    if (facility==='gate') state.map.currentId=state.map.nodes.find(n=>n.type==='gate').id;
    const html=visit(state,facility);
    assert.deepEqual([...html.matchAll(/src="\.\/src\/assets\/scenes\/(\w+)\.webp"/g)].map(match=>match[1]),[art]);
    const contacts=[...html.matchAll(/data-action="npc-talk" data-npc="([^"]+)"/g)].map(match=>match[1]);
    assert.deepEqual(contacts,contactsAt(state,facility).map(npc=>npc.id));
  }
});
