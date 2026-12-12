import test from 'node:test';
import assert from 'node:assert/strict';
import {enemyArt,drawEnemyHull,defenseBadgeArt} from '../src/enemy-art.js';
import {ENEMY_MODELS,ENEMY_RANKS} from '../src/enemy-types.js';

const geometry = svg => [...svg.matchAll(/<(?:polygon|polyline) points="([^"]+)"/g)].map(match=>match[1]).join('|');

test('all seventeen hulls have distinct geometry which is unchanged by strength paint',()=>{
  const silhouettes=new Set();
  for(const model of Object.values(ENEMY_MODELS)){
    const base=enemyArt(model.id,0),signature=geometry(base);silhouettes.add(signature);
    assert.ok(base.includes(`aria-label="${model.name} · 常规涂装"`));
    assert.ok(base.includes(`data-enemy-model="${model.id}"`));
    for(const rank of ENEMY_RANKS){
      const variant=enemyArt(model.id,rank.index);
      assert.equal(geometry(variant),signature,'strength must never choose a different hull');
      assert.ok(variant.includes(`fill="${rank.body}"`),'rank tint must cover actual hull panels');
    }
  }
  assert.equal(silhouettes.size,17);
  assert.equal(geometry(enemyArt('nonexistent',999)),geometry(enemyArt('dart',0)));
});

test('ground units have no exhaust and aim their turret independently of the fixed chassis',()=>{
  for(const modelId of ['turret','crawler']){
    const base=enemyArt(modelId),aimed=enemyArt(modelId,0,{turretAngle:Math.PI/2});
    assert.doesNotMatch(base,/<path /,'ground hulls have no engine flame');
    assert.match(aimed,/data-enemy-turret="" transform="rotate\(-90\)"/);
    assert.equal(geometry(base),geometry(aimed),'aiming rotates the mount, not the chassis geometry');
    const {ctx,commands,states}=context();
    drawEnemyHull(ctx,{modelId,rank:0,turretAngle:.5,aimAngle:.1,charge:.6},{quality:false});
    assert.deepEqual(commands.filter(c=>c[0]==='rotate'),[['rotate',-.5]]);
    assert.ok(commands.some(c=>c[0]==='setLineDash'&&c[1]?.[0]===3),'ground warning survives low quality');
    assert.equal(states.length,0);
  }
  assert.match(enemyArt('dart'),/<path /,'flight hulls retain exhaust');
});

test('defense badges remain local, use matching shape legends, and do not recolor the hull',()=>{
  for(const [type,color]of [['beam','#7cf5ee'],['kinetic','#ffcb7b'],['missile','#ff857b']]){
    const svg=enemyArt('dart',4,{defenseType:type}),badge=defenseBadgeArt(type);
    assert.ok(svg.includes(`stroke="${color}"`));assert.ok(badge.includes(`stroke="${color}"`));
    assert.ok(svg.includes(`fill="${ENEMY_RANKS[4].body}"`));
    assert.ok(geometry(svg).endsWith(geometry(badge)));
  }
  const depleted=enemyArt('prism',0,{defenseType:'beam',shieldActive:false});
  assert.ok(depleted.includes('opacity="0.45"'));
  assert.ok(!depleted.includes('stroke="#7cf5ee55"'),'depleted shield removes its surrounding bubble');
  assert.equal(defenseBadgeArt('unknown'),'');
});

function context(){
  const commands=[],states=[],state={globalAlpha:1};
  const ctx=new Proxy(state,{get(target,key){
    if(key in target)return target[key];
    if(key==='save')return()=>states.push({...target});
    if(key==='restore')return()=>{const saved=states.pop();for(const key of Object.keys(target))delete target[key];Object.assign(target,saved);};
    return(...args)=>commands.push([key,...args]);
  },set(target,key,value){target[key]=value;commands.push(['style',key,value]);return true;}});
  return {ctx,commands,states};
}

test('the lance warning points along the locked shot even when the hull banks',()=>{
  const heading=1.3,aimAngle=.28;
  const {ctx,commands}=context();
  ctx.rotate(heading);
  drawEnemyHull(ctx,{modelId:'lancer',rank:0,heading,aimAngle,charge:.9,r:17},{quality:false});
  const warning=commands.findIndex(c=>c[0]==='setLineDash');
  assert.ok(warning>0);
  const rotation=commands.slice(0,warning).reduce((sum,c)=>c[0]==='rotate'?sum+c[1]:sum,0);
  assert.ok(Math.abs(rotation+aimAngle)<1e-9);
});

test('canvas hull rendering preserves enemy data and drawing state at both qualities',()=>{
  for(const model of Object.values(ENEMY_MODELS))for(const quality of [false,true]){
    const enemy={modelId:model.id,rank:5,defenseType:model.defenseType,shield:100,boss:model.boss,special:!model.boss,charge:.8,aimAngle:.3};
    const before=structuredClone(enemy),{ctx,commands,states}=context();
    drawEnemyHull(ctx,enemy,{elapsed:12.5,quality});
    assert.deepEqual(enemy,before);assert.equal(states.length,0);assert.equal(ctx.globalAlpha,1);
    assert.ok(commands.some(call=>call[0]==='style'&&call[1]==='fillStyle'&&call[2]===ENEMY_RANKS[5].body));
    assert.ok(commands.filter(call=>call[0]==='beginPath').length<65,'fixed small geometry budget per hull');
    if(['lancer','lance'].includes(model.id))assert.ok(commands.some(call=>call[0]==='setLineDash'&&call[1]?.[0]===3),'charge warning is visible at low quality too');
  }
});
