import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/game.js';
import { renderShipConfigurations } from '../src/ship-config-ui.js';

const buttonFor=(html,key)=>html.match(new RegExp(`<button[^>]*data-configuration="${key}"[^>]*>[\\s\\S]*?<\\/button>`))?.[0];

test('shipyard exposes three concrete layouts and keeps the current configuration inactive',()=>{
 const state=createGame(81),before=structuredClone(state),html=renderShipConfigurations(state);
 assert.equal((html.match(/data-configuration-card=/g)||[]).length,3);
 assert.match(buttonFor(html,'balanced'),/disabled/);
 assert.match(buttonFor(html,'balanced'),/当前构型/);
 assert.match(html,/主格仓：当前 8 × 7，52 格；切换后 8 × 5，36 格/);
 assert.match(html,/货仓：当前 8 × 6，48 格；切换后 8 × 8，64 格/);
 assert.match(html,/主格仓：当前 8 × 7，52 格；切换后 8 × 9，68 格/);
 assert.match(html,/货仓：当前 8 × 6，48 格；切换后 8 × 4，32 格/);
 assert.deepEqual(state,before,'rendering cannot move equipment or change its configuration');
});

test('a shrinking preview names the blocking warehouse and explains the disabled switch',()=>{
 const state=createGame(82),html=renderShipConfigurations(state),freight=buttonFor(html,'freight');
 assert.match(freight,/disabled/);
 assert.match(freight,/aria-describedby="configuration-reason-freight"/);
 assert.match(html,/id="configuration-reason-freight"[^>]*>[^<]*主仓/);
 assert.match(html,/请先自行移动、卸载或丢弃/);
 assert.doesNotMatch(buttonFor(html,'combat'),/disabled/,'a fitting alternative remains actionable');
});

test('capacity previews include retained expansion levels rather than repeating base sizes',()=>{
 const state=createGame(83);state.ship.upgrades.grid=2;state.ship.gridHeight=9;
 const html=renderShipConfigurations(state);
 assert.match(html,/主格仓：当前 8 × 9，68 格；切换后 8 × 7，52 格/);
 assert.match(html,/主格仓：当前 8 × 9，68 格；切换后 8 × 11，84 格/);
 assert.match(html,/货仓：当前 8 × 6，48 格；切换后 8 × 4，32 格/);
});

test('encounter and pending collection restrictions remain visible on noncurrent layouts',()=>{
 const state=createGame(84);state.encounter={};
 let html=renderShipConfigurations(state);
 assert.match(buttonFor(html,'combat'),/disabled/);
 assert.match(html,/遭遇期间无法切换构型/);
 state.encounter=null;state.pendingLoot=[{...state.items[0],id:'pending',x:null,y:null,cargoX:null,cargoY:null}];
 html=renderShipConfigurations(state);
 assert.match(buttonFor(html,'combat'),/disabled/);
 assert.match(html,/请先处理待收取物品/);
});
