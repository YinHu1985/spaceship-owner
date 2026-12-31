import { rng } from './random.js';

const TAU=2*Math.PI, RADIUS=42;
const polar=(angle,r)=>({x:50+r*Math.cos(angle),y:50+r*Math.sin(angle)});
const round=point=>({...point,x:+point.x.toFixed(2),y:+point.y.toFixed(2)});
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

// Seed a complete circuit before filling in the systems along either shore.
// A spanning tree alone can leave a gap between the two ends of the ring.
function ringLayout(random,size,single) {
  const count=Math.round(2.4*Math.sqrt(size));
  const phase=single?Math.PI:random()*TAU;
  const layout=Array.from({length:count},(_,i)=>{
    const angle=phase+(i+(i?random()*.32-.16:0))*TAU/count;
    return round(polar(angle,single&&!i?RADIUS:30+random()*6));
  });
  return {layout,circuit:count,sample:()=>polar(random()*TAU,Math.sqrt(24**2+random()*(RADIUS**2-24**2)))};
}

function spiralLayout(random,size,single,arms) {
  const phase=single?Math.PI:random()*TAU;
  const direction=random()<.5?-1:1;
  // More arms need less winding and slimmer bands to keep the gaps visible.
  const twist=direction*(8.4/arms+random()*.45);
  const width=20-3*arms+(size>80?2:0)+Math.max(0,size-120)/25;
  const angle=(arm,r)=>phase+arm*TAU/arms+twist*(r/RADIUS-1);
  const onArm=(arm,r)=>({...polar(angle(arm,r),r),arm});
  const tips=Array.from({length:arms},(_,i)=>round(onArm(i,RADIUS)));
  const hub={x:50,y:50};
  const layout=single?[...tips,hub]:[hub,...tips];
  // Together with the tips, these inner anchors guarantee at least one
  // eligible pair per crossing, even on the smallest spiral charts.
  for(let i=0;i<arms;i++)layout.push(round(onArm(i,16+random()*3)));
  // Scatter across the normal to each arm. An angular offset alone would
  // crowd the core and leave the tips much wider than the middle.
  function sample() {
    const r=RADIUS*Math.sqrt(random()),arm=Math.floor(random()*arms),theta=angle(arm,r);
    const normal=theta+Math.atan(twist*r/RADIUS)+Math.PI/2;
    const offset=(random()-.5)*width,point=onArm(arm,r);
    point.x+=offset*Math.cos(normal);
    point.y+=offset*Math.sin(normal);
    return distance(point,hub)<=RADIUS?point:onArm(arm,r);
  }
  return {layout,sample,spiral:{arms,direction,hub}};
}

function initialLayout(random,size,single,shape) {
  if(shape==='ring')return ringLayout(random,size,single);
  if(shape.startsWith('spiral'))return spiralLayout(random,size,single,Number(shape.at(-1)));
  const layout=[single?{x:8,y:50}:shape==='square'?{x:49,y:48}:{x:50,y:50}];
  const sample=shape==='square'?()=>({x:8+84*random(),y:8+84*random()})
    :()=>polar(random()*TAU,RADIUS*Math.sqrt(random()));
  return {layout,sample};
}

/** Farthest-candidate sampling keeps even dense arms individually selectable.
 * Only final coordinates and normal bidirectional links reach the game. */
export function generateChartLayout(seed,sector,mode,size,shape) {
  const random=rng(`${seed}:${sector}:${mode}:${size}:expanded-positions`);
  const {layout,sample,circuit=0,spiral}=initialLayout(random,size,mode==='single',shape);
  while(layout.length<size) {
    let best,bestDistance=-1;
    // At the highest density spend extra samples only if two hit areas
    // would otherwise be very close. Keep the retry count bounded.
    for(let attempt=0;attempt<50 || (bestDistance<3.3**2 && attempt<300);attempt++) {
      const candidate=sample();
      let nearest=Infinity;
      for(const point of layout) {
        const dx=candidate.x-point.x,dy=candidate.y-point.y;
        nearest=Math.min(nearest,dx*dx+dy*dy);
        if(nearest<=bestDistance)break;
      }
      if(nearest>bestDistance){best=candidate;bestDistance=nearest;}
    }
    layout.push(round(best));
  }
  return {layout,edges:localRoutes(layout,circuit,spiral)};
}

// One crossing per gap, from the outer section to the facing bank of the
// next arm. On a two-arm chart this gives one crossing on each side.
function connectArms(layout,{arms,direction,hub},add) {
  const radii=layout.map(p=>distance(p,hub));
  for(let arm=0;arm<arms;arm++) {
    const next=(arm+direction+arms)%arms;
    let best=null;
    for(const [a,p] of layout.entries()) {
      if(p.arm!==arm||radii[a]<28)continue;
      for(const [b,q] of layout.entries()) {
        if(q.arm!==next||radii[b]<12||radii[b]>24)continue;
        const score=distance(p,q)+.5*Math.abs(radii[a]-36)+.4*Math.abs(radii[b]-17);
        if(!best||score<best.score)best={a,b,score};
      }
    }
    add(best.a,best.b);
  }
}

function localRoutes(layout,circuit,spiral) {
  const edges=[],seen=new Set();
  // Keep ordinary routes inside each arm outside the shared central cluster.
  const core=spiral&&new Set(layout.filter(p=>distance(p,spiral.hub)<=12));
  const distances=layout.map(a=>layout.map(b=>
    spiral && a!==spiral.hub && b!==spiral.hub && a.arm!==b.arm && !(core.has(a)&&core.has(b))
      ? Infinity : distance(a,b)));
  const add=(a,b)=>{
    const lo=Math.min(a,b),hi=Math.max(a,b),key=`${lo}:${hi}`;
    if(a!==b&&!seen.has(key)){seen.add(key);edges.push([`n${lo}`,`n${hi}`]);}
  };
  // Prim's algorithm. Update the cheapest connection to each remaining
  // star once per new vertex, avoiding repeated scans of the whole tree.
  const remaining=new Set(layout.keys()),parent=layout.map(()=>0);
  function visit(a) {
    remaining.delete(a);
    for(const b of remaining)if(distances[a][b]<distances[parent[b]][b])parent[b]=a;
  }
  if(!circuit)visit(0);
  for(let i=0;i<circuit;i++){add(i,(i+1)%circuit);visit(i);}
  while(remaining.size) {
    let best,cost=Infinity;
    for(const b of remaining) {
      const d=distances[parent[b]][b];
      if(d<cost){best=b;cost=d;}
    }
    add(parent[best],best);
    visit(best);
  }
  // Give every location two local neighbors for short return routes.
  for(let a=0;a<layout.length;a++) {
    const nearest=distances[a].map((d,b)=>({b,d})).filter(e=>e.b!==a&&Number.isFinite(e.d)).sort((x,y)=>x.d-y.d||x.b-y.b);
    nearest.slice(0,2).forEach(({b})=>add(a,b));
  }
  if(spiral)connectArms(layout,spiral,add);
  return edges;
}
