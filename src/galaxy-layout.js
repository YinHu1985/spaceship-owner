/**
 * Calibrated against assets/galaxy-overview-v1.webp (1499 × 1049).
 * Image coordinates are percentages with y down. Follow the lower/right stellar arm
 * counterclockwise into the nucleus; the long upper-left arm is a different branch.
 * Keep this trace paired with the texture when changing the overview artwork.
 */
export const GALAXY_CORE=Object.freeze({x:52.2,y:50.4});
/** A closed route around the core, with no privileged final sector. */
export function galaxyRingPoint(progress) {
  const angle=progress*2*Math.PI;
  return {x:GALAXY_CORE.x+35*Math.sin(angle),y:GALAXY_CORE.y+34*Math.cos(angle)};
}
export const GALAXY_ARM_ANCHORS=Object.freeze([
  [43,88],[51,86],[59,82],[66,77],[72,71],[76,65],
  [79.5,59.5],[81.5,53],[81.5,47],[79,42.5],[74,38],
  [68,34.7],[61.5,31.8],[56,32.5],[51,35.5],[47,39],
  [45,43.5],[45.5,48],[48.5,51.5],[GALAXY_CORE.x,GALAXY_CORE.y],
].map(([x,y])=>Object.freeze({x,y})));

const clamp=value=>Math.max(0,Math.min(1,Number.isFinite(value)?value:0));
const mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
const distance=(a,b)=>Math.hypot((b.x-a.x)*10,(b.y-a.y)*7);
function curve(p0,p1,p2,p3,t){
  const coordinate=key=>.5*(2*p1[key]+(-p0[key]+p2[key])*t+(2*p0[key]-5*p1[key]+4*p2[key]-p3[key])*t*t+(-p0[key]+3*p1[key]-3*p2[key]+p3[key])*t*t*t);
  return{x:coordinate('x'),y:coordinate('y')};
}

// Build one short, static arc-length table. Nodes and route strokes use identical geometry.
const samples=[{...GALAXY_ARM_ANCHORS[0],length:0}];
for(let i=0;i<GALAXY_ARM_ANCHORS.length-1;i++){
  const [p0,p1,p2,p3]=[Math.max(0,i-1),i,i+1,Math.min(i+2,GALAXY_ARM_ANCHORS.length-1)].map(index=>GALAXY_ARM_ANCHORS[index]);
  for(let step=1;step<=16;step++){
    const point=curve(p0,p1,p2,p3,step/16),previous=samples.at(-1);
    samples.push({...point,length:previous.length+distance(previous,point)});
  }
}
const length=samples.at(-1).length;

/** Equal progress means equal distance along the visible dust lane, not equal angle. */
export function galaxyArmPoint(progress){
  const target=clamp(progress)*length;
  let left=0,right=samples.length-1;
  while(right-left>1){const middle=(left+right)>>1;if(samples[middle].length<target)left=middle;else right=middle;}
  const a=samples[left],b=samples[right];
  return mix(a,b,(target-a.length)/(b.length-a.length));
}

/** Slice the same calibrated curve so a gate link cannot cut across the inter-arm void. */
export function galaxyArmPath(from,to){
  const start=clamp(from),end=clamp(to),low=Math.min(start,end)*length,high=Math.max(start,end)*length;
  const interior=samples.filter(point=>point.length>low&&point.length<high);
  if(start>end)interior.reverse();
  const points=[galaxyArmPoint(start),...interior,galaxyArmPoint(end)];
  return points.map((point,index)=>`${index?'L':'M'}${(point.x*10).toFixed(2)},${(point.y*7).toFixed(2)}`).join(' ');
}
