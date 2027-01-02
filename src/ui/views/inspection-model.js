import { bossLayout } from '../../boss-parts.js';
import { WILD_MODELS } from '../../enemy-types.js';
import { fleetMesh, enemyHullModel, pilotModel } from './fleet-models.js';

// The viewer uses one depth buffer, including the backs of the fittings.
// Normalize the heading so every inspection starts from the engine side.
export function inspectionModel({id,hostile}) {
  if(!hostile||Object.hasOwn(WILD_MODELS,id))return fleetMesh(id);
  const chassis=enemyHullModel(id);
  const vertices=[], faces=[];
  function add(key,dx,dy,dz,scale=1,sign=-1) {
    const mesh=fleetMesh(key);
    const offset=vertices.length,v=mesh.vertices;
    for(let i=0;i<v.length;i+=3){
      vertices.push(sign*v[i]*scale-dx,sign*v[i+1]*scale-dy,v[i+2]*scale+dz);
    }
    for(const f of mesh.faces){
      faces.push({...f,a:f.a+offset,b:f.b+offset,c:f.c+offset,nx:sign*f.nx,ny:sign*f.ny});
    }
  }
  add(chassis,0,0,0,1,pilotModel(chassis)?1:-1);
  if(id==='turret'||id==='crawler')add(id+'-head',0,0,6);
  if(id==='orrery')add('orrery-rotor',0,0,-4);
  for(const part of bossLayout(id)){
    const height=id==='prism'?0:id==='warden'?14:10;
    add('part-'+part.kind,part.dx,part.dy,height,part.r/16);
  }
  return {vertices:Float32Array.from(vertices),faces,jets:[]};
}

export function inspectionSpan({vertices:v}) {
  let radius=0;
  for(let i=0;i<v.length;i+=3)radius=Math.max(radius,Math.hypot(v[i],v[i+1],v[i+2]));
  return 2.15*radius;
}
