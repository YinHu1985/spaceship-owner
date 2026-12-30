// Extend the original machined parts with linked housings for non-rectangular
// footprints. All add-ons are geometry in the same depth / lighting pass.
import { equipment, tools } from './parts.mjs';
import { paint, gunmetal, rubber, steel, silver, copper, plate, orange, brass, glow, cyan, amber, mint } from './studio.mjs';

const optics = {
  beam:0xff5264,beam_twin:0x449fff,beam_uv:0xb969ff,beam_x:0x58e8ff,beam_gamma:0x66ffc4,beam_red:0xffe37e,
  wave_arc:0x71eeac,wave_lance:0x72bfff,wave_fan:0xc786ff,
};
const original = new Set(['battery','capacitor','reactor','armor','shield','pointdefense','thruster','booster',
  'ai_basic','ai_tactical','ai_advanced','scanner','prism','drone_autonomy','swing_mount','beam_charge',
  'servo_mount','missile_side','missile','emp','siegebeam']);
const porcelain=paint(0xced0bf,.35), navy=paint(0x294255,.55), violet=glow(0xd191ff);

// Fit an existing part between the rails of a new chassis.
function fit(s,family,x,y,w,h,sw,sh,hue) {
  const saved=s.view;
  const inset=h<sh?6:1;
  s.view=[(w-.06)/sw,0,0,(h-inset/60)/sh,x*60+2,y*60+inset];
  equipment(s,family,hue);
  s.view=saved;
}

export function buildModel(s,def) {
  const {model:id,family,shape,weapon}=def;
  if(original.has(id)||family==='siegebeam')return equipment(s,family);
  if(id==='repairbot')return s.at(120,0,Math.PI/2,()=>equipment(s,family));
  const {box,rod,bezel,vent,chevron,bolt,led,fan,optic,board,dome}=tools(s);
  const hue=optics[id]?glow(optics[id]):null;
  const occupied=(x,y)=>shape.some(([i,j])=>x===i&&y===j);
  const done=new Set();
  function rack(kind,x,y,w,h,sw,sh) {
    fit(s,kind,x,y,w,h,sw,sh,hue);
    for(let i=x;i<x+w;i++)for(let j=y;j<y+h;j++)done.add(i+','+j);
  }
  // Cantilevered couplers and power lines stop inside each adjoining housing.
  for(const [i,j] of shape){
    for(const [dx,dy] of [[1,0],[0,1]])if(occupied(i+dx,j+dy)){
      s.at(30+60*i+30*dx,30+60*j+30*dy,dy*Math.PI/2,()=>{
        box(0,0,42,29,3,gunmetal,4);
        for(const d of [-1,1]){
          rod(-16,d*11,16,d*11,3,6,steel);
          rod(-17,d*5,17,d*5,1.6,5,copper);
        }
      });
    }
  }
  if(family==='beam'||family==='cannon'||family==='railgun') {
    const x=id==='dual_heavy'?0:shape.find(([i,j])=>occupied(i,j+1))?.[0]||0;
    const length=shape.filter(([i])=>i===x).length;
    if(id==='railgun') {
      rack('railgun',0,0,1,3,1,4);
      rack('railgun',1,0,1,3,1,4);
    } else if(id==='dual_heavy'){
      rack('cannon',0,0,1,1,1,3);
      rack('cannon',2,1,1,1,1,3);
    } else if(weapon.rippleMaxWidth){
      rack('beam',x,0,1,length,1,3);
      const spread=id==='wave_fan'?3:id==='wave_arc'?2:1;
      for(let n=0;n<spread;n++){
        box(32,14+11*n,49-5*n,9,24,steel,2);
        box(32,14+11*n,45-5*n,5,25,hue,1);
      }
    } else if(id==='mini_cannon'){
      // Short rotary muzzle over a one-cell breech.
    } else if(id==='beam_twin'){
      rack('beam',0,0,1,2,1,3);rack('beam',1,1,1,1,1,3);
    } else if(id==='magnetic'||id==='howitzer'){
      rack('railgun',x,0,1,length,1,4);
    } else if(id==='shotgun'||id==='flak'){
      rack('cannon',x,0,1,length,1,3);
      for(let n=-1;n<=1;n++){
        const px=x*60+32+n*13;
        box(px,26,11,34,23,id==='flak'?copper:steel,2);
        box(px,17,8,9,24,rubber,1);
      }
    } else rack(hue?'beam':'cannon',x,0,1,length,1,3);
  }
  if(id==='linked_fire')rack(id,0,0,1,2,1,2);
  if(id==='repairbot_hangar')rack('repairbot',0,0,1,2,1,2);
  if(id==='reactor_cell'){
    rack('capacitor',0,0,1,2,1,2);
    optic(32,65,24,17,amber);
  }
  if(id==='battery_dense')rack('battery',0,1,2,2,2,2);
  if(id==='thruster_ion')rack('booster',0,0,1,2,1,3);
  if(id==='booster_ram')rack('booster',1,0,1,3,1,3);
  if(id==='torpedo')rack('missile',1,0,1,3,2,2);
  if(id==='missile_hunter'||id==='loiter')rack('missile',0,0,1,2,2,2);
  if(id==='cluster')rack('missile_cluster',0,0,1,2,1,2);
  if(id==='swarm')rack('missile_salvo',1,0,1,2,1,2);

  for(const [i,j] of shape){
    if(done.has(i+','+j))continue;
    const x=i*60+31,y=j*60+30;
    s.at(x,y,0,()=>{
      box(0,0,49,47,7,gunmetal,7,2);
      box(0,0,45,43,9,plate,6);
      box(0,0,40,39,10,rubber,6);
      for(const d of [-1,1])bolt(d*19,d*19,10);
      if(family==='drone'){
        box(0,0,32,47,11,navy);
        vent(0,0,12,24,7);
        for(const d of [-1,1]){
          box(d*20,0,8,42,15,porcelain);
          box(d*20,1,9,7,16,orange,.5);
        }
      }else if(family==='armor'||id==='booster_ram'){
        const m=id==='armor_mirror'?silver:id==='armor_ceramic'?porcelain:id==='armor_dense'?navy:steel;
        for(let n=-1;n<=1;n++)box(0,n*14,44,16,15+n*1.4,m,3,2);
        chevron(10,14,17,3,brass);
      }else if(family==='battery'||family==='capacitor'){
        for(let n=-1;n<=1;n++){
          rod(n*12,-15,n*12,16,5,14,n===0?copper:brass);
          for(const d of [-1,1])box(n*12,d*14,10,7,19,steel,1);
        }
      }else if(family==='pointdefense'||family==='cannon'||family==='missile'){
        const count=id==='pointdefense_far'?1:family==='missile'?3:2;
        for(let n=0;n<count;n++){
          const a=(n-(count-1)/2)*13;
          box(a,4,12,28,15,steel);
          box(a,11,11,7,16,orange,.5);
          rod(a,-18,a,2,4.6,17,family==='missile'?porcelain:gunmetal);
          box(a,-15,9,3,21,id==='pointdefense_burst'?cyan:copper,.1);
        }
      }else if(family==='thruster'||family==='booster'){
        for(let n=0;n<5;n++)box(0,-14+n*7,27+n*4,7,14+n,steel,1);
        box(0,19,36,5,16,mint,.5);
      }else if(family==='shield'||family==='reactor'||family==='emp'){
        const lens=family==='emp'?violet:family==='reactor'?amber:cyan;
        bezel(0,0,12,20,family==='shield'?silver:copper);
        dome(0,0,12,12,lens,6);
        const sides=family==='emp'?6:family==='shield'?3:8;
        fan(0,0,sides,()=>box(0,-17,7,10,18,family==='reactor'?copper:porcelain,1));
      }else if(family==='railgun'){
        bezel(0,0,12,19,steel);fan(0,0,id==='shock'?8:5,()=>led(0,-12,15,amber,3));
        optic(0,0,16,7,orange);
      }else{
        board(0,0,41,41);optic(0,0,12,14,hue||mint);
      }
    });
  }
}
