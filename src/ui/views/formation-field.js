import { COMBAT_HEIGHT as H, COMBAT_WIDTH as W } from '../../combat-world.js';

// Only full ships carry these marks. Launchable or orbiting drones are much
// smaller, never numbered and can keep the same paint as their parent craft.
export function drawFlagshipMark(ctx, player, size) {
  ctx.save();
  ctx.translate(player.x,player.y);
  ctx.lineJoin='round';
  ctx.beginPath();
  for(const side of [-1,1]){
    ctx.moveTo(side*38,-10);ctx.lineTo(side*45,0);ctx.lineTo(side*38,10);
  }
  // The aft chevrons stay visible against the engines, even at the bottom edge.
  const stern=Math.min(43,H-player.y-10*size);
  for(const y of [stern-7*size,stern+size]){
    ctx.moveTo(-10*size,y+5*size);ctx.lineTo(0,y);ctx.lineTo(10*size,y+5*size);
  }
  ctx.lineWidth=5*size;ctx.strokeStyle='#081823';ctx.stroke();
  ctx.lineWidth=2.6*size;ctx.strokeStyle='#ffdc92';ctx.stroke();
  ctx.restore();
}

/** Match the HUD's slot order, including gaps left by disabled escorts. */
export function drawEscortMark(ctx, escort, number, flagship, size, numberFont) {
  const {player,hull,maxHull,maxShield}=escort;
  const x=Math.max(30*size,Math.min(W-30*size,player.x));
  const below=player.y+47+10*size;
  // Flip above the nose near the bottom, or if a tag would cross the player's
  // hit point. The flagship and incoming fire are painted over tags as well.
  const flip=below+13*size>H||(Math.abs(x-flagship.x)<55&&Math.abs(below-flagship.y)<48);
  const y=flip?Math.max(13*size,player.y-45-10*size):below;
  const fraction=maxHull>0?Math.max(0,Math.min(1,hull/maxHull)):0;
  ctx.save();
  ctx.translate(x,y);ctx.scale(size,size);
  ctx.fillStyle='#081925e8';ctx.fillRect(-26,-11,22,22);ctx.fillRect(-4,-6,30,12);
  ctx.strokeStyle='#76cbcc';ctx.lineWidth=1.4;ctx.strokeRect(-26,-11,22,22);
  ctx.font=numberFont;ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillStyle='#b2fff4';ctx.fillText(String(number),-15,1);
  ctx.fillStyle='#2d4653';ctx.fillRect(-2,-4,26,8);
  if(maxShield>0){
    ctx.fillStyle='#6ac5ff';ctx.fillRect(-2,-4,26*Math.min(1,player.shield/maxShield),3);
  }
  ctx.fillStyle=fraction<=.25?'#ffbf83':'#6cd8c5';
  ctx.fillRect(-2,maxShield?0:-4,26*fraction,maxShield?4:8);
  ctx.restore();
}
