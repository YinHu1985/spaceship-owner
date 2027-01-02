// Local +Y is the first ray. All cuts have a pavilion underneath, including
// the loose crystals that can turn edge-on in the inspection view.
const TAU = 2*Math.PI;
const polar = (a,r,t=0,z=0) => [
  r*Math.sin(a)+t*Math.cos(a), r*Math.cos(a)-t*Math.sin(a), z,
];

// A hollow, hexagonal brilliant cut. Both crowns slope back into an open
// aperture, leaving a narrow gap around the suspended luminous diamond.
function nucleus(m,phase,r,flare) {
  const ring=(radius,z,twist=0)=>Array.from({length:12},(_,i)=>
    polar(-phase/6-i*TAU/12+twist,r*radius*(i%2 ? .9 : 1),0,r*z));
  const throat=ring(.53,0),top=ring(1,.075),bottom=ring(1,-.075);
  for(let i=0;i<12;i++){
    const j=(i+1)%12;
    m.face([bottom[i],bottom[j],top[j],top[i]],'violetGlow');
  }
  for(const side of [1,-1]){
    const rim=side>0?top:bottom, table=ring(.69,.61*side,.19*side);
    const lip=ring(.6,.59*side,.19*side);
    const cut=(points,mat)=>m.face(side>0?points:points.reverse(),mat,.22);
    for(let i=0;i<12;i++){
      const j=(i+1)%12;
      cut([rim[i],rim[j],table[j]],i%2?'amethyst':'sapphire');
      cut([rim[i],table[j],table[i]],i%2?'deep':'trim');
      cut([table[i],table[j],lip[j],lip[i]],i%2?'violetGlow':flare);
      cut([lip[i],lip[j],throat[j],throat[i]],'#2c185c');
    }
    const diamond=z=>Array.from({length:4},(_,i)=>polar(-i*TAU/4,r*(i%2 ? .34 : .5),0,z));
    const face=diamond(side*r*.48),mid=diamond(0);
    const apex=[0,0,side*r*.94];
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      cut([face[i],face[j],apex],i%2?'light':flare);
      cut([mid[i],mid[j],face[j],face[i]],'sapphire');
    }
  }
}

// Double-terminated prisms. A thin, unlit ridge runs all the way from the
// root to the point. The tips turn gold just before the spike volley.
function ray(m,a,phase,charge,flare) {
  const wave=Math.sin(phase+2*a),tilt=.24*Math.cos(phase-3*a);
  const inner=20+charge*4, outer=42+4*Math.sin(phase+3*a)+7*charge;
  const point=polar(a,outer,0,10*wave),root=polar(a,inner,0,2*wave);
  const cut=(r,w,z)=>[[-1,0],[-.13,.86],[.11,.86],[1,0],[.13,-.86],[-.11,-.86]]
    .map(([x,y])=>polar(a,r,w*(x-y*tilt),z+w*(y+x*tilt)));
  const waist=cut(29+3*charge,7.3,5*wave),rim=cut(32+3*charge,6.3,6*wave);
  const tip=rim.map(p=>p.map((x,i)=>x*.34+point[i]*.66));
  for(let i=0;i<6;i++){
    const j=(i+1)%6,ridge=i%3===1;
    const facet=i%3===0?'amethyst':'sapphire';
    m.face([root,waist[j],waist[i]],ridge?'violetGlow':i%3?'#3c297f':'#9568ec',.2);
    m.face([waist[i],waist[j],rim[j],rim[i]],ridge?flare:'paint',.6);
    m.face([rim[i],rim[j],tip[j],tip[i]],ridge?flare:i%3?'amethyst':'#bb9aff',.25);
    m.face([tip[i],tip[j],point],charge>.55?flare:ridge?'light':facet,.6);
  }
}

function splinter(m,a,r,z,length,width,flare) {
  const near=polar(a,r-length,0,z-1),far=polar(a,r+length,0,z+1);
  const belt=[polar(a,r,-width,z),polar(a,r,0,z+width),
    polar(a,r,width,z),polar(a,r,0,z-width)];
  for(let i=0;i<4;i++){
    const j=(i+1)%4;
    m.face([near,belt[j],belt[i]],i%2?'sapphire':'violetGlow');
    m.face([belt[i],belt[j],far],i%2?flare:'light');
  }
}

export function buildPrism(m) {
  splinter(m,0,0,0,10,6,'amethyst');
}

// Four thin arcs on the far side of the emitters form the shield's orbit.
// Each curves out of the plane and tapers at both ends.
function arc(m,a,phase) {
  const materials=['sapphire','amethyst','violetGlow','sapphire'];
  let previous;
  for(let i=0;i<=8;i++){
    const b=a+(i-4)*.18,z=-14+2*Math.cos(phase+2*b);
    const point=polar(b,39,0,z),w=1.6*Math.sin(i*Math.PI/8);
    const section=i===0||i===8?[point,point,point,point]:[
      polar(b,39-w,0,z),polar(b,39,0,z-w),polar(b,39+w,0,z),polar(b,39,0,z+w),
    ];
    if(previous)for(let k=0;k<4;k++){
      const j=(k+1)%4;
      m.face([previous[k],previous[j],section[j],section[k]],materials[k],.15);
    }
    previous=section;
  }
}

// The boss carries four swept, split crescents turning against the emitters.
function crown(m,a,phase,flare) {
  arc(m,a,phase);
  const z=11+3*Math.sin(phase+a);
  const peak=polar(a,57,0,z),base=polar(a,50,0,z-1);
  const ridge=polar(a,54,0,z+4),keel=polar(a,54,0,z-5);
  for(const side of [-1,1]){
    const horn=polar(a,45,side*15,z-6),joint=polar(a,50,side*7,z+1);
    const edge=polar(a,51.7,side*7,z);
    const cut=(points,mat)=>m.face(side>0?points:points.reverse(),mat,.3);
    cut([peak,ridge,edge],'violetGlow');
    cut([ridge,joint,edge],'trim');
    cut([ridge,base,joint],'amethyst');
    cut([peak,edge,keel],'sapphire');
    cut([keel,edge,base],'amethyst');
    cut([joint,horn,edge],'iceGlow');
    cut([base,horn,joint],'#6e39e9');
    cut([base,edge,horn],'sapphire');
  }
  splinter(m,a,43,z+2,5,2.7,flare);
}

export function buildCrystalModel(m,id,phase=0,charge=0,split=false) {
  const boss=id==='geode',count=boss?8:5;
  const flare=split?'violetGlow':charge>.55?'goldGlow':'iceGlow';
  nucleus(m,phase,15.5+1.1*Math.sin(phase)+3.5*charge,flare);
  // Each loop advances by whole sectors. Modulate height and length in
  // world azimuth so the last cached pose joins the first without a jump.
  for(let i=0;i<count;i++){
    const a=(i*TAU+(boss?2:1)*phase)/count;
    ray(m,a,phase,charge,flare);
    const b=(i*TAU-phase)/count;
    splinter(m,b,19.5+3.5*charge,9+3*Math.cos(phase+2*b),4.8,2.4,flare);
  }
  if(boss)for(let i=0;i<4;i++)crown(m,(i*TAU-phase)/4+.3,phase,flare);
}
