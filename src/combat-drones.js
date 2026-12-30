import { CATALOG } from './catalog.js';
import { COMBAT_WIDTH as W, COMBAT_HEIGHT as H } from './combat-world.js';
import { createDroneGuidance, flyTo } from './combat-drone-guidance.js';

export const DRONE_MUZZLE_Y = -11;
export const isDrone = weapon => (weapon.family??CATALOG[weapon.model??weapon.type]?.family)==='drone';
const COLUMNS = 10;
const ROW_GAP = 36;
const PILOT_GAP = 37;
const DEPTH = {drone_bomber:-140,drone_fighter:-68,drone_sniper:56};
const clamp = (n, min, max) => Math.max(min, Math.min(max,n));
const distance = column => 58 + Math.floor(column / 2) * 34;
export const droneLane = index => (index % 2 ? 1 : -1) * distance(index % COLUMNS);

function releaseTarget(drone) {
  if (drone.targetId == null) return;
  drone.targetId = null;
  drone.trackX = null;
  drone.returning = true;
}

// Damped tracking at 60 Hz. Keep a little momentum through a turn, but
// don't store up a huge overshoot when recalling a distant carrier sortie.
function follow(drone, x, y, player, homeX, ahead, rowOffset) {
  const dx = x - drone.x, dy = y - drone.y;
  const agility=drone.cruise?drone.cruise/(320/60):1;
  drone.vx = Math.abs(dx) > 36 ? dx*.23*agility : drone.vx*.60 + dx*.095*agility;
  drone.vy = Math.abs(dy) > 75 ? dy*.23*agility : drone.vy*.66 + dy*.069*agility;
  // Stop the inside wing sliding across the pilot on a hard reversal.
  const nextX = drone.x + drone.vx;
  drone.x = Math.abs(dx)>36 ? nextX : clamp(nextX,homeX-21,homeX+21);
  drone.x = clamp(drone.x, 14, W - 14);
  // Ease into the wall fold without pushing into neighbouring columns.
  let nextY = drone.y + drone.vy;
  const side = Math.abs(drone.x - player.x);
  if (side < PILOT_GAP && Math.abs(dy) < 180) {
    const rise = Math.sqrt(PILOT_GAP*PILOT_GAP - side*side) + rowOffset;
    const lifted = ahead ? Math.min(nextY, player.y-rise) : Math.max(nextY, player.y+rise);
    nextY = clamp(lifted,drone.y-12,drone.y+12);
  }
  drone.y = clamp(nextY, 16, H - 16);
  drone.bank += (clamp(drone.vx/5, -1, 1) - drone.bank)*.32;
}

// Positions are part of the fixed-step world. A gun and its drawing always
// share the same origin, including manual shots between simulation steps.
export function createDroneWing(escortSide = 0, guide = createDroneGuidance(), {droneHp=24,repairSeconds=4}={}) {
  let bays = [], aircraft = new Map();
  let left, right, span, lastX;
  let turn = 0;
  const repairs=new Map(), health=new Map();
  function available(id,time) {return (repairs.get(id)??0)<=time+1e-9;}
  function absorb(shot,time) {
    for(const drone of aircraft.values()) {
      if(!drone.deployed||!available(drone.id,time)||Math.hypot(shot.x-drone.x,shot.y-drone.y)>shot.r+10)continue;
      drone.hp-=shot.damage;
      health.set(drone.id,drone.hp);
      if(drone.hp<=0){
        drone.repairing=true;
        repairs.set(drone.id,time+repairSeconds);
      }
      return true;
    }
    return false;
  }

  function sync(weapons, player, elapsed) {
    // Reserve the slots of switched-off bays so a mode change cannot reshuffle the wing.
    bays = weapons.filter(isDrone).flatMap(bay => Array.from({length:bay.droneCount || 1},
      (_, index) => ({...bay, slot:index, bayId:bay.id, id:index?`${bay.id}/wing-${index}`:bay.id})));
    // Repeated twin bays occupy the same two firing lanes. Stagger their
    // airframes in depth, including slots reserved for temporarily shut bays.
    const rows=new Map();
    for(const bay of bays)if(bay.droneCount===2){
      const lane=bay.model+'-'+bay.slot;
      bay.row=rows.get(lane)||0;
      rows.set(lane,bay.row+1);
    }
    for(const bay of bays)if(bay.droneCount===2)bay.rows=rows.get(bay.model+'-'+bay.slot);
    const columns = Math.min(bays.length, COLUMNS);
    if (!columns) { aircraft.clear(); turn=0; return; }
    left = 20 + distance(columns - 1);
    right = columns === 1 ? W : W - 20 - distance(columns - 2);
    span = Math.floor((bays.length - 1) / COLUMNS) * ROW_GAP;
    const active = new Map();
    for (const bay of bays) {
      if (bay.mode === 'off') continue;
      const drone = aircraft.get(bay.id) || { id:bay.id, bayId:bay.bayId, vx:0, vy:0, bank:0, flash:0 };
      drone.cruise=bay.droneSpeed ? bay.droneSpeed/60 : undefined;
      if (!bay.autonomous) releaseTarget(drone);
      active.set(bay.id, drone);
    }
    aircraft = active;
    update(player,elapsed,{initial:true});
  }

  function update(player,elapsed,{initial=false,enemies=[],sortie=false}={}) {
    if (!aircraft.size) { turn=0; return; }
    const targets = sortie ? enemies.filter(e=>!e.dead && e.y>0 && e.y<H-80)
      .sort((a,b)=>Number(!!b.boss)-Number(!!a.boss)||b.y-a.y) : null;
    if (!initial) turn += (clamp((player.x-lastX)/5,-1,1)-turn)*.15;
    lastX = player.x;
    // Keep the same lanes when skimming a wall. As the wing runs out of
    // lateral space, the pinned columns move ahead to clear the hull.
    const center = clamp(player.x, left, right);
    const top = clamp(player.y + 5 - span/2, 22, H - 32 - span);
    const ahead = !span || player.y > span + 84;
    const clear = ahead ? Math.max(16,player.y-span-56) : player.y+64;
    for (let i=0; i<bays.length; i++) {
      const drone = aircraft.get(bays[i].id);
      if (!drone || (initial && drone.x!==undefined)) continue;
      if(!available(drone.id,elapsed)){drone.repairing=true;continue;}
      if(drone.repairing||repairs.has(drone.id)){
        repairs.delete(drone.id);
        health.delete(drone.id);
        drone.repairing=false;drone.hp=droneHp;drone.x=player.x;drone.y=player.y;
      }
      drone.flash = Math.max(0,drone.flash-1/6);
      // A sortie overrides guidance for its full duration, even between waves.
      // Only the carrier order exposes drones to incoming fire.
      if(targets?.length){
        releaseTarget(drone);
        const target=targets[i%targets.length];
        const x=clamp(target.x+Math.sin(elapsed*2.4+i*1.7)*14,18,W-18);
        const y=Math.min(H-35,target.y+(target.r||20)+95+18*(i%3));
        drone.hp??=health.get(drone.id)??droneHp;
        drone.deployed=true;
        drone.vx=drone.vy=0;
        const scale=Math.min(1,(10*(bays[i].droneSpeed||320)/320)/Math.max(1,Math.hypot(x-drone.x,y-drone.y)));
        drone.bank=(x-drone.x)*scale/10;
        drone.x+=(x-drone.x)*scale;drone.y+=(y-drone.y)*scale;
        continue;
      }
      if(drone.deployed)drone.deployed=false;
      if (!initial && !sortie && bays[i].autonomous && guide(drone, enemies, elapsed, bays[i], player)) {
        drone.returning = false;
        continue;
      }
      releaseTarget(drone);

      // Fly short arcs around the existing firing lane. Most of the motion
      // is fore/aft so a pilot can still line up a forward beam by hand.
      const col = i % COLUMNS, rowY = Math.floor(i / COLUMNS)*ROW_GAP;
      const bay=bays[i];
      const lane = droneLane(i);
      let homeX = center + lane;
      if(bay.model==='drone_pair'||bay.model==='drone_missile'){
        homeX=player.x+(bay.slot?1:-1)*(bay.model==='drone_pair'?110:150);
      }else if(bay.model==='drone_fighter')homeX=player.x+Math.sin(elapsed*1.8+i)*130;
      else if(bay.model==='drone_bomber'||bay.model==='drone_sniper')homeX=player.x;
      else if(bay.model==='drone')homeX=center+lane+Math.sign(lane)*6;
      else if(bay.hullScout&&bays.some(b=>b.droneCount===2))
        homeX=player.x+Math.sign(lane)*58;
      homeX=clamp(homeX,14,W-14);
      const side = homeX-player.x;
      // A pinned column needs a head start as the ship slides underneath it.
      const closing = center === player.x ? 0 : Math.max(0,turn*Math.sign(side))*16;
      const fold = clamp((58 - Math.abs(side) + closing)/26,0,1);
      const homeY = bay.model in DEPTH ? clamp(player.y+DEPTH[bay.model],24,H-24)
        : top + (clear-top)*fold + (Math.abs(lane)-58)*.07*(1-fold);
      const phase = elapsed*(1.85 + (col*3 % 5)*.14) + col*2.4 + escortSide*2.1;
      const sweep = .73*Math.sin(phase) + .27*Math.sin(phase*1.8+1.6);
      const surge = .76*Math.cos(phase) + .24*Math.sin(phase*2.2+.8);
      // Columns 34 units apart need a narrower sweep. Stacked rows share
      // the same arc, and compress their excursion as they approach a wall.
      const width = Math.min(bays.length>2 ? 4.5 : 10, homeX-14, W-14-homeX, 10-7.5*fold);
      const depth = Math.max(0,Math.min(bay.model in DEPTH||bay.rows>1 ? 6 : 32-28*fold,homeY-19,H-19-span-homeY));
      const x = homeX + width*sweep;
      const stationY=bay.rows>1?clamp(homeY,24+(bay.rows-1)*ROW_GAP,H-24)-bay.row*ROW_GAP:homeY+rowY;
      const y = stationY + depth*(.78*surge - .22*turn*Math.sign(lane));
      if(initial){drone.x=x;drone.y=y;}
      else if (drone.returning && Math.hypot(x-drone.x,y-drone.y)>22) flyTo(drone,x,y);
      else {
        if (drone.returning) drone.returning = false;
        follow(drone,x,y,player,homeX,bay.model==='drone_sniper'?false:ahead,ahead ? span-rowY : rowY);
      }
    }
  }
  return {
    sync, update, absorb, available,
    ready:(id,time)=>Array.from(aircraft.values()).filter(d=>d.bayId===id&&available(d.id,time)&&!d.repairing),
    get:id=>aircraft.get(id),
    snapshot:()=>Array.from(aircraft.values()).filter(d=>!d.repairing).map(drone=>({...drone})),
  };
}
