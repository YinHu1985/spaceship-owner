import test from 'node:test';
import assert from 'node:assert/strict';
import {gridPoint,pointerToCell,grabOffset,dragPlacement,occupiedCell,rotateGrab} from '../src/grid-pointer.js';

const metrics={left:113.5,top:227.25,cellWidth:42,cellHeight:42,columnGap:3,rowGap:3,columns:8,rows:7};
const close=(actual,expected)=>{assert.ok(Math.abs(actual.x-expected.x)<1e-9,`${actual.x} != ${expected.x}`);assert.ok(Math.abs(actual.y-expected.y)<1e-9,`${actual.y} != ${expected.y}`);};

test('cell targeting excludes padding, between-cell gaps, and the outer border',()=>{
  assert.deepEqual(pointerToCell(metrics,114,228),{x:0,y:0});
  assert.deepEqual(pointerToCell(metrics,113.5+45*6+21,227.25+45*4+21),{x:6,y:4});
  assert.equal(pointerToCell(metrics,113,228),null);
  assert.equal(pointerToCell(metrics,114,227),null);
  assert.equal(pointerToCell(metrics,113.5+42,228),null);
  assert.equal(pointerToCell(metrics,114,227.25+43),null);
  assert.equal(pointerToCell(metrics,113.5+45*7+42,228),null);
  assert.equal(pointerToCell(metrics,114,227.25+45*6+42),null);
});

test('grabbing the bottom-right of a module preserves its origin through jitter and whole-cell movement',()=>{
  const origin={x:2,y:1},x=metrics.left+45*4+32,y=metrics.top+45*3+17;
  const grab=grabOffset(metrics,x,y,origin);
  close(grab,{x:2+32/45,y:2+17/45});
  assert.deepEqual(dragPlacement(metrics,x,y,grab),origin);
  assert.deepEqual(dragPlacement(metrics,x+6,y-5,grab),origin);
  assert.deepEqual(dragPlacement(metrics,x+45,y+90,grab),{x:3,y:3});
  assert.deepEqual(dragPlacement(metrics,x-90,y-45,grab),{x:0,y:0});
  assert.deepEqual(dragPlacement(metrics,x-180,y-90,grab),{x:-2,y:-1},'out-of-board drops remain invalid instead of clamping');
});

test('grab and drop remain stable with scaled cells and changed screen geometry',()=>{
  const scaled={...metrics,left:19.5,top:61.125,cellWidth:21,cellHeight:21,columnGap:1.5,rowGap:1.5};
  const origin={x:3,y:2},grab={x:1.4,y:2.7};
  const x=scaled.left+(origin.x+grab.x)*22.5,y=scaled.top+(origin.y+grab.y)*22.5;
  close(grabOffset(scaled,x,y,origin),grab);
  assert.deepEqual(dragPlacement(scaled,x,y,grab),origin);
  assert.deepEqual(dragPlacement(scaled,x+22.5,y-45,grab),{x:4,y:0});
  close(gridPoint(scaled,x,y),{x:4.4,y:4.7});
});

test('irregular footprints reject empty corners and rotate the held tile with the footprint',()=>{
  const shape=[[0,0],[0,1],[1,1],[0,2]];
  assert.equal(occupiedCell(shape,1,0),false);assert.equal(occupiedCell(shape,1,1),true);assert.equal(occupiedCell(shape,.5,1),false);
  const grab={x:1.25,y:1.75};
  close(rotateGrab(shape,grab),{x:1.25,y:1.25});
  close(rotateGrab(shape,grab,2),{x:.75,y:1.25});
  close(rotateGrab(shape,grab,4),grab);
  close(rotateGrab(shape,grab,-1),rotateGrab(shape,grab,3));
  assert.deepEqual(shape,[[0,0],[0,1],[1,1],[0,2]],'geometry calculations do not mutate equipment');
});

test('rotation preserves within-cell fractions with different axis sizes and gaps',()=>{
  const rectangular={...metrics,cellWidth:36,cellHeight:28,columnGap:4,rowGap:7};
  const shape=[[0,0],[0,1],[1,1],[0,2]],ratioX=.9,ratioY=.8;
  const grab={x:1+.25*ratioX,y:1+.75*ratioY};
  const rotated=rotateGrab(shape,grab,1,rectangular);
  close(rotated,{x:1+.25*ratioX,y:1+.25*ratioY});
  const rotatedShape=shape.map(([x,y])=>[2-y,x]);
  close(rotateGrab(rotatedShape,rotated,3,rectangular),grab);
});

test('invalid geometry cannot silently produce a usable placement',()=>{
  for(const invalid of [null,{...metrics,cellWidth:0},{...metrics,columnGap:-1},{...metrics,left:NaN}]){
    assert.equal(gridPoint(invalid,1,1),null);assert.equal(pointerToCell(invalid,1,1),null);assert.equal(dragPlacement(invalid,1,1,{x:0,y:0}),null);
  }
  assert.equal(grabOffset(metrics,NaN,0,{x:0,y:0}),null);
  assert.equal(dragPlacement(metrics,0,0,{x:Infinity,y:0}),null);
  assert.equal(rotateGrab([], {x:0,y:0}),null);
});
