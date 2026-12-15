import { activeParts, updatePartPositions } from './boss-parts.js';
import { COMBAT_WIDTH as W, COMBAT_STEP as STEP } from './combat-world.js';

const motion={prism:[.48,195],bastion:[.36,160],hive:[.42,170],lance:[.28,135],arsenal:[.4,180],scythe:[.65,205],siege:[.22,125],warden:[.18,115],orrery:[0,0]};

function moveScythe(e,homeX) {
  const engines=activeParts(e,'engine').length;
  if(!e.dashPhase && e.age>=(e.nextDash??3.5) && engines && !e.suppressed){
    e.dashPhase='warning';e.dashUntil=e.age+1.25;
    e.startX=e.x;e.startY=e.y;
    e.dashX=e.x<W/2?W-104:104;e.dashY=engines===2?720:455;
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
  else { e.x=homeX;e.y+=(145-e.y)*STEP*1.7; }
  updatePartPositions(e);
}

export function fireCommander(e,{aim,damage,difficulty,danger,enemyScale,bullet,enemyBullet,launch}) {
  const extra=difficulty>=6?1:0;
  let delay=1.5;
  e.salvo++;
  function fan(width,spacing,rate,power=1,angle=aim){
    for(let i=-width;i<=width;i++)enemyBullet(e,angle+i*spacing,e.type,damage*power,rate);
  }
  switch(e.modelId){
    case 'prism': {
      const shields=activeParts(e,'shield').length;
      if(e.salvo%3===1&&shields){
        const gap=W/2+Math.sin(e.salvo*1.8)*190;
        for(let x=18;x<W;x+=shields===2?36:56){
          if(Math.abs(x-gap)<(shields===2?72:115)) continue;
          if(bullet({x,y:e.y,vx:0,vy:193,r:5,type:'beam',life:5,friendly:false,damage:damage*enemyScale}))e.shots++;
        }
      }else fan(1+extra,.18,200+danger*8);
      delay=1.5;break;
    }
    case 'bastion': {
      const guns=activeParts(e,'gun');
      if(e.salvo%3===0||!guns.length)fan(guns.length+extra,.19,185+danger*8);
      else for(const part of guns)enemyBullet(e,aim+Math.sign(part.dx)*.06,e.type,damage*1.2,215+danger*8,part.dx);
      delay=1.65;break;
    }
    case 'hive': {
      const bays=activeParts(e,'hangar');
      if(e.salvo%2&&bays.length) {
        for(const bay of bays)launch('dart',bay.x,bay.y,Math.sign(bay.dx)*(bay.dy>0?1:-1));
      }else fan(bays.length?1+extra:0,.23,165+danger*5,.85);
      delay=2.1;break;
    }
    case 'lance': {
      const relays=activeParts(e,'relay').length;
      fan(relays?relays-1+extra:0,.065,285+danger*5,relays?1.6:.85);
      delay=2.2;break;
    }
    case 'arsenal': {
      const side=e.salvo%2?1:-1;
      const racks=activeParts(e,'rack').filter(p=>Math.sign(p.dx)===side);
      if(!racks.length)enemyBullet(e,aim,e.type,damage*.65,165);
      for(const rack of racks)launch('warhead',rack.x,rack.y,Math.sign(rack.dy));
      delay=2.3;break;
    }
    case 'scythe':
      fan(1+extra,.19,205+danger*5,.7,Math.sin(e.salvo*.6)*.55);
      delay=.95;break;
  }
  e.shotAt=e.age+delay*(danger>3?.85:1)*(1-(difficulty-1)*.02);
  e.charge=0;e.aimAngle=null;
}
