import test from 'node:test';
import assert from 'node:assert/strict';
import { updateSurvival, SURVIVAL_TICKS } from '../src/combat-survival.js';
import { fleetPressure } from '../src/combat-fleet.js';
import { COMBAT_WIDTH as W, COMBAT_HEIGHT as H, COMBAT_STEP as STEP } from '../src/combat-world.js';

const entrance = 90;
const lifetime = entrance + SURVIVAL_TICKS;
const ship = () => ({ x:W/2, y:-100, hp:3000, maxHp:3000 });

function simulate(difficulty, options = {}) {
  const boss = ship(), live = [], rows = [], sequence = [], phases = new Set();
  const pilotY=options.pilotY??H-120;
  let peak = 0;
  for (let tick = 1; tick <= lifetime; tick++) {
    boss.y += (145 - boss.y) * 1.7 * STEP;
    boss.suppressed = options.suppress?.(tick);
    if (options.hit === tick) boss.hp -= boss.maxHp / 5;
    const emitBullet = b => {
      assert.ok(b.barrage && b.r === 5 && b.life > 0 && b.life < 5);
      assert.ok(b.type === 'kinetic' || b.type === 'beam');
      if (b.pattern === 'curtain') {
        assert.equal(boss.survivalPhase, '星门');
        assert.ok(boss.gateWidth >= 128);
        assert.ok(Math.abs(b.x - boss.gateX) >= boss.gateWidth / 2);
      }
      sequence.push({ tick, ...b });
      live.push(b);
    };
    const hp = boss.hp;
    updateSurvival(boss, { difficulty, enemyScale:1, emitBullet });
    phases.add(boss.survivalPhase);
    peak = Math.max(peak, live.length);
    if (tick <= entrance) {
      assert.equal(boss.hp, hp);
      assert.equal(sequence.length, 0);
      assert.equal(boss.survivalTicks, SURVIVAL_TICKS);
    } else {
      assert.equal(boss.survivalTicks, lifetime-tick);
      assert.ok(boss.hp < hp && boss.hp >= 0);
    }
    const near = [];
    for (let i = live.length - 1; i >= 0; i--) {
      const b = live[i];
      b.x += b.vx * STEP;
      b.y += b.vy * STEP;
      b.life -= STEP;
      if (b.life <= 0) live.splice(i,1);
      else if (Math.abs(b.y - pilotY) < 24) near.push({x:b.x,dy:b.y - pilotY});
    }
    rows.push(near);
    if (!boss.hp) break;
  }
  return { boss, peak, sequence, rows, phases:[...phases] };
}

test('array overload takes a fixed time, can end early and never regenerates damage', () => {
  const full = simulate(1), damaged = simulate(1,{hit:300});
  assert.deepEqual(full.phases, ['阵列展开','旋臂','星门','双星']);
  assert.equal(full.boss.hp, 0);
  assert.equal(full.boss.survivalTicks, 0);
  assert.equal(full.rows.length, 1590);
  assert.equal(damaged.rows.length, lifetime - SURVIVAL_TICKS / 5);
  assert.equal(damaged.boss.hp, 0);
});

test('suppression erases only the affected volleys without deferring them or pausing overload', () => {
  const suppress = tick => tick % 300 < 120;
  const full = simulate(10), emp = simulate(10, {suppress});
  assert.equal(full.rows.length, emp.rows.length);
  assert.deepEqual(emp.sequence, full.sequence.filter(b => !suppress(b.tick)));
  assert.deepEqual(emp.phases, full.phases);
});

// Search possible commands on a single horizontal line, not a 2D teleport grid.
// A base ship can commit to a direction for 18 ticks (0.3 s) at a time.
// Rather than only checking at endpoints, reserve a 24px radius
// around each passing shot at every tick, well beyond the 10px hit distance.
function reachablePositions(rows) {
  let starts = new Set([W/2]);
  for (let t = 0; t < rows.length; t += 18) {
    const next = new Set(), duration = Math.min(18, rows.length - t);
    for (const start of starts) {
      for (const speed of [-160,0,160]) {
        const end = start + speed * duration * STEP;
        if (end < 32 || end > W-32) continue;
        let clear = true;
        for (let j = 0; j < duration; j++) {
          const x = start + speed * (j+1) * STEP;
          if (rows[t+j].some(p => (p.x - x) ** 2 + p.dy ** 2 < 24 ** 2)) { clear = false; break; }
        }
        if (clear) next.add(end);
      }
    }
    starts = next;
  }
  return starts;
}

test('all density tiers leave a steerable route at base speed without exhausting the solo projectile budget', () => {
  const {hostileLimit}=fleetPressure(0,false,0);
  const minimum={spiral:400,curtain:240,binary:400};
  let previousPeak=0;
  for (const difficulty of [1,5,10]) {
    const {sequence,peak} = simulate(difficulty);
    // Count before despawn, without subtracting any hits, EMPs or interception.
    assert.ok(peak >= 160 && peak > previousPeak && peak < hostileLimit, 'no volley may be clipped');
    previousPeak=peak;
    for(const pattern of Object.keys(minimum)){
      const count=sequence.filter(b=>b.pattern===pattern).length;
      assert.ok(count>minimum[pattern],pattern+' density at difficulty '+difficulty);
      minimum[pattern]=count;
    }
    for(const pilotY of [H-60,H-120,H-200]){
      const {rows}=simulate(difficulty,{pilotY});
      assert.ok(reachablePositions(rows).size > 0, 'unreachable at difficulty '+difficulty+' and y='+pilotY);
      assert.ok(rows.some(row => row.some(p => Math.hypot(p.x - W / 2,p.dy) < 10)));
    }
  }
});
