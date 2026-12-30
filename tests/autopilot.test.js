import test from 'node:test';
import assert from 'node:assert/strict';
import { planAutopilot, autopilotDecisionTicks } from '../src/autopilot.js';

const pilot = { x: 360, y: 750, hull: 120, energy: 100 };
const shipStats = { beam: 21.6, kinetic: 13, missile: 0, maxHull: 120, energy: 100,
  weapons: [{ attackType: 'beam', damage: 21.6 }, { attackType: 'kinetic', damage: 13 }] };
const boss = { x: 360, y: 150, r: 62, hp: 720, maxHp: 720, boss: true, type: 'beam', shield: 125, shieldReduction: 5, armorReduction: 0, antiAirReduction: 0 };
const incoming = { x: 360, y: 615, vx: 0, vy: 210, r: 4, type: 'beam', friendly: false };
const scene = { player: pilot, stats: shipStats, enemies: [boss], bullets: [incoming], pickups: [], speed: 260, width: 720, height: 900, tick: 600 };
function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.freeze(value); for (const child of Object.values(value)) deepFreeze(child); }
  return value;
}

test('an explicit level zero requests manual control from the planner', () => {
  const plan = planAutopilot({ ...scene, level: 0 });
  assert.deepEqual(plan, { x: pilot.x, y: pilot.y, decision: '手动驾驶', target: null, path: [] });
});

test('all pilots align an active wing gun when it is the only automatic forward fire', () => {
  const drone = { family:'drone', attackType:'beam', mode:'auto', damage:15 };
  const missile = { family:'missile', attackType:'missile', mode:'auto', damage:60 };
  const target = { x:360, y:150, hp:25, r:19 };
  for (const level of [1,2,3]) {
    const plan = weapons => planAutopilot({level,player:pilot,width:scene.width,height:scene.height,enemies:[target],stats:{weapons}});
    const left = plan([drone,missile]);
    assert.equal(left.x,418);
    assert.deepEqual(left.target,{x:360,y:150});
    assert.equal(plan([{...drone,mode:'off'},drone]).x,302);
    assert.equal(plan([{...drone,autonomous:true},drone]).x,302);
    assert.equal(plan([{...drone,autonomous:true},missile]).x,pilot.x);
    assert.equal(plan([drone,...shipStats.weapons]).x,360);
  }
});

test('all AI tiers are deterministic and do not mutate observed state', () => {
  const input = deepFreeze(structuredClone(scene));
  for (const level of [1, 2, 3]) for(const testAutopilot of [false,true]) {
    const first = planAutopilot({ ...input, level, testAutopilot });
    for (let i = 0; i < 4; i++) assert.deepEqual(planAutopilot({ ...input, level, testAutopilot }), first);
    const previous = deepFreeze(structuredClone(first));
    assert.deepEqual(planAutopilot({ ...input, level, previous, testAutopilot }), planAutopilot({ ...input, level, previous, testAutopilot }));
  }
  assert.deepEqual(input, scene);
});

test('test pilot retains the original early prediction and two-segment route planning', () => {
  const assisted = planAutopilot({ ...scene, level: 1, testAutopilot:true });
  assert.equal(assisted.x, pilot.x);
  for (const level of [2, 3]) {
    const plan = planAutopilot({ ...scene, level, testAutopilot:true });
    assert.ok(Math.abs(plan.x - pilot.x) > 50);
    assert.match(plan.decision, /弹道/);
  }
  assert.ok(planAutopilot({...scene,level:3,testAutopilot:true}).path.length>1);
});

test('normal pilot has bounded attention and shorter forecasts while AI upgrades improve its reaction rate', () => {
  assert.ok(autopilotDecisionTicks(1)>autopilotDecisionTicks(2));
  assert.ok(autopilotDecisionTicks(2)>autopilotDecisionTicks(3));
  for(const level of [1,2,3]){
    assert.ok(autopilotDecisionTicks(level)>autopilotDecisionTicks(level,true));
    assert.equal(autopilotDecisionTicks(level,true),6);
  }
  for(const level of [2,3]){
    assert.equal(planAutopilot({...scene,level}).x,pilot.x,'distant fire is outside the short planning horizon');
    const close=planAutopilot({...scene,level,bullets:[{...incoming,y:690}]});
    assert.notEqual(close.x,pilot.x,'near threats still trigger real evasive movement');
    assert.ok(close.path.length<=1,'normal pilot commits to one movement at a time');
  }
});

test('predictive steering avoids an isolated approaching bullet at the real ship speed', () => {
  for (const level of [2, 3]) {
    const player = { ...pilot }, bullet = { ...incoming };
    let previous = null, closest = Infinity;
    for (let tick = 0; tick < 80; tick++) {
      if (tick % autopilotDecisionTicks(level) === 0) previous = planAutopilot({ ...scene, level, tick, player, bullets: [bullet], previous });
      const dx = previous.x - player.x, dy = previous.y - player.y;
      const distance = Math.hypot(dx, dy), factor = Math.min(1, 260 / 60 / (distance || 1));
      player.x += dx * factor; player.y += dy * factor;
      bullet.x += bullet.vx / 60; bullet.y += bullet.vy / 60;
      closest = Math.min(closest, Math.hypot(player.x - bullet.x, player.y - bullet.y));
    }
    assert.ok(closest > 16, `level ${level} should not intersect the bullet`);
  }
});

test('level three chooses a target vulnerable to the installed weapon class', () => {
  const enemies = [
    { x: 300, y: 200, hp: 80, shield: 50, r: 25, shieldReduction: 15, armorReduction: 0 },
    { x: 420, y: 200, hp: 80, shield: 50, r: 25, shieldReduction: 0, armorReduction: 15 },
  ];
  const beam = planAutopilot({ ...scene, level: 3, bullets: [], enemies, stats: { ...shipStats, beam: 30, kinetic: 0, weapons: [{ attackType: 'beam', damage: 30 }] } });
  const kinetic = planAutopilot({ ...scene, level: 3, bullets: [], enemies, stats: { ...shipStats, beam: 0, kinetic: 30, weapons: [{ attackType: 'kinetic', damage: 30 }] } });
  assert.equal(beam.target.x, 420);
  assert.equal(kinetic.target.x, 300);
  const switched = planAutopilot({ ...scene, level: 3, bullets: [], enemies, stats: { ...shipStats, weapons: [
    { attackType: 'beam', damage: 30, mode: 'manual' }, { attackType: 'kinetic', damage: 10000, mode: 'off' },
  ] } });
  assert.equal(switched.target.x, 420, 'disabled weapons do not bias target selection, while an enabled manual weapon remains available to aim');
});

test('level three seeks useful nearby supplies and ignores supplies when already full', () => {
  const pickups = [{ x: 230, y: 710, type: 'hull', life: 6 }];
  const injured = planAutopilot({ ...scene, level: 3, bullets: [], player: { ...pilot, hull: 35 }, pickups });
  const healthy = planAutopilot({ ...scene, level: 3, bullets: [], pickups });
  assert.ok(injured.x < pilot.x);
  assert.match(injured.decision, /回收/);
  assert.ok(Math.abs(healthy.x - pilot.x) < Math.abs(injured.x - pilot.x));
});

test('dense observations and border positions produce finite bounded goals', () => {
  const bullets = Array.from({ length: 360 }, (_, i) => ({ x: i * 47 % 720, y: i * 73 % 900, vx: (i % 5 - 2) * 35, vy: 180 + i % 50, r: 4, type: i % 3 ? 'kinetic' : 'missile', friendly: i % 4 === 0 }));
  for (const level of [1, 2, 3]) for (const [x, y] of [[35, 80], [685, 848], [360, 750]]) {
    const plan = planAutopilot({ ...scene, level, bullets, player: { ...pilot, x, y } });
    assert.ok(Number.isFinite(plan.x) && plan.x >= 35 && plan.x <= 685);
    assert.ok(Number.isFinite(plan.y) && plan.y >= 80 && plan.y <= 848);
    for (const point of plan.path) assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y));
  }
});

test('a pilot 31 units outside a locked beam continues clearing it before re-aligning',()=>{
  for(const phase of ['locked','firing'])for(const side of [-1,1]){
    const player={...pilot,x:boss.x+side*(36+31)};
    const hazards=[{phase,x:boss.x,y:boss.y,width:72}];
    const plan=planAutopilot({...scene,player,hazards,level:3,bullets:[]});
    assert.ok((plan.x-player.x)*side>0);
  }
});
