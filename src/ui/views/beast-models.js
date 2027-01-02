// Local units, +Y towards the snout. The same closed sections form both the
// swimming pose and the chart model. Smooth skin has no mechanical panel seams.
const sides = [-1,1];
const skin = '#216367', belly = '#8ac9b0', ink = '#102837', jade = '#3da18c';
const mix = (a,b,t) => a.map((v,i)=>v+(b[i]-v)*t);

function join(m,a,b,colors) {
  for(let i=0;i<a.length;i++){
    const j=(i+1)%a.length;
    m.face([a[i],a[j],b[j],b[i]],colors[i%colors.length],.25);
  }
}

// Sections are [x,y,z,half width,half depth]. A zero radius makes a point.
function spindle(m,sections,colors,n=6) {
  let last;
  for(const [x,y,z,w,h] of sections){
    const ring=Array.from({length:n},(_,i)=>{
      const a=i*2*Math.PI/n;
      return [x+w*Math.sin(a),y,z+h*Math.cos(a)];
    });
    if(last)join(m,last,ring,colors);
    else if(w)m.face(ring,colors[0],.25);
    last=ring;
  }
  if(sections.at(-1)[3])m.face(last,colors[0],.25);
}

// Lens-shaped scale with a raised keel and a contrasting lip. Its lower
// facets continue into the body so the ridges read in profile as well.
function scale(m,rim,peak,base,fill,lip) {
  for(let i=0;i<rim.length;i++){
    const a=rim[i],b=rim[(i+1)%rim.length];
    const u=mix(a,peak,.17),v=mix(b,peak,.17);
    m.face([a,b,v,u],lip,.55);
    m.face([u,v,peak],fill,.22);
    m.face([b,a,base],skin,.25);
  }
}

export function buildShedScale(m) {
  scale(m,[[0,-9,0],[5,2,0],[0,7,0],[-5,2,0]],[0,1,3],[0,1,-2],jade,'mintGlow');
}

function wing(m,side,phase,charge,glow) {
  // A travelling wave bends the tips after the shoulders. Sweep the entire
  // outer chord aft when charging, including the vein and leading edge.
  const stations=[[9,21,-25,4.8],[18,16,-17,4],[28,9,-13,3],[38,1,-11,1.7],[46,-13,-13,0]];
  const sections=stations.map(([x,front,back,h],i)=>{
    const t=i/4,wave=Math.sin(phase-t*1.55);
    const reach=x+t*t*(4*wave-14*charge);
    const sweep=t*t*(4*wave-24*charge);
    const z=1+t*(9*Math.cos(phase-1.6*t)+charge*6);
    const at=(f,lift)=>[side*reach,front+(back-front)*f+sweep,z+lift*h];
    return [at(0,0),at(.08,.54),at(.25,1),at(.54,.7),at(.83,.35),at(1,0),at(.63,-.54),at(.24,-.65)];
  });
  for(let i=1;i<sections.length;i++){
    const a=sections[i-1],b=sections[i];
    join(m,a,b,['trim','paint',jade,skin,'#164258','#27575e','#548f86',belly]);
    // Luminous rays lie along the fin's curved ribs, tapering towards the tip.
    for(const k of [2,3]){
      const rim=(p,q,t)=>{const v=mix(p,q,t);v[2]+=.09;return v;};
      const width=(charge*.12+.13)*(k===2?1:.58);
      m.face([rim(a[k],a[k+1],0),rim(b[k],b[k+1],0),
        rim(b[k],b[k+1],width),rim(a[k],a[k+1],width)],k===2?glow:belly,.2);
    }
    if(i<sections.length-1){
      const [x,y,z]=b[3],r=1.9-.29*i+charge*.4;
      spindle(m,[[x,y-r,z,0,0],[x,y,z,r,r*.74],[x,y+r,z,0,0]],[glow],4);
    }
  }
  m.face(sections[0],skin,.25);
}

function mantle(m,boss,charge,glow) {
  const depth=boss?1.25:1;
  const body=[[0,-35,0,0,0],[0,-22,0,9,5],[0,-8,0,14,8],
    [0,6,0,16,9],[0,17,0,15,8],[0,24,0,10,5],[0,29,0,0,0]]
    .map(([x,y,z,w,h])=>[x,y,z,w,h*depth]);
  spindle(m,body,[skin,ink,'#499590',belly,belly,'#499590',ink,skin],8);

  for(let i=0;i<4;i++){
    const y=-25+8*i,w=7+2*i,z=(6+1.4*i)*depth;
    const rim=[[0,y-6,z-.8],[w,y-1,z*.41],[w+1,y+7,z*.37],[0,y+3,z+1],
      [-w-1,y+7,z*.37],[-w,y-1,z*.41]];
    scale(m,rim,[0,y,z+3],[0,y,0],i%2?'paint':jade,i%2?'trim':skin);
    if(boss){
      // The older animal has a crest of recurved spines rooted in each scute.
      const tip=[0,y-8,z+6.5-charge*3],root=[0,y+2,z+2];
      for(const s of sides){
        const flank=[s*2.8,y,z+1];
        m.face([flank,tip,root],'#efdb9f',.45);
        m.face([flank,[0,y-4,z],tip],'#a58152',.35);
      }
    }
  }
  for(const s of sides){
    // Sample the belly from the keel to the first corner of the octagon.
    // Matching the two adjacent body rings keeps slits on both body sizes.
    const gill=(y,t)=>{
      const i=y<6?2:3,a=body[i],b=body[i+1];
      const [,,,w,h]=mix(a,b,(y-a[1])/(b[1]-a[1]));
      return [s*w*t*Math.SQRT1_2,y,-h*(1-t+t*Math.SQRT1_2)-.2];
    };
    for(let i=0;i<4;i++){
      const y=10-i*5;
      m.face([gill(y+2.7,.59),gill(y+.4,.98),gill(y+.6,.59),gill(y,.18)],i===0?glow:ink,.25);
    }
    // Small paired eyes flank the larger light organ.
    spindle(m,[[s*11,12,5*depth,0,0],[s*11,16,6*depth,2.7,2.5],
      [s*10,19,5*depth,0,0]],['goldGlow','#a86c41',ink,ink,'#a86c41','goldGlow']);
  }
  const z=8*depth;
  spindle(m,[[0,3,z-1,0,0],[0,9,z,8,3],[0,15,z,10,4],[0,21,z-1,8,3],[0,25,z-3,0,0]],
    ['#2d776e',ink,skin,skin,skin,skin,ink,'#2d776e'],8);
  const w=5.5+2*charge;
  spindle(m,[[0,5,z+2,0,0],[0,13,z+3,w,3.3],[0,21,z+2,0,0]],[glow],8);
  spindle(m,[[0,6,z+2.7,0,0],[0,13,z+6,1.65,1.2],[0,20,z+2.7,0,0]],[ink],4);
}

function elder(m,s,phase,charge,glow) {
  const p=(x,y,z)=>[x*s,y,z];
  // A second pair of pointed lobes and overlapping shoulder scales broaden
  // the silhouette. They contract in towards the ribs ahead of a pounce.
  const spread=35+3*Math.sin(phase)-11*charge;
  scale(m,[p(7,-19,0),p(19,-24,2),p(spread,-37+3*Math.cos(phase),3+5*Math.sin(phase)),
    p(26,-13,1),p(15,0,0)],p(18,-17,6),p(17,-16,-3),jade,belly);
  for(let i=0;i<3;i++){
    const y=-17+i*8,x=20+i*2-3*charge;
    scale(m,[p(6,y,6),p(x,y-10,6),p(x-1,y+1,6),p(12,y+8,5)],
      p(14,y,11+i),p(12,y,1),i===1?'deep':'paint',i===1?glow:'#ebd28f');
  }
  const strand=[];
  for(let i=0;i<7;i++){
    const a=phase-i*.67, r=1.4-.12*i;
    strand.push([s*(16+i*(3.1+Math.sin(a)-charge)),11+i*5,1+i*Math.cos(a)*.75,r,r]);
  }
  spindle(m,strand,[glow,skin,skin,glow],4);
  const [x,y,z]=strand.at(-1);
  spindle(m,[[x,y-1,z,0,0],[x,y+1,z,2,2],[x,y+5,z,0,0]],[glow],5);
}

/** Native combat coordinates before the per-species scale and heading. */
export function buildBeastModel(m,id,phase=0,charge=0) {
  const boss=id==='leviathan',glow=charge>.56?'goldGlow':'mintGlow';
  const tail=[];
  for(let i=0;i<6;i++){
    const a=phase-i*.76,r=4-.62*i;
    tail.push([i*1.7*Math.sin(a),-24-5.6*i,i*.85*Math.cos(a),r,r*.9]);
  }
  spindle(m,tail,[jade,skin,ink,ink,skin,jade]);
  const [x,y,z]=tail.at(-1);
  spindle(m,[[x,y+2,z,0,0],[x,y,z,2,2],[x,y-4,z,0,0]],[glow],5);
  for(const s of sides){
    wing(m,s,phase,charge,glow);
    if(boss)elder(m,s,phase,charge,glow);
    spindle(m,[[s*10,5,-1,5,4],[s*17,15,0,4.5,4],[s*18,23,1,3,3],
      [s*(boss?11:15),boss?42:33,boss?6:2,0,0]],
      boss?['#fbebbb','#d6ae72','#856738']:['paint',jade,skin]);
  }
  mantle(m,boss,charge,glow);
}
