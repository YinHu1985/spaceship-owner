import { COMBAT_WIDTH as W, COMBAT_HEIGHT as H } from './combat-world.js';

export const DRONE_MUZZLE_Y = -11;
export const isDrone = weapon => weapon.family === 'drone' || weapon.type === 'drone'
  || (typeof weapon.type === 'string' && weapon.type.startsWith('drone_'));
const COLUMNS = 10;
const distance = column => 58 + Math.floor(column / 2) * 34;
export const droneLane = index => (index % 2 ? 1 : -1) * distance(index % COLUMNS);

// Positions are part of the fixed-step world. A gun and its drawing always
// share the same origin, including manual shots between simulation steps.
export function createDroneWing() {
  let bays = [], aircraft = new Map();
  let left, right, span;

  function sync(weapons, player, elapsed) {
    // Reserve the slots of switched-off bays so a mode change cannot reshuffle the wing.
    bays = weapons.filter(isDrone);
    const columns = Math.min(bays.length, COLUMNS);
    if (!columns) { aircraft.clear(); return; }
    left = 20 + distance(columns - 1);
    right = columns === 1 ? W : W - 20 - distance(columns - 2);
    span = Math.floor((bays.length - 1) / COLUMNS) * 36;
    const active = new Map();
    for (const bay of bays) {
      if (bay.mode !== 'off') active.set(bay.id, aircraft.get(bay.id) || { id:bay.id, bank:0, flash:0 });
    }
    aircraft = active;
    update(player,elapsed,true);
  }

  function update(player,elapsed,initial=false) {
    if (!aircraft.size) return;
    // Keep the same lanes when skimming a wall. As the wing runs out of
    // lateral space, the pinned columns move ahead to clear the hull.
    const center = Math.max(left, Math.min(right, player.x));
    const top = Math.max(22, Math.min(H - 32 - span, player.y + 5 - span/2));
    for (let i=0; i<bays.length; i++) {
      const drone = aircraft.get(bays[i].id);
      if (!drone || (initial && drone.x!==undefined)) continue;
      const lane = droneLane(i);
      const phase = elapsed*2.4 + i*1.7;
      const x = center + lane + Math.sin(phase)*4;
      const fold = Math.max(0, Math.min(1, (58 - Math.abs(center + lane - player.x)) / 26));
      const clear = player.y > span + 84 ? player.y - span - 56 : player.y + 64;
      const y = top + (clear - top)*fold + Math.floor(i/COLUMNS)*36
        + (Math.abs(lane)-58)*.07 + Math.cos(phase)*3;
      if (initial) { drone.x=x; drone.y=y; continue; }
      // Soft follow and a little bank on course changes. No independent hitbox.
      const dx = (x-drone.x)*.23;
      drone.bank = Math.max(-1, Math.min(1, dx/7));
      drone.x += dx;
      drone.y += (y-drone.y)*.23;
      drone.flash = Math.max(0,drone.flash-1/6);
    }
  }
  return {
    sync, update,
    get:id=>aircraft.get(id),
    snapshot:()=>Array.from(aircraft.values(), drone=>({...drone})),
  };
}
