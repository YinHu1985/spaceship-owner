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
  const repairs=new Map(), health=new Map();
  function available(id,time) {return (repairs.get(id)??0)<=time;}
  function absorb(shot,time) {
    for(const drone of aircraft.values()) {
      if(!drone.deployed||!available(drone.id,time)||Math.hypot(shot.x-drone.x,shot.y-drone.y)>shot.r+10)continue;
      drone.hp-=shot.damage;
      health.set(drone.id,drone.hp);
      if(drone.hp<=0){
        drone.repairing=true;
        repairs.set(drone.id,time+4);
      }
      return true;
    }
    return false;
  }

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

  function update(player,elapsed,initial=false,targets=null) {
    if (!aircraft.size) return;
    // Keep the same lanes when skimming a wall. As the wing runs out of
    // lateral space, the pinned columns move ahead to clear the hull.
    const center = Math.max(left, Math.min(right, player.x));
    const top = Math.max(22, Math.min(H - 32 - span, player.y + 5 - span/2));
    for (let i=0; i<bays.length; i++) {
      const drone = aircraft.get(bays[i].id);
      if (!drone || (initial && drone.x!==undefined)) continue;
      if(!available(drone.id,elapsed)){drone.repairing=true;continue;}
      if(drone.repairing||repairs.has(drone.id)){
        repairs.delete(drone.id);
        health.delete(drone.id);
        drone.repairing=false;drone.hp=24;drone.x=player.x;drone.y=player.y;
      }
      const lane = droneLane(i);
      const phase = elapsed*2.4 + i*1.7;
      let x = center + lane + Math.sin(phase)*4;
      const fold = Math.max(0, Math.min(1, (58 - Math.abs(center + lane - player.x)) / 26));
      const clear = player.y > span + 84 ? player.y - span - 56 : player.y + 64;
      let y = top + (clear - top)*fold + Math.floor(i/COLUMNS)*36
        + (Math.abs(lane)-58)*.07 + Math.cos(phase)*3;
      if (initial) { drone.x=x; drone.y=y; continue; }
      // Only carrier sorties can leave formation or be shot down.
      if(targets?.length){
        const target=targets[i%targets.length];
        x=Math.max(18,Math.min(W-18,target.x+Math.sin(phase)*14));
        y=Math.min(H-35,target.y+(target.r||20)+95+18*(i%3));
        drone.hp??=health.get(drone.id)??24;
        drone.deployed=true;
      }else if(drone.deployed)drone.deployed=false;
      if(drone.deployed){
        const scale=Math.min(1,10/Math.max(1,Math.hypot(x-drone.x,y-drone.y)));
        drone.bank=Math.max(-1,Math.min(1,(x-drone.x)*scale/10));
        drone.x+=(x-drone.x)*scale;drone.y+=(y-drone.y)*scale;
        drone.flash=Math.max(0,drone.flash-1/6);
        continue;
      }
      const dx = (x-drone.x)*.23;
      drone.bank = Math.max(-1, Math.min(1, dx/7));
      drone.x += dx;
      drone.y += (y-drone.y)*.23;
      drone.flash = Math.max(0,drone.flash-1/6);
    }
  }
  return {
    sync, update, absorb, available,
    get:id=>aircraft.get(id),
    snapshot:()=>Array.from(aircraft.values()).filter(d=>!d.repairing).map(drone=>({...drone})),
  };
}
