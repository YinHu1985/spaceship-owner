import { CATALOG } from './catalog.js';
import { makeItemInstance } from './item-instances.js';
import { canPlace } from './ship-layout.js';
import { enemyHullDimensions } from './ship-config.js';
import { computeStats } from './ship-stats.js';
import { ENEMY_HULL_TYPES, ENEMY_MODELS } from './enemy-types.js';
import { commitVolley } from './combat-volley.js';
import { COMBAT_STEP } from './combat-world.js';

const defense = {beam:'shield', kinetic:'armor', missile:'pointdefense'};
const partFamilies = {
  plate:'armor', engine:'thruster', rack:'missile', hangar:'drone', shield:'shield',
  gun:'railgun', aa:'pointdefense', relay:'beam', cooler:'reactor',
};
const suffix = difficulty => difficulty>=9?'_purple':difficulty>=6?'_blue':difficulty>=3?'_green':'';
const point = (x,y) => [x,y];

// Fixed hardpoints leave the outside parts addressable by ID. Support modules
// fill free cells from the stern so the intended firing groups stay adjacent.
export function createEnemyLoadout({modelId, id=0, difficulty=1, special=false, swarm=false, parts=[]}) {
  const model=ENEMY_MODELS[modelId];
  const hullType=ENEMY_HULL_TYPES[modelId];
  if(!model || model.major || model.object || model.supply || model.support)return null;
  const grid=hullType?5:0;
  const main=hullType?enemyHullDimensions(hullType,grid).main:{width:8,height:9};
  const ship={hullType,enemyBay:true,gridWidth:main.width,gridHeight:main.height,upgrades:{hull:0,grid,scanner:0}};
  const items=[],state={ship,items}, hardpoints=[];
  function add(family,x,y,grade=suffix(difficulty)){
    const type=family+grade;
    const item=makeItemInstance(type,{id:'enemy-'+id+'-'+items.length,x,y});
    if(x===undefined){
      outer:for(let row=ship.gridHeight-1;row>=0;row--)for(let col=0;col<ship.gridWidth;col++){
        if(canPlace(state,item,col,row)){item.x=col;item.y=row;break outer;}
      }
    }
    if(!canPlace(state,item,item.x,item.y))throw new Error('Invalid '+modelId+' mount '+type);
    items.push(item);
    return item;
  }
  const arrayTier=difficulty>=9?'purple':difficulty>=5?'blue':'green';
  const mount=(family,x,y,tier=arrayTier)=>add(family,x,y,'_'+tier);
  if(model.boss){
    switch(hullType){
      case 'spinal':
        add('beam',3,0);mount('beam_charge',2,1);mount('beam_charge',4,1);break;
      case 'assault':
        add('cannon',3,1);mount('swing_mount',2,1);mount('kinetic_spread',4,1,difficulty>=6?'blue':'green');break;
      case 'energy':
        add('railgun',3,0);mount('linked_fire',2,0);break;
      case 'carrier': add('missile',3,0);break;
      case 'guardian': add('beam',3,0);break;
      case 'arsenal':
        add('missile',3,5);
        for(const x of [2,5])for(const y of [1,3])mount('missile_cluster',x,y,difficulty>=6?'purple':'blue');
        break;
    }
    const slots={
      engine:[point(0,3),point(6,3)], rack:[point(0,1),point(6,1),point(0,3),point(6,3)],
      hangar:[point(0,1),point(5,1),point(0,3),point(5,3)], shield:[point(0,2),point(6,2)],
      relay:[point(1,1),point(5,1)], gun:[point(1,0),point(5,0)],
      plate:[point(1,4),point(4,4),point(2,5)],
    };
    for(const [index,p] of parts.entries()){
      const pos=slots[p.kind]?.shift()||[];
      const item=add(partFamilies[p.kind],...pos);
      hardpoints.push({index,itemId:item.id,itemType:item.type});
    }
  }else{
    const family={kinetic:'cannon',beam:'beam',missile:'missile'}[model.attackType];
    if(['twin','missile-pair'].includes(model.pattern)){
      const n=(difficulty>=9?4:difficulty>=5?3:2)+(swarm&&!model.surface?2:0);
      for(let i=0;i<n;i++){
        if(family==='missile')add(family,1+i%3*2,Math.floor(i/3)*2);
        else add(family,special&&i>0?i+2:1+i,special&&i===5?1:0);
      }
      if(special&&family==='cannon')mount('linked_fire',2,1);
    }else{
      add(model.surface?'railgun':family,3,0);
      if(model.pattern==='fan')mount('kinetic_spread',2,0,arrayTier);
      // Ordinary lancers already scale by sector. Only elites upgrade the capacitor.
      if(modelId==='lancer')mount('beam_charge',2,0,special?arrayTier:'green');
    }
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
  let last=0;
  function discharge(gun=main) {
    const tick=Math.round(e.age/COMBAT_STEP);
    e.energy=Math.min(e.maxEnergy,e.energy+stats.regen*(e.age-last)*(e.overload?2:1));
    last=e.age;
    if(!gun||gun.nextTick>tick||gun.energyCost>e.energy||gun.mode==='off')return false;
    commitVolley(e,gun,guns,tick,e.overload ? .7 : 1);
    return true;
  }
  return {stats,guns,main,getGun,discharge,
    disable(part){
      const item=items.find(item=>item.id===part.itemId);
      if(!item)return;
      item.mode='off';
      // Losing a plate or a relay can also remove adjacency bonuses from
      // another gun. Keep the original clocks and object identities.
      Object.assign(stats,computeStats(loadout));
      for(const gun of guns){
        const current=stats.weapons.find(w=>w.id===gun.id);
        delete gun.linkId;delete gun.linkBoost;
        Object.assign(gun,current,{intervalTicks:current.interval/COMBAT_STEP});
      }
    },
    inspect:()=>items.map(({id,type,x,y,mode})=>({id,type,x,y,mode})),
  };
}

// Threat scaling already accounts for regional technology. Convert player
// weapon damage into patrol-sized impacts once, preserving local bonuses.
export function hostilePower(gun, reference) {
  const base=CATALOG[gun.type].stats[gun.attackType];
  return reference*gun.damage/base;
}
