import test from 'node:test';
import assert from 'node:assert/strict';
import { placeMapMenu } from '../src/ui/map-menu-placement.js';

const place = (x, y, options = {}) => placeMapMenu({
  width:800, height:500, anchor:{x,y}, menu:{width:180,height:100}, ...options,
});

test('the menu prefers the right, then flips left while keeping the arrow centered', () => {
  assert.deepEqual(place(400,250), {x:432,y:200,side:'right',offset:50});
  assert.deepEqual(place(600,250), {x:388,y:200,side:'left',offset:50});
  assert.deepEqual(place(400.5,250.5,{gap:18}), {x:418.5,y:200.5,side:'right',offset:50});
});

test('corner anchors stay visible and the arrow clears rounded corners', () => {
  for (const x of [0,800]) for (const y of [0,500]) {
    assert.deepEqual(place(x,y), {
      x:x ? 588 : 32, y:y ? 390 : 10, side:x ? 'left' : 'right', offset:y ? 88 : 12,
    });
  }
  for (const [x,y] of [[-1,100],[801,100],[200,-1],[200,501]]) assert.equal(place(x,y), null);
});

test('narrow viewports use vertical placement and clamp the arrow along the horizontal edge', () => {
  assert.deepEqual(place(150,180,{width:300}), {x:60,y:212,side:'bottom',offset:90});
  assert.deepEqual(place(200,400,{width:300}), {x:110,y:268,side:'top',offset:90});
  assert.deepEqual(place(50,180,{width:220}), {x:10,y:212,side:'bottom',offset:40});
});

test('the menu and arrow clear a fixed star name even on a narrow screen',()=>{
  const label={x:155,y:105,width:50,height:38};
  const options={width:360,height:520,menu:{width:252,height:210},gap:40,label};
  const below=place(180,90,options);
  assert.equal(below.side,'bottom');
  assert.ok(below.y>=label.y+label.height+9);
  assert.ok(below.y+options.menu.height<=options.height-10);
  const above=place(180,430,{...options,label:{...label,y:377}});
  assert.equal(above.side,'top');
  assert.ok(above.y+options.menu.height<=377-9);
  const right=place(400,250,{label:{x:430,y:241,width:68,height:18}});
  assert.equal(right.side,'right');
  assert.ok(right.x>=498+9);
  assert.equal(place(400,250).x,432,'hidden labels reserve no space');
});

test('low viewports preserve padding and shrink the gap only when required', () => {
  assert.deepEqual(place(300,65,{height:120}), {x:332,y:10,side:'right',offset:55});
  assert.deepEqual(place(150,130,{width:300,height:245}), {x:60,y:10,side:'top',offset:90});
  assert.deepEqual(place(800,500,{gap:5,padding:15}), {x:605,y:385,side:'left',offset:88});
  // Even when the anchor itself cannot be cleared, expose as much of it as possible.
  assert.deepEqual(place(110,80,{width:220,height:160}), {x:20,y:50,side:'bottom',offset:90});
});

test('the closest unobstructed position on the preferred edge keeps the arrow aligned', () => {
  const obstacles = [{x:450,y:186,width:40,height:32}];
  assert.deepEqual(place(400,250,{obstacles}), {x:432,y:218,side:'right',offset:32});
  const vertical = [{x:40,y:240,width:50,height:20}];
  assert.deepEqual(place(150,200,{width:300,obstacles:vertical}), {x:90,y:232,side:'bottom',offset:60});
});

test('blocking the arrow line switches sides, then falls back to the smallest overlap', () => {
  const east = {x:440,y:240,width:40,height:20}, west = {x:320,y:240,width:40,height:20};
  assert.equal(place(400,250,{obstacles:[east]}).side, 'left');
  assert.equal(place(400,250,{obstacles:[east,west]}).side, 'bottom');
  const obstacles = [{x:440,y:0,width:80,height:120},{x:320,y:0,width:10,height:120}];
  const options = {height:120,obstacles};
  assert.equal(place(400,60,options).side, 'left');
  assert.deepEqual(place(400,60,options), place(400,60,{...options,obstacles:[...obstacles].reverse()}));
});
