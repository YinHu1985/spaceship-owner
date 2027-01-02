// Local +Y follows the shot. The origin is the simulation's point of impact.
// Build the cross-sections once, then let the flight stage cache the projections.
const sides=[-1,1];
const mirror=(points,s)=>points.map(([x,y])=>[s*x,y]);

// Sweeping a profile around Z gives the light flak its open centre and keeps
// the two survival rounds circular from every direction of travel.
function revolve(m,profile) {
  const ring=(r,z)=>Array.from({length:16},(_,i)=>{
    const a=i*Math.PI/8;
    return [r*Math.cos(a),r*Math.sin(a),z];
  });
  let previous;
  for(const [r,z,mat] of profile) {
    const row=ring(r,z);
    if(previous)for(let i=0;i<row.length;i++){
      const j=(i+1)%row.length;
      m.face([previous[i],previous[j],row[j],row[i]],mat);
    }
    previous=row;
  }
}

function lightFlak(m) {
  revolve(m,[[2.6,-.5],[4,-1.6,'gold'],[6,0,'black'],[5,1,'black'],
    [4.1,1.6,'#ffad4c'],[3,1,'goldGlow'],[2.6,-.5,'amber']]);
}

function barrage(m,beam) {
  const shell=beam?'#d66eff':'#ff9d38';
  revolve(m,[[0,-3.6],[4,-2.7,shell],[5,0,shell],[4.5,1.5,shell],
    [3.7,2.7,beam?'violetGlow':'amber'],[2.2,3.9,beam?'#f199ff':'#ffbd4e'],
    [1.5,4.3,beam?'violetGlow':'goldGlow'],[0,4.45,'whiteGlow']]);
}

function slug(m) {
  m.disc(0,-.7,-.8,6,6.4,1,'black',14);
  m.tube([0,-5.5,0],[0,-2.3,0],3.1,4.7,'#dd5b21',12);
  m.tube([0,-3.5,0],[0,-2,0],4.7,4.8,'amber',12);
  m.tube([0,-2,0],[0,1.6,0],4.8,4.4,'#ffbb52',12);
  m.tube([0,1.6,0],[0,4.6,0],4.4,1.4,'goldGlow',12);
  m.disc(0,0,4.6,1.7,2.2,.35,'whiteGlow',8);
}

function plasma(m) {
  m.plate([[0,4.6],[4.5,1],[3.8,-6],[0,-15],[-3.8,-6],[-4.5,1]],-1,0,'black');
  m.loft([[0,3.8,0,.4,.5],[0,1,0,3.7,3.2],[0,-4,0,3.2,2.9],
    [0,-14,0,.2,.2]],'#d764ff');
  m.tube([0,-12,.6],[0,-1,2.4],.1,2.2,'violetGlow');
  m.tube([0,-1,2.4],[0,3.4,.5],2.2,.45,'violetGlow');
  m.face([[1.2,-1,4.7],[0,2.5,3],[-1.2,-1,4.7],[0,-10,2]],'whiteGlow');
}

function mine(m) {
  m.disc(0,0,0,7,7,4,'iron',12,.85);
  m.disc(0,0,1.8,6.4,6.4,1.5,'optic',16);
  m.disc(0,0,2.7,4.8,4.8,2.4,'black',8,.65);
  m.disc(0,0,4,2.4,2.4,1.1,'optic',8);
  for(const side of sides)for(const axis of sides){
    m.box(side*4,axis*4,2.2,2.6,3.4,2.5,'titanium',.6,-side*axis*Math.PI/4);
  }
}

function crystal(m) {
  m.plate([[0,11],[7.3,-3],[0,-14],[-7.3,-3]],-2,-.8,'#29132e');
  const tip=[0,9,0],tail=[0,-12,0];
  const cut=[[-6,-3,0],[-2,-3,4.4],[1,-3,4.5],[5,-3,2.6],[6,-3,0],[0,-3,-4]];
  const front=['#ff993b','goldGlow','#ffc279','amber','#a44835','#8c3f31'];
  const rear=['amber','#fff1cc','#ed733a','#ffbc7a','#ce5b29','#9f533b'];
  for(let i=0;i<cut.length;i++){
    const a=cut[i],b=cut[(i+1)%cut.length];
    m.face([a,b,tip],front[i]);
    m.face([b,a,tail],rear[i]);
  }
}

function dart(m) {
  m.plate([[-6,-7],[0,10],[6,-7],[0,-4]],-1,.1,'black');
  m.plate([[-5,-5.6],[0,8.5],[5,-5.6],[0,-3]],0,1.8,'#fc4026',.7);
  m.tube([0,-4,0],[0,4,0],2.1,1.9,'optic');
  m.tube([0,4,0],[0,9,0],2.1,.3,'goldGlow');
  m.box(0,0,2,1.3,5,.35,'goldGlow');
}

function rocket(m) {
  m.plate([[-4,-9],[-5,6],[0,15],[5,6],[4,-9]],-1,0,'black');
  for(const s of sides){
    m.plate(mirror([[3,2],[9.7,-5],[9.7,-11],[2,-7]],s),-1,1,'black');
    m.plate(mirror([[3,1],[8.7,-5.8],[8.7,-9.8],[2,-6.7]],s),0,2,'#ff4932',.65);
    m.plate(mirror([[4,-3],[8,-6],[8,-8],[4,-5]],s),2,2.3,'amber');
  }
  m.tube([0,-8,0],[0,6,0],3.7,4,'#ff5034',12);
  m.tube([0,-8.5,0],[0,-6,0],3.3,4.1,'iron',12);
  m.tube([0,-5.5,0],[0,-3.6,0],4.1,4.1,'optic',12);
  m.tube([0,6,0],[0,13,0],4,.3,'goldGlow',12);
  m.box(0,1,3.9,2.1,6,.65,'amber');
}

function torpedo(m) {
  m.plate([[-7,-19],[-16.5,-18],[-16.5,-8],[-9,2],[-9,16],[-3,25],
    [3,25],[9,16],[9,2],[16.5,-8],[16.5,-18],[7,-19]],-1,0,'black');
  m.loft([[0,23,0,3,2],[0,15,0,8,6],[0,-8,0,8,6],[0,-17,0,5,4]],'#fd492a');
  m.tube([0,16,0],[0,23,0],7,3,'goldGlow',12);
  m.tube([0,-18,0],[0,-12,0],5.8,6.6,'iron',12);
  m.tube([0,-18,0],[0,-16,0],5.9,6.2,'optic',12);
  for(const s of sides){
    m.plate(mirror([[7,3],[15,-9],[15,-17],[5,-13]],s),-2,2,'red',1);
    m.tube([11*s,-15,0],[11*s,-5,0],3.1,1.5,'#ff673a');
    m.tube([11*s,-15,0],[11*s,-13,0],3.3,3.1,'amber');
    m.tube([7*s,-9,1],[7*s,12,1],1.8,1.6,'optic');
  }
  // Two raised hazard bands distinguish the torpedo at phone resolution.
  m.box(0,0,5.6,13.4,28,3,'iron',1.4);
  m.box(0,0,7.1,10.8,25.5,.4,'black');
  for(const y of [1,11]){
    m.plate([[0,y],[6,y-3],[6,y-7],[0,y-4],[-6,y-7],[-6,y-3]],7.2,7.6,'goldGlow');
  }
  m.box(0,-11,7.5,6,1.5,.5,'optic');
}

const models={
  'bolt-kinetic':slug,'bolt-light':lightFlak,'bolt-beam':plasma,'bolt-crystal':crystal,'bolt-mine':mine,
  'bolt-barrage-kinetic':m=>barrage(m,false),'bolt-barrage-beam':m=>barrage(m,true),
  'bolt-missile-light':dart,'bolt-missile-medium':rocket,'bolt-missile-torpedo':torpedo,
};

export function buildProjectileModel(m,id) {
  if(!Object.hasOwn(models,id))throw Error('Unknown projectile mesh '+id);
  models[id](m);
}
