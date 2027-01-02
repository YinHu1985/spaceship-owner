// The local +X axis is the simulated centreline. Keep the column and all
// travelling highlights inside the lane, with bloom confined to the emitter.
export function drawEnemyBeam(ctx,length,width,time,light,split=false) {
  const half=width/2;
  ctx.save();
  ctx.strokeStyle=split?'#e5caff':'#ffe5ca';
  ctx.lineWidth=split?2:3;
  ctx.beginPath();
  for(const y of [-half,half]){ctx.moveTo(0,y);ctx.lineTo(length,y);}
  ctx.stroke();
  ctx.restore();
  if(!light){
    ctx.fillStyle=split?'#ba6dffae':'#ff947c80';
    ctx.fillRect(0,-half,length,width);
    ctx.fillStyle=split?'#f9eeff':'#ffe8c9c0';
    ctx.fillRect(0,-width*.12,length,width*.24);
    return;
  }
  const edge=split?'#ac47ff78':'#ff553763';
  const band=split?'#d189ffbd':'#ff9459b0';
  const rim=split?'#ffceff':'#ffe39f';
  const gradient=ctx.createLinearGradient(0,-half,0,half);
  for(const [p,color] of [[0,edge],[.23,band],[.41,rim],[.5,'#fffdf7'],[.59,rim],[.77,band],[1,edge]]){
    gradient.addColorStop(p,color);
  }
  ctx.fillStyle=gradient;
  ctx.fillRect(0,-half,length,width);
  ctx.save();
  ctx.globalCompositeOperation='lighter';
  // Short highlights follow the beam, on opposite sides of the hot core.
  const stride=split?118:163;
  for(let i=0;i<2;i++){
    const y=(i?1:-1)*width*.29;
    ctx.fillStyle=split?'#ffbcff68':'#ffd37968';
    for(let x=(time*480+i*stride*.5)%stride-stride;x<length;x+=stride){
      const start=Math.max(0,x),end=Math.min(x+stride*.53,length);
      if(end>start)ctx.fillRect(start,y,end-start,Math.max(1,width*.027));
    }
  }
  const radius=split?27:width*.73;
  light.light(split?'violet':'red',0,0,radius*1.3,radius,.78);
  light.light(split?'violet':'gold',0,0,6,radius*1.24);
  ctx.restore();
}

// The leading arc catches more light. Leave the interior clear because
// contact is evaluated only against the perimeter of the expanding ring.
export function drawEnemyRipple(ctx,{x,y},{radiusX:rx,radiusY:ry,thickness},light) {
  ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);
  if(light&&ry>1){
    const tint=ctx.createLinearGradient(x,y-ry,x,y+ry);
    tint.addColorStop(0,'#983496');
    tint.addColorStop(.52,'#f257ba');
    tint.addColorStop(1,'#ffb3e6');
    ctx.strokeStyle=tint;
  }else ctx.strokeStyle='#f670c28c';
  ctx.lineWidth=thickness;ctx.stroke();
  ctx.strokeStyle='#ffe0f8';ctx.lineWidth=2;ctx.stroke();
}
