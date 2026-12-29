import { createPointDefense } from './combat-point-defense.js';
import { CATALOG } from './catalog.js';
import { AFFIX_STEP, scoreRange } from './affixes.js';
import { makeItemInstance } from './item-instances.js';
import { canPlace } from './ship-layout.js';
import { enemyHullDimensions } from './ship-config.js';
import { computeStats } from './ship-stats.js';
import { ENEMY_HULL_TYPES, ENEMY_MODELS } from './enemy-types.js';
import { commitVolley, energyDue } from './combat-volley.js';
import { COMBAT_STEP } from './combat-world.js';

const defense = {beam:'shield', kinetic:'armor', missile:'pointdefense'};
const partModels = {
  plate:'armor', engine:'thruster', rack:'cluster', hangar:'drone', shield:'shield',
  gun:'howitzer', aa:'pointdefense', relay:'beam', cooler:'reactor',
};

// Presets use fixed weights so preview and live fleets consume no RNG.
const steps=Math.round(1/AFFIX_STEP);
const [greenMin,greenMax]=scoreRange('green').map(n=>n*steps/100);
export function enemyModule(type, placement, quality) {
  const affixes={};
  if(quality>0){
    const total=Math.max(greenMin,Math.round(quality*2.4*steps));
    const first=Math.round(total*5/(total<=greenMax?9:12));
    const second=Math.round(total*4/12);
    const points=total<=greenMax?[first,total-first]:[first,second,total-first-second];
    CATALOG[type].affixPool.slice(0,points.length).forEach((key,index)=>{affixes[key]=points[index]/steps;});
  }
  return makeItemInstance(type,{...placement,source:{affixes,untradeable:true}});
}

export function createEnemyLoadout({modelId, id=0, difficulty=1, special=false, swarm=false, parts=[]}) {
  const model=ENEMY_MODELS[modelId];
  const hullType=ENEMY_HULL_TYPES[modelId];
  if(!model || model.object || model.supply || model.support)return null;
  const grid=hullType?5:0;
  const main=hullType?enemyHullDimensions(hullType,grid).main:{width:8,height:9};
  const ship={hullType,enemyBay:true,gridWidth:main.width,gridHeight:main.height,upgrades:{hull:0,grid,scanner:0}};
  const items=[],state={ship,items}, hardpoints=[];
  const level=Math.min(9,Math.max(0,difficulty-1));
  const quality=model.final ? 1 :
    model.major ? .35+level*.07 :
    model.boss ? .2+level*.08 :
    special ? .15+level*.05 : level*.04;
  function add(type,x,y,rotation=0){
    const item=enemyModule(type,{id:'enemy-'+id+'-'+items.length,x,y,rotation},quality);
    // Fill support systems from the stern. Firing groups with adjacency
    // requirements use explicit, validated mounts at the bow.
    if(x===undefined){
      outer:for(let row=ship.gridHeight-1;row>=0;row--)for(let col=0;col<ship.gridWidth;col++){
        if(canPlace(state,item,col,row)){item.x=col;item.y=row;break outer;}
      }
    }
    if(!canPlace(state,item,item.x,item.y))throw new Error('Invalid '+modelId+' mount '+type);
    items.push(item);
    return item;
  }
  if(model.boss){
    switch(modelId){
      case 'lance': add('beam',3,0);add('beam_charge',4,1);break;
      case 'scythe': add('shotgun',3,1);add('swing_mount',2,1);break;
      case 'bastion': add('magnetic',3,0);break;
      case 'prism': add('beam',3,0);break;
      case 'hive': add('missile',3,0);break;
      case 'arsenal': add('missile',3,5);break;
      case 'siege': add('beam_x',3,0);break;
      case 'warden': add('beam_gamma',2,0);add('flak',1,0);add('flak',6,0);add('armor_ceramic',3,2);break;
      case 'orrery': add('beam',3,0);add('mini_cannon',5,0);break;
    }
    const slots={
      engine:[[0,3],[6,3]], rack:[[0,2],[5,2],[0,4],[5,4]],
      hangar:[[0,1],[7,1],[0,3],[7,3]], shield:[[0,3],[6,3]],
      relay:modelId==='lance'?[[1,1],[6,1]]:[[2,1],[5,1]], plate:[[0,2],[5,2],[2,3]],
    };
    for(const [index,p] of parts.entries()){
      // The port gun can be replaced by AA. The starboard gun keeps its
      // original position and the same supporting armor.
      const pos=modelId==='bastion'&&(p.kind==='gun'||p.kind==='aa')?[p.dx<0?0:6,0]:slots[p.kind]?.shift()||[];
      // The Warden's outer mounts guard their own flank. A gun replacing a
      // cooler can cover the centre, but two wings cannot blanket the hull.
      const wing=p.kind==='aa'&&modelId==='warden'&&p.dy===0;
      const item=add(wing?'pointdefense_short':partModels[p.kind],...pos);
      if(modelId==='warden'&&item.type==='pointdefense'){
        // The optional centre battery specializes in heavy rounds. Stacking
        // rate here would seal both flanks against slower missile fleets.
        const {capacity,...rest}=item.affixes;
        item.affixes={...rest,interceptPower:capacity};
      }
      hardpoints.push({index,itemId:item.id,itemType:item.type});
    }
  }else if(['twin','missile-pair'].includes(model.pattern)){
    const n=(difficulty>=9?4:difficulty>=5?3:2)+(swarm&&!model.surface?2:0);
    const barrels=[1,4,5,6,1,4]; // Elite batteries flank the fire-control link.
    for(let i=0;i<n;i++){
      if(model.attackType==='missile')add('missile_hunter',1+i,0);
      else add('cannon',special?barrels[i]:1+i,special&&i>=4?2:0);
    }
    if(special&&model.attackType==='kinetic')add('linked_fire',2,0);
  }else{
    const guns={dart:'mini_cannon',skimmer:'beam',lancer:'beam',suppressor:difficulty>=9?'flak':'shotgun',turret:'howitzer'};
    add(guns[modelId],3,0);
    if(modelId==='lancer')add('beam_charge',2,0);
  }
  const armor=defense[model.defenseType||model.attackType];
  if((special||model.boss)&&!items.some(i=>CATALOG[i.type].family===armor))add(armor);
  add('battery');add('reactor');
  if(!model.surface&&!items.some(i=>CATALOG[i.type].family==='thruster'))add('thruster');
  return {ship,items,hardpoints,stats:computeStats(state)};
}

// Flight AI controls trigger timing and aim. Heat, cooldown, ammunition and
// damaged mounts live on the individual craft, never on the shared template.
export function armEnemy(e, settings) {
  const loadout=createEnemyLoadout({...settings,id:e.id,modelId:e.modelId,special:e.special,parts:e.parts});
  if(!loadout)return null;
  const {ship,items,stats,hardpoints}=loadout;
  for(const slot of hardpoints)Object.assign(e.parts[slot.index],{itemId:slot.itemId,itemType:slot.itemType});
  e.hullType=ship.hullType;
  e.energy=stats.energy;
  e.maxEnergy=stats.energy;
  const guns=stats.weapons.map(w=>({...w,shots:0,nextTick:0,intervalTicks:w.interval/COMBAT_STEP}));
  const main=guns[0];
  const getGun=part=>guns.find(gun=>gun.id===part?.itemId);
  const batteries=new Map();
  function equipDefense(){
    // A hangar/rack group supports its internal gun. Exposed AA mounts
    // instead disappear individually when their equipment is disabled.
    const supports=e.parts?.filter(p=>p.kind==='hangar'||p.kind==='rack');
    const scale=e.stripped?0:supports?.length?supports.filter(p=>!p.dead).length/supports.length:1;
    e.antiAir=stats.antiAir*scale;
    e.interceptDps=stats.interceptDps*scale;
    e.interceptRange=stats.interceptRange;
    if(!e.antiAir)e.antiAirReduction=0;
    for(const gun of stats.pointDefenses){
      if(!batteries.has(gun.id)){
        // A visible emplacement fires from the moving hardpoint, not from
        // every edge of the boss's hull. Internal mounts use the ship centre.
        const origin=e.parts?.find(p=>p.itemId===gun.id)??e;
        batteries.set(gun.id,{origin,defense:createPointDefense()});
      }
      batteries.get(gun.id).defense.equip([{...gun,antiAir:gun.antiAir*scale}]);
    }
    for(const id of batteries.keys()){
      if(!stats.pointDefenses.some(gun=>gun.id===id))batteries.delete(id);
    }
  }
  equipDefense();
  let last=0;
  // Settle the elapsed flight once, even when several emitters fire together.
  // Scripted flight starts after the formation delay. Ground units have no drive.
  function advancePower() {
    if(e.age<=last)return;
    const flying=e.surface?0:Math.max(0,e.age-Math.max(last,e.flight?.delay||0));
    const upkeep=e.shield>0?stats.shieldEnergyPerSecond:0;
    const recharge=stats.regen*(e.overload?2:1);
    const change=(recharge-upkeep)*(e.age-last)-stats.driveEnergyPerSecond*flying;
    e.energy=Math.max(0,Math.min(e.maxEnergy,e.energy+change));
    last=e.age;
  }
  function discharge(gun=main) {
    const tick=Math.round(e.age/COMBAT_STEP);
    advancePower();
    if(!gun||gun.nextTick>tick||energyDue(gun)>e.energy+1e-9||gun.mode==='off')return false;
    commitVolley(e,gun,guns,tick,e.overload ? .7 : 1);
    return true;
  }
  function tryIntercept(gun=stats.pointDefenses[0]) {
    if(!gun||!e.antiAir)return false;
    advancePower();
    if(gun.interceptEnergyCost>e.energy+1e-9)return false;
    e.energy=Math.max(0,e.energy-gun.interceptEnergyCost);
    return true;
  }
  return {stats,guns,main,getGun,advancePower,discharge,tryIntercept,batteries,
    disable(part){
      const item=items.find(item=>item.id===part.itemId);
      if(!item)return;
      advancePower();
      item.mode='off';
      // Losing a plate or a relay can also remove adjacency bonuses from
      // another gun. Keep the original clocks and object identities.
      Object.assign(stats,computeStats(loadout));
      e.maxEnergy=stats.energy;
      e.energy=Math.min(e.energy,e.maxEnergy);
      equipDefense();
      for(const gun of guns){
        const current=stats.weapons.find(w=>w.id===gun.id);
        delete gun.linkId;delete gun.linkBoost;
        Object.assign(gun,current,{intervalTicks:current.interval/COMBAT_STEP});
      }
    },
    inspect:()=>items.map(({id,type,x,y,rotation,mode,affixes})=>({id,type,x,y,rotation,mode,affixes:{...affixes}})),
  };
}

// Threat scaling already accounts for regional technology. Convert player
// weapon damage into patrol-sized impacts once, preserving local bonuses.
export function hostilePower(gun, reference) {
  const base=CATALOG[gun.type].stats[gun.attackType];
  return reference*gun.damage/base;
}
