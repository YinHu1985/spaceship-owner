// Dimensions are in hull space. Bow points towards -Y, dorsal armour towards +Z.
// Command variants reuse the same airframes and have separate damageable sockets.
const sides = [-1, 1];

function panel(m, side, points, bottom, top, material, chamfer = 0) {
  m.plate(points.map(([x, y]) => [side*x, y]), bottom, top, material, chamfer);
}

// Stencilled stripes and seams are surface details, so they do not need
// the side walls and back faces of the plates they are painted on.
function marking(m, side, points, z, material) {
  const outline = points.map(([x, y]) => [side*x, y, z]);
  m.face(side===1 ? outline : outline.reverse(), material);
}

// Each station sets distance from the keel, leading and trailing edges, and
// the ridge elevation. The swept sections have an actual tapered aerofoil.
function wing(m, side, stations, material, edge) {
  const ribs = stations.map(([x, a, b, z, h]) => [
    [x*side, a, z-h*.45], [x*side, a+(b-a)*.29, z], [x*side, b, z-h*.85],
    [x*side, b-1, z-h], [x*side, a+1, z-h],
  ]);
  for (let i = 1; i < ribs.length; i++) {
    const a = ribs[i-1], b = ribs[i];
    for (let k = 0; k < a.length; k++) {
      const j = (k+1)%a.length;
      const strip = [a[k], b[k], b[j], a[j]];
      m.face(side===1 ? strip : strip.reverse(), k===0 ? edge : k===1 ? material : 'iron');
    }
  }
  m.face(side===1 ? ribs[0] : ribs[0].slice().reverse(), 'iron');
  m.face(side===1 ? ribs.at(-1).slice().reverse() : ribs.at(-1), 'alloy');
}

// A single turned section follows the engine case, then returns inside the
// bell. Sharing rims avoids hidden end caps between the concentric rings.
function drive(m, x, y, z, r) {
  const ring = (station,radius) => Array.from({length:8},(_,i)=>{
    const a=(i+.5)*Math.PI/4;
    return [x+r*radius*Math.cos(a),y+r*station,z+r*radius*Math.sin(a)];
  });
  let rim=ring(-3.2,1.06);
  m.face(rim,'iron');
  for(const [station,radius,material] of [
    [-1.5,1.23,'iron'],[-1.1,1.23,'titanium'],[-.88,1.16,'gold'],
    [-.84,.87,'iron'],[-.22,1.04,'black'],[0,1.09,'titanium'],
    [0,.91,'alloy'],[-.27,.71,'iron'],[-.32,.53,'optic'],
    [-.23,.39,'titanium'],[-.26,.29,'optic'],
  ]) {
    const next=ring(station,radius);
    for(let i=0;i<8;i++){
      const j=(i+1)%8;
      m.face([rim[i],next[i],next[j],rim[j]],material);
    }
    rim=next;
  }
  m.face(rim.reverse(),'light');
  m.jet(x,y,z,.78*r);
}

// A recessed service door and radiator on the underside. A single tapered
// skirt joins the whole assembly to the hull, with inlaid metal shutters.
function serviceBay(m,x,y,z,w,h) {
  const face=(points,depth,mat)=>m.face(points.map(([u,v])=>[x+w*u,y+h*v,z-depth]).reverse(),mat);
  const rim=[[-.32,-.5],[.32,-.5],[.5,-.33],[.5,.4],[.36,.5],[-.36,.5],[-.5,.4],[-.5,-.33]];
  for(let i=0;i<rim.length;i++){
    const a=rim[i],b=rim[(i+1)%rim.length];
    const at=([u,v],scale,height)=>[x+w*u*scale,y+h*v*scale,z+height];
    m.face([at(a,1,0),at(b,1,0),at(b,1.23,5),at(a,1.23,5)],'titanium');
  }
  face(rim,0,'iron');
  face([[-.28,-.46],[.28,-.46],[.43,-.32],[.43,-.06],[-.43,-.06],[-.43,-.32]],.28,'deep');
  face([[-.32,-.15],[.32,-.15],[.32,-.1],[-.32,-.1]],.45,'gold');
  face([[-.39,0],[.39,0],[.39,.4],[-.39,.4]],.15,'black');
  for(const v of [.04,.16,.28]){
    m.face([[x-w*.33,y+h*v,z-.25],[x-w*.33,y+h*(v+.075),z-1.1],
      [x+w*.33,y+h*(v+.075),z-1.1],[x+w*.33,y+h*v,z-.25]],'alloy');
  }
}

function accessDoors(m,x,y,z,w,h) {
  m.box(x,y,z+2,w,h,4,'iron');
  for(const side of sides) {
    const c=x+side*w*.24;
    m.box(c,y,z,w*.4,h*.91,1.7,'titanium');
    m.face([[c-w*.2,y-h*.32,z-1],[c-w*.2,y-h*.2,z-1],
      [c+w*.2,y-h*.2,z-1],[c+w*.2,y-h*.32,z-1]],'paint');
  }
}

function keel(m,y,z,w,h) {
  m.loft([[0,y-h*.54,z+6,w*.19,2],[0,y-h*.29,z+2,w*.5,4],
    [0,y+h*.31,z+2,w*.47,4],[0,y+h*.5,z+4,w*.24,3]],'titanium');
  m.loft([[0,y-h*.43,z+1,w*.055,2],[0,y-h*.21,z-2,w*.21,2],
    [0,y+h*.26,z-2,w*.21,2],[0,y+h*.4,z+1,w*.12,2]],'iron');
  m.face([[-w*.085,y-h*.2,z-4.1],[-w*.085,y+h*.17,z-4.1],
    [w*.085,y+h*.17,z-4.1],[w*.085,y-h*.2,z-4.1]],'paint');
  m.face([[-w*.1,y+h*.2,z-4.1],[-w*.1,y+h*.23,z-4.1],
    [w*.1,y+h*.23,z-4.1],[w*.1,y+h*.2,z-4.1]],'amber');
  for(const s of sides){
    m.box(s*w*.36,y,z-.2,w*.09,h*.64,3,'deep');
    m.box(s*w*.36,y-h*.16,z-1.8,w*.06,h*.21,.6,'gold');
  }
}

function radiator(m,x,y,z,w,len,n=4) {
  m.box(x,y,z,w,len,1.5,'iron',.5);
  m.box(x,y,z+.73,w-1.2,len-1.1,.45,'black');
  const pitch = (len-1)/n;
  for(let i=0;i<n;i++)m.box(x,y+(i-(n-1)*.5)*pitch,z+1,w-1.8,pitch*.44,.72,'alloy');
}

function gallery(m,x,y,z,len) {
  m.box(x,y,z,2.4,len,1.7,'black',.35);
  for(let i=-1;i<=1;i++)m.box(x,y+i*len*.3,z+.94,1.24,len*.18,.32,'amber');
}

// A stepped control island with wraparound glazing, roof overhang, a sensor
// array and offset aerials. The long window band faces the ship's bow.
function bridge(m,x,y,z,r) {
  const tier = (height,w,d,t,mat,bevel) =>
    m.disc(x,y,z+height*r*.73,w*r,d*r,t*r*.73,mat,8,bevel*r);
  tier(0,1,.78,.4,'iron',.11);
  tier(.19,.98,.77,.17,'gold',.04);
  tier(.39,.94,.73,.37,'glass',.05);
  tier(.6,.79,.51,.14,'ivory',.05);
  tier(.71,.66,.42,.17,'paint',.07);
  m.box(x,y+r*.07,z+.62*r,.64*r,.49*r,.14*r,'iron',.5);
  m.box(x,y-r*.614,z+r*.41,r*.69,1.3,r*.12,'optic');
  for(const s of sides){
    const mast = x+r*.31*s;
    m.box(mast,y+r*.17,z+.68*r,1.6,r*.23,.37*r,'titanium',.5);
    m.box(mast,y+r*.17,z+.83*r,.9,1.2,(s>0?.53:.34)*r,'alloy');
    m.box(x+s*r*.57,y-r*.467,z+r*.42,r*.31,1,r*.1,'amber',0,s*.56);
  }
  m.box(x,y+r*.14,z+.78*r,r*1.03,1.7,1.2,'titanium');
  m.box(x+r*.31,y+r*.17,z+1.1*r,1.1,1.2,.9,'red');
}

function spinal(m) {
  // Split shoulder mounts leave the entire axial gun barrel exposed.
  keel(m,6,-14,34,83);
  m.loft([[0,-48,-3,5,4],[0,-16,-2,21,10],[0,16,-1,27,12],[0,42,0,24,10],[0,55,0,16,8]],'titanium');
  for(const s of sides) {
    wing(m,s,[[12,-5,39,4,13],[35,3,27,1,8],[55,4,24,3,10]],'ivory','paint');
    panel(m,s,[[21,8],[52,9],[52,12],[19,12]],.5,3.8,'gold',.45);
    m.box(s*37,15,2.3,25,3,4,'iron',.7);
    m.box(s*37,15,4.3,12,1.1,.5,'alloy');
    m.loft([[s*54,-21,0,4,4],[s*54,-12,0,10,7],[s*54,16,0,11,7],[s*53,25,0,8,6]],'deep');
    serviceBay(m,s*54,0,-9,12,26);
    panel(m,s,[[47,-15],[55,-24],[64,-11],[65,16],[60,22],[48,21],[44,9]],3,10,'ivory',2.1);
    panel(m,s,[[47,-15],[55,-24],[62,-13],[61,-4],[47,-7]],9,11,'paint',.9);
    marking(m,s,[[48,-9],[62,-6],[62,-3],[48,-6]],11.08,'deep');
    marking(m,s,[[52,-16],[57,-16],[59,-14],[50,-14]],11.08,'trim');
    radiator(m,s*54,7,10,10,14);
    m.box(s*63,4,7,3,16,3,'iron');
    m.box(s*63,4,8.6,1.1,12,.6,'amber');
    drive(m,s*54,34,-1,6.3);
    panel(m,s,[[10,-50],[18,-43],[29,0],[28,28],[18,46],[9,27]],-6,7,'iron',2);
    panel(m,s,[[11,-52],[19,-42],[26,-18],[30,6],[24,15],[13,8],[10,-10]],2,12,'ivory',3);
    panel(m,s,[[14,-41],[19,-38],[23,-20],[13,-25]],9,12.8,'paint',1);
    panel(m,s,[[20,-19],[23,-17],[28,4],[23,8]],11,12.6,'paint',.45);
    gallery(m,s*15,-7,12,19);
    panel(m,s,[[10,6],[23,11],[28,24],[24,45],[12,53],[7,32]],6,13,'paint',2.7);
    panel(m,s,[[19,13],[24,18],[26,27],[18,24]],12,14,'deep',.65);
    m.box(s*21.5,21,14,4,2,.75,'gold');
    radiator(m,s*17,37,13,9,14);
    drive(m,s*16,60,-2,8);
  }
  drive(m,0,70,-1,8.7);
  m.tube([0,-76,5],[0,15,5],7.6,9.5,'iron',12);
  for(const y of [-73,-57,-24,-10])
    m.tube([0,y-2,5],[0,y+2,5],9.5,9.5,y===-57?'gold':'alloy',10);
  m.box(0,-38,13,8,59,3,'black',1);
  m.box(0,-40,14.5,2,56,.7,'optic');
  for(const s of sides) {
    m.box(s*6,-40,12.5,3.1,57,5,'titanium',1);
    for(const y of [-58,-48,-38,-28,-18])
      m.box(s*6.1,y,14,4.7,3.5,3.5,y===-58?'gold':'iron',.45);
    m.box(s*8,-6,10,4.5,17,7,'gold',.6);
  }
  m.tube([0,-76.6,5],[0,-76,5],5.3,5.3,'optic',10);
  m.box(0,-75,12,10,3,2,'optic');
  m.loft([[0,-2,10,9,3],[0,11,11,16,6],[0,32,10,17,6],[0,49,7,11,4]],'ivory');
  bridge(m,0,17,16,13);
  radiator(m,0,38,14.7,12,12);
}

function assault(m) {
  // Twin curved impact spurs. Their wide inner gap keeps them recognisable
  // even when this hull is the small, fast-moving point ship.
  m.loft([[0,-22,0,6,3],[0,-6,0,25,10],[0,22,0,41,12],[0,47,-2,30,11],[0,59,-3,14,7]],'iron');
  keel(m,20,-14,37,66);
  for(const s of sides){
    serviceBay(m,s*50,-13,-13,16,34);
    accessDoors(m,s*30,27,-15,13,19);
    m.loft([[s*44,-73,-1,1,1],[s*51,-48,-1,8,6],[s*52,-16,0,15,10],[s*43,11,-2,19,11],[s*26,41,-3,19,10],[s*21,49,-2,9,8]],'deep');
    panel(m,s,[[44,-74],[59,-49],[59,-39],[45,-42]],-3,6.5,'gold',1.2);
    marking(m,s,[[46,-64],[50,-58],[54,-44],[47,-44]],6.56,'warning');
    panel(m,s,[[45,-47],[58,-47],[60,-41],[45,-42]],6,8,'iron',.6);
    for(const x of [48,52,56]) m.box(s*x,-44,8,1,4,1,'titanium');
    panel(m,s,[[46,-43],[60,-42],[67,-22],[68,-9],[57,10],[36,6],[43,-11]],3,12,'ivory',2.9);
    panel(m,s,[[47,-41],[59,-40],[61,-34],[46,-33]],11,12.7,'paint',.5);
    panel(m,s,[[43,-20],[46,-18],[43,-5],[36,8],[32,9]],7,10,'titanium',1);
    panel(m,s,[[36,3],[58,7],[47,36],[22,50],[15,30]],3,12,'paint',2.4);
    panel(m,s,[[55,9],[60,6],[56,23],[42,38]],2,9,'alloy',1.2);
    panel(m,s,[[36,9],[51,11],[44,26],[37,33],[30,23]],11,14,'deep',1.2);
    panel(m,s,[[36,12],[48,13],[41,26],[37,28],[32,23]],13,15,'paint',.8);
    marking(m,s,[[35,16],[46,17],[45,19],[34,18]],15.08,'trim');
    m.box(s*53,-15,12,6.4,24,1.7,'titanium',.6,s*.15);
    m.box(s*53,-16,13,3.7,21,.5,'black',0,s*.15);
    for(let i=0;i<4;i++) m.box(s*(54.2-i*.6),-22+i*4,13.45,3.4,1.5,.5,'gold',0,s*.15);
    marking(m,s,[[43,-6],[63,-3],[60,1],[42,-3]],12.09,'paint');
    marking(m,s,[[42,-1],[59,2],[58,3],[41,0]],12.09,'iron');
    gallery(m,s*63,-14,12,13);
    drive(m,s*28,57,-3,8.7);
    drive(m,s*11,66,0,9.2);
    m.loft([[s*16,6,11,3,2],[s*24,23,12,10,6],[s*21,42,10,10,6],[s*14,53,9,5,3]],'ivory');
    radiator(m,s*23,34,17,9,12);
    // Outboard edges of the swept stabilisers stand high above the engines.
    m.loft([[s*25,22,17,1.6,1],[s*30,39,20,2.2,6],[s*32,54,24,1.2,4]],'paint');
  }
  m.loft([[0,-31,5,2,1],[0,-9,8,16,7],[0,15,11,20,8],[0,37,8,13,5]],'ivory');
  m.loft([[0,-12,13,2,1],[0,4,17,8,5],[0,18,17,7,5],[0,23,16,4,2]],'glass');
  m.box(0,2,22.1,1.8,12,.7,'optic');
  m.loft([[0,17,18,10,3],[0,27,16,11,4],[0,55,10,3,2]],'paint');
}

function interceptor(m) {
  keel(m,0,-10,21,73);
  m.loft([[0,-77,0,1,1],[0,-48,1,8,5],[0,-12,1,16,9],[0,16,0,19,9],[0,44,0,12,7]],'titanium');
  for(const s of sides){
    // Thin tapered leading edges, swept control surfaces and separate flaps.
    wing(m,s,[[9,-21,35,3,9],[32,3,35,1,7],[69,52,55,-3,2]],'ivory','paint');
    serviceBay(m,s*18,16,-9,10,28);
    m.tube([s*25,5,-6],[s*55,40,-5.2],1.7,.7,'paint',5);
    wing(m,s,[[20,16,32,3,5],[39,28,39,2,5],[63,49,52,-1.5,2]],'paint','iron');
    wing(m,s,[[16,-16,7,5,4],[24,-8,9,5,5],[50,29,31,1,1]],'alloy','warning');
    wing(m,s,[[29,9,22,4,4],[42,24,33,2.7,4],[68,51,54,-1,2]],'paint','deep');
    wing(m,s,[[28,25,32,4,5],[36,31,37,3.5,4],[52,44,47,.4,2]],'ivory','alloy');
    m.tube([s*28,22,3],[s*59,47,0],.8,.21,'iron',6);
    m.loft([[s*12,-12,1,4,2],[s*19,5,1,8,6],[s*18,33,0,7,7],[s*15,47,0,6,6]],'iron');
    m.loft([[s*12,-16,4,1,1],[s*19,11,5,8,6],[s*18,33,4,7,5],[s*17,42,3,5,4]],'ivory');
    m.loft([[s*17,14,10,1,1],[s*21,32,14,1.8,9],[s*25,54,22,1.2,3]],'paint');
    drive(m,s*16,51,0,6.5);
    m.box(s*23,11,9,3.5,18,3,'deep',.6,-s*.18);
    m.box(s*23,11,10.6,1.1,10,.7,'optic',0,-s*.18);
    m.box(s*14,26,10,5.6,21,2,'iron',.7);
    for(const y of [19,23,27,31])m.box(s*14,y,11,4.3,1.2,1,'titanium');
    m.loft([[s*6,-31,9,1,1],[s*12,-11,10,3,3],[s*16,2,10,3,2],[s*16,17,10,1,1]],'paint');
    m.tube([s*6,-30,10],[s*12,-6,13],.5,.9,'gold',6);
    m.tube([s*12,-24,0],[s*15,6,0],1,2,'iron',6);
  }
  drive(m,0,58,1,8);
  m.loft([[0,-76,1,1,1],[0,-46,6,6,3],[0,-13,7,13,7],[0,18,7,13,6],[0,42,3,6,5]],'ivory');
  m.loft([[0,-53,8,.7,1],[0,-32,11,7,4],[0,-10,13,9,7],[0,2,12,7,6],[0,10,10,5,2]],'paint');
  m.loft([[0,-45,10,1,1],[0,-30,13,5.3,4],[0,-13,16,7,6],[0,-1,15,6,5],[0,4,14,5,3]],'glass');
  m.box(0,-9,21.8,1.7,5,1,'optic');
  m.face([[-3,-34,16.2],[-1,-34,16.2],[-2,-14,22.6],[-4,-15,22.4]],'alloy');
  m.loft([[0,2,13,7,5],[0,17,12,9,5],[0,36,9,6,3]],'paint');
  radiator(m,0,19,16.3,8,13);
  m.loft([[0,-77,1,.5,.5],[0,-63,3,2,2],[0,-53,7,1,1]],'warning');
}

function guardian(m) {
  keel(m,-5,-14,43,97);
  m.loft([[0,-74,-2,2,2],[0,-41,-1,22,8],[0,3,-1,44,12],[0,37,0,37,11],[0,55,0,24,8]],'iron');
  for(const s of sides){
    // Continuous shield belt along each flank, proud of the armoured bow.
    serviceBay(m,s*51,8,-12,13,37);
    m.loft([[s*12,-41,-6,2,2],[s*27,-7,-9,7,4],[s*31,20,-9,9,4],[s*27,34,-7,5,2]],'deep');
    panel(m,s,[[15,-27],[54,-15],[65,20],[56,37],[28,41]],-8,5,'titanium',3);
    m.loft([[s*49,-42,3,1,2],[s*52,-24,2,7,7],[s*55,10,2,10,12],[s*50,36,2,9,9],[s*46,46,1,7,6]],'paint');
    panel(m,s,[[50,-42],[64,-16],[67,6],[64,22],[56,31],[49,4],[46,-24]],6,16,'ivory',2.8);
    panel(m,s,[[49,-26],[53,-20],[57,3],[52,17],[49,5]],14,17,'paint',1);
    m.box(s*60,-1,16,4,25,2,'iron',.45,-s*.17);
    m.box(s*60,-1,17,1.6,19,1,'optic',0,-s*.17);
    for(const y of [-9,0,9]) m.box(s*(60+y*.17),y,17.5,5.5,1.5,1.3,'gold',0,-s*.17);
    m.box(s*57,25,11,5,9,3,'gold',.7);
    drive(m,s*46,55,0,7.5);
    drive(m,s*23,66,0,10.7);
    // Broad forward shield armour with a narrow gap for the keel.
    panel(m,s,[[1,-68],[22,-48],[45,-16],[42,10],[21,24],[1,1]],-4,11,'titanium',3);
    panel(m,s,[[5,-64],[26,-43],[43,-18],[36,-1],[18,-8],[5,-23]],6,14,'ivory',2.5);
    panel(m,s,[[8,-53],[26,-38],[35,-23],[14,-36]],13,15,'alloy',.65);
    panel(m,s,[[9,-49],[25,-36],[32,-24],[11,-35]],14,16,'ivory',.85);
    marking(m,s,[[12,-41],[26,-32],[27,-30],[12,-39]],16.08,'paint');
    panel(m,s,[[15,-29],[37,-21],[37,-17],[14,-24]],13,15,'titanium',.6);
    marking(m,s,[[16,-27],[36,-20],[36,-18],[16,-25]],15.08,'iron');
    for(let i=0;i<4;i++) m.box(s*(19+i*5),-24.9+i*1.74,15.2,2.9,.92,.47,'amber',0,s*.32);
    panel(m,s,[[17,-21],[35,-14],[32,-1],[24,10],[18,0]],10,15,'paint',1.4);
    panel(m,s,[[21,-17],[34,-12],[30,-2],[24,4]],14,16,'ivory',1.1);
    panel(m,s,[[39,-11],[45,-4],[40,14],[29,23],[24,17],[29,2]],9,13,'paint',1.7);
    panel(m,s,[[26,20],[39,14],[38,38],[31,47],[13,53],[11,36]],5,13,'ivory',2);
    radiator(m,s*27,33,13,13,17,5);
    gallery(m,s*41,1,12.7,14);
  }
  drive(m,0,61,-1,9);
  m.loft([[0,-74,0,1,1],[0,-56,10,6,5],[0,-25,12,10,5],[0,4,13,20,6],[0,36,12,15,4],[0,48,10,6,3]],'ivory');
  m.loft([[0,-71,3,1,1],[0,-55,14,3.8,2],[0,-22,16,6,2],[0,-2,18,9,2],[0,11,18,7,1]],'paint');
  m.disc(0,-3,19,8,7,3,'iron',8,.7);
  m.disc(0,-3,20.5,5,4,1.3,'optic',8);
  bridge(m,0,19,17,13);
  radiator(m,0,38,16,11,11,3);
}

function carrier(m) {
  // Paired launch decks with recessed steel runways and four open hangars.
  keel(m,15,-11,32,68);
  m.loft([[0,-27,-3,12,4],[0,-14,-1,44,7],[0,37,-1,56,9],[0,55,0,27,9]],'iron');
  m.loft([[0,-40,6,7,6],[0,-20,6,19,9],[0,16,9,21,8],[0,49,7,16,7],[0,59,1,10,6]],'paint');
  drive(m,0,69,-1,9.7);
  for(const s of sides) {
    m.loft([[s*33,-67,-3,8,4],[s*38,-54,-3,17,9],[s*42,-30,-1,20,10],[s*43,35,0,20,10],[s*42,55,0,13,7]],'deep');
    accessDoors(m,s*39,-31,-14,21,42);
    serviceBay(m,s*42,16,-13,20,36);
    panel(m,s,[[24,-69],[37,-63],[56,-53],[62,-34],[65,34],[56,51],[20,49],[16,-39]],0,10,'ivory',2.5);
    panel(m,s,[[24,-62],[39,-57],[47,-40],[47,45],[23,44]],8,11.3,'paint',.8);
    m.box(s*35,-4,11.8,17,93,1.6,'iron',.55);
    m.box(s*35,-4,12.7,11,89,.55,'#5f6975');
    for(let i=0;i<6;i++) {
      const y=-37+i*14;
      marking(m,s,[[29.5,y],[40.5,y],[40.5,y+1],[29.5,y+1]],13.02,'iron');
    }
    marking(m,s,[[38,-45],[41,-45],[41,-36],[38,-36]],13.03,'warning');
    marking(m,s,[[30,-45],[33,-45],[33,-36],[30,-36]],13.03,'warning');
    for(const dx of [-4,0,4])m.box(s*(35+dx),34,13.2,1.8,6,.5,'ivory');
    for(const d of sides)m.box(s*35+d*6.5,-3,13,1.2,89,.6,'ivory');
    for(const y of [-43,-22,-1,20])m.box(s*44,y,12,1.6,6,2.5,'optic');
    for(const y of [-43,-25,-7,11,29])m.box(s*35,y,13.1,1.2,7,.5,'warning');
    for(const y of [-25,20]){
      m.box(s*56,y,11,17,35,4,'paint',1.6);
      m.box(s*57,y,13.1,12,24,1,'black');
      for(const d of [-6,0,6])m.box(s*53,y+d,13.8,3.5,4,.6,'titanium');
      m.box(s*59,y,13.6,5,18,.65,'glass');
      m.box(s*60,y,14,2,15,.75,'optic');
      for(const j of sides) m.box(s*55,y+j*11,14,12,2,3,'alloy',.5);
      m.box(s*63,y,4,5,26,5,'black');
      m.box(s*65,y,6,1.5,18,2,'optic');
    }
    m.box(s*56,-3,12,20,7,5,'ivory',1);
    m.box(s*56,-3,14.5,16,2,.6,'warning');
    panel(m,s,[[28,-65],[46,-55],[50,-47],[43,-50],[30,-54]],9,13,'titanium',1.3);
    marking(m,s,[[32,-61],[43,-55],[44,-53],[33,-57]],13.1,'paint');
    drive(m,s*45,64,0,10);
    drive(m,s*27,58,0,6);
    m.box(s*20,-7,12,4,61,5,'alloy',1);
    gallery(m,s*20,-13,14.3,15);
    radiator(m,s*11,38,14,10,14);
  }
  m.box(0,-16,15,25,32,5,'ivory',1.7);
  m.box(0,-16,17.9,16,23,1.7,'paint',.5);
  m.box(0,-18,19,11,16,1,'iron');
  for(const s of sides) m.box(s*3,-18,19.6,3,11,1,'glass');
  m.box(0,-18,19.6,1.5,12,1,'optic');
  bridge(m,0,11,17,13);
  m.disc(0,30,17,6,6,4,'iron',8,.5);
  m.disc(0,30,19,4,4,2,'alloy',8,.7);
}

function arsenal(m) {
  // Long missile magazines built around a reinforced transverse truss.
  keel(m,26,-12,35,43);
  m.loft([[0,0,-2,15,4],[0,16,1,48,7],[0,37,0,52,10],[0,49,-1,30,8]],'iron');
  for(const s of sides) {
    panel(m,s,[[8,0],[41,6],[44,33],[13,29]],3,13,'ivory',2);
    panel(m,s,[[21,5],[35,6],[39,31],[26,30]],12,13.6,'paint',1);
    gallery(m,s*24,18,13.6,17);
    m.loft([[s*42,-71,-3,8,5],[s*45,-58,0,14,9],[s*46,-35,0,16,10],[s*46,36,0,18,10],[s*45,54,0,12,8]],'iron');
    accessDoors(m,s*45,-34,-13,19,41);
    serviceBay(m,s*46,17,-13,20,43);
    panel(m,s,[[31,-68],[45,-74],[60,-58],[64,40],[57,53],[34,51],[28,31]],0,12,'ivory',2.4);
    panel(m,s,[[34,-56],[53,-60],[60,-55],[61,-38],[32,-34]],10,13.5,'paint',1.2);
    panel(m,s,[[33,-66],[44,-71],[56,-57],[52,-51],[36,-54]],10,14,'ivory',1.8);
    marking(m,s,[[35,-64],[39,-66],[52,-53],[45,-54]],14.08,'paint');
    marking(m,s,[[41,-67],[43,-68],[53,-57],[52,-55]],14.08,'deep');
    m.box(s*46,-45,13.6,19,11,2,'deep',.5);
    m.box(s*46,-45,14.6,15,7,.7,'iron');
    for(const x of [-5,0,5])m.box(s*46+x,-45,15,3.6,1.9,.9,'amber');
    m.box(s*62,1,5,4,77,7,'titanium',1);
    m.box(s*63,-15,9,1.6,20,1,'warning');
    m.box(s*46,1,12.2,26,70,3,'deep',1);
    for(const y of [-16,18]){
      m.box(s*46,y,14,25,32,3,'black',.7);
      // Individual angled shutters and hot exhaust ports at their rear.
      for(const j of [-10,0,10]) {
        m.box(s*46,y+j,16,21,8,4,'titanium',1.3);
        m.box(s*46,y+j+1,18,18,4,1,'iron');
        for(const k of sides)m.box(s*46+5*k,y+j+1,18.65,5,1.8,.6,'amber');
        m.loft([[s*46,y+j-4,17,10,1],[s*46,y+j-1,20,9,1.3]],j===-10?'paint':'alloy');
      }
      m.box(s*57,y,16,3,30,3,'paint');
      for(const k of sides)m.box(s*57,y+k*9,17.7,2,5,.8,'ivory');
    }
    radiator(m,s*46,42,12,18,9,3);
    drive(m,s*46,66,0,10.5);
    drive(m,s*18,59,-1,7.5);
  }
  m.loft([[0,-8,9,6,4],[0,9,11,17,6],[0,28,11,22,6],[0,48,9,13,4]],'paint');
  bridge(m,0,17,16.5,14);
  radiator(m,0,37,15,18,12);
}

function phase(m) {
  // The crystal floats in the opening of the two segmented field emitters.
  for(const s of sides){
    serviceBay(m,s*55,-4,-13,13,28);
    accessDoors(m,s*33,34,-11,11,15);
    m.loft([[s*22,-62,0,1,1],[s*43,-41,0,7,6],[s*55,-18,0,11,9],[s*55,7,-1,14,10],[s*44,33,0,14,10],[s*29,47,1,9,8]],'deep');
    panel(m,s,[[21,-64],[49,-42],[65,-14],[60,-5],[47,-17],[40,-34]],0,9,'ivory',1.9);
    panel(m,s,[[22,-62],[42,-44],[47,-33],[40,-36]],5,10,'paint',1);
    panel(m,s,[[46,-32],[56,-23],[63,-13],[55,-14]],8,10,'gold',.6);
    panel(m,s,[[49,-13],[66,-10],[69,1],[60,29],[45,41],[37,22]],4,12,'paint',2.8);
    panel(m,s,[[54,-11],[65,-8],[67,4],[56,25],[52,23]],9,14,'ivory',1.6);
    gallery(m,s*59,1,14,12);
    panel(m,s,[[45,-32],[50,-26],[54,-11],[50,-15]],6,11,'deep',.75);
    panel(m,s,[[46,-16],[52,-6],[52,16],[42,26]],6,13,'deep',1.2);
    for(const y of [-2,3,8,13,18]) m.box(s*48,y,13,7,2.6,1.7,'alloy',.5,s*.32);
    panel(m,s,[[40,-30],[46,-17],[46,11],[26,34],[23,32],[40,8]],4,7,'glass',.5);
    panel(m,s,[[42,-24],[43,10],[25,32],[24,31],[41,8]],7,7.8,'optic');
    m.loft([[s*26,17,1,3,2],[s*35,28,1,12,9],[s*30,45,0,12,8],[s*29,53,0,8,6]],'titanium');
    panel(m,s,[[27,24],[48,23],[40,42],[22,51],[20,35]],3,12,'ivory',1.9);
    radiator(m,s*32,35,12,10,11);
    drive(m,s*29,63,0,9);
    m.tube([s*4,-38,-1],[s*25,-12,1],2,2,'alloy',6);
    m.tube([s*25,-12,1],[s*31,20,0],2,3.8,'iron',6);
    panel(m,s,[[6,-40],[10,-38],[23,-24],[27,-10],[20,-13]],-2,4,'paint',1.3);
    panel(m,s,[[10,-34],[22,-22],[23,-17],[18,-21]],3,5,'titanium',.5);
    panel(m,s,[[21,-14],[27,-11],[31,17],[24,8]],0,5,'titanium',1);
    m.tube([s*24,-9,5],[s*26,4,5],.85,.85,'optic',6);
    m.tube([s*31,20,0],[s*16,7,1],2.8,2,'titanium',6);
    m.tube([s*18,7,1],[s*49,7,1],2,4,'gold',6);
    m.disc(s*23,6,4,5,5,5,'iron',8,1);
    m.disc(s*23,6,6.6,3,3,1,'optic',8);
    m.tube([s*23,6,2],[s*16,5,12],1.7,.85,'gold',6);
  }
  m.loft([[0,-77,0,1,1],[0,-56,0,10,5],[0,-47,1,12,6],[0,-35,0,6,4],[0,-25,0,2,2]],'deep');
  m.loft([[0,-74,1,1,1],[0,-56,4,8,4],[0,-42,5,6,4],[0,-35,4,2,2]],'ivory');
  m.loft([[0,-59,7,1,1],[0,-49,9,4,3],[0,-40,8,3,2]],'glass');
  m.box(0,-36,5,4,7,2,'light');
  // Faceted emitter, sliced across its long axis. The narrow core is visible
  // through the axial slit even when viewed from directly overhead.
  const facets=['#8065ca','#614e9f','#425388','#675ddb','#9faaf4','#6254b3','#806bda','#336296'];
  const sections = [[-23,1],[-4,14],[4,14],[22,.6]].map(([y,r])=>
    Array.from({length:8},(_,i)=>[Math.cos(i*Math.PI/4)*r,y,Math.sin(i*Math.PI/4)*r])
  );
  for(let i=0;i<8;i++) {
    const j=(i+1)%8;
    for(let row=1;row<sections.length;row++) {
      const a=sections[row-1], b=sections[row];
      m.face([a[i],b[i],b[j]],row===2?'#9083db':facets[i]);
      m.face([a[i],b[j],a[j]],row===2?'#6461bd':facets[(i+row)%8]);
    }
  }
  m.loft([[0,-23,1,.34,.34],[0,-4,14,1.6,1.4],[0,4,14,1.6,1.4],[0,22,.7,.3,.3]],'light');
}

function energy(m) {
  keel(m,-9,-15,37,99);
  m.loft([[0,-73,-4,6,4],[0,-48,-3,22,10],[0,-30,-3,28,10],[0,-10,-5,37,9],[0,30,-4,38,9],[0,49,-4,27,8]],'iron');
  m.loft([[0,-72,1,5,3],[0,-54,4,16,6],[0,-42,5,19,7],[0,-30,4,12,4]],'ivory');
  m.box(0,-50,11,10,17,3,'paint',.8);
  m.box(0,-46,13,5,5,1.8,'glass',.5);
  for(const s of sides){
    wing(m,s,[[18,-40,46,1,11],[38,-21,47,-1,11],[54,-15,29,1,9]],'iron','titanium');
    m.loft([[s*46,-48,0,4,4],[s*50,-35,0,11,8],[s*52,-10,0,12,10],[s*51,36,0,12,10],[s*48,47,0,9,7]],'deep');
    serviceBay(m,s*51,-2,-13,16,48);
    m.box(s*27,6,-11,11,51,7,'deep');
    for(let i=0;i<3;i++)m.box(s*27,i*13-9,-14.6,10,6,1.5,'titanium');
    panel(m,s,[[38,-40],[50,-47],[62,-33],[65,-12],[42,-4]],3,11,'ivory',2.4);
    panel(m,s,[[42,-39],[49,-43],[56,-36],[45,-15],[39,-14]],10,12.5,'paint',1.3);
    m.box(s*53,12,9,22,38,4,'black',1);
    m.box(s*53,12,11.3,9,35,1,'optic');
    for(let y=-4;y<32;y+=7)m.box(s*53,y,12.7,22,5,5,'titanium',1.4);
    for(const x of [45,61]) m.box(s*x,13,15.4,2.5,39,1.5,'gold',.48);
    m.box(s*53,37,10,22,10,6,'paint',2.3);
    gallery(m,s*60,-22,11,12);
    m.box(s*25,36,5,18,30,10,'ivory',2.2);
    radiator(m,s*25,40,10,12,13);
    drive(m,s*48,60,0,9);
    drive(m,s*16,65,-1,10);
  }
  // Recessed fusion well. Radial field coils remain visible at steep banks.
  m.disc(0,0,3,41,40,14,'titanium',20,3);
  m.disc(0,0,10,36,36,6,'black',20,2);
  m.disc(0,0,13,32,32,2,'gold',20);
  m.disc(0,0,14,25,25,2,'glass',20);
  m.disc(0,0,15,18,18,2,'#348fbc',18);
  m.disc(0,0,16,13,13,2,'optic',16);
  m.disc(0,0,17,8,8,2,'light',14);
  for(let i=0;i<18;i++){
    const t=i*Math.PI/9, x=Math.sin(t), y=-Math.cos(t);
    m.box(x*30,y*30,16,9,16,9,'iron',2,t);
    m.box(x*31,y*31,21,6,14,4,i%3===0?'paint':'#a95e35',1.1,t);
    m.box(x*23,y*23,20,5,2,3,'optic',0,t);
  }
}

function drone(m) {
  m.loft([[0,-11,0,.7,.7],[0,-4,0,3,1.6],[0,1,0,4,2],[0,6,0,2.2,2]],'titanium');
  for(const s of sides){
    panel(m,s,[[2,-3],[6,-4],[9,-8],[11,-6],[10,1],[7,4],[2,2]],-1,1,'paint',.5);
    panel(m,s,[[5,-2],[9,-7],[10,-5],[8,1],[5,2]],1,1.8,'ivory',.24);
    m.box(s*8,-1,2,1.1,3,.6,'optic');
  }
  m.disc(0,-1,2.3,2.8,3.5,2,'glass',8,.6);
  m.disc(0,-1,3.4,1.5,2,.6,'optic',7);
  m.tube([0,5,0],[0,8,0],1.9,2.2,'iron',6);
  m.jet(0,8,0,1.7);
}

const airframes = { spinal, assault, interceptor, guardian, carrier, arsenal, phase, energy, drone };

export function buildShipModel(m,id) {
  if (Object.hasOwn(airframes,id)) airframes[id](m);
}
