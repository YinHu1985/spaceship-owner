import { HULL_TYPES } from '../../hull-types.js';
import { SHIP_COLORS } from '../../ship-identity.js';
import { ENEMY_HULL_TYPES, ENEMY_RANKS, WILD_MODELS } from '../../enemy-types.js';
import { createMesh } from './space-mesh.js';
import { materialSet } from './fleet-raster.js';
import { buildShipModel } from './ship-models.js';
import { buildHostileModel } from './hostile-models.js';
import { buildBeastModel, buildShedScale } from './beast-models.js';
import { buildCrystalModel, buildPrism } from './crystal-models.js';
import { buildProjectileModel } from './projectile-models.js';

const shapes=new Map(), finishes=new Map();
export const enemyHullModel=id=>ENEMY_HULL_TYPES[id]??id;
export const pilotModel=id=>Object.hasOwn(HULL_TYPES,id)||id==='drone';

// The neutral pose is shared by the guide and inspector. Animated poses
// belong to the combat tile cache, never the long-lived hull registry.
export function wildlifeMesh(id,phase=0,charge=0,split=false) {
  const m=createMesh(),model=WILD_MODELS[id];
  if(model.family==='beasts')buildBeastModel(m,id,phase,charge);
  else buildCrystalModel(m,id,phase,charge,split);
  const mesh=m.finish(),scale=model.boss?1.33:.56;
  for(let i=0;i<mesh.vertices.length;i++)mesh.vertices[i]*=scale;
  mesh.extent*=scale;
  // Allow for the full sweep of a fin or fully extended charged spike.
  mesh.span=model.boss?184:72;
  mesh.natural=true;
  return mesh;
}

export function fleetMesh(id) {
  if(!shapes.has(id)){
    if(Object.hasOwn(WILD_MODELS,id)){
      const mesh=wildlifeMesh(id);
      shapes.set(id,mesh);
      return mesh;
    }
    const m=createMesh();
    if(pilotModel(id))buildShipModel(m,id);
    else if(id==='crystal-prism')buildPrism(m);
    else if(id==='shed-scale')buildShedScale(m);
    else if(id.startsWith('bolt-'))buildProjectileModel(m,id);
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
  return mesh.span??Math.ceil(mesh.extent*2.32);
}
