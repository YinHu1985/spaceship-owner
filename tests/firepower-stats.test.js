import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/voyage.js';
import { createOwnedItem } from '../src/item-instances.js';
import { hullDimensions, MAX_GRID_LEVEL } from '../src/ship-config.js';
import { canPlace } from '../src/ship-layout.js';
import { computeStats } from '../src/ship-stats.js';
import { previewLoadout } from '../src/loadout-preview.js';

const round = value => Math.round(value * 10000) / 10000;

function loadout(...layout) {
  const state = createGame(71);
  state.ship.upgrades.grid=MAX_GRID_LEVEL;
  state.ship.gridHeight=hullDimensions(state.ship.hullType,MAX_GRID_LEVEL).main.height;
  state.items = layout.map(([type,x,y,source]) => createOwnedItem(state,type,x,y,0,source));
  assert.ok(state.items.every(item => item.x===null || canPlace(state,item,item.x,item.y)));
  return state;
}

test('rates use each active weapon’s own cadence and one shared energy budget, regardless of available charge', () => {
  const state = loadout(
    ['beam',1,1], ['drone',3,1], ['cannon',1,4], ['missile',4,4,{mode:'manual'}],
    ['missile_red',6,2,{mode:'off'}], ['railgun_red',null,null],
  );
  const stats = computeStats(state);
  assert.equal(stats.energy,0);
  assert.equal(stats.beamDps,18/.25+15/.3);
  assert.equal(stats.kineticDps,13/.32);
  assert.equal(stats.missileDps,60/1.2);
  assert.equal(stats.autoDps,stats.beamDps+stats.kineticDps);
  assert.equal(stats.totalDps,stats.autoDps+stats.missileDps);
  assert.equal(stats.fireEnergyPerSecond,9.7);
  assert.equal(stats.totalEnergyPerSecond,round(9.7+4/1.2));
  assert.equal(stats.maxShotCost,4);
  for(const item of state.items)item.mode='off';
  const disabled = computeStats(state);
  for(const key of ['beamDps','missileDps','kineticDps','autoDps','totalDps','totalEnergyPerSecond','maxShotCost','fireEnergyPerSecond']){
    assert.equal(disabled[key],0,key);
  }
});

test('the beam lance ticks for its entire duration, EMP hits one boss, and neither drains battery charge', () => {
  const stats = computeStats(loadout(['siegebeam',1,1], ['emp',4,1,{mode:'auto'}]));
  assert.equal(stats.autoDps,180/60);
  assert.equal(stats.beamDps,round(30*20/45+180/60));
  assert.equal(stats.totalDps,stats.beamDps);
  assert.equal(stats.beam,30+180,'single impact display remains independent of the cycle average');
  assert.equal(stats.maxShotCost,0);
  assert.equal(stats.totalEnergyPerSecond,0);
});

test('spread and combined missile salvos count every projectile but charge only once, while ripples ignore target caps', () => {
  const stats = computeStats(loadout(
    ['beam',1,1], ['beam_ripple_purple',2,1],
    ['cannon',4,1], ['kinetic_spread_green',5,1],
    ['missile',2,4], ['missile_salvo_green',1,4], ['missile_side_blue',4,4],
  ));
  assert.equal(stats.beamDps,round(18/.325));
  assert.equal(stats.kineticDps,round(13*.6*3/.432));
  assert.equal(stats.missileDps,round((27*3+60)/1.587));
  assert.equal(stats.totalEnergyPerSecond,round(1.26/.325+1.08/.432+7.6/1.587));
  assert.equal(stats.maxShotCost,7.6);
  assert.equal(stats.totalDps,stats.autoDps);
  assert.equal(stats.totalEnergyPerSecond,stats.fireEnergyPerSecond);
});

test('a placement preview uses refit, adjacency and AI bonuses without changing the loadout', () => {
  const state = loadout(
    ['beam',1,1,{enhancements:{power:1,cooldown:2,efficiency:5}}],
    ['ai_advanced',5,1], ['battery',null,null],
  );
  const original = structuredClone(state);
  const result = previewLoadout(state,state.items[2].id,{x:2,y:1});
  assert.ok(result.ok);
  assert.equal(result.before.totalDps,round(19.44*1.25/.225));
  assert.equal(result.after.totalDps,round(19.44*1.2*1.25/.225));
  assert.equal(result.after.maxShotCost,.882);
  assert.equal(result.after.totalEnergyPerSecond,round(.882/.225));
  assert.equal(result.after.energy,100);
  assert.deepEqual(state,original);
});
