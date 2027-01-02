import { COMBAT_WIDTH as W, COMBAT_HEIGHT as H } from '../../combat-world.js';
import { ARENA_HIT_RADIUS } from '../../arena-combat.js';
import { drawAxialBeam, drawPilot, drawPilotDrone } from './hull-effects.js';

/** The divider and clock remain inside the visible battlefield on narrow views. */
export function drawArenaCourt(ctx, arena, clockFont) {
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
  ctx.font=clockFont;ctx.textAlign='center';
  const clock=[Math.floor(arena.seconds/60),arena.seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
  ctx.fillText(clock,W/2,8);
  ctx.restore();
}

export function drawArenaRival(ctx, enemy, {arena,elapsed}, quality, stage, light) {
  const {ability}=arena;
  if(ability?.type==='spinal'&&ability.active){
    drawAxialBeam(ctx,enemy,ability.beamWidth,ability.charging,true,light,elapsed);
  }
  for(const drone of arena.drones)drawPilotDrone(ctx,drone,arena.ship,elapsed,quality,true,stage);
  drawPilot(ctx,enemy,arena.ship,{ability,elapsed,quality,hostile:true,hit:elapsed-enemy.hitAt<.08,stage});
  const x=Math.max(8,Math.min(W-124,enemy.x-58)), y=enemy.y<85?enemy.y+59:enemy.y-72;
  ctx.fillStyle='#060e16';ctx.fillRect(x-2,y-2,120,14);
  ctx.fillStyle='#f18e75';ctx.fillRect(x,y+4,116*enemy.hp/enemy.maxHp,6);
  if(enemy.maxShield){ctx.fillStyle='#71ceef';ctx.fillRect(x,y,116*enemy.shield/enemy.maxShield,3);}
}

export function drawArenaHitArea(ctx, player) {
  ctx.save();
  ctx.strokeStyle='#e5fff499';ctx.lineWidth=1.25;
  ctx.beginPath();ctx.arc(player.x,player.y,player.hitRadius??ARENA_HIT_RADIUS,0,2*Math.PI);ctx.stroke();
  ctx.restore();
}
