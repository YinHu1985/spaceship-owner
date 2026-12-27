// Native combat units, +Y forward. The flight controller supplies the pivots
// of independent mounts, radar rotors and turrets. Rank only changes the paint.
const sides = [-1, 1];
const TAU = Math.PI * 2;
const mirrored = (points, side) => points.map(([x,y]) => [x * side, y]);

// Flush coatings on an armoured face: no extra blocks under each decal.
function stripe(m,x,y,z,w,h,mat,angle=0) {
  const c=Math.cos(angle),s=Math.sin(angle);
  m.face([[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>[
    x+(w*u*c-h*v*s)*.5, y+(w*u*s+h*v*c)*.5, z,
  ]),mat);
}
function grille(m,x,y,z,w,h,count,fin='alloy') {
  stripe(m,x,y,z+.04,w,h,'black');
  for(let i=0;i<count;i++) {
    const edge=y+h*((i+.28)/count-.5),rise=h/count*.36;
    m.face([[x-w*.45,edge,z+.1],[x+w*.45,edge,z+.1],
      [x+w*.45,edge+rise,z+.1+rise*.58],[x-w*.45,edge+rise,z+.1+rise*.58]],fin);
  }
}

// Recessed opening in a launch tube, shared by the bomber and the tracked
// launcher. Its dark end cap is inset from the bevel on the housing.
function launchPort(m,x,y,z,r) {
  m.disc(x,y,z,r,r,1,'alloy',8,.32);
  m.face(Array.from({length:8},(_,i)=>[x+.75*r*Math.cos(i*TAU/8),
    y+.75*r*Math.sin(i*TAU/8),z+.55]),'black');
  stripe(m,x,y,z+.61,.86*r,.36*r,'amber');
}

// Each nozzle is a tapered engine housing, a refractory collar and a throat.
function motor(m,x,y,z,r) {
  const end=[x,y,z];
  m.tube([x,y+2*r,z],[x,y+.32*r,z],1.24*r,.92*r,'iron',8);
  m.tube([x,y+.53*r,z],end,1.06*r,r,'titanium',8);
  m.tube(end,[x,y-.1*r,z],.8*r,.7*r,'optic',6);
  m.jet(x,y-.1*r,z,.78*r);
}

function cockpit(m,x,y,z,w,h) {
  m.loft([[x,y+h*.55,z,.26*w,.42*w],[x,y+h*.05,z+.28*w,w,.77*w],
    [x,y-h*.31,z+.37*w,.83*w,.68*w],[x,y-h*.52,z,.51*w,.28*w]],'glass');
  // The frame follows the sloping canopy. The transponder is below it.
  const crest=z+1.05*w;
  for(const s of sides) {
    m.face([[x+s*.56*w,y+h*.05,crest+.03],[x+s*.46*w,y-h*.31,crest+.03],
      [x+s*.64*w,y-h*.31,crest-.16*w],[x+s*.75*w,y+h*.05,crest-.16*w]],'iron');
  }
  stripe(m,x,y-h*.22,crest+.04,w,h*.043,'gold');
  m.box(x,y+h*.42,z+.44*w,w*.91,h*.12,w*.23,'optic');
}

function dart(m) {
  // Paper-thin swept tips merge into a heavier pair of engine nacelles.
  for(const s of sides) {
    m.plate(mirrored([[2,12],[10,4],[23,-17],[7,-9],[3,-13]],s),-2.4,.4,'deep',.75);
    m.plate(mirrored([[3,11],[11,1],[21.6,-15],[7,-6]],s),0,2.8,'paint',1.3);
    m.plate(mirrored([[7,6],[12,.5],[21.2,-13.5],[15,-6]],s),-.4,3.2,'alloy',.7);
    stripe(m,11.3*s,-4.3,2.9,.7,8,'deep',.54*s);
    stripe(m,15*s,-8.6,2.9,3,.55,'trim',.54*s);
    stripe(m,13*s,-5.2,2.9,3,1.1,'warning',.54*s);
    motor(m,5*s,-17,0,2.75);
    m.loft([[4*s,7,0,1.8,1.8],[5*s,-5,.4,3.6,3.8],[5*s,-13,.5,3.2,3.5]],'paint');
    m.plate(mirrored([[5,-6],[9,-16],[7.6,-18],[4.7,-10]],s),2,5.1,'deep',.8);
    stripe(m,s*5.6,-9.2,4.24,1,4,'alloy');
  }
  m.loft([[0,26,-.4,.45,.55],[0,11,0,4.4,3.2],[0,0,1,5.9,4.5],[0,-13,1,3,3]],'trim');
  cockpit(m,0,.1,4,3.35,15);
  m.box(0,16.5,2.1,1.9,8,1.2,'titanium',.42);
  m.box(0,-10,4.8,4.5,6,2,'iron',.65);
  grille(m,0,-10,5.8,3,4.5,3);
}

function skimmer(m) {
  // Two underslung foils with cut-outs between the nacelles and cockpit.
  for(const s of sides){
    m.plate(mirrored([[1,-4],[12,-6],[21,4],[14,10],[4,8]],s),-3,.1,'titanium',1.2);
    motor(m,s*17,-14,0,3.35);
    m.plate(mirrored([[10,19],[11,5],[15,-10],[20,-13],[25,-9],[23,6],[17,13]],s),-3.3,3.6,'paint',1.65);
    m.plate(mirrored([[11,18],[14,5],[19,5],[16,12]],s),2.8,4.4,'alloy',.6);
    m.plate(mirrored([[21,5],[22,-12],[25,-10],[24.5,2]],s),-.5,5.5,'trim',1);
    m.box(17*s,-3,3.8,4,10,1.4,'iron',.55,s*.19);
    stripe(m,17*s,-3.2,4.55,1.4,6.8,'optic',s*.19);
    stripe(m,18.1*s,4.2,3.72,6,.94,'deep',s*.19);
    stripe(m,22.8*s,-3.7,5.56,.84,5,'ivory',s*.1);
    stripe(m,15*s,9,4.55,2.2,1.5,'warning',s*.28);
    m.tube([s*7,4,1],[s*13,1,2.6],1.2,1.5,'iron',6);
  }
  m.loft([[0,23,0,1,1],[0,11,.3,5.4,3.6],[0,1,.6,7.2,4.7],[0,-10,0,4,2]],'paint');
  cockpit(m,0,5,4.3,3.8,14);
  m.box(0,-5,4,6,4,2,'alloy',.65);
  stripe(m,0,-5,5.1,4,1.6,'black');
}

function lancer(m) {
  motor(m,0,-21,-.2,5.1);
  m.loft([[0,9,-1,6,3],[0,0,0,10,5],[0,-17,0,8,5]],'deep');
  for(const s of sides) {
    m.plate(mirrored([[5,4],[7,-17],[10,-8],[18,1],[13,14],[9,10]],s),-2,2,'paint',1.1);
    m.plate(mirrored([[8,5],[10,-4],[16,2],[12,10]],s),1,3.3,'trim',1);
    stripe(m,12*s,5,3.43,3.6,1,'gold',.43*s);
    m.box(6.8*s,-7,3.8,4.5,18,4,'paint',1.1);
    grille(m,6.8*s,-10,5.8,2.8,7,4);
    m.loft([[3*s,26,1,1.1,1.3],[3.2*s,16,2,1.7,2.6],
      [3*s,5,2.1,2.2,2.8],[3*s,-6,2,2.4,3]],'alloy');
    m.box(3.3*s,18.2,3.7,3.8,4,2.4,'paint',.55);
  }
  m.tube([0,-8,2],[0,28,2],3.3,2.55,'iron',8);
  m.box(0,10,5,2,31,.8,'light',.25);
  m.box(0,23,3,10.5,4.6,5.8,'titanium',1);
  stripe(m,0,24,6,6,1,'optic');
  cockpit(m,0,-10.9,4.6,3.5,9.3);
}

function gunship(m) {
  m.plate([[-21,1],[-15,-10],[15,-10],[21,1],[14,8],[-14,8]],-4,1.2,'iron',1.5);
  for(const s of sides) {
    motor(m,s*10,-17,0,3.6);
    m.plate(mirrored([[7,5],[6,-7],[12,-16],[18,-14],[22,-2],[19,10],[14,14]],s),-3.5,4.3,'paint',1.8);
    m.box(s*18,-2,3.9,4.5,12,3.4,'trim',1,s*-.1);
    stripe(m,s*18,-2,5.64,1.8,7.8,'deep',s*-.1);
    m.tube([s*12,-4,4.1],[s*12,21,4.1],4.4,2.7,'iron',8);
    m.tube([s*12,6,4.1],[s*12,16,4.1],4.1,3.5,'alloy',8);
    m.tube([s*12,17,4.1],[s*12,24,4.1],4.1,3.7,'titanium',8);
    m.tube([s*12,21,4.1],[s*12,22.4,4.1],4,4,'warning',8);
    m.box(s*12,-4,5,9,11,6.6,'paint',1.1);
    grille(m,s*12,-5.1,8.3,5.5,5.5,3);
  }
  m.loft([[0,17,0,3,1.7],[0,9,.2,8,4.3],[0,-2,.2,8,5],[0,-11,0,5,3.5]],'trim');
  cockpit(m,0,3.7,4.3,4.4,12);
  m.box(0,-6,4.5,8,5,3.2,'deep',.8);
  stripe(m,0,-6,6.2,5.4,1.4,'optic');
}

function bomber(m) {
  m.plate([[-27,5],[-18,-7],[18,-7],[27,5],[21,10],[-21,10]],-3,.5,'titanium',1.25);
  for(const s of sides){
    const x=s*14;
    motor(m,x,-21,0,4);
    m.loft([[x,18,0,4,3],[x,13,0,6,5],[x,-6,0,7,5],[x,-15,0,5.3,4.4]],'paint');
    m.box(x,-1.8,5.4,8.5,23,2.7,'titanium');
    stripe(m,x,-2,6.8,7,20,'black');
    for(const y of [-8.4,-2,4.4])launchPort(m,x,y,6.85,3);
    m.plate(mirrored([[9,11],[19,11],[19,14],[14,20],[9,14]],s),1,6,'trim',1.45);
    stripe(m,x,13.2,6.1,6,1.2,'warning');
  }
  m.loft([[0,14,0,2,1.5],[0,8,.3,7.8,4],[0,-4,.3,6.8,5],[0,-10,0,4,3]],'paint');
  cockpit(m,0,2.5,4.6,4,12);
}

function suppressor(m) {
  // Three separate muzzle brakes and a wide, cranked delta planform.
  for(const s of sides){
    motor(m,14*s,-14,-.2,3.3);
    m.plate(mirrored([[1,7],[3,-5],[15,-12],[26,-2],[28,6],[17,10],[12,6],[6,10]],s),-3.3,2.4,'paint',1.15);
    m.plate(mirrored([[6,-3],[14,-11],[25,-2],[27,4],[16,-2]],s),2,4.1,'trim',.7);
    m.plate(mirrored([[7,-1],[15,-8],[17,-4],[14,4],[7,6]],s),1.6,4.3,'deep',1.25);
    stripe(m,s*20.5,3.6,2.5,5,1.6,'warning',s*-.45);
  }
  m.loft([[0,14,0,2.4,2],[0,5,1,7.5,4.5],[0,-5,1,6,4],[0,-15,0,1.6,1.25]],'paint');
  for(const s of [-1,0,1]){
    const x=14*s,y=s?3:10;
    m.tube([x,y-3,3],[x+3*s,y+12,3],3.2,1.9,'iron',6);
    m.tube([x+2*s,y+7,3],[x+3*s,y+12,3],2.6,2.45,'alloy',6);
    m.box(x,y,4.4,6.5,7,4,'titanium',1,-.22*s);
    stripe(m,x,y+1.6,6.5,3,1.2,'optic',-.22*s);
  }
  cockpit(m,0,0,4.9,3.8,13);
}

function courier(m) {
  // Split chassis with four copper-coloured standard shipping containers.
  m.box(0,0,-1.1,66,25,8,'iron',1.5);
  for(const s of sides){
    const x=s*23;
    motor(m,x,-23,0,4.45);
    m.plate(mirrored([[13,-18],[31,-18],[35,15],[28,23],[15,23]],s),-5.5,3.3,'paint',2.2);
    for(const y of [-9,9]){
      m.box(x,y,4.7,12.4,16.5,6.6,'gold',1.1);
      stripe(m,x,y,8.05,9.8,12.8,'warning');
      for(let i=-1;i<=1;i++)stripe(m,x+i*2.9,y,8.14,.96,9.8,'gold');
      for(const k of sides)stripe(m,x+4.7*k,y,8.2,.85,13.2,'titanium');
    }
    m.box(x+s*8,0,3.4,3.6,31,4.2,'trim',.85);
    stripe(m,x,20,3.4,7,1.7,'optic');
  }
  motor(m,0,-22,0,3.9);
  m.loft([[0,26,.8,4,2],[0,17,0,10,5.7],[0,-10,0,12,6.8],[0,-17,.7,8,4.8]],'trim');
  cockpit(m,0,15,5.4,5.7,11);
  m.box(0,-3,6.8,15,20,4.5,'paint',1.25);
  grille(m,0,-8.3,9.05,9,5.4,3);
  stripe(m,0,0,9.15,10,6.6,'iron');
  stripe(m,0,0,9.2,8,4.6,'warning');
  stripe(m,0,0,9.25,1.8,4.6,'iron');
}

function tender(m) {
  m.loft([[0,20,0,3,1.6],[0,11,0,12.3,4.6],[0,-11,0,13.8,5],[0,-17,0,9,3]],'trim');
  for(const s of sides){
    motor(m,s*10,-18,0,3.5);
    m.plate(mirrored([[10,-8],[21,-11],[24,0],[22,9],[11,10]],s),-4,3.5,'paint',2.1);
    m.tube([s*17,-6,3],[s*18,12,3],3.2,1.85,'titanium',8);
    m.box(s*17,-3,4.4,6.5,7,4.6,'ivory',.9);
    stripe(m,17*s,-3,6.75,4.6,2,'warning');
  }
  m.disc(0,-1,4.5,11,11,4.3,'iron',12,1.1);
  m.disc(0,-1,6.9,9.4,9.4,1.6,'deep',12,.7);
  for(let i=0;i<8;i++) {
    const a=i*TAU/8;
    stripe(m,9.8*Math.sin(a),-1-9.8*Math.cos(a),6.69,2.3,.85,'alloy',a);
  }
  for(const arm of [0,Math.PI*.5])stripe(m,0,-1,7.77,14,4.5,'light',arm);
  m.box(0,13.5,4.1,10,4,2,'glass',.7);
  stripe(m,0,13.5,5.2,6,1.4,'optic');
}

function aegis(m) {
  m.plate([[0,21],[-8,13],[-17,8],[-12,-8],[0,-18],[12,-8],[17,8],[8,13]],-4,2,'deep',1.5);
  for(const s of sides){
    motor(m,9*s,-16,-1,4);
    m.plate(mirrored([[8,-6],[18,-15],[25,-4],[20,11],[6,14],[12,6]],s),-3,4,'paint',1.7);
    m.plate(mirrored([[15,-4],[18,-11],[22,-5],[19,8],[14,10]],s),2.1,5.1,'trim',.9);
    grille(m,17*s,2.5,5.1,3.8,6,3);
    stripe(m,18.7*s,-4.2,5.23,3.7,1.5,'light');
  }
  m.plate([[0,-12],[13,-6],[10,8],[0,18],[-10,8],[-13,-6]],1,6,'titanium',1.3);
  m.plate([[0,-9],[10,-4],[8,6],[0,14],[-8,6],[-10,-4]],5.4,8,'glass',1.3);
  for(const s of sides){
    stripe(m,3.4*s,-4.8,8.1,7.5,1.25,'light',.48*s);
    stripe(m,6.2*s,1.2,8.1,1.5,8.9,'light',.15*s);
    stripe(m,2.8*s,8.1,8.1,8.2,1.35,'light',-s*.76);
  }
}

function warhead(m) {
  motor(m,0,-16,0,4.6);
  m.tube([0,-11,0],[0,10,0],5.7,5.6,'titanium',10);
  m.tube([0,10,0],[0,15,0],5.6,3.9,'warning',10);
  m.tube([0,15,0],[0,23,0],3.9,.45,'alloy',10);
  for(const y of [-8,4])m.tube([0,y,0],[0,y+2.1,0],5.9,5.9,'paint',10);
  for(const s of sides) {
    m.plate(mirrored([[4,8],[4,-8],[13,-16],[15,-7],[11,3]],s),-1.2,2,'paint',.9);
    m.plate(mirrored([[5,1],[6,-9],[12,-14],[10,-3]],s),1.6,3.4,'deep',.8);
    m.box(s*4,-2,4,1,16,1.2,'alloy',.2);
  }
  m.box(0,-1.4,5.5,3.3,7.5,.9,'iron',.35);
  stripe(m,0,-1.4,6.1,1.7,5.5,'optic');
}

function tank(m) {
  m.tube([0,-17,0],[0,17,0],14,14,'gold',14);
  for(const y of [-18,-12,10,16]){
    m.tube([0,y,0],[0,y+2.7,0],15,15,'titanium',14);
  }
  for(const s of sides) {
    m.box(s*16,0,0,6,30,14,'iron',2);
    m.box(s*15.4,0,7,3.5,29,4,'paint',.9);
    m.box(s*14,-14,0,9,9,17,'deep',1.35);
    m.box(s*14,14,0,9,9,17,'deep',1.35);
    m.tube([s*10,-10,11],[s*10,10,11],1.2,1.2,'amber',6);
  }
  m.box(0,-.4,14.1,13,16,1.8,'black',.75);
  m.face([[0,-7,15.1],[5.8,4.5,15.1],[-5.8,4.5,15.1]],'warning');
  stripe(m,0,-1.9,15.2,1.9,4.6,'black');
  stripe(m,0,2.7,15.2,1.8,1.8,'black');
}

// Irregular shared edges on the regolith mesh keep the silhouette closed
// when the rock banks. Pits and ridges are deterministic across encounters.
function rock(m) {
  const stone=['#83786f','#746e6a','#7a7471','#625d5a','#6f6865'];
  const ring=(latitude,j)=>{
    const c=Math.cos(latitude);
    return Array.from({length:15},(_,i)=>{
      const a=TAU*(i+.48*(j%2)+.12*Math.sin(i*21+j*72))/15;
      const k=1+.09*Math.sin(i*5+j*13)+.064*Math.sin(i*8+j*7);
      return [25*c*Math.cos(a)*k,24*c*Math.sin(a)*k,19*Math.sin(latitude)*k+Math.sin(i*57+j*37)*1.72];
    });
  };
  const rings=[-1.23,-.84,-.35,.1,.51,.93,1.26].map(ring);
  for(let j=0;j<rings.length;j++)for(let i=0;i<15;i++){
    const k=(i+1)%15,a=rings[j][i],b=rings[j][k];
    if(j===0)m.face([[0,0,-20],b,a],stone[2]);
    if(j===rings.length-1){m.face([a,b,[0,0,19]],stone[i%5]);continue;}
    const c=rings[j+1][i],d=rings[j+1][k];
    m.face([a,b,c],stone[(j*i+4)%5]);m.face([d,c,b],stone[(j+3*i)%5]);
  }
}

function turret(m) {
  const pad=[[-14,-24],[14,-24],[24,-14],[24,14],[14,24],[-14,24],[-24,14],[-24,-14]];
  m.plate(pad,-6,0,'iron',1.4);
  m.plate(pad.map(([x,y])=>[x*.92,y*.92]),-.6,3.5,'paint',1.7);
  m.disc(0,0,3,16,16,5,'iron',16,1);
  m.disc(0,0,5.4,13.7,13.7,1.1,'alloy',16);
  for(const s of sides) {
    m.box(0,s*18,3.8,17,5,2.4,'titanium',.8);
    grille(m,0,s*18,5,12,3,2,'iron');
    m.box(s*18,0,4.2,5,13,2.6,'deep',.75);
    grille(m,s*18,0,5.5,3.2,10,4);
    for(const k of sides){
      m.disc(s*15,15*k,3.6,3,3,1.5,'iron',6);
      m.disc(s*15,15*k,4.4,1.7,1.7,.7,'alloy',6);
      stripe(m,s*16,k*16,4.9,4,1.5,'warning',-.785*s*k);
    }
  }
}

function turretHead(m) {
  m.tube([0,6,1],[0,27,1],4.3,3,'iron',10);
  m.tube([0,12,1],[0,22,1],3.7,3.6,'alloy',8);
  m.box(0,25,1,9,7,8,'paint',1.35);
  m.tube([0,28,1],[0,30,1],3.6,3.5,'black',8);
  stripe(m,0,26.3,5.1,5.4,1.3,'amber');
  m.plate([[-14,1],[-9,-11],[7,-12],[14,-5],[11,8],[5,12],[-8,9]],-3,5,'paint',1.8);
  m.box(-3,-1,5.2,10.5,10,3.2,'titanium',1);
  stripe(m,-3,.5,6.9,7.6,3.6,'black');
  stripe(m,-3,.5,7.05,5.6,1.9,'optic');
  grille(m,6.7,-3,5,5.5,8,4);
  m.box(0,7,4.7,10,3.5,2,'trim',.6);
}

function crawler(m) {
  for(const s of sides) {
    m.plate([[-32,10],[-26,5],[25,5],[31,10],[31,15],[25,20],[-26,20],[-32,15]]
      .map(([x,y])=>[x,y*s]),-6,0,'black',1.2);
    for(let i=-4;i<=4;i++){
      m.box(i*6,s*13,0,4.3,12,2.3,'iron',.65);
      stripe(m,i*6,s*15.4,1.2,3.4,1.35,'titanium');
    }
    m.box(-.2,s*10.5,1.5,51,5.2,4,'paint',1.2);
  }
  m.plate([[-29,-6],[-22,-10],[23,-10],[29,-5],[29,5],[23,10],[-22,10],[-29,6]],-5,4,'paint',1.35);
  grille(m,-18.9,0,4,9,14,5);
  m.plate([[14,-7],[22,-7],[26,-4],[26,4],[22,7],[14,7]],3.6,5.6,'trim',.7);
  stripe(m,22,0,5.8,2.6,9,'glass');
  m.disc(0,0,4.1,12,12,2.8,'iron',12,1.15);
}

function crawlerHead(m) {
  m.box(0,0,0,25,14,5,'iron',1.3);
  for(const s of sides){
    const x=9*s;
    m.box(x,1,2.4,10.3,26,9,'paint',1.6);
    m.box(x,0,6.8,6.8,18,1.25,'black',.5);
    for(const y of [-6,0,6])launchPort(m,x,y,7.3,2.7);
    m.tube([x,13,2],[x,17,2],3.7,3.4,'titanium',8);
    stripe(m,x,11,7,6,1.7,'amber');
  }
  m.box(0,-3,3,6,16,6,'trim',.9);
  stripe(m,0,-1,6.1,3,6,'glass');
  stripe(m,0,.6,6.3,2,2,'optic');
}

// Boss mount coordinates belong to the hit grid and cannot bank with the
// parent. Keep the tenon on a black, faceted rim of radius sixteen.
function fitting(m,kind) {
  const socket=[[-9,-15],[9,-15],[15,-9],[15,9],[9,15],[-9,15],[-15,9],[-15,-9]];
  if(kind==='broken'){
    m.plate([[-8,-15],[0,-12],[9,-15],[13,-8],[10,-4],[16,8],[8,13],[-4,11],
      [-10,14],[-15,8],[-10,1],[-15,-9]],-4,.2,'iron',.9);
    m.disc(0,-1,0,11,10,2,'black',9,.5);
    for(const s of sides) {
      m.plate(mirrored([[11,9],[5,12],[9,3],[14,0]],s),.1,3.8,'#68594d',.8);
      m.tube([10*s,-10,0],[5*s,-5,3],1.7,.9,'gold',6);
      m.tube([5*s,-5,3],[3*s,3,1],1,.6,'#672e19',5);
      m.box(s*6,-9,1,3,1.1,.6,'#ef6439',.3,.65*s);
    }
    return;
  }
  m.plate(socket,-5,.3,'black',1.6);
  m.plate(socket.map(([x,y])=>[x*.91,y*.91]),-.7,2.5,'titanium',1.25);
  for(const s of sides)for(const k of sides){
    stripe(m,10*s,10*k,2.6,2.5,2,'iron',.785);
  }
  switch(kind) {
    case 'plate': {
      m.plate([[-16,-14],[16,-14],[16,9],[9,16],[-9,16],[-16,9]],1.5,7,'paint',2.6);
      for(const y of [-6,2])for(const s of sides) {
        m.box(s*6,y,7.16,13.2,4.3,1.2,'iron',.44,.35*s);
        stripe(m,s*6,y,7.9,11.8,1.5,'warning',.35*s);
      }
      m.box(0,10,7,13,3,1.8,'alloy',.5);
      break;
    }
    case 'engine': {
      for(const s of sides) {
        motor(m,5.6*s,-14,4,3.7);
        m.tube([5.6*s,8,4],[5.6*s,-8,4],4.1,4.8,'paint',8);
        m.box(5.6*s,0,8,4.6,11,1.65,'iron',.35);
        stripe(m,s*5.6,0,8.93,2.5,8,'light');
      }
      m.box(0,9,4.8,15,4,5,'alloy',.9);
      break;
    }
    case 'rack': {
      m.box(0,0,2.8,22,23,2.4,'iron',1);
      for(const x of [-5.4,5.4])for(const y of [-5.4,5.4]){
        m.disc(x,y,4,5,5,2,'alloy',8,.7);
        m.disc(x,y,5.2,4,4,1.35,'black',6);
        m.tube([x,y,5.8],[x,y,8],2.7,1.15,'warning',8);
      }
      break;
    }
    case 'hangar': {
      m.box(0,0,2.6,21,23,2,'black',.8);
      for(const s of sides) {
        m.box(s*10,.2,5,4,20,5.5,'paint',1.2);
        stripe(m,s*10,.2,7.82,1.4,15,'amber');
        for(const y of [-4,2,8])stripe(m,s*3.1,y,3.7,7,1.7,'warning',-.6*s);
      }
      m.box(0,-9,4.3,17,4,4.3,'trim',.78);
      stripe(m,0,-9,6.55,11,1.4,'light');
      break;
    }
    case 'shield': {
      m.disc(0,0,2,15.5,15.5,4,'paint',12,1.45);
      m.disc(0,0,4.2,12,12,2.5,'iron',12,.65);
      m.plate([[0,-11],[10,-5],[8,5],[0,12],[-8,5],[-10,-5]],5.3,7.1,'light',.45);
      m.plate([[0,-9],[8,-4],[6,4],[0,9],[-6,4],[-8,-4]],7,9.5,'glass',1.2);
      stripe(m,0,0,9.6,2,10,'light');
      break;
    }
    case 'gun': {
      for(const s of sides) {
        m.tube([5*s,-4,4],[5*s,17,4],4,2.75,'iron',8);
        m.tube([5*s,6,4],[5*s,14,4],3.3,3.2,'alloy',8);
        m.tube([5*s,12,4],[5*s,14,4],3.6,3.5,'warning',8);
      }
      m.box(0,-5,5,19,10,7,'paint',1.55);
      grille(m,0,-5,8.5,12,6,3);
      break;
    }
    case 'aa': {
      m.disc(0,0,3,13,13,4,'deep',12,1.3);
      m.disc(0,0,5.7,9,9,3.5,'paint',10,1);
      for(const x of [-10,-6,6,10]) {
        m.tube([x,1,6],[x,14,6],1.45,1.2,'alloy',6);
        m.box(x,-2,6,3.5,8,5.5,'iron',.75);
      }
      m.disc(0,-4,8,4.1,4.1,2.6,'glass',8,.95);
      stripe(m,0,-4,9.4,4.8,1.8,'optic');
      break;
    }
    case 'relay': {
      m.box(0,0,3,21,22,3.4,'deep',1.2);
      for(const s of sides) {
        m.tube([s*7,-10,5],[s*7,9,5],2.3,2.3,'gold',8);
        for(const y of [-7,7])m.box(7*s,y,7,5,2,2,'alloy',.45);
      }
      m.plate([[0,-10],[6,-10],[2,-3],[6,-3],[-4,11],[-2,3],[-7,3]],4.65,6.2,'amber',.55);
      break;
    }
    case 'cooler': {
      m.box(0,0,4,22,21,5,'black',1.2);
      for(let y=-8;y<=8;y+=4) {
        m.box(0,y,7,20,2.5,2.6,'alloy',.68);
        stripe(m,0,y+.2,8.4,16,1.05,'light');
      }
      for(const s of sides)m.box(s*9.6,0,8,3,22,3.3,'paint',.8);
      break;
    }
    default: throw Error('Unknown boss mount '+kind);
  }
}

// The orrery is an open flywheel. The star field remains visible between
// its vanes even in a bank. The lens is a separate, stationary mesh.
function rotate(points,a,cy=0) {
  const c=Math.cos(a),s=Math.sin(a);
  return points.map(([x,y])=>[x*c-y*s,cy+x*s+y*c]);
}

function hoop(m,r,w,z,n) {
  const vertex=(i,r,z)=>[r*Math.cos(i*TAU/n),r*Math.sin(i*TAU/n),z];
  for(let i=0;i<n;i++) {
    const rim=(r1,z1,r2,z2,mat)=>m.face([vertex(i,r1,z1),vertex(i+1,r1,z1),
      vertex(i+1,r2,z2),vertex(i,r2,z2)],mat);
    rim(r+w,z-4,r+w,z,'iron');
    rim(r+w,z,r+.63*w,z+1.8,'alloy');
    rim(r+.63*w,z+1.8,r-.63*w,z+1.8,'titanium');
    rim(r-.63*w,z+1.8,r-w,z,'gold');
    rim(r-w,z,r-w,z-4,'iron');
  }
}

function orreryRotor(m) {
  hoop(m,69,3.5,-5,48);
  for(let i=0;i<6;i++) {
    const a=i*TAU/6;
    const blade=(points,z0,z1,mat,bevel)=>m.plate(rotate(points,a),z0,z1,mat,bevel);
    blade([[-5,-20],[-23,-49],[-20,-71],[7,-92],[40,-79],[10,-70],[2,-43],[8,-23]],-10,1,'iron',3);
    blade([[-5,-23],[-20,-49],[-16,-64],[-6,-66],[0,-48],[6,-30]],-2,6,'titanium',2);
    blade([[-19,-49],[-18,-69],[7,-91],[39,-79],[9,-75],[0,-63],[-6,-44]],-4,9,'paint',4);
    blade([[-17,-69],[7,-91],[37,-79],[9,-84],[-16,-64]],3,10,'alloy',1.8);
    blade([[-7,-73],[8,-82],[25,-79],[5,-76]],8,9.7,'deep',.5);
    blade([[-18,-53],[-11,-70],[0,-66],[-4,-48]],7,11,'iron',1.5);
    blade([[-15,-55],[-10,-67],[-3,-64],[-7,-52]],10,11.5,'glass',.6);
    const [x,y]=rotate([[-9,-60]],a)[0];
    stripe(m,x,y,11.6,2.5,10,'light',a+.39);
    const [px,py]=rotate([[-8.5,-42]],a)[0];
    m.box(px,py,6.3,10,7,4.8,'black',1.2,a-.69);
    stripe(m,px,py,8.8,6,2,'optic',a-.69);
  }
  m.disc(0,0,-1,38,38,20,'deep',24,3.8);
  m.disc(0,0,8,34,34,4,'gold',24,1.4);
}

function orrery(m) {
  m.disc(0,0,0,31,31,19,'iron',24,2.3);
  m.disc(0,0,9,27,27,4,'glass',24,1);
  m.disc(0,0,11,18,18,6,'paint',18,1.5);
  m.disc(0,0,14,14,14,4,'black',18,1);
  for(let i=0;i<6;i++) {
    const a=TAU*i/6;
    m.plate(rotate([[-3,-18],[-4,-26],[0,-30],[4,-26],[3,-18]],a),10,15,'alloy',2.2);
    stripe(m,24*Math.sin(a),-24*Math.cos(a),15.1,2.1,5,'gold',a);
  }
  m.plate([[0,-21],[5,-5],[15,0],[5,5],[0,21],[-5,5],[-15,0],[-5,-5]],15,18,'optic',1);
  m.tube([0,0,17],[0,0,21],8,4,'light',12);
}

// Capacitor stacks run along the flanks of both heavy gunships. Each
// collar sits across the bus, leaving the hot emitter visible between them.
function accelerator(m,y0,y1,z,width) {
  const length=y1-y0,y=(y0+y1)/2;
  m.box(0,y,z,width*1.48,length,9,'iron',1.5);
  m.box(0,y,z+4,width,length-1,3,'black',.7);
  stripe(m,0,y,z+5.6,width*.65,length-2,'optic');
  stripe(m,0,y,z+5.7,width*.17,length-3,'amber');
  for(const s of sides) {
    m.tube([width*.52*s,y0,z+4],[width*.52*s,y1,z+4],2.4,1.9,'gold',8);
    for(let i=0;i<4;i++) {
      m.box(width*.57*s,y0+length*(i+.5)/4,z+5,width*.51,length*.185,6,
        i===3?'titanium':'alloy',1.5);
    }
  }
  m.box(0,y1-6,z+5,width*1.75,8,7,'iron',1.5);
  stripe(m,0,y1-6,z+8.6,width*1.25,2,'alloy');
}

function siege(m) {
  for(const s of sides) {
    const hull=(p,lo,hi,mat,b)=>m.plate(mirrored(p,s),lo,hi,mat,b);
    motor(m,s*68,-53,-2,8);
    motor(m,s*23,-67,-2,7);
    hull([[6,-47],[50,-40],[62,-49],[81,-49],[99,-23],[103,25],[90,51],[66,58],
      [39,45],[24,22],[8,31]],-14,-2,'iron',4);
    hull([[40,-25],[61,-47],[77,-49],[97,-22],[100,23],[87,49],[66,55],[43,42]],-6,7,'paint',5);
    hull([[73,-48],[82,-46],[99,-20],[101,25],[90,45],[92,20],[90,-18]],-5,6,'alloy',2.2);
    hull([[81,-36],[92,-16],[92,24],[84,40],[74,23],[74,-15]],6,12,'deep',2.6);
    m.box(s*83,3,12,13,42,4,'iron',1);
    grille(m,s*83,3,14,11,38,7);
    for(const y of [-23,30])m.box(s*83,y,11,8,4,4,'warning',.8);
    hull([[31,-52],[49,-41],[44,-5],[49,37],[42,50],[30,42],[23,16]],-7,13,'titanium',4);
    hull([[29,-50],[36,-42],[38,22],[32,38],[24,24]],10,17,'paint',2);
    m.box(s*59,1,9,33,7,6,'black',1.4);
    stripe(m,s*59,1,12.2,28,2,'optic');
    m.box(s*64,47,8,18,6,4,'titanium',.8,-.3*s);
    stripe(m,s*64,47,10.1,12,2,'ivory',-.3*s);
    m.box(s*96,17,6,3,13,3,'ivory',.6,-.1*s);
  }
  m.loft([[0,75,-1,15,8],[0,36,-2,27,13],[0,-21,-3,32,14],
    [0,-53,-3,30,12],[0,-65,-2,15,8]],'deep');
  for(const s of sides) {
    m.plate(mirrored([[13,-59],[24,-53],[29,-35],[25,38],[15,73],[11,60]],s),3,16,'paint',4);
    m.plate(mirrored([[25,-10],[28,-13],[24,35],[16,59],[18,36]],s),12,18,'alloy',1.8);
    m.box(s*20,-45,15,5,11,4,'ivory',.9,s*.25);
    stripe(m,s*20,29,16.1,3,9,'warning',s*.16);
  }
  m.box(0,-52,9,26,23,11,'titanium',2);
  grille(m,0,-52,14.5,20,16,4);
  accelerator(m,-10,77,7,16);
  m.disc(0,-21,10,24,24,13,'iron',20,2);
  m.disc(0,-21,16,20,20,6,'alloy',20,2);
  m.disc(0,-21,19,16,16,3,'gold',16,1.2);
  m.disc(0,-21,20.5,13,13,2,'glass',16,.7);
  for(let i=0;i<6;i++) {
    const a=(i+.5)*TAU/6;
    m.box(16*Math.sin(a),-21-16*Math.cos(a),20,4,7,4,'titanium',.9,a);
    stripe(m,16*Math.sin(a),-21-16*Math.cos(a),22.1,2,3,'iron',a);
  }
  m.tube([0,-21,21],[0,-21,23],10,8,'iron',12);
  m.tube([0,-21,23],[0,-21,25],8,4,'optic',12);
  m.disc(0,-21,25,4,4,1,'amber',10);
}

function warden(m) {
  for(const s of sides) {
    const hull=(p,lo,hi,mat,b)=>m.plate(mirrored(p,s),lo,hi,mat,b);
    motor(m,43*s,-97,1,5.8);
    motor(m,91*s,-58,0,5.6);
    hull([[7,-58],[43,-90],[58,-79],[58,-53],[75,-39],[100,-66],[110,-36],[123,-7],
      [112,36],[88,74],[46,53],[3,20]],-17,-4,'iron',4);
    // Swept tail with a raised, tapered exhaust fairing.
    m.loft([[31*s,-18,0,17,8],[41*s,-46,1,17,11],[46*s,-77,3,12,9],
      [44*s,-92,2,7,6]],'paint');
    hull([[44,-89],[55,-79],[54,-47],[38,-23],[48,-53]],3,14,'alloy',2.6);
    m.box(s*40,-62,12,8,28,5,'iron',1.4,.18*s);
    stripe(m,s*40,-62,14.6,3,21,'gold',.18*s);
    hull([[49,-39],[77,-29],[100,-63],[108,-33],[119,-7],[108,32],
      [87,71],[48,50],[30,18]],-9,7,'paint',6);
    hull([[98,-57],[105,-31],[119,-7],[109,33],[87,69],[96,33],[106,-6]],1,11,'alloy',3.4);
    hull([[93,-42],[102,-8],[99,32],[87,51],[80,31],[82,-12]],4,10,'deep',2);
    m.box(s*92,5,11,8,40,5,'iron',1.5,.065*s);
    stripe(m,s*92,5,13.6,2,32,'gold',.065*s);
    hull([[85,42],[96,36],[87,63],[58,49],[73,48]],5,11,'titanium',1.8);
    m.box(s*84,50,11,12,5,4,'black',.8,.4*s);
    stripe(m,s*84,50,13.1,9,2,'amber',.4*s);
    m.tube([47*s,-29,7],[54*s,-1,7],4,4,'titanium',8);
    m.tube([54*s,-1,7],[86*s,6,7],4,4,'titanium',8);
    m.box(72*s,3,11,25,3,2,'gold',.4,.2*s);
    hull([[12,-25],[43,-11],[54,26],[35,60],[15,72],[3,26]],-12,12,'deep',5);
    hull([[21,8],[43,14],[51,28],[33,57],[16,69]],4,16,'paint',3.7);
    hull([[52,26],[36,59],[17,69],[22,59],[33,53]],10,18,'alloy',2);
    m.box(s*29,42,16,10,16,5,'iron',1.4,.47*s);
    stripe(m,s*29,42,18.6,4,12,'warning',.47*s);
  }
  m.loft([[0,78,0,11,9],[0,24,-1,19,11],[0,-38,-1,25,12],
    [0,-72,0,13,8],[0,-84,0,7,6]],'titanium');
  accelerator(m,24,78,7,12);
  m.box(0,-63,10,16,32,7,'black',1.4);
  grille(m,0,-64,13.5,12,24,6);
  m.disc(0,-8,8,46,46,14,'iron',28,2);
  m.disc(0,-8,14,43,43,7,'paint',28,3.4);
  m.disc(0,-8,16,35,35,5,'black',24,1);
  for(let i=0;i<8;i++) {
    const a=i*TAU/8;
    m.plate(rotate([[-4,-31],[-6,-40],[0,-45],[6,-40],[4,-31]],a,-8),15,21,'alloy',2);
    stripe(m,38*Math.sin(a),-8-38*Math.cos(a),21.1,2,6,'gold',a);
  }
  m.disc(0,-8,18,29,29,5,'gold',24,1.8);
  m.disc(0,-8,20,26,26,3,'glass',24,1.4);
  m.plate([[-25,-8],[0,-24],[25,-8],[0,8]],21,24,'titanium',1.4);
  m.tube([0,-8,23],[0,-8,26],15,12,'iron',16);
  m.tube([0,-8,26],[0,-8,27],10,9,'optic',16);
  m.tube([0,-8,27],[0,-8,29],6,4,'glass',12);
  stripe(m,0,-8,29.1,3,8,'amber');
}

const models={dart,skimmer,lancer,gunship,bomber,suppressor,courier,tender,aegis,
  rock,tank,warhead,turret,crawler,'turret-head':turretHead,'crawler-head':crawlerHead,
  orrery,'orrery-rotor':orreryRotor,siege,warden};

export function buildHostileModel(m,id) {
  if(id.startsWith('part-'))return fitting(m,id.slice(5));
  if(!Object.hasOwn(models,id))throw Error('Unknown hostile mesh '+id);
  models[id](m);
}
