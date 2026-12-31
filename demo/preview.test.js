import test from 'node:test';
import assert from 'node:assert/strict';
import { createRange } from './range.js';
import { previewLibrary, previewVoyage } from './panels.js';

test('each weapon can take down the flagship and continue into the next wave', () => {
  for(const mode of ['all','beam','kinetic','missile','axial']) {
    const range=createRange(), {frame}=range;
    range.select(mode);
    let destroyed=false;
    for(let i=0;i<3600;i++) {
      range.advance();
      for(const e of range.drain()) {
        if(e.type==='enemy-destroyed' && e.boss) destroyed=true;
      }
      assert.ok(frame.bullets.length<100 && frame.impacts.length<100,mode);
      for(const b of frame.bullets) {
        assert.ok(Number.isFinite(b.x+b.y+b.vx+b.vy));
        if(b.friendly && mode!=='all') assert.equal(b.type,mode);
        if(b.trail) assert.ok(b.trail.length<=46);
      }
    }
    assert.ok(destroyed && frame.wave>1,mode);
  }
});

test('a manual shot lands at the chosen coordinates even after switching weapons', () => {
  const range=createRange();
  range.advance();
  range.strike(316,405);
  range.select('missile');
  for(let i=0;i<45;i++)range.advance();
  const hits=range.frame.impacts.filter(f=>f.kind==='blast' && f.size===125);
  assert.equal(hits.length,1);
  assert.deepEqual([hits[0].x,hits[0].y],[316,405]);
});

test('reloading the panel preview discards its private save slots', () => {
  const store=previewLibrary(), state=previewVoyage();
  assert.ok(store.write(state));
  assert.equal(store.latest().state.ship.name,state.ship.name);
  assert.equal(previewLibrary().latest(),null);
});
