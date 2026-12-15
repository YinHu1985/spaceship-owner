import { COMBAT_WIDTH as W, COMBAT_HEIGHT as H, COMBAT_STEP as STEP } from './combat-world.js';
import { rng } from './random.js';

const sizes={ tender:[23,52,85], aegis:[23,48,82], tank:[21,16,87], rock:[26,35,76], warhead:[15,18,159], dart:[17,20,200] };

export function escortPlan(seed,surface){
  const random=rng(`${seed}:escort`);
  const modelId=['tender','aegis',surface?'tank':'rock','tank',null,null][Math.floor(random()*6)];
  return modelId?{modelId,x:120+random()*(W-240)}:null;
}

export function auxiliaryStats(modelId,x,y,side,scale) {
  const [r,base,speed]=sizes[modelId],hp=base*scale;
  return {auxiliary:true,r,hp,maxHp:hp,x,y,baseX:x,speed,side,shotAt:1.1,antiAir:modelId==='aegis'?8:0};
}

export function moveAuxiliary(e,{player,enemies,enemyScale,danger,difficulty,intercept,enemyBullet,aimEnemy}) {
  e.y+=e.speed*STEP;
  if(e.y>H+50){e.dead=true;return;}
  if(e.modelId==='warhead'){
    e.x+=Math.max(-115,Math.min(115,(player.x-e.x)*.62+e.side*78))*STEP;
    if(intercept(player,e))return;
    if(e.y>Math.max(260,Math.min(player.y-165,610))){
      const width=difficulty>=6?3:2,aim=aimEnemy(e,1.15);
      for(let i=-width;i<=width;i++)enemyBullet(e,aim+i*.24,'kinetic',5+danger*.55,230);
      e.dead=true;
    }
  }else if(e.modelId==='dart'){
    e.x=Math.max(24,Math.min(W-24,e.baseX+e.side*Math.sin(e.age*1.4)*125));
    if(e.age>=e.shotAt&&e.y<player.y-40){enemyBullet(e,aimEnemy(e),'kinetic',5+danger,200);e.shotAt=Infinity;}
  }else if(e.modelId==='tender'||e.modelId==='aegis'){
    e.linkId=null;
    if(e.y<0)return;
    const repair=e.modelId==='tender';
    const target=enemies.find(p=>!p.dead&&p.flight&&p.y>0&&Math.hypot(e.x-p.x,e.y-p.y)<260&&
      (repair?p.hp<p.maxHp:p.shield<20*enemyScale));
    if(!target)return;
    e.linkId=target.id;
    if(e.age<e.shotAt)return;
    if(repair)target.hp=Math.min(target.maxHp,target.hp+12*enemyScale);
    else {target.shield=20*enemyScale;target.maxShield=Math.max(target.shield,target.maxShield);}
    e.shotAt=e.age+.7;
  }
}
