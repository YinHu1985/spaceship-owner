/** World-space telegraphs. The same simulation coordinates drive both quality modes. */
export function drawFlightSignals(ctx,enemies) {
  ctx.save();
  for(const e of enemies){
    if(e.dead)continue;
    if(e.linkId){
      const target=enemies.find(p=>p.id===e.linkId&&!p.dead);
      if(target){
        ctx.strokeStyle=e.modelId==='tender'?'#82ffb9':'#7ddfff';
        ctx.lineWidth=2;ctx.setLineDash([6,4]);
        ctx.beginPath();ctx.moveTo(e.x,e.y);ctx.lineTo(target.x,target.y);ctx.stroke();ctx.setLineDash([]);
      }
    }
    if(e.dashPhase==='warning'){
      ctx.save();ctx.translate(e.x,e.y);
      const length=Math.hypot(e.dashX-e.x,e.dashY-e.y);
      ctx.rotate(Math.atan2(e.dashY-e.y,e.dashX-e.x));
      ctx.fillStyle='#ff6e5024';ctx.fillRect(0,-e.r,length,e.r*2);
      ctx.strokeStyle='#ffab81';ctx.lineWidth=2;ctx.setLineDash([9,7]);
      ctx.strokeRect(0,-e.r,length,e.r*2);ctx.setLineDash([]);
      for(let x=80;x<length;x+=80){
        ctx.beginPath();ctx.moveTo(x,-13);ctx.lineTo(x+15,0);ctx.lineTo(x,13);ctx.stroke();
      }
      ctx.restore();
    }
    if(e.gateX!=null){
      ctx.lineWidth=3;ctx.strokeStyle='#9dffda';
      for(const side of [-1,1]){
        const x=e.gateX+side*e.gateWidth/2;
        ctx.beginPath();ctx.moveTo(x-side*14,10);ctx.lineTo(x,10);ctx.lineTo(x,32);ctx.lineTo(x-side*8,24);ctx.stroke();
      }
    }
    if(e.dashPhase==='stagger'||e.stripped){
      ctx.lineWidth=2;ctx.strokeStyle='#98ffd6';
      ctx.beginPath();ctx.arc(e.x,e.y,e.r+6,0,Math.PI*2);ctx.stroke();
    }
  }
  ctx.restore();
}

/** Thin contrasting rims preserve the true 5 px radius even over bright scenery. */
export function drawBarrage(ctx,b,color,ink=1) {
  ctx.fillStyle=color;ctx.strokeStyle='#0b1020';ctx.lineWidth=1.8*ink;
  ctx.beginPath();ctx.arc(b.x,b.y,b.r,0,Math.PI*2);ctx.stroke();ctx.fill();
  ctx.fillStyle='#fffaf4';ctx.fillRect(b.x-1.5*ink,b.y-1.5*ink,3*ink,3*ink);
}

/** In barrage phases the filled point is the hit area. During precision
 * steering the outer ring shows the regular projectile hit area. */
export function drawHitPoint(ctx,player,tick,precision=false){
  const point=precision?3.5:player.barrageRadius??5;
  const radius=precision?player.hitRadius:point+4;
  ctx.save();
  ctx.fillStyle='#fff';ctx.strokeStyle='#0b1320';ctx.lineWidth=3;
  ctx.beginPath();ctx.arc(player.x,player.y,point,0,Math.PI*2);ctx.stroke();ctx.fill();
  ctx.beginPath();ctx.arc(player.x,player.y,radius,0,Math.PI*2);ctx.stroke();
  ctx.strokeStyle=tick<player.barrageGraceUntil?'#ff9b81':'#61ffe4';ctx.lineWidth=1.5;
  ctx.stroke();
  ctx.restore();
}
