import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/voyage.js';
import { renderCommercialPage } from '../src/ui/views/port.js';
import { renderShell } from '../src/ui/views/shell.js';
import { contactsAt } from '../src/location-access.js';

function visit(state,facility) {
  const ui={page:'commercial',facility};
  return renderShell({state,ui,content:renderCommercialPage({state,ui})});
}

test('only reachable destinations receive leaders on the painted port chart', () => {
  const state=createGame(42);
  const hub=visit(state);
  assert.match(hub,/src="\.\/src\/assets\/scenes\/port\.webp"/);
  assert.equal(hub.match(/class="facility-leader"/g).length,6);
  assert.equal(hub.match(/data-action="visit-facility"/g).length,4);
  assert.equal(hub.match(/data-action="contracts"/g).length,1);
  assert.equal(hub.match(/data-action="depart-port"/g).length,1);
  assert.doesNotMatch(hub,/data-action="npc-talk"/);
  state.encounter={};
  const locked=visit(state);
  assert.match(locked,/port-lock/);
  assert.doesNotMatch(locked,/facility-leader|data-action="(?:visit-facility|contracts|depart-port|npc-talk)"/);
});

test('port and facility titles share the top heading above the return button', () => {
  const state=createGame(42);
  const port=state.map.nodes.find(node=>node.id===state.map.currentId);
  for(const [facility,title] of [[undefined,port.name],['shop','商店街'],['market','自由集市'],['yard','船坞'],['arena','竞技场'],['gate','跃迁站']]){
    if(facility==='gate')state.map.currentId=state.map.nodes.find(node=>node.type==='gate').id;
    const html=visit(state,facility);
    const heading=html.match(/class="port-meta">\s*<div class="port-identity">[^]*?<h1>([^<]+)<\/h1>/);
    assert.equal(heading?.[1],title);
    assert.doesNotMatch(html,/facility-caption/);
    if(!facility){
      assert.doesNotMatch(html,/port-return/);
      continue;
    }
    const back=html.match(/class="facility-column">\s*<button class="btn port-return" data-action="([^"]+)"/);
    assert.equal(back?.[1],facility==='gate'?'return-flight':'nav',title);
    assert.ok(back.index>heading.index,title);
  }
});

test('the hub and both markets group their actions together and keep quotes separate from contacts', () => {
  const state=createGame(42);
  for(const facility of [undefined,'market','shop']){
    const html=visit(state,facility);
    assert.match(html,/class="scene-tools"[^]*data-action="market-report"[^]*data-action="context-help" data-topic="trade"/);
    assert.match(html,/aria-label="当地行情"[^]*特产供应[^]*高价收购/);
    if(facility)assert.match(html,/class="contact-rail"[^]*class="contact-list"[^]*<\/aside>[^]*aria-label="当地行情"/);
  }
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
