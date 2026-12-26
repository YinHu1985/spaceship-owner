import test from 'node:test';
import assert from 'node:assert/strict';
import { HULL_TYPES } from '../src/hull-types.js';
import { ENEMY_HULL_TYPES, ENEMY_MODELS } from '../src/enemy-types.js';
import { renderPlayerShip, drawPlayerShip } from '../src/player-art.js';
import { enemyArt } from '../src/enemy-art.js';
import { renderEnemyGuide } from '../src/enemy-guide.js';

const polygons = svg => [...svg.matchAll(/<polygon points="([^"]+)"/g)]
  .map(([,points])=>points.split(' ').map(p=>p.split(',').map(Number)));

test('all eight hull silhouettes are distinct independently of paint',()=>{
  const hulls=new Set();
  for(const [hullType,{name}] of Object.entries(HULL_TYPES)){
    const ship={hullType};
    const base=renderPlayerShip(ship),geometry=polygons(base);
    assert.ok(base.includes(name)&&base.includes(`data-hull-model="${hullType}"`));
    assert.doesNotMatch(base,/undefined|NaN|Infinity/);
    assert.deepEqual(geometry,polygons(renderPlayerShip({...ship,color:'amber'})));
    hulls.add(JSON.stringify(geometry[0]));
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
    const hostile=polygons(enemy),pilot=polygons(renderPlayerShip({hullType}));
    // Missile defense uses only circles and lines, so all polygons belong to the ship.
    const scale=pilot[0][0][1]/-hostile[0][0][1];
    assert.ok(scale>0&&scale<1);
    for(const [i,panel] of hostile.entries()){
      assert.equal(pilot[i].length,panel.length);
      for(const [j,[x,y]] of panel.entries()){
        const [px,py]=pilot[i][j];
        assert.ok(Math.abs(px-x*scale)<.001&&Math.abs(py+y*scale)<.001,model.id);
      }
    }
    // A flipped vertex can accidentally cover one of the engine nozzles.
    for(const [x,y] of hostile[0]){
      assert.ok(hostile[0].some(([u,v])=>u===-x&&v===y),model.id);
    }
  }
});
