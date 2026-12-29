import { COMBAT_STEP, COMBAT_HEIGHT, COMBAT_WIDTH } from './combat-world.js';
import { normalizeShipIdentity } from './ship-identity.js';

export const ARENA_SECONDS = 90;
export const ARENA_DAMAGE_SCALE = 1/3;
export const ARENA_HIT_RADIUS = 20;
// Preferred clearance for forward guns on a close pass, never a movement boundary.
export const ARENA_APPROACH_GAP = 96;
const ROUND_TICKS = Math.round(ARENA_SECONDS / COMBAT_STEP);

// Break mirrored pursuit. Gunships make close passes, carriers cross the
// target's line and guided racks can stay wide while the pilot dodges.
function rivalTactics(stats) {
  const guns=stats.weapons||[];
  const carrier=guns.length>0 && guns.every(w=>w.family==='drone');
  const guided=guns.length>0 && guns.every(w=>w.attackType==='missile');
  const close=guns.some(w=>w.attackType==='kinetic');
  const period=carrier?6:8;
  return (plan, elapsed)=>{
    // A scripted pass must not push the pilot back into a predicted hit.
    if(plan.evading||!plan.target)return plan;
    const pass=Math.sin(elapsed*Math.PI/period)**4;
    const offset=guided?Math.sin(elapsed*1.7)*86:carrier?Math.sin(elapsed)*90:0;
    const room=Math.max(0,plan.y-plan.target.y-ARENA_APPROACH_GAP);
    return { ...plan, x:plan.x+offset, y:plan.y-Math.min(room,pass*(close?204:carrier?156:75)) };
  };
}

/** Both pilots can traverse the whole field, each facing up in its own view.
 * Both volleys resolve before a knockout is decided. */
export function createArenaCombat(options, createFlight) {
  const { arena, stats, onUpdate } = options;
  const ship = normalizeShipIdentity(arena.ship);
  const ownMax = stats.maxHull, rivalMax = arena.stats.maxHull;
  const cpu = createFlight({
    stats:arena.stats, hull:rivalMax, autopilot:true,
    onEvent(event) {
      if (event.type === 'intercept' || event.type === 'intercept-hit') options.onEvent?.({
        ...event, y:COMBAT_HEIGHT-event.y, toY:COMBAT_HEIGHT-event.toY,
      });
    },
  }, {startX:COMBAT_WIDTH/2+110, steer:rivalTactics(arena.stats)});
  const self = createFlight({
    ...options, encounter:{}, hull:ownMax,
    onUpdate:data=>onUpdate?.(decorate(data)),
  }, {startX:COMBAT_WIDTH/2-110});
  const { duel:pilot, ...controls } = self, rival = cpu.duel;
  pilot.connect(rival);
  rival.connect(pilot);
  function sync() { pilot.sync(); rival.sync(); }
  sync();

  function scores() {
    return { own:pilot.hull()/ownMax, rival:rival.hull()/rivalMax };
  }
  function decorate(data) {
    const remote = cpu.snapshot();
    const seconds = Math.max(0, Math.ceil((ROUND_TICKS-data.simTick)*COMBAT_STEP));
    return { ...data, battleType:'arena', battleLabel:'竞技对战', wave:'对战 · '+ship.name+'号',
      scene:{...data.scene,name:'竞技场'}, progress:data.simTick/ROUND_TICKS,
      projectiles:{friendly:data.projectiles.friendly, hostile:remote.projectiles.friendly},
      arena:{seconds,ability:remote.ability, name:ship.name, level:arena.level, scores:scores(), hull:remote.hull, maxHull:rivalMax,
        shield:remote.shield, maxShield:remote.maxShield, energy:remote.energy, maxEnergy:remote.maxEnergy,
        shotsFired:remote.shotsFired, drones:remote.drones.length, aiLevel:remote.aiLevel, intercepted:remote.intercepted},
    };
  }
  function frame() {
    const data=self.frame();
    data.bullets.push(...rival.threats(true));
    data.arena={ability:rival.ability(),ship:{...ship}, seconds:Math.ceil((ROUND_TICKS-data.simTick)*COMBAT_STEP),
      fields:rival.fields().map(f=>({...f,y:COMBAT_HEIGHT-f.y,hostile:true})),
      drones:rival.drones().map(drone=>({...drone,y:COMBAT_HEIGHT-drone.y}))};
    return data;
  }
  function step(ticks=1) {
    if (!Number.isSafeInteger(ticks) || ticks<0) throw new RangeError('ticks must be a non-negative integer');
    let count=0;
    while (count<ticks) {
      const status=self.status();
      if (!status.alive || status.done || status.paused) break;
      // Observe the same pre-movement frame. Gun targeting uses both new positions.
      pilot.move(); rival.move(); sync();
      pilot.fire(); rival.fire();
      pilot.advance(); rival.advance(); sync();
      count++;
      const knockout=pilot.hull()<=0 || rival.hull()<=0;
      if (knockout || status.simTick+1>=ROUND_TICKS) {
        const result=scores();
        const draw=Math.abs(result.own-result.rival)<1e-9;
        pilot.finish(!draw && result.own>result.rival,{
          draw, arena:{scores:result, reason:knockout?'knockout':'time'},
        });
      }
    }
    return count;
  }
  return { ...controls, step, frame, snapshot:()=>decorate(self.snapshot()),
    destroy(){self.destroy();cpu.destroy();} };
}
