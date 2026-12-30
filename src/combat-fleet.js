import { MAX_ESCORTS } from './fleet-rules.js';
import { COMBAT_WIDTH as W, COMBAT_HEIGHT as H } from './combat-world.js';
import { normalizeShipIdentity } from './ship-identity.js';

// Portrait, loadout, input and damage belong to each pilot. The encounter,
// enemy list, shots and reward stream are advanced once by the flagship.
export function escortPilots(entries) {
  const pilots=[],seen=new Set();
  if(!Array.isArray(entries))return pilots;
  for(const entry of entries){
    if(pilots.length>=MAX_ESCORTS)break;
    const {ship,stats,hull}=entry||{};
    if(typeof ship?.id!=='string'||!ship.id||seen.has(ship.id)||!stats||!Array.isArray(stats.weapons)||
      !(hull>0)||stats.hullType!==ship.hullType)continue;
    seen.add(ship.id);
    const identity={...normalizeShipIdentity(ship),id:ship.id};
    // Hand control is temporary. Never rewrite the stored manual/hotkey modes.
    const weapons=stats.weapons.map(w=>({...w,id:ship.id+'/'+w.id,
      mode:w.mode==='off'?'off':'auto',tactical:w.behavior==='emp'&&w.mode==='manual'}));
    const side=pilots.length%2===0?-1:1;
    const pointDefenses=stats.pointDefenses?.map(gun=>({...gun,id:ship.id+'/'+gun.id}));
    pilots.push({ship:identity,stats:{...stats,weapons,pointDefenses},hull,side});
  }
  return pilots;
}

// Preferred station is part of the AI's scoring, never a post-processing
// override of an evasive move. The three gun lines can focus one target
// without bringing all hulls to the same point.
export function escortStation(side,leader){
  return {
    x:Math.min(W*.85, Math.max(W*.15, W*(.5+side*.25)+(leader.x-W*.5)*.25)),
    y:H*(side<0 ? .595 : .71),
  };
}

export function fleetPressure(size,swarm,pressure,finalEncounter=false) {
  // The same blockade and station face every fleet. Only the friendly
  // projectile budget needs room for the additional pilots.
  const extra=finalEncounter?0:size;
  // Leave room for the preceding patrol's last rounds while a commander
  // or the station opens fire. Avoid cutting off the right half of a row.
  const hostileLimit=finalEncounter?320:208+extra*32+Math.round((swarm?128:32)*pressure);
  return {
    waveExtra:1+extra,
    waveLimit:(swarm?10:8)+extra,
    patrolLimit:(swarm?36:27)+extra*5+Math.floor(pressure*4),
    interval:1-.055*extra,
    volleyInterval:1-.055*extra,
    hostileLimit,
    friendlyLimit:240+size*112,
  };
}
