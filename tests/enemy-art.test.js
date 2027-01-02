import test from 'node:test';
import assert from 'node:assert/strict';
import {enemyArt,drawEnemyHull,defenseBadgeArt} from '../src/enemy-art.js';
import {ENEMY_MODELS,ENEMY_RANKS} from '../src/enemy-types.js';
import {bossLayout,PART_NAMES} from '../src/boss-parts.js';

import { fleetMesh, enemyHullModel } from '../src/ui/views/fleet-models.js';
const geometry = svg => [...svg.matchAll(/<(?:polygon|polyline) points="([^"]+)"/g)].map(match=>match[1]).join('|');
const firstArrow=commands=>commands.findIndex(([op,x,y],i)=>{
  const left=commands[i-1],right=commands[i+1];
  return op==='lineTo'&&x===0&&left?.[0]==='moveTo'&&right?.[0]==='lineTo'&&
    left[1]<0&&left[1]===-right[1]&&left[2]===right[2]&&left[2]<y;
});

test('all hulls have distinct geometry which is unchanged by strength paint',()=>{
  const silhouettes=new Set();
  for(const model of Object.values(ENEMY_MODELS)){
    const base=enemyArt(model.id,0),signature=fleetMesh(enemyHullModel(model.id)).vertices.join();silhouettes.add(signature);
    assert.ok(base.includes(`aria-label="${model.name} · 常规涂装"`));
    assert.ok(base.includes(`data-enemy-model="${model.id}"`));
    for(const rank of ENEMY_RANKS){
      const variant=enemyArt(model.id,rank.index);
      assert.ok(variant.includes(`/fleet/enemy-${model.id}-${rank.index}.png`),'rank and hull must both match the texture');
    }
  }
  assert.equal(silhouettes.size,Object.keys(ENEMY_MODELS).length);
  assert.equal(enemyArt('nonexistent',999),enemyArt('dart',0));
});

test('ground units have no exhaust and aim their turret independently of the fixed chassis',()=>{
  for(const modelId of ['turret','crawler']){
    const base=enemyArt(modelId),aimed=enemyArt(modelId,0,{turretAngle:Math.PI/2});
    assert.doesNotMatch(base,/<path /,'ground hulls have no engine flame');
    assert.match(aimed,/data-enemy-turret="" transform="rotate\(-90\)"/);
    assert.equal(base.replace('rotate(0)','rotate(-90)'),aimed);
    assert.equal(fleetMesh(modelId).jets.length,0);
    const {ctx,commands,states}=context();
    drawEnemyHull(ctx,{modelId,rank:0,turretAngle:.5,aimAngle:.1,charge:.6},{quality:false});
    assert.deepEqual(commands.filter(c=>c[0]==='rotate'),[['rotate',-.5]]);
    assert.ok(firstArrow(commands)>0,'ground warning survives low quality');
    assert.equal(states.length,0);
  }
  assert.ok(fleetMesh('dart').jets.length,'flight hulls retain exhaust');
});

test('defense badges remain local, use matching shape legends, and do not recolor the hull',()=>{
  for(const [type,color]of [['beam','#7cf5ee'],['kinetic','#ffcb7b'],['missile','#ff857b']]){
    const svg=enemyArt('dart',4,{defenseType:type}),badge=defenseBadgeArt(type);
    assert.ok(svg.includes(`stroke="${color}"`));assert.ok(badge.includes(`stroke="${color}"`));
    assert.ok(svg.includes("enemy-dart-4.png"));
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
  const warning=firstArrow(commands);
  assert.ok(warning>0);
  const rotation=commands.slice(0,warning).reduce((sum,c)=>c[0]==='rotate'?sum+c[1]:sum,0);
  assert.ok(Math.abs(rotation+aimAngle)<1e-9);
});

test('guide and encounter preview show stock and rolled mounts with distinct functional silhouettes',()=>{
  const seen=new Map();
  for(const {id,boss} of Object.values(ENEMY_MODELS)){
    if(!boss)continue;
    const stock=bossLayout(id);
    const svg=enemyArt(id);
    const kinds=[...svg.matchAll(/data-boss-part="([^"]+)"/g)].map(m=>m[1]);
    assert.deepEqual(kinds,stock.map(p=>p.kind));
    for(const part of stock){
      assert.ok(svg.includes('/fleet/part-'+part.kind+'.png'));
      seen.set(part.kind,fleetMesh('part-'+part.kind).vertices.join());
    }
    assert.doesNotMatch(svg,/NaN|undefined|Infinity/);
  }
  assert.deepEqual([...seen.keys()].sort(),Object.keys(PART_NAMES).sort());
  assert.equal(new Set(seen.values()).size,seen.size);
  const change=bossLayout('bastion');
  Object.assign(change[3],{kind:'shield',tagged:true});
  const preview=enemyArt('bastion',4,{parts:change});
  assert.match(preview,/data-boss-part="shield"/);
  assert.match(preview,/fill="#ffe26f"/);
  assert.doesNotMatch(enemyArt('bastion'),/data-boss-part="shield"/);
  assert.doesNotMatch(enemyArt('bastion',0,{parts:[]}),/data-boss-part=/);
});

test('moving modules follow simulation coordinates and show local hit, health, salvage and destroyed states',()=>{
  for(const quality of [true,false]){
    const part={kind:'shield',x:126,y:54,dx:65,dy:0,hp:5,maxHp:10,r:18,tagged:true,hitAt:1};
    const enemy={modelId:'prism',parts:[part],x:100,y:100};
    const before=structuredClone(enemy);
    const live=context();
    drawEnemyHull(live.ctx,enemy,{elapsed:1.01,quality});
    assert.deepEqual(enemy,before);
    assert.equal(live.states.length,0);
    assert.ok(live.commands.some(([op,x,y])=>op==='translate'&&x===26&&y===-46));
    assert.ok(live.commands.some(([op,x,y,w])=>op==='fillRect'&&w===13));
    assert.ok(live.commands.some(([op,key,value])=>key==='fillStyle'&&value==='#ffffff90'));
    assert.ok(live.commands.some(([op,key,value])=>key==='fillStyle'&&value==='#ffe26f'));
    part.dead=true;
    const broken=context();
    drawEnemyHull(broken.ctx,enemy,{elapsed:2,quality});
    assert.equal(broken.states.length,0);
    assert.ok(!broken.commands.some(([op,key,value])=>value==='#ffe26f'||op==='fillRect'&&value===17));
    assert.match(enemyArt('prism',0,{parts:[part]}),/data-boss-part="broken"/);
  }
});

test('orrery array rotation follows simulation age even in low detail',()=>{
  const rotations=(age,elapsed,quality)=>{
    const {ctx,commands,states}=context();
    drawEnemyHull(ctx,{modelId:'orrery',age},{elapsed,quality});
    assert.equal(states.length,0);
    return commands.filter(([op])=>op==='rotate').map(([,angle])=>angle);
  };
  const first=rotations(1,1,true);
  assert.equal(first.length,1);
  assert.deepEqual(first,rotations(1,15,false));
  assert.notDeepEqual(first,rotations(2,15,false));
  const {ctx,commands}=context();
  drawEnemyHull(ctx,{modelId:'orrery',age:19,survivalPhase:'双星'},{quality:false});
  for(const center of [-86,86])assert.ok(commands.some(([op,x,y])=>op==='arc'&&x===center&&y===0));
});

test('fully fitted bosses keep finite, bounded drawing costs',()=>{
  for(const {id,boss} of Object.values(ENEMY_MODELS)){
    if(!boss)continue;
    const parts=bossLayout(id).map((p,i)=>({...p,hp:7,maxHp:10,tagged:i===0,hitAt:1}));
    const {ctx,commands,states}=context();
    drawEnemyHull(ctx,{modelId:id,parts,shield:15,charge:.9,combatPhase:2},{elapsed:1.05});
    assert.equal(states.length,0);
    assert.ok(commands.filter(([op])=>op==='beginPath').length<145,id);
    assert.ok(commands.every(call=>call.every(x=>typeof x!=='number'||Number.isFinite(x))),id);
  }
});

test('canvas hull rendering preserves enemy data and drawing state at both qualities',()=>{
  for(const model of Object.values(ENEMY_MODELS))for(const quality of [false,true]){
    const enemy={modelId:model.id,rank:5,defenseType:model.defenseType,shield:100,boss:model.boss,special:!model.boss,charge:.8,aimAngle:.3};
    const before=structuredClone(enemy),{ctx,commands,states}=context();
    drawEnemyHull(ctx,enemy,{elapsed:12.5,quality});
    assert.deepEqual(enemy,before);assert.equal(states.length,0);assert.equal(ctx.globalAlpha,1);
    assert.ok(commands.some(call=>call[0]==='style'&&call[1]==='fillStyle'&&call[2]===ENEMY_RANKS[5].body));
    assert.ok(commands.filter(call=>call[0]==='beginPath').length<65,'fixed small geometry budget per hull');
    if(['lancer','lance'].includes(model.id))assert.ok(firstArrow(commands)>0,'charge warning is visible at low quality too');
  }
});
