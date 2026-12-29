import { missileBody } from './combat-guidance.js';
import { outsideIn, volleyAngles } from './combat-volley.js';
import { hostilePower } from './enemy-loadouts.js';
import { activeParts, updatePartPositions } from './boss-parts.js';
import { COMBAT_WIDTH as W, COMBAT_HEIGHT as H, COMBAT_STEP as STEP } from './combat-world.js';

const motion={prism:[.48,195],bastion:[.36,160],hive:[.42,170],lance:[.28,135],arsenal:[.4,180],scythe:[.65,205],siege:[.22,125],warden:[.18,115],orrery:[0,0]};

function moveScythe(e,homeX) {
  const engines=activeParts(e,'engine').length;
  if(!e.dashPhase && e.age>=(e.nextDash??3.5) && engines && !e.suppressed){
    e.dashPhase='warning';e.dashUntil=e.age+1.25;
    e.startX=e.x;e.startY=e.y;
    e.dashX=e.x<W/2?W-104:104;e.dashY=engines===2?H*.8:H*.505;
  }
  if(!e.dashPhase){
    e.x=homeX;e.y+=(145-e.y)*STEP*1.7;
  }else if(e.dashPhase==='warning'&&e.age>=e.dashUntil){
    e.dashPhase='rush';e.dashUntil=e.age+.95;
  }else if(e.dashPhase==='rush'){
    const t=Math.min(1,1-(e.dashUntil-e.age)/.95);
    e.x=e.startX+(e.dashX-e.startX)*t;e.y=e.startY+(e.dashY-e.startY)*t;
    if(t===1){e.dashPhase='stagger';e.dashUntil=e.age+1.65;}
  }else if(e.dashPhase==='stagger'&&e.age>=e.dashUntil){
    e.dashPhase='return';e.dashUntil=e.age+1.6;e.startX=e.x;e.startY=e.y;
  }else if(e.dashPhase==='return'){
    const t=Math.min(1,1-(e.dashUntil-e.age)/1.6);
    e.x=e.startX+(homeX-e.startX)*t;e.y=e.startY+(145-e.startY)*t;
    if(t===1){e.dashPhase=null;e.nextDash=e.age+3.5;}
  }
}

export function moveBoss(e,elapsed) {
  const [rate,span]=motion[e.modelId];
  const homeX=W/2+Math.sin(e.age*rate+e.phase)*span;
  e.suppressed=elapsed<(e.stunnedUntil||0);
  if(e.modelId==='scythe')moveScythe(e,homeX);
  else if(e.hullType!=='spinal'||!e.attackPhase){ e.x=homeX;e.y+=(145-e.y)*STEP*1.7; }
  updatePartPositions(e);
}

// Commanders have a scripted trigger discipline but their active barrels,
// projectile patterns, linked power and available energy come from the bay.
export function fireCommander(e,{fit,aim,damage,difficulty,danger,enemyScale,bullet,enemyBullet,launch,queueMissile,elapsed}) {
  const extra=difficulty>=6?1:0;
  const {main,getGun,discharge}=fit;
  let delay=1.5;
  e.salvo++;
  function fan(width,spacing,rate,power=1,angle=aim){
    if(!discharge(main))return;
    const profile={...main,projectileCount:width*2+1,spreadAngle:width*spacing*2};
    const headings=volleyAngles(profile,e.age,angle);
    for(let i=0;i<headings.length;i++){
      const index=main.attackType==='missile'?outsideIn(i,headings.length):i;
      enemyBullet(e,headings[index],main.attackType,hostilePower(main,damage*power),rate,0,main.id,angle);
    }
  }
  switch(e.hullType){
    case 'guardian': {
      const shields=activeParts(e,'shield').length;
      if(e.salvo%3===1&&shields){
        const gap=W/2+Math.sin(e.salvo*1.8)*190;
        if(discharge(main))for(let x=18;x<W;x+=shields===2?36:56){
          if(Math.abs(x-gap)<(shields===2?72:115)) continue;
          if(bullet({x,y:e.y,vx:0,vy:193,r:5,type:main.attackType,weaponId:main.id,life:5,friendly:false,
            damage:hostilePower(main,damage)*enemyScale}))e.shots++;
        }
      }else fan(1+extra,.18,200+danger*8);
      break;
    }
    case 'energy': {
      const guns=activeParts(e,'gun');
      e.overload=e.salvo%4===3;
      if(e.salvo%3===0||!guns.length)fan(guns.length+extra,.19,185+danger*8);
      else for(const part of guns){
        const gun=getGun(part);
        if(discharge(gun))enemyBullet(e,aim+Math.sign(part.dx)*.06,gun.attackType,hostilePower(gun,damage),215+danger*8,part.dx,gun.id);
      }
      delay=e.overload?1.15:1.65;break;
    }
    case 'carrier': {
      const bays=activeParts(e,'hangar');
      if(e.salvo%2&&bays.length) {
        for(const bay of bays){
          const gun=getGun(bay);
          if(discharge(gun))launch('dart',bay.x,bay.y,Math.sign(bay.dx)*(bay.dy>0?1:-1),
            {weaponId:gun.id,type:gun.attackType,sortieDamage:hostilePower(gun,5+danger)});
        }
      }else fan(bays.length?1+extra:0,.23,165+danger*5,.85);
      delay=2.1;break;
    }
    case 'spinal': {
      const relays=activeParts(e,'relay');
      if(e.salvo%3===0&&relays.length&&discharge(main)){
        e.attackPhase='locked';e.beamWidth=relays.length===2?72:48;
        e.beamX=e.x;e.phaseUntil=elapsed+1.15;
      }else{
        if(discharge(main))enemyBullet(e,aim,main.attackType,hostilePower(main,damage*(relays.length ? .52 : .34)),285+danger*5,0,main.id);
        for(const part of relays) {
          const gun=getGun(part);
          if(discharge(gun))enemyBullet(e,aim+Math.sign(part.dx)*.065,gun.attackType,hostilePower(gun,damage*.55),285+danger*5,part.dx,gun.id);
        }
      }
      delay=2.5;break;
    }
    case 'arsenal': {
      const side=e.salvo%2?1:-1;
      const racks=activeParts(e,'rack').filter(p=>Math.sign(p.dx)===side);
      if(!racks.length)fan(0,0,165,.65);
      for(const rack of racks){
        const gun=getGun(rack);
        if(!discharge(gun))continue;
        const payload={
          ...missileBody(gun),weaponId:gun.id,clusterCount:gun.clusterCount,clusterAngle:gun.clusterAngle,splitRange:165,
          damage:hostilePower(gun,5+danger*.55)*enemyScale,
        };
        queueMissile(e,()=>{
          if(!rack.dead)launch('warhead',rack.x,rack.y,Math.sign(rack.dy),payload);
        });
      }
      delay=2.3;break;
    }
    case 'assault':
      if(discharge(main))for(const angle of volleyAngles(main,e.age)){
        enemyBullet(e,angle,main.attackType,hostilePower(main,damage*.9),205+danger*5,0,main.id);
      }
      delay=.95;break;
  }
  e.shotAt=e.age+delay*(danger>3?.85:1)*(1-(difficulty-1)*.02);
  e.charge=0;e.aimAngle=null;
}
