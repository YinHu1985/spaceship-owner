import { isGuidedMissile, weaponProjectilesPerShot } from './combat-guidance.js';
import { outsideIn, volleyAngles } from './combat-volley.js';

// Simulation runs at 60 Hz. Each ship has its own launch interlock.
export const MISSILE_GAP_TICKS = 6;

// Leave some free ticks for manual triggers. When the nominal fire rate
// exceeds the rail's capacity, pair rounds before shortening the interval.
function cadence(weapons, delayScale, reserveTicks) {
  let singles = 0, pairs = 0;
  for (const rack of weapons) {
    if (!isGuidedMissile(rack) || rack.mode === 'off') continue;
    const count = weaponProjectilesPerShot(rack);
    const rate = reserveTicks ? Math.floor(rack.reserve) / reserveTicks
      : 1 / (rack.intervalTicks * delayScale(rack) * (1 - (rack.linkBoost || 0)));
    singles += (count === 2 ? 1 : count) * rate;
    pairs += Math.ceil(count / 2) * rate;
  }
  const paired = singles * MISSILE_GAP_TICKS > .9;
  const gap = Math.floor(.9 / (paired ? pairs : singles));
  return { paired, gap: Math.max(1, Math.min(MISSILE_GAP_TICKS, gap)) };
}

// Only one committed volley per ship. Waiting launchers stay in the ordinary
// oldest-ready scheduler without spending energy or building a backlog.
export function createMissileSalvo(counts, launch) {
  let burst = null, nextTick = 0, singleIndex = 0;

  function readyTick() {
    if (!burst) return nextTick;
    return nextTick + Math.ceil((burst.angles.length - burst.index) / burst.size) * burst.gap;
  }
  function advance(tick) {
    if (!burst || tick < nextTick) return;
    const { rack, angles, size, gap, singleLane } = burst;
    const end = Math.min(burst.index + size, angles.length);
    while (burst.index < end) {
      const index = burst.index++, slot = outsideIn(index, angles.length);
      const lane = angles.length === 1 ? singleLane : 2 * slot / (angles.length - 1) - 1;
      counts.reserved--;
      launch(rack, index, angles[slot], lane);
    }
    nextTick = tick + gap;
    if (end === angles.length) burst = null;
  }
  function start(weapon, weapons, tick, elapsed, delayScale, reserveTicks) {
    const angles = volleyAngles(weapon, elapsed);
    const { paired, gap } = cadence(weapons, delayScale, reserveTicks);
    const burstGap = weapon.burstInterval ? Math.max(1,Math.round(weapon.burstInterval*60)) : gap;
    // Single-shot tubes on the same hull also form a fan, even though they
    // trigger independently. A lone rack alternates a shallower arc.
    let singleLane = 0;
    if (angles.length === 1) {
      const tubes = weapons.filter(w => isGuidedMissile(w) && w.mode !== 'off' && weaponProjectilesPerShot(w) === 1).length;
      const index = singleIndex++;
      singleLane = tubes > 1 ? 2 * outsideIn(index % tubes, tubes) / (tubes - 1) - 1 : (index % 2 ? .28 : -.28);
    }
    // Freeze the paid payload and side parity. The muzzle and targets are
    // sampled separately at the moment each missile leaves the ship.
    burst = { rack: { ...weapon }, angles, singleLane, index: 0, size: paired || angles.length === 2 ? 2 : 1, gap: Math.min(gap,burstGap) };
    counts.reserved += angles.length;
    advance(tick);
  }
  function cancel() {
    if (burst) counts.reserved -= burst.angles.length - burst.index;
    burst = null;
  }
  return { readyTick, advance, start, cancel };
}
