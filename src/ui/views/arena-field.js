import { COMBAT_WIDTH as W, COMBAT_HEIGHT as H } from '../../combat-world.js';
import { ARENA_HIT_RADIUS } from '../../arena-combat.js';
import { drawPlayerShip, drawWingDrone } from '../../player-art.js';

/** The divider and clock remain inside the visible battlefield on narrow views. */
export function drawArenaCourt(ctx, arena) {
  ctx.save();
  ctx.translate(0,H/2);
  ctx.strokeStyle='#9dc6d35e';ctx.lineWidth=1.5;
  ctx.setLineDash([12,10]);
  ctx.beginPath();ctx.moveTo(20,0);ctx.lineTo(W-20,0);ctx.stroke();
  ctx.setLineDash([]);
  for(const side of [-1,1]){
    ctx.strokeStyle=side<0?'#f1988370':'#60dacc70';
    ctx.beginPath();ctx.arc(W/2,0,82,side<0?Math.PI:0,side<0?Math.PI*2:Math.PI);ctx.stroke();
    for(const edge of [20,W-20]){
      ctx.fillStyle=side<0?'#f19d87':'#80d6cb';
      ctx.fillRect(edge-2,side*6,4,side*40);
      ctx.fillRect(edge,side*46,edge===20?18:-18,2);
    }
  }
  ctx.fillStyle='#081823dc';ctx.fillRect(W/2-51,-18,102,36);
  ctx.fillStyle=arena.seconds<=10?'#ff9a7a':'#c3d7de';
  ctx.font='bold 24px monospace';ctx.textAlign='center';
  const clock=[Math.floor(arena.seconds/60),arena.seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
  ctx.fillText(clock,W/2,8);
  ctx.restore();
}

export function drawArenaRival(ctx, enemy, {arena,elapsed}, quality) {
  for (const drone of arena.drones) {
    ctx.save();ctx.translate(drone.x,drone.y);ctx.rotate(Math.PI);
    drawWingDrone(ctx,arena.ship,{detail:quality,bank:-drone.bank,flash:drone.flash,thrust:.93});
    ctx.restore();
  }
  ctx.save();ctx.translate(enemy.x,enemy.y);
  ctx.rotate(Math.PI);
  if(elapsed-enemy.hitAt<.08)ctx.globalAlpha=.7;
  drawPlayerShip(ctx,arena.ship,{detail:quality,thrust:.86+Math.sin(elapsed*38)*.14});
  if(enemy.shield>0){
    ctx.strokeStyle='#88eaff91';ctx.lineWidth=1.6;
    ctx.beginPath();ctx.ellipse(0,-5,42,54,0,0,Math.PI*2);ctx.stroke();
  }
  ctx.restore();
  const x=Math.max(8,Math.min(W-124,enemy.x-58)), y=enemy.y<85?enemy.y+59:enemy.y-72;
  ctx.fillStyle='#060e16';ctx.fillRect(x-2,y-2,120,14);
  ctx.fillStyle='#f18e75';ctx.fillRect(x,y+4,116*enemy.hp/enemy.maxHp,6);
  if(enemy.maxShield){ctx.fillStyle='#71ceef';ctx.fillRect(x,y,116*enemy.shield/enemy.maxShield,3);}
}

export function drawArenaHitArea(ctx, player) {
  ctx.save();
  ctx.strokeStyle='#e5fff499';ctx.lineWidth=1.25;
  ctx.beginPath();ctx.arc(player.x,player.y,ARENA_HIT_RADIUS,0,2*Math.PI);ctx.stroke();
  ctx.restore();
}
