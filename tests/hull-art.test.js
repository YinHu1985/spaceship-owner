import test from 'node:test';
import assert from 'node:assert/strict';
import { HULL_TYPES } from '../src/hull-types.js';
import { ENEMY_HULL_TYPES, ENEMY_MODELS } from '../src/enemy-types.js';
import { renderPlayerShip, drawPlayerShip } from '../src/player-art.js';
import { enemyArt } from '../src/enemy-art.js';
import { renderEnemyGuide } from '../src/enemy-guide.js';

import { fleetMesh, enemyHullModel, hullFinish } from '../src/ui/views/fleet-models.js';
import { createRasterizer } from '../src/ui/views/fleet-raster.js';

const render=createRasterizer();
function outline(id,color){
  const {pixels}=render(fleetMesh(id),hullFinish(color),{},96,166);
  return pixels.filter((_,i)=>i%4===3).join('');
}

test('all eight hull silhouettes are distinct independently of paint',()=>{
  const hulls=new Set();
  for(const [hullType,{name}] of Object.entries(HULL_TYPES)){
    const ship={hullType};
    const base=renderPlayerShip(ship),geometry=outline(hullType,"teal");
    assert.ok(base.includes(name)&&base.includes(`data-hull-model="${hullType}"`));
    assert.doesNotMatch(base,/undefined|NaN|Infinity/);
    assert.equal(geometry,outline(hullType,'amber'));
    hulls.add(geometry);
    const pathCount=detail=>{
      let count=0;
      const ctx=new Proxy({}, {get:(_,key)=>(...args)=>{
        assert.ok(args.every(Number.isFinite),hullType);
        if(key==='beginPath')count++;
        if(key==='lineTo'||key==='moveTo'){
          assert.ok(Math.abs(args[0])<=37&&args[1]>=-44&&args[1]<=58,hullType);
        }
      }});
      drawPlayerShip(ctx,ship,{detail,thrust:1.5});
      return count;
    };
    const full=pathCount(true);
    assert.ok(full<80&&pathCount(false)<full,hullType);
  }
  assert.equal(hulls.size,8);
});

test('all six command ships share the precise pilot chassis beneath their breakable fittings',()=>{
  const guide=renderEnemyGuide(1,{embedded:true});
  for(const model of Object.values(ENEMY_MODELS).filter(m=>m.boss)){
    const enemy=enemyArt(model.id,3,{parts:[],defenseType:'missile'});
    if(model.major){
      assert.doesNotMatch(enemy,/data-hull-model=/);
      continue;
    }
    const hullType=ENEMY_HULL_TYPES[model.id];
    assert.ok(enemy.includes(`data-hull-model="${hullType}"`),model.id);
    assert.ok(guide.includes(`class="enemy-guide-class">${HULL_TYPES[hullType].name}</span>`));
    assert.strictEqual(fleetMesh(enemyHullModel(model.id)),fleetMesh(hullType));
    assert.ok(enemy.includes('enemy-'+model.id+'-3.png'));
    assert.ok(!enemy.includes('data-boss-part'));
  }
});
