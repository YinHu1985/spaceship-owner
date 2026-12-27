/** Vector overlays, defense emblems and the fallback for hosts without texture surfaces. */
function pathCanvas(ctx,shape) {
  ctx.beginPath();
  if(shape.kind==='ellipse')ctx.ellipse(shape.x,shape.y,shape.rx,shape.ry,0,0,Math.PI*2);
  else {for(let i=0;i<shape.points.length;i++){const p=shape.points[i];if(i===0)ctx.moveTo(p[0],p[1]);else ctx.lineTo(p[0],p[1]);}if(!shape.open)ctx.closePath();}
}
export function paintCanvas(ctx,parts,colors) {
  for(const shape of parts){
    pathCanvas(ctx,shape);
    if(shape.fill){ctx.fillStyle=colors[shape.fill]||shape.fill;ctx.fill();}
    if(shape.stroke){ctx.strokeStyle=colors[shape.stroke]||shape.stroke;ctx.lineWidth=shape.width;ctx.stroke();}
  }
}
export function shapeSvg(shape,colors) {
  const style=`fill="${shape.fill?colors[shape.fill]||shape.fill:'none'}" stroke="${shape.stroke?colors[shape.stroke]||shape.stroke:'none'}" stroke-width="${shape.width}" stroke-linejoin="round" stroke-linecap="round"`;
  return shape.kind==='ellipse'?`<ellipse cx="${shape.x}" cy="${shape.y}" rx="${shape.rx}" ry="${shape.ry}" ${style}/>`:`<${shape.open?'polyline':'polygon'} points="${shape.points.map(p=>p.join(',')).join(' ')}" ${style}/>`;
}
