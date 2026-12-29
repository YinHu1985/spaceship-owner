import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, bindWeapon, toCargo } from '../src/game.js';
import { renderWeaponHotbar, renderWeaponBindings, weaponKey } from '../src/weapon-controls.js';
import { renderCargoGrid } from '../src/cargo-ui.js';
import { createOwnedItem } from '../src/item-instances.js';

test('shortcuts accept physical QERT and ignore repeats, modifiers, IME composition and text fields',()=>{
  for(const key of ['q','e','r','t'])assert.equal(weaponKey({key:key.toUpperCase()}),key);
  assert.equal(weaponKey({key:'й',code:'KeyQ'}),'q');
  for(const patch of [{repeat:true},{isComposing:true},{ctrlKey:true},{altKey:true},{metaKey:true},{shiftKey:true},{target:{closest:()=>({})}}])assert.equal(weaponKey({key:'q',...patch}),null);
  assert.equal(weaponKey({key:'w'}),null);
});

test('hotbar follows instance bindings, renders four touch controls and leaves cargo weapons inert',()=>{
  const state=createGame(91),gift=createOwnedItem(state,'emp',6,1);
  state.items.push(gift);
  assert.equal(bindWeapon(state,'q',gift.id).ok,true);
  const before=JSON.stringify(state),html=renderWeaponHotbar(state);
  assert.equal((html.match(/data-action="hotkey-fire"/g)||[]).length,4);
  assert.ok(html.includes(`data-slot="q" data-module-id="${gift.id}"`));
  assert.ok(html.includes('电磁脉冲发生器'));assert.equal(JSON.stringify(state),before);
  assert.equal(bindWeapon(state,'t',gift.id).ok,true);
  const controls=renderWeaponBindings(state,gift);assert.ok(controls.includes(`data-slot="t" data-module-id="${gift.id}" aria-pressed="true"`));
  assert.match(html,/aria-keyshortcuts="Space" data-hint="[^"]+"/);
  assert.match(controls,/data-hint="解除绑定"/);
  assert.doesNotMatch(html+controls,/\stitle=/);
  assert.equal(toCargo(state,gift.id).ok,true);
  assert.ok(renderWeaponHotbar(state).includes('货仓中'));assert.equal(renderWeaponBindings(state,gift),'');
});

test('untradeable cargo remains visible with a non-sale label and disabled interaction marker',()=>{
  const state=createGame(92),gift=createOwnedItem(state,'emp',6,1,0,{untradeable:true});
  state.items.push(gift);
  assert.ok(toCargo(state,gift.id).ok);
  const html=renderCargoGrid({items:[gift],interaction:'trade',side:'sell',prices:{[gift.id]:999}});
  assert.ok(html.includes('aria-disabled="true"'));assert.ok(html.includes('禁止出售'));
  assert.ok(html.includes(gift.id));assert.ok(!html.includes('>999</small>'));
});
