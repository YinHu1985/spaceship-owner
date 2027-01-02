import { createRasterizer } from './fleet-raster.js';
import { fleetMesh, wildlifeMesh, hullFinish, enemyHullModel, pilotModel, flightScale, meshSpan } from './fleet-models.js';
import { createFlightAttitudes, enemyHeading } from './flight-attitude.js';

// Cache only projected attitudes currently used by a battle. The simulation
// never waits for images to load, including after a live palette change.
const MAX_PIXELS=3*1024*1024;
const MAX_TILES=180;
const snap=(value,unit)=>Math.round(value/unit)*unit;
const roundAngle=a=>snap(Math.atan2(Math.sin(a),Math.cos(a)),Math.PI/4);
const TAU=2*Math.PI;

// Animate the joints in model space. Discrete samples let a whole school
// share tiles, including at low detail, without advancing while paused.
function anatomy(e,quality) {
  const speed=e.modelId==='geode'?2.4:e.modelId==='shard'?3.6:4;
  const samples=(e.boss?32:24)/(quality?1:2);
  const age=e.age||0;
  const phase=Math.round((age*speed+(e.phase||0))*samples/TAU)%samples;
  const folded=e.attackPhase==='pounce'||e.attackPhase==='splitBeam';
  const charge=folded?1:snap(e.charge||0,quality?.25:.5);
  const split=e.attackPhase==='splitLock'||e.attackPhase==='splitBeam';
  return {phase:phase*TAU/samples,charge,split};
}

function exhaust(ctx,jets,direction,hostile,power,quality) {
  if(!power||!jets.length)return;
  ctx.save();
  ctx.globalCompositeOperation='lighter';
  const color=hostile?'#ff703a':'#4099ff';
  for(const [x,y,r] of jets){
    const length=r*3.7*power;
    ctx.save();ctx.translate(x,y);ctx.scale(r,direction*length);
    if(quality){
      const glow=ctx.createRadialGradient(0,.14,0,0,.14,1);
      glow.addColorStop(0,hostile?'#ffcca1':'#c8faff');
      glow.addColorStop(.32,color+'a8');glow.addColorStop(1,color+'00');
      ctx.scale(1.6,1.08);ctx.fillStyle=glow;ctx.fillRect(-1,-.88,2,2.1);
      ctx.scale(1/1.6,1/1.08);
    }
    ctx.fillStyle=hostile?'#ffe0b6':'#b8f4ff';
    ctx.beginPath();ctx.moveTo(-.67,-.15);ctx.lineTo(.67,-.15);ctx.lineTo(.28,.42);
    ctx.lineTo(0,.78);ctx.lineTo(-.3,.4);ctx.closePath();ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

export function createFlightStage(canvas) {
  // Canvas doubles and print-only hosts can still use the vector fallback.
  const doc=canvas.ownerDocument;
  if(!doc?.createElement)return null;
  const rasterize=createRasterizer(),attitudes=createFlightAttitudes();
  const tiles=new Map();
  let total=0,tick=0,quality=true,resolution=1;
  function tile(id,color,hostile,pose,scale,shadow=false,motion) {
    const mesh=fleetMesh(id),span=meshSpan(mesh);
    const large=(pilotModel(id)&&id!=='drone')||mesh.extent>38;
    const step=large&&!mesh.natural?(quality?.038:.08):(quality?.12:.19);
    const angle=shadow?0:roundAngle(pose.heading);
    const roll=shadow?0:snap(pose.roll,step),pitch=shadow?.19:snap(pose.pitch,step);
    // Keep a complete boss motion cycle within the shared tile budget.
    const limit=motion?(quality?248:144):(quality?360:200);
    const size=shadow?64:Math.max(40,Math.min(limit,Math.ceil(span*scale*resolution/8)*8));
    let key=shadow?'shadow/'+id:[id,color,+hostile,roll,pitch,angle,size,+quality].join('/');
    if(motion)key+='/'+motion.phase+'/'+motion.charge+'/'+Number(motion.split);
    let entry=tiles.get(key);
    if(entry){
      tiles.delete(key);tiles.set(key,entry);
      return entry;
    }
    let surface;
    while(tiles.size>=MAX_TILES||total+size*size>MAX_PIXELS){
      const first=tiles.keys().next().value,old=tiles.get(first).surface;
      tiles.delete(first);total-=old.width*old.height;
      if(!surface)surface=old;
      else old.width=old.height=1;
    }
    surface??=doc.createElement('canvas');
    surface.width=surface.height=size;
    const c=surface.getContext('2d');
    const posed=motion?wildlifeMesh(id,motion.phase,motion.charge,motion.split):mesh;
    const {pixels,engines}=rasterize(posed,hullFinish(color,hostile),{pitch,roll,heading:angle},size,span,large&&quality);
    const image=c.createImageData(size,size);
    image.data.set(pixels);c.putImageData(image,0,0);
    if(shadow){
      c.globalCompositeOperation='source-in';c.fillStyle='#030910';c.fillRect(0,0,size,size);
      c.globalCompositeOperation='source-over';
    }
    entry={surface,span,engines};tiles.set(key,entry);total+=size*size;
    return entry;
  }
  function draw(ctx,id,color,hostile,pose,scale,thrust,motion) {
    const {surface,span,engines}=tile(id,color,hostile,pose,scale,false,motion);
    ctx.save();
    if(pose.lean)ctx.rotate(pose.lean);
    ctx.scale(scale,scale);
    exhaust(ctx,engines,pilotModel(id)?1:-1,hostile,thrust,quality&&span*scale>55);
    ctx.drawImage(surface,-span/2,-span/2,span,span);
    ctx.restore();
  }
  function pilot(ctx,body,paint,hostile,power,drone=false) {
    const id=drone?'drone':paint.hullType;
    const key=(hostile?'rival/':'fleet/')+(paint.id??'leader')+(drone?'/wing/'+body.id:'');
    const pose=attitudes.sample(key,body,tick,hostile?Math.PI:0,drone?'drone':'pilot');
    draw(ctx,id,paint.color,hostile,pose,flightScale[id],power*(1+.21*pose.rise));
    if(drone&&body.flash>0){
      ctx.fillStyle='#dbffff';ctx.beginPath();ctx.arc(0,-11,body.flash*2.4,0,Math.PI*2);ctx.fill();
    }
  }
  function enemy(ctx,e,attachment,heading=0) {
    const id=attachment??enemyHullModel(e.modelId);
    const motion=!attachment&&e.family?anatomy(e,quality):null;
    const reverse=!attachment&&pilotModel(id);
    if(reverse)heading=Math.PI;
    else if(!attachment)heading=motion?e.heading||0:enemyHeading(e);
    const fixed=attachment||e.surface||e.modelId==='orrery';
    const pose=fixed?{roll:0,pitch:.13,heading}:attitudes.sample('enemy/'+e.id,e,tick,heading,e.boss?'boss':'fighter');
    ctx.save();
    if(reverse)ctx.rotate(Math.PI);
    draw(ctx,id,e.rank??0,true,pose,1,1+Math.sin(tick*.45+(Number(e.id)||0))*.1,motion);
    ctx.restore();
  }
  function shadow(ctx,body,id,scale=1,heading=0) {
    const {surface,span}=tile(id,0,true,null,scale,true);
    ctx.save();ctx.translate(body.x+18,body.y+26);ctx.rotate(heading);
    ctx.globalAlpha*=.36;
    const width=span*scale;
    ctx.drawImage(surface,-width/2,-width/2,width,width);ctx.restore();
  }
  return {
    begin(frame,detail,scale){
      tick=frame.simTick;quality=detail;
      resolution=(quality?1.76:1.16)*Math.min(1.32,Math.max(.86,scale));
      attitudes.prune(tick);
    },
    pilot,enemy,
    projectile(ctx,id,heading,scale=1) {
      draw(ctx,id,0,true,{pitch:.12,roll:0,heading},scale,0);
    },
    missile(ctx,friendly,heading) {
      draw(ctx,'warhead',friendly?'teal':5,!friendly,{pitch:.12,roll:0,heading},1,0);
    },
    enemyShadow(ctx,e){
      const id=enemyHullModel(e.modelId);
      shadow(ctx,e,id,e.special&&!e.boss?1.12:1,pilotModel(id)?Math.PI:e.family?e.heading||0:enemyHeading(e));
    },
    friendlyShadow(ctx,craft,paint,hostile=false){
      const heading=hostile?Math.PI:0;
      shadow(ctx,craft.player,paint.hullType,flightScale[paint.hullType],heading);
      for(const drone of craft.drones||[])shadow(ctx,drone,'drone',1,heading);
    },
    dispose(){
      for(const {surface} of tiles.values())surface.width=surface.height=1;
      tiles.clear();total=0;
    },
  };
}
