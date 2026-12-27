import { HULL_TYPES } from '../../hull-types.js';
import { SHIP_COLORS } from '../../ship-identity.js';
import { ENEMY_HULL_TYPES, ENEMY_RANKS } from '../../enemy-types.js';
import { createMesh } from './space-mesh.js';
import { materialSet } from './fleet-raster.js';
import { buildShipModel } from './ship-models.js';
import { buildHostileModel } from './hostile-models.js';

const shapes=new Map(), finishes=new Map();
export const enemyHullModel=id=>ENEMY_HULL_TYPES[id]??id;
export const pilotModel=id=>Object.hasOwn(HULL_TYPES,id)||id==='drone';

export function fleetMesh(id) {
  if(!shapes.has(id)){
    const m=createMesh();
    if(pilotModel(id))buildShipModel(m,id);
    else buildHostileModel(m,id);
    const mesh=m.finish();
    if(!mesh.faces.length)throw Error('Missing flight model '+id);
    shapes.set(id,mesh);
  }
  return shapes.get(id);
}

export function hullFinish(color,hostile=false) {
  const key=(hostile?'enemy/':'pilot/')+color;
  if(!finishes.has(key)){
    const paint=typeof color==='number'?ENEMY_RANKS[color]??ENEMY_RANKS[0]:SHIP_COLORS[color]??SHIP_COLORS.teal;
    finishes.set(key,materialSet(paint,hostile));
  }
  return finishes.get(key);
}

// Account for the eight different planforms without moving the combat centre.
export const flightScale={spinal:.54,assault:.48,guardian:.54,carrier:.51,energy:.50,arsenal:.51,interceptor:.54,phase:.52,drone:1};
export function meshSpan(mesh) {
  return Math.ceil(mesh.extent*2.32);
}
