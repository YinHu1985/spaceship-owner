import { hardware } from './hardware.mjs';
import { systems } from './systems.mjs';
import { electronics } from './electronics.mjs';
import { launcher } from './missiles.mjs';
import { controller } from './controllers.mjs';
import { paint, gunmetal, rubber, steel, silver, ivory, plate, orange, brass, cyan } from './studio.mjs';

// Shared manufacturing details for the equipment and cargo miniatures.
export function tools(s) {
  const box=s.box.bind(s), rod=s.rod.bind(s),disk=s.disk.bind(s),at=s.at.bind(s),dome=s.dome.bind(s);
  function bolt(x,y,z,r=2){
    disk(x,y,r,z+.1,rubber,.25);
    disk(x,y,r*.72,z+.45,silver,.5);
    box(x,y,r*.8,.48,z+.55,gunmetal,0,.1,.2);
  }
  function fan(x,y,n,draw){
    for(let i=0;i<n;i++)at(x,y,Math.PI*2*i/n,draw);
  }
  function led(x,y,z,m=cyan,r=2.6){
    disk(x,y,r+1,z,gunmetal,.6);
    dome(x,y,r,z+.1,m,1.2);
  }
  function bezel(x,y,z,r,m=steel){
    s.lathe(x,y,[
      [0,z],[r*.64,z,rubber],[r*.7,z+2,gunmetal],[r*.74,z+3,silver],[r*.83,z+3,m],
      [r*.86,z+1,plate],[r*.93,z+1,rubber],[r,z,m],[r,z-5,gunmetal],
    ]);
  }
  function vent(x,y,z,w,n=4,spacing=4){
    box(x,y,w+3,n*spacing+2,z,rubber,1.8,.6);
    for(let i=0;i<n;i++)box(x,y+spacing*(i-(n-1)/2),w,spacing*.5,z+1.5,plate,.4,.7,2);
  }
  function chevron(x,y,z,n=3,material=orange){
    for(let i=0;i<n;i++)at(x+5*(i-(n-1)/2),y,.37,()=>box(0,0,3,7,z,material,.1,.2,.5));
  }
  function tube(x,y0,y1,r,z,m=steel){
    rod(x,y0,x,y1,r,z,m);
    for(const y of [y0,y1]){
      rod(x,y-2,x,y+2,r+1.6,z,gunmetal);
      rod(x,y-1.2,x,y+.5,r+1.9,z,silver);
    }
  }
  function optic(x,y,z,r,hue=cyan){
    bezel(x,y,z,r);
    dome(x,y,r*.63,z+.8,hue,r*.32);
    dome(x-r*.16,y-r*.21,r*.18,z+.7+r*.3,ivory,.5);
  }
  function board(x,y,w,h){
    box(x,y,w,h,6,rubber,6,2);
    box(x,y,w-3,h-3,8,plate,5,2);
    box(x,y,w-8,h-8,9,paint(0x185254),4,1);
    for(const side of [-1,1]){
      const X=x+side*(w/2-6);
      for(let j=-2;j<=2;j++)box(X,y+j*6,8,3,10,brass,.4,.5);
      for(const d of [-1,1])bolt(X,y+d*(h/2-7),10);
    }
  }
  return {box,rod,disk,at,bolt,fan,led,bezel,vent,chevron,tube,board,optic,dome};
}


export function equipment(s,family,hue) {
  const kit=tools(s);
  switch(family){
    case 'missile':
      return launcher(s,kit);
    case 'beam': case 'cannon': case 'railgun': case 'siegebeam':
      return hardware(s,family,hue,kit);
    case 'battery': case 'capacitor': case 'reactor': case 'armor':
    case 'shield': case 'thruster': case 'booster': case 'pointdefense':
      return systems(s,family,kit);
    case 'scanner': case 'repairbot': case 'prism': case 'emp':
    case 'drone': case 'ai_basic': case 'ai_tactical': case 'ai_advanced':
      return electronics(s,family,kit);
    default:
      return controller(s,family,kit);
  }
}
