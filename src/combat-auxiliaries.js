import { CATALOG } from './catalog.js';
import { clusterFragments } from './combat-attachments.js';
import { COMBAT_WIDTH as W, COMBAT_HEIGHT as H, COMBAT_STEP as STEP } from './combat-world.js';
import { rng } from './random.js';

const sizes={ tender:[23,52,85], aegis:[23,48,82], tank:[21,16,87], rock:[26,35,76], warhead:[15,CATALOG.cluster.weapon.missileHp,159], dart:[17,20,200] };

export function escortPlan(seed,surface){
  const random=rng(`${seed}:escort`);
  const modelId=['tender','aegis',surface?'tank':'rock','tank',null,null][Math.floor(random()*6)];
  return modelId?{modelId,x:120+random()*(W-240)}:null;
}

export function auxiliaryStats(modelId,x,y,side,scale) {
  const [r,base,speed]=sizes[modelId],hp=modelId==='warhead'?base:base*scale;
  return {auxiliary:true,r,hp,maxHp:hp,x,y,baseX:x,speed,side,shotAt:1.1};
}

export function moveAuxiliary(e,{player,enemies,enemyScale=1,danger,difficulty,enemyBullet,aimEnemy,bullet}) {
  if(e.dead)return;
  e.y+=e.speed*STEP;
  if(e.y>H+50){e.dead=true;return;}
  if(e.modelId==='warhead'){
    if (player.y < e.y) e.ballistic = true;
    if (!e.ballistic && e.age * e.speed >= (e.coastDistance || 0)) {
      // Both heavy warheads leave one broadside. Peel apart after boost,
      // then close on the pilot before the fragment release distance.
      const room = e.side < 0 ? Math.min(e.x,player.x) : W-Math.max(e.x,player.x);
      const spread = Math.max(0,Math.min(1,(player.y-e.y-(e.splitRange??165))/350,(room-15)/135));
      e.vx = Math.max(-115,Math.min(115,(player.x-e.x)*.62+e.side*78*spread));
    }
    e.x += (e.vx || 0)*STEP;
    // Staying ahead of a warhead or passing it to the side evades the fan.
    if(!e.ballistic && Math.hypot(player.x-e.x,player.y-e.y)<=(e.splitRange??165)){
      const fragments=clusterFragments({x:e.x,y:e.y,weaponId:e.weaponId,friendly:false,
        clusterCount:e.clusterCount??(difficulty>=6?7:5),clusterAngle:e.clusterAngle??1.12,
        damage:e.damage??(5+danger*.55)*enemyScale},player);
      for(const part of fragments){
        if(bullet)bullet(part);
        else enemyBullet(e,Math.atan2(part.vx,part.vy),part.type,part.damage,230);
      }
      e.dead=true;
    }
  }else if(e.modelId==='dart'){
    e.x=Math.max(24,Math.min(W-24,e.baseX+e.side*Math.sin(e.age*1.4)*125));
    if(e.age>=e.shotAt&&e.y<player.y-40){
      const aim=aimEnemy(e),width=difficulty>=9?3:difficulty>=6?1:0;
      for(let i=-width;i<=width;i++)enemyBullet(e,aim+i*.045,e.type,e.sortieDamage??5+danger,width?290:200,0,e.weaponId);
      e.shotAt=Infinity;
    }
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
