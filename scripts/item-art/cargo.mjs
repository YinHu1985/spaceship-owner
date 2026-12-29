// Distinct silhouettes at small sizes. Industry families share construction
// (mineral clusters / spindle / pressure bottle / processor socket).
import { paint, gunmetal, rubber, steel, silver, ivory, plate, orange, brass, glow, cyan, red, amber, mint, copper } from './studio.mjs';
import { tools } from './parts.mjs';

function geode(s,x,y,r,height,color,seed){
  let index=seed;
  const noise=()=>Math.sin(443.89*(++index));
  const rim=[],shoulder=[];
  for(let i=0;i<7;i++){
    const a=Math.PI*2*i/7+.1*noise(),R=r*(.9+.12*noise());
    rim.push([x+R*Math.cos(a),y+R*Math.sin(a),6+noise()*2]);
    shoulder.push([x+R*.71*Math.cos(a),y+R*.71*Math.sin(a),height*.74+noise()*3]);
  }
  const tip=[x+r*.26,y-r*.1,height];
  for(let i=0;i<7;i++){
    const k=(i+1)%7;
    s.face([rim[i],rim[k],shoulder[i]],color[2]);
    s.face([shoulder[i],shoulder[k],rim[k]],color[i%3]);
    s.face([tip,shoulder[i],shoulder[k]],color[i%2]);
  }
}
export function cargo(s,family){
  const {box,rod,disk,at,bolt,fan,led,bezel,vent,chevron,tube,board,optic,dome}=tools(s);
  const flask=(color,hue)=>{
    tube(30,15,48,17,5,gunmetal);
    rod(30,18,30,46,17.5,5,color);
    for(const y of [15,46])rod(30,y,30,y+4,18,5,silver);
    box(30,11,22,10,10,steel,1);
    box(30,8,25,5,13,brass,1);
    for(const x of [15,45])box(x,31,3,34,15,silver,1);
    box(30,33,22,17,23,rubber,3);
    box(30,33,19,14,23.5,hue,3);
  };
  const chip=(frame,screen)=>{
    board(30,30,45,44);
    for(let i=0;i<4;i++)at(30,30,i*Math.PI/2,()=>{
      for(const x of [-13,-4,4,13])box(x,-22,4,9,8,brass,.8);
    });
    box(30,30,34,34,13,frame,5,2);
    box(30,30,27,27,13.5,screen,2,.5);
  };
  switch(family){
    case 'ore_iron_nickel':{
      const ore=[paint(0xf2b486,.73),paint(0xb86640,.75),paint(0x633b31,.65)];
      geode(s,34,24,20,20,ore,42);geode(s,20,34,16,18,ore,7);geode(s,41,40,14,17,ore,24);
      break;
    }
    case 'ore_titanium':{
      const ore=[paint(0xbdf1ff,.87),paint(0x60b4ff,.86),paint(0x395eb9,.74)];
      for(const [i,[x,y,r]] of [[40,35,30],[28,77,23],[92,29,22],[75,38,22],[26,42,18],[34,98,17]].entries()){
        geode(s,x,y,r,r*1.2,ore,i*4);
      }
      break;
    }
    case 'rare_earth':{
      const ore=[paint(0xe7ffc4,.67),paint(0x89d446,.84),paint(0x3e7547,.74)];
      for(const [i,[x,y,r,z]] of [[15,31,13,18],[28,29,16,31],[42,27,12,23],[39,41,14,17],[21,44,10,15]].entries()){
        geode(s,x,y,r,z,ore,i+7);
      }
      break;
    }
    case 'platinum_ingot':
      at(30,30,-.4,()=>{
        for(const y of [-6,10])box(0,y,48,17,10,silver,2,3,8);
        box(2,4,42,17,17,ivory,3,2,8);
        box(4,4,18,8,17.6,steel,1);
        for(const x of [0,5,10])box(x,4,2,5,18,silver,.5);
      });break;
    case 'precision_bearing':
      bezel(30,30,10,26);
      fan(30,30,9,()=>dome(0,14,4.5,10,silver,4.3));
      bezel(30,30,13,10);break;
    case 'superconducting_coil':
      bezel(30,30,8,24,copper);
      fan(30,30,14,()=>rod(0,11,0,24,3.5,11,copper));
      disk(30,30,10,12,rubber);bezel(30,30,13,9,brass);break;
    case 'superconducting_magnet':
      bezel(30,30,8,26);
      s.lathe(30,30,[[0,9],[18,9,gunmetal],[20,8,plate]]);
      for(const d of [-1,1]){
        box(30+d*10,30,10,25,13,paint(0xe94532),2);
        box(30+d*10,20,10,9,14,silver,1);
      }
      box(30,41,25,11,13,paint(0xee5534),4);
      break;
    case 'nano_assembler':
      box(62,29,100,32,6,gunmetal,7);box(29,62,32,100,6,gunmetal,7);
      for(const a of [0,Math.PI/2])at(29,29,a,()=>{
        rod(28,0,65,0,8,10,mint);
        box(65,0,19,35,14,steel,4,2);
        for(const d of [-1,1])rod(68,d*12,83,d*7,5,12,silver);
      });
      optic(32,32,15,26,mint);break;
    case 'heavy_water':
      flask(paint(0x3488d8,.77,.24),cyan);dome(30,34,5,24,paint(0x20538b),2);break;
    case 'deuterium':
      flask(paint(0x27b69d,.73,.3),mint);
      for(const x of [26,35])dome(x,33,3.6,24,rubber,1.4);break;
    case 'helium3':
      flask(paint(0xdb7625,.8,.25),amber);
      s.face([[30,27,24],[36,38,24],[24,38,24]],rubber);break;
    case 'antimatter_catalyst':
      flask(paint(0xa144dc,.86,.25),glow(0xfa9aff));box(30,33,11,11,24,rubber,4);
      led(30,33,24,glow(0xf99eff),2);break;
    case 'photonic_memory':
      chip(copper,paint(0x612931));
      for(const y of [22,30,38])box(30,y,20,5,15,glow(0xff9b72),1);
      break;
    case 'nav_chip':
      chip(steel,paint(0x15597a));
      s.face([[30,17,16],[41,40,16],[30,35,18],[19,40,16]],cyan);break;
    case 'neural_processor':
      chip(paint(0x9564c3),paint(0x36244e));
      for(const x of [21,39]){rod(x,24,30,39,1.8,15,glow(0xe397fe));dome(x,24,4,15,ivory);}
      dome(30,39,4,15,ivory);break;
    case 'quantum_processor':
      chip(brass,paint(0x754321));bezel(30,30,16,12,brass);led(30,30,17,amber,6);break;
    case 'refit_optics':
      for(let i=0;i<6;i++){
        const a=i*Math.PI/3,b=a+Math.PI/3;
        s.face([[30,30,18],[30+25*Math.cos(a),30+25*Math.sin(a),6],[30+25*Math.cos(b),30+25*Math.sin(b),6]],i%2?cyan:paint(0x507ec9));
      }
      at(30,30,-.45,()=>{
        for(const y of [-4,5])rod(-16,y,17,y,1.7,17,ivory);
      });break;
    case 'refit_actuator':
      bezel(30,30,11,22,brass);
      fan(30,30,10,()=>box(0,21,9,11,13,copper,2));
      bezel(30,30,13,13);break;
    case 'refit_core':
      s.lathe(30,30,[[0,22],[14,14,glow(0xca8eff)],[22,7,paint(0x7144c6)]],6);
      for(const d of [-1,1])box(30+d*20,30,6,22,11,brass,2);
      break;
    case 'refit_singularity':
      // An orange containment ring around a dark core, with three radial clamps.
      bezel(31,32,8,23,copper);
      fan(31,32,3,()=>{
        box(0,-21,12,11,13,gunmetal,3);
        box(0,-22,8,7,15,brass,2);
        box(0,-21,4,5,16,amber,1);
      });
      s.lathe(31,32,[[0,12],[9,12,paint(0x120a18,.12)],[11,16,glow(0xffeaa0)],
        [15,14,glow(0xff7b19)],[18,11,paint(0xac3923)],[19,9,brass]]);
      at(31,32,-.36,()=>{
        rod(-24,0,24,0,2,15,amber);
        rod(-23,0,23,0,.8,17,glow(0xfff6ca));
      });
      dome(31,32,8,16,paint(0x0e0815,.15),3);
      break;
    case 'refit_weave':
      at(30,30,.2,()=>{
        box(0,0,44,44,8,gunmetal,2);
        for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
          box(i*8,j*8,...((i+j)%2?[7,11,11,ivory]:[11,7,12,paint(0x4fac8f)]),1);
        }
      });
      break;
    case 'refit_conductor':
      box(30,30,46,46,8,copper,7,2);
      box(30,30,39,39,9,paint(0x593124),4);
      for(const y of [19,30,41])rod(17,y,43,y,3.4,11,brass);
      rod(17,19,17,30,3.4,11,brass);rod(43,30,43,41,3.4,11,brass);
      bolt(43,19,14,3);bolt(17,41,14,3);break;
    case 'cradle':
      box(30,30,52,51,7,gunmetal,9);
      box(30,30,43,42,8,plate,4);
      vent(32,30,9,33,5,6);
      box(14,30,11,46,12,silver,3,2);
      chevron(29,14,12,4);
      for(const y of [15,45])bolt(14,y,13);
      break;
    default:throw new Error('Missing commodity '+family);
  }
}
