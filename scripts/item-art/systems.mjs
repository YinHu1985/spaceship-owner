// Industrial systems. The larger assemblies keep mounting ears, plumbing and
// electrical feeds within the same occupied cells as their inventory shapes.
import { paint, gunmetal, rubber, steel, silver, plate, brass, glow, cyan, amber, mint, copper } from './studio.mjs';

const ceramic=paint(0xd6d0bc,.33), enamel=paint(0x206863,.48),
  graphite=paint(0x25303a,.6), heatSteel=paint(0x786658,.75),
  bronze=paint(0xb77c40,.76), oxide=paint(0xb44324,.35),
  gold=paint(0xe2ad40,.42), sapphire=paint(0x194d77,.7,.09);
const sides=[-1,1];

export function systems(s,family,kit){
  const {box,rod,at,bolt,fan,led,vent,disk}=kit;
  function pipe(points,r,z,material){
    for(let i=1;i<points.length;i++){
      const [x,y]=points[i-1],[u,v]=points[i];
      rod(x,y,u,v,r,z,material);
      if(i>1)s.dome(x,y,r,z,material,r);
    }
  }
  function strip(x,y,z,w,material){
    box(x,y,w,2.6,z,material,.25,.15,.45);
  }
  function ring(x,y,z,r,m){
    rod(x,y-1.1,x,y+1.1,r,z,m);
  }
  // Heat-discoloured bell, reinforcing hoops and an inset exhaust throat.
  function bell(x,y,r,z){
    const wall=paint(0x4c5155,.84);
    rod(x,y,x,y+5,r*.55,z,graphite,r*.52);
    rod(x,y+5,x,y+25,r*.53,z,heatSteel,r);
    for(const d of sides){
      rod(x+d*r*.43,y+6,x+d*r*.78,y+24,.92,z+r*.39,wall,1.5);
    }
    for(const offset of [4,9,19,24]){
      const width=offset<6?.65:.56+.47*(offset-5)/20;
      ring(x,y+offset,z,r*width,offset===9?bronze:steel);
    }
    // The nozzle lip tilts toward the viewer. Keep the cavity dark so that
    // the small backlit throat stays visible even when reduced to 36 pixels.
    const lip=(width,height,layer,m)=>{
      const rim=[];
      for(let i=0;i<32;i++){
        const a=i*Math.PI/16;
        const down=Math.sin(a)*height*r,depth=r*.69+layer-down*1.35;
        rim.push([x+Math.cos(a)*width*r+.25*depth,y+25+down+.38*depth,z+depth]);
      }
      s.face(rim,m);
    };
    lip(1,.42,1,plate);lip(.91,.35,1.25,rubber);
    lip(.73,.25,1.5,sapphire);lip(.57,.16,1.75,cyan);
    lip(.37,.08,2,ceramic);
  }
  switch(family){
    case 'battery':{
      // Three sealed cells, individual contact tabs and a removable bus bar.
      box(60,63,108,89,5,rubber,4);
      for(const x of [26,60,94]){
        box(x,63,31,80,10,graphite,4,1);
        box(x,59,27,69,13,enamel,2,1.3);
        for(const dx of [-9,9])box(x+dx,63,2.4,59,14,gunmetal,.4,.5);
        for(let y=49;y<79;y+=5)box(x,y,13,2,14,paint(0x388780),.2,.4);
        box(x,36,13,9,14,rubber,1);
        strip(x,36,14.8,8,mint);
        for(const y of [24,99]){
          box(x,y,12,13,13,bronze,2);
          bolt(x,y,13,2.8);
        }
      }
      for(const y of [42,88]){
        box(60,y,108,10,15.3,silver,1.2,1);
        strip(59,y,15.5,70,steel);
        for(const x of [12,108])bolt(x,y,15.4,2.6);
      }
      for(const x of [14,106])box(x,65,7,46,16,steel,1.3);
      for(const x of [26,94]){
        box(x,19,20,15,17,x===26?oxide:graphite,3);
        disk(x,19,4,19,brass,.8);
        strip(x,19,19.5,5.4,rubber);
      }
      pipe([[37,23],[48,15],[75,15],[84,22]],2.8,15,copper);
      pipe([[24,103],[31,109],[86,109],[95,103]],2.7,14,graphite);
      break;
    }
    case 'capacitor':{
      // Crimped can with porcelain insulators and dual screw terminals.
      rod(33,29,33,107,21,7,graphite);
      rod(33,35,33,97,21.25,7,enamel);
      for(const y of [31,36,90,98,103])ring(33,y,7,22,y===90?bronze:steel);
      for(const x of [22,43]){
        box(x,23,14,20,12,ceramic,2,1);
        rod(x,9,x,21,4.4,12,bronze);
        for(const y of [21,25])ring(x,y,11,7,steel);
      }
      for(const y of [45,51,57])ring(33,y,7,21.6,paint(0x307e76,.53));
      box(33,75,18,17,28.6,ceramic,1,.2,.8);
      for(const x of [28,31,34,36,39])box(x,75,1,10,29,graphite,0,.1,.4);
      box(50,65,3,47,21,bronze,.5);
      strip(33,62,29,11,mint);
      break;
    }
    case 'reactor':{
      box(31,63,48,105,6,graphite,4);
      box(60,91,108,48,7,gunmetal,5);
      box(91,91,44,41,10,rubber,4);
      vent(91,91,11,34,8,4);
      for(const y of [72,110])box(88,y,47,4,14,steel,1);
      rod(33,22,33,80,16,6,heatSteel);
      rod(33,14,33,24,10,6,steel,16);
      for(let i=0;i<6;i++)ring(33,27+i*6,7,17,i===0||i===5?steel:copper);
      for(const x of [15,51]){
        pipe([[x,88],[x,28],[33+(x-33)*.6,17]],2.1,13,steel);
        for(const y of [29,56,68])ring(x,y,13,3.5,bronze);
      }
      pipe([[49,92],[61,82],[66,72],[89,72]],2.7,14,copper);
      pipe([[45,100],[58,107],[103,107]],2.2,14,bronze);
      s.lathe(34,88,[[0,18],[7,18,graphite],[9,19,glow(0x91ed87)],[12,19,glow(0x50bb80)],
        [13,23,plate],[16,24,steel],[17,20,rubber],[19,19,heatSteel],[23,19,silver],[25,15,gunmetal],[25,8,graphite]]);
      fan(34,88,8,()=>{bolt(0,-21,19,1.6);box(0,-14,3,5,24,graphite,.4);});
      disk(34,88,5,20,bronze);
      break;
    }
    case 'armor':{
      box(90,32,170,44,6,graphite,3);
      for(const y of [11,53])box(90,y,160,4,9,steel,1);
      // Offset overlaps let the heavy plates read as separate pieces.
      for(const x of [144,89,34]){
        box(x,32,51,46,11,gunmetal,4);
        const panel=[[x-24,12,13],[x+27,12,16],[x+20,50,16],[x-30,50,13]];
        const base=panel.map(([u,v])=>[u,v,9]);
        for(let i=0;i<4;i++)s.face([base[i],base[(i+1)%4],panel[(i+1)%4],panel[i]],i===0?silver:plate);
        s.face(panel,steel);
        at(x,31,.17,()=>{
          box(0,0,40,30,17,plate,2,.8);
          box(0,-1,37,24,18,paint(0x9ba5a5,.58),2,.5);
          for(const y of [-8,8])strip(0,y,18.35,29,steel);
          for(const y of [-14,14])for(const d of sides)bolt(17*d,y,17,1.8);
          box(24,0,2.6,32,16.2,graphite,.5);
        });
      }
      strip(150,33,18.7,16,graphite);
      strip(35,33,18.7,10,gold);
      break;
    }
    case 'shield':{
      // A field emitter surrounded by six replaceable magnet segments.
      disk(62,62,53,7,graphite,3);
      s.lathe(62,62,[[0,10],[18,10,rubber],[21,13,sapphire],[23,14,cyan],[25,13,gunmetal],
        [28,17,silver],[32,17,plate],[34,12,rubber],[38,11,brass],[43,11,bronze],[45,9,rubber],
        [48,11,steel],[51,11,plate],[53,7,gunmetal]]);
      fan(62,62,6,()=>{
        box(0,-42,32,20,14,graphite,4,1.5);
        box(0,-43,27,18,17,steel,3,1);
        box(0,-44,15,13,17.5,rubber,1.5,.4);
        for(let x=-5;x<=5;x+=2.5)box(x,-44,1.4,10,18.4,bronze,.4);
        for(const d of sides)bolt(d*10,-43,17,1.6);
        box(0,-32,12,3,17.4,cyan,.25);
        at(0,0,Math.PI/6,()=>box(0,-38,4,16,16,plate,.8));
      });
      s.dome(62,62,18,10,sapphire,5);
      fan(62,62,6,()=>rod(-7.5,-13,7.5,-13,1,14,cyan));
      disk(62,62,6,16,plate,.6);
      led(62,62,16,cyan,2.5);
      break;
    }
    case 'thruster':{
      box(61,43,95,59,6,graphite,6);
      for(const x of [36,87]){
        rod(x,26,x,56,17,6,steel,15);
        rod(x,16,x,26,8,6,plate,17);
        rod(x,56,x,76,15,6,graphite,11);
        for(const y of [30,49,59])ring(x,y,6,y===59?15:18,y===30?silver:heatSteel);
        for(const d of sides){
          pipe([[x+11*d,55],[x+17*d,39],[x+15*d,24],[x+6*d,19]],1.9,17,bronze);
          ring(x+d*17,39,17,2.7,steel);
        }
        for(const y of [65,71])ring(x,y,6,13,bronze);
        bell(x,79,22,6);
      }
      box(61,46,13,62,14,plate,2);
      vent(61,48,15,7,6);
      pipe([[23,26],[37,15],[87,15],[100,26]],2.6,15,copper);
      strip(61,25,16,9,amber);
      break;
    }
    case 'booster':{
      rod(32,29,32,110,19,6,steel);
      rod(32,15,32,29,10,6,plate,19);
      rod(32,110,32,139,18,6,heatSteel,12);
      for(const y of [33,94,101])ring(32,y,6,20,graphite);
      for(const y of [38,42,87])ring(32,y,6,20,oxide);
      for(let i=0;i<6;i++)ring(32,110+i*4,6,19-i*.9,bronze);
      for(const d of sides){
        pipe([[32+8*d,25],[32+19*d,49],[32+19*d,100],[32+8*d,133]],2.5,16,graphite);
        for(const y of [53,94])ring(32+19*d,y,16,3.3,copper);
      }
      box(32,69,15,45,26,graphite,2);
      vent(32,61,26,9,4);
      strip(32,81,27,9,gold);
      bell(32,138,24,6);
      break;
    }
    case 'pointdefense':{
      // Twin rotary barrel groups and an armoured ammunition feed.
      box(91,60,46,108,6,graphite,4);
      box(69,32,85,42,7,gunmetal,4);
      for(const y of [20,44]){
        rod(36,y,70,y,8,9,plate);
        for(const dy of [-5,0,5])rod(9,y+dy,54,y+dy,2.2,14,silver);
        for(const x of [12,25,44,52])rod(x-2,y,x+2,y,9,9,x===44?heatSteel:gunmetal);
        box(61,y,17,18,18,steel,2);
        strip(61,y,18.5,9,graphite);
      }
      box(92,90,41,42,11,steel,3);
      box(92,90,35,38,13,rubber,2);
      for(let i=0;i<6;i++){
        rod(80,76+i*5.6,101,76+i*5.6,2.35,14,bronze);
        rod(101,76+i*5.6,106,76+i*5.6,2.35,14,copper,.9);
      }
      for(const x of [81,103])box(x,88,4,46,17,plate,.4);
      disk(90,34,26,12,graphite,1);
      disk(90,34,22,15,steel,2);
      fan(90,34,8,()=>bolt(0,-18,15,1.7));
      box(89,34,28,25,18,plate,4);
      box(89,34,22,18,20,rubber,3);
      disk(84,34,5.8,21,gunmetal,1);
      s.dome(84,34,4.7,21.2,paint(0x5d2116,.58),2);
      disk(84,34,2.5,23.3,glow(0xff5426),.5);
      disk(83,33,1,23.6,ceramic,.12);
      led(96,31,20,amber,2.3);
      strip(96,38,21,5,steel);
      break;
    }
    default:throw new Error('Unknown ship system '+family);
  }
}
