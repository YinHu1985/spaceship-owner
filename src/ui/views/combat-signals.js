/** World-space telegraphs. The same simulation coordinates drive both quality modes. */
// Local +Y points at the target. Round once to whole cells so the end never
// clips a chevron. Only the graphics are quantized, never the simulated lane.
export function drawWarningArrows(ctx,length,width,color,time=0,{lead=0,anchorEnd=false}={}) {
  const thin=width<20,wide=width>48;
  const step=thin?14:Math.min(43,Math.round(16+width*.3));
  const count=Math.round(length/step);
  if(!(count>0))return;
  const half=width/2,weight=thin?3.2:4.4;
  const band=thin?0:step*.36;
  const inset=thin?0:weight/2;
  const depth=thin?6.5:Math.min(width*.48,step-band-inset-1);
  const wing=wide?17:half-weight/2;
  const alpha=ctx.globalAlpha;
  // A pounce consumes cells from the start. Anchor the remaining marks to
  // the locked target so the animal cannot drag them forward as it moves.
  const origin=anchorEnd?length-count*step:0;
  const first=anchorEnd?-count:Math.round(lead/step);
  // Only brightness travels. Each fork continues the incoming row index.
  const period=thin?5:8;
  const phase=time*(thin?8:10)-first;
  ctx.save();
  ctx.lineCap=ctx.lineJoin='round';
  ctx.fillStyle=ctx.strokeStyle=color;
  ctx.lineWidth=weight;
  for(let i=0;i<count;i++){
    const pulse=(.5+.5*Math.cos((phase-i)*2*Math.PI/period))**4;
    const y=origin+step*(i+.5)+(band-depth-inset)/2;
    if(!thin){
      ctx.globalAlpha=alpha*(.2+.26*pulse);
      ctx.beginPath();
      ctx.moveTo(-half,y-band);ctx.lineTo(0,y+depth-band);ctx.lineTo(half,y-band);
      ctx.lineTo(half,y);ctx.lineTo(0,y+depth);ctx.lineTo(-half,y);ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha=alpha*(.68+.32*pulse);
    ctx.beginPath();
    const top=wide?y+depth-14:y;
    ctx.moveTo(-wing,top);ctx.lineTo(0,y+depth);ctx.lineTo(wing,top);
    if(wide){
      for(const side of [-1,1]){
        const edge=side*(half-weight/2);
        ctx.moveTo(edge,y-step*.22);ctx.lineTo(edge,y);ctx.lineTo(edge-side*7,y+depth*7/half);
      }
    }
    ctx.stroke();
  }
  ctx.restore();
}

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
      ctx.rotate(Math.atan2(e.x-e.dashX,e.dashY-e.y));
      drawWarningArrows(ctx,length,e.r*2,'#ff9c72',e.age);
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
export function drawBarrage(ctx,b,color,ink=1,stage) {
  ctx.fillStyle=color;ctx.strokeStyle='#0b1020';ctx.lineWidth=1.8*ink;
  ctx.beginPath();ctx.arc(b.x,b.y,b.r,0,Math.PI*2);ctx.stroke();
  if(stage?.projectile){
    // Spherical beads share one lit projection per colour across the whole fan.
    ctx.save();ctx.translate(b.x,b.y);
    stage.projectile(ctx,b.type==='beam'?'bolt-barrage-beam':'bolt-barrage-kinetic',0,b.r/5);
    ctx.restore();
    return;
  }
  ctx.fill();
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
