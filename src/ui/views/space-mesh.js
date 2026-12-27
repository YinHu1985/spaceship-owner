// Hull coordinates are in the plane of the playfield, with +Z above the deck.
// Shared authoring primitives. Weld vertices and compute face normals only once.
const TAU = 2 * Math.PI;
const cross = ([x,y,z], [a,b,c]) => [y*c-z*b, z*a-x*c, x*b-y*a];
const delta = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const unit = v => {
  const n = Math.hypot(...v) || 1;
  return v.map(a=>a/n);
};
const orient = (a,b,c) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);

// Clip ears instead of making triangle fans across the gaps of swept wings.
function cap(points, emit) {
  const list = points.slice();
  let stalled = 0;
  while (list.length > 3 && stalled < list.length) {
    const [a,b,c] = list;
    const turn = orient(a,b,c);
    if (Math.abs(turn) < 1e-7) { list.splice(1,1); continue; }
    if (turn > 0 && !list.some((p,i)=>i>=3 &&
        orient(a,b,p)>=-1e-7 && orient(b,c,p)>=-1e-7 && orient(c,a,p)>=-1e-7)) {
      emit(a,b,c);
      list.splice(1,1);
      stalled = 0;
    } else {
      list.push(list.shift());
      stalled++;
    }
  }
  if (list.length === 3) emit(...list);
}

function inset(points, distance) {
  const edges = points.map(([x,y],i)=>{
    const [x1,y1] = points[(i+1)%points.length];
    const len = Math.hypot(x1-x,y1-y)||1;
    return [(y-y1)/len,(x1-x)/len,len];
  });
  return points.map(([x,y],i)=>{
    const [a,b,l] = edges[(i+points.length-1)%points.length];
    const [c,d,m] = edges[i];
    const k = Math.min(distance / Math.max(.24,1+a*c+b*d),l*.39,m*.39);
    return [x+(a+c)*k,y+(b+d)*k];
  });
}

export function createMesh() {
  const vertices=[], faces=[], jets=[], lookup=new Map();
  function vertex(p) {
    const key = p.join(',');
    if (!lookup.has(key)) {
      lookup.set(key,vertices.length);
      vertices.push(...p);
    }
    return lookup.get(key);
  }
  function triangle(a,b,c,mat,bevel=0) {
    const n = cross(delta(b,a),delta(c,a)), length = Math.hypot(...n);
    if (length < 1e-7) return;
    faces.push({a:vertex(a),b:vertex(b),c:vertex(c),nx:n[0]/length,ny:n[1]/length,nz:n[2]/length,mat,bevel});
  }
  function face(points,mat,bevel=0) {
    for (let i=1;i<points.length-1;i++) triangle(points[0],points[i],points[i+1],mat,bevel);
  }
  function bridge(low,high,mat,bevel=0) {
    for (let i=0;i<low.length;i++) {
      const j=(i+1)%low.length;
      face([low[i],low[j],high[j],high[i]],mat,bevel);
    }
  }
  function plate(points,z0,z1,mat,bevel=0) {
    const rim=points.filter(([x,y],i)=>{
      const prev=points[(i+points.length-1)%points.length];
      return x!==prev[0]||y!==prev[1];
    });
    if(rim.length<3)return;
    if(rim.reduce((sum,[x,y],i)=>{
      const next=rim[(i+1)%rim.length];
      return sum+x*next[1]-y*next[0];
    },0)<0)rim.reverse();
    const chamfer=Math.max(0,Math.min((z1-z0)*.8,bevel));
    const base=rim.map(([x,y])=>[x,y,z0]);
    const lip=rim.map(([x,y])=>[x,y,z1-chamfer]);
    bridge(base,lip,mat);
    let top=lip;
    if(chamfer) {
      top=inset(rim,chamfer).map(([x,y])=>[x,y,z1]);
      bridge(lip,top,mat,1);
    }
    cap(top,(a,b,c)=>triangle(a,b,c,mat));
    cap(base,(a,b,c)=>triangle(c,b,a,mat));
  }
  function box(x,y,z,w,h,depth,mat,bevel=0,angle=0) {
    const s=Math.sin(angle),c=Math.cos(angle);
    plate([[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>[
      x+(u*w*c-v*h*s)/2,y+(u*w*s+v*h*c)/2,
    ]),z-depth/2,z+depth/2,mat,bevel);
  }
  function disc(x,y,z,rx,ry,depth,mat,segments=12,bevel=0) {
    plate(Array.from({length:segments},(_,i)=>[
      x+rx*Math.cos(TAU*i/segments),y+ry*Math.sin(TAU*i/segments),
    ]),z-depth/2,z+depth/2,mat,bevel);
  }
  function tube(a,b,rA,rB,mat,segments=8) {
    const axis=unit(delta(b,a));
    const u=unit(cross(axis, Math.abs(axis[2])<.95?[0,0,1]:[1,0,0])), v=cross(axis,u);
    const ring=(p,r)=>Array.from({length:segments},(_,i)=>{
      const angle=i*TAU/segments;
      return p.map((x,k)=>x+r*(Math.cos(angle)*u[k]+Math.sin(angle)*v[k]));
    });
    const start=ring(a,rA),end=ring(b,rB);
    bridge(start,end,mat);
    face(start.reverse(),mat);face(end,mat);
  }
  function loft(rows,mat) {
    const profile=[[-1,-.45],[-.66,-1],[.66,-1],[1,-.45],[1,.36],[.58,1],[-.58,1],[-1,.36]];
    const rings=rows.map(([x,y,z,rx,rz])=>profile.map(([u,v])=>[x+rx*u,y,z+rz*v]));
    if(rows[0][1]<rows.at(-1)[1])rings.reverse();
    for(let i=1;i<rings.length;i++)bridge(rings[i-1],rings[i],mat);
    face(rings[0].reverse(),mat);face(rings.at(-1),mat);
  }
  function finish() {
    let extent=0;
    for(let i=0;i<vertices.length;i+=3)extent=Math.max(extent,Math.abs(vertices[i]),Math.abs(vertices[i+1]));
    return { vertices:Float32Array.from(vertices), faces, jets, extent };
  }
  return {plate,box,disc,tube,face,loft,jet:(x,y,z,r)=>jets.push([x,y,z,r]),finish};
}
