import { orbitOffset } from './combat-hulls.js';
import { rng } from './random.js';

export const PART_NAMES = Object.freeze({
  plate:'装甲板', engine:'推进器', rack:'导弹舱', hangar:'机库', shield:'护盾发生器',
  gun:'炮座', aa:'防空阵列', relay:'输能器', cooler:'散热器',
});

const pair = (kind,x=52,dy=8,r=17) => [-x,x].map(dx=>({kind,dx,dy,r}));
const layouts = {
  prism: pair('shield',65,0,18),
  bastion: [...[-42,0,42].map(dx=>({kind:'plate',dx,dy:45,r:20})),...pair('gun',55,-6)],
  hive: [...pair('hangar',52,-22),...pair('hangar',52,22)],
  lance: pair('relay'),
  arsenal: [...pair('rack',52,-22),...pair('rack',52,22)],
  scythe: pair('engine',55,-5,18),
  siege: [...pair('relay',61,24,20),...pair('cooler',54,-25,18)],
  warden: [...pair('relay',70,25,20),...pair('cooler',65,-27,19),...pair('aa',110,0,18)],
};

export function bossLayout(modelId) {
  return (layouts[modelId] || []).map(part=>({...part}));
}

// Separate stream keeps previews, saved encounters and live hitboxes identical.
export function bossLoadout(encounter,index,modelId) {
  const parts=bossLayout(modelId);
  if(!parts.length) return parts;
  const random=rng(`${encounter.seed || 1597334677}:modules:${index}:${modelId}`);
  if(['bastion','siege','warden'].includes(modelId) && random()<.55) {
    const replacement=parts.find(part=>part.kind===(modelId==='bastion'?'gun':'cooler'));
    replacement.kind=modelId==='bastion'||random()<.5?'aa':'shield';
  }
  if(random()<.35) parts[Math.floor(random()*parts.length)].tagged=true;
  return parts;
}

const salvage = {
  plate:['armor','weave'], engine:['thruster','actuator'], rack:['missile','actuator'],
  hangar:['drone','conductor'], shield:['shield','optics'], gun:['cannon','actuator'],
  aa:['pointdefense','optics'], relay:['beam','conductor'], cooler:['reactor','conductor'],
};

export function recoverPart(parts, difficulty) {
  const marked=parts?.find(part=>part.tagged);
  if(!marked) return null;
  const [family,material]=salvage[marked.kind];
  const grade=difficulty>=9?'purple':difficulty>=6?'blue':difficulty>=3?'green':'white';
  return marked.dead ? 'refit_'+material : marked.itemType??(grade==='white'?family:family+'_'+grade);
}

export function fitBossParts(ship,encounter,index) {
  ship.parts=bossLoadout(encounter,index,ship.modelId).map((part,i)=>{
    const hp=ship.maxHp*(part.kind==='plate'?.08:.065);
    return {...part, id:-(ship.id*16+i+1),bossId:ship.id,hp,maxHp:hp,dead:false,hitAt:-20,shield:0,armorReduction:part.kind==='plate'?Math.min(5,ship.armorReduction):0};
  });
  ship.coreRadius=ship.parts.length ? (ship.major?45:36) : ship.r;
  ship.antiAir+=4*ship.parts.filter(p=>p.kind==='aa').length;
  updatePartPositions(ship);
}

export function updatePartPositions(ship) {
  for(const [i,part] of ship.parts.entries()){
    if(ship.modelId==='prism'){
      Object.assign(part,orbitOffset(ship.age,i,65));
    }
    part.x=ship.x+part.dx;part.y=ship.y+part.dy;
  }
}

export const activeParts=(ship,kind)=>ship.parts.filter(p=>!p.dead&&p.kind===kind);

export function interruptBoss(ship,elapsed,duration) {
  ship.stunnedUntil=Math.max(ship.stunnedUntil||0,elapsed+duration);
  ship.shotAt=Math.max(ship.age+duration+.65,ship.shotAt);
  ship.charge=0;ship.aimAngle=null;
  if(ship.major&&!ship.survival){
    ship.phaseUntil=Math.max(ship.attackPhase==='cooling'?ship.phaseUntil:0,ship.stunnedUntil);
    ship.attackPhase='cooling';
  }
  if(ship.hullType==='spinal')ship.attackPhase=null;
  if(ship.dashPhase) {
    ship.dashPhase='stagger';
    ship.dashUntil=ship.age+duration;
  }
}

// Disable only the function belonging to the destroyed module. Never refill a
// partly depleted shield when removing one of its generators.
export function disablePart(ship,part,elapsed) {
  if(part.dead) return;
  part.dead=true;part.hp=0;
  const count=activeParts(ship,part.kind).length;
  const fraction=count/(count+1);
  if(part.kind==='relay') interruptBoss(ship,elapsed,ship.major?4:2);
  if(part.kind==='cooler'&&ship.attackPhase==='cooling') ship.phaseUntil+=1.1;
  if(part.kind==='shield'){
    ship.shield*=fraction;ship.maxShield*=fraction;ship.shieldReduction*=fraction;
  }
  if(part.kind==='aa')ship.antiAir=Math.max(0,ship.antiAir-4);
  if(part.kind==='hangar'||part.kind==='rack')ship.antiAir*=fraction;
  const remaining=ship.parts.filter(p=>!p.dead).length;
  // A complete dismantling always leaves a viable route for low per-hit builds.
  const scale=remaining/(remaining+1);
  ship.armorReduction*=part.kind==='plate'?fraction:scale;
  ship.antiAirReduction*=scale;
  if(part.kind!=='shield')ship.shieldReduction*=scale;
  ship.coreRadius=Math.min(ship.r,ship.coreRadius+(ship.r-ship.coreRadius)/(remaining+1));
  // The forward plates have their own lighter armor. Neither their reduction nor
  // their geometry should seal off the core from a low-tier kinetic loadout.
  if(ship.modelId==='bastion'){
    const supported=ship.parts.some(p=>!p.dead&&p.kind!=='plate');
    for(const plate of activeParts(ship,'plate'))plate.armorReduction=supported?Math.min(5,ship.armorReduction):0;
  }
  if(!remaining){ship.antiAir=0;ship.stripped=true;}
  if(part.kind==='engine'&&!count) interruptBoss(ship,elapsed,1.6);
}
