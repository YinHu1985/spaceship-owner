// All four long weapons lock into the same recoil bed. Dimensions are in
// inventory-cell space, with the muzzle facing the top of the unrotated tile.
import { paint, rubber, gunmetal, steel, silver, red } from './studio.mjs';

const blued=paint(0x283443,.63), titanium=paint(0x767878,.81);
const ceramic=paint(0xc6c2b2,.4), bronze=paint(0xb27e46,.71);
const winding=paint(0xb06138,.58), oxide=paint(0x813a29,.41);
const warning=paint(0xe5a24d,.36);

export function hardware(s,family,hue,kit){
  const {box,rod,bolt,vent}=kit;
  const sides=[-1,1];
  const band=(x,y,h,r,z,material)=>rod(x,y,x,y+h,r,z,material);
  const x0=32;

  function carriage(y){
    box(x0,y,36,86,6,rubber,5,1);
    box(x0,y+7,51,54,9,blued,8,2);
    box(x0,y+3,41,78,11,titanium,7,3);
    for(const d of sides){
      const x=x0+20*d;
      rod(x,y-31,x,y+30,3,11,silver);
      band(x,y-17,39,5,11,gunmetal);
      for(const Y of [y-15,y+20]){
        band(x,Y,3,5.5,11,steel);
        band(x,Y-1,1,5.6,11,rubber);
      }
      box(x,y+1,10,24,17,ceramic,2,1.5);
      bolt(x,y-6,17,1.65);
      box(x,y+7,9,3,17.3,oxide,0,.2);
      box(x,y+32,10,10,12,steel,1.5,1);
      bolt(x,y+32,12);
    }
    box(x0,y+4,30,63,15,blued,5,2);
    box(x0,y+30,25,10,18,titanium,2,1.5);
    vent(x0,y+30,18.5,16,2,3);
    for(const x of [22,31,40]){
      band(x,y+36,7,3.4,10,bronze);
      band(x,y+41,4,4,10,blued);
    }
  }

  function emitter(light){
    // Recessed optical path inside a split ceramic housing.
    box(x0,64,34,98,8,blued,4,1.5);
    band(x0,10,100,9,9,rubber);
    band(x0,19,86,5.5,13,light);
    for(const d of sides){
      const x=x0+d*13;
      box(x,64,14,109,16,steel,3,2);
      box(x,38,12,52,19,ceramic,3,1.5);
      box(x,25,5,19,19.3,titanium,1,.3);
      box(x,51,12,4,19.4,oxide,0,.3);
      vent(x,79,16,8,6,3.6);
      rod(x+7*d,47,x+7*d,106,1.5,9,bronze);
      box(x,99,12,8,18,titanium,1.5);
      bolt(x,99,18);
    }
    for(const y of [60,90]){
      box(x0,y+2,39,6,19,blued,1,1);
      box(x0,y+2,31,2,20,bronze,0,.4);
    }
    band(x0,6,14,8,10,titanium);
    band(x0,7,3,9,10,blued);
    band(x0,14,2,8.4,10,bronze);
    for(const y of [32,46,77])box(x0,y,12,2.5,19,gunmetal,.6,.5);
    box(x0,125,27,43,17,titanium,3,2);
    for(const d of sides)vent(x0+d*8,127,17,5,6,4);
    box(x0,125,7,34,19,rubber,1.5);
    box(x0,125,4,26,20,light,.5,.5);
  }

  function cannon(){
    // Longitudinal sleeve sections and a ported muzzle brake.
    band(x0,14,97,10,8,blued);
    band(x0,34,45,10.4,8,steel);
    for(const y of [35,62,67]){
      band(x0,y,3,11.6,8,rubber);
      band(x0,y+.3,1.3,11.9,8,titanium);
    }
    box(x0,20,32,28,20,titanium,4,3);
    box(x0,11,34,6,21,blued,1.5);
    for(const d of sides)for(const y of [17,23,29])
      box(x0+d*10,y,10,3.5,20.5,rubber,.8,.3);
    band(x0,72,36,13,8,gunmetal);
    for(let i=0;i<5;i++)band(x0,74+i*5,2.5,14,8,i===0?bronze:titanium);
    for(const d of sides){
      const x=x0+d*17;
      rod(x0+d*10,61,x,72,2.2,8,steel);
      band(x,72,25,2.2,8,silver);
      band(x,83,13,3.6,8,bronze);
    }
    box(x0,124,29,48,18,steel,5,2);
    box(x0,115,23,21,20,ceramic,3,1.4);
    box(x0,114,18,7,20.5,blued,.5,.3);
    box(x0-5,114,6,3,20.8,warning,.3,.2);
    vent(x0,136,18,16,3,4);
  }

  function railgun(){
    // Twin parallel rails with exposed copper windings at four stations.
    box(x0,124,28,86,6,rubber,2);
    for(const d of sides){
      const x=x0+d*15;
      box(x,94,14,168,12,gunmetal,3,2);
      box(x-d*4,92,6,168,15,silver,1,1);
      box(x+d*3,94,6,159,15,bronze,1,1);
      box(x,15,18,17,17,steel,2,1.6);
      box(x,11,17,4,17.4,blued,.5,.2);
    }
    for(const y of [42,77,112,147]){
      box(x0,y,48,16,17,blued,3,1.2);
      for(const d of sides){
        const x=x0+d*16;
        for(let i=-1;i<=1;i++)rod(x-8,y+i*4,x+8,y+i*4,2.1,18,winding);
        box(x+d*8,y,4,18,21,titanium,1,.8);
      }
      box(x0,y,13,12,19,steel,1);
      box(x0,y,6,8,20,rubber,.5,.4);
    }
    box(x0,188,26,42,17,titanium,3,2);
    for(const x of [24,32,40])band(x,171,32,3.5,17,bronze);
    for(const y of [174,198])box(x0,y,26,5,22,blued,1);
  }

  carriage(family==='railgun'?189:129);
  switch(family){
    case 'beam':emitter(hue);break;
    case 'cannon':cannon();break;
    case 'railgun':railgun();break;
    case 'siegebeam':
      emitter(red);
      // Side-mounted pulse capacitor fits the protruding middle cell.
      box(77,92,76,46,7,blued,6,2);
      for(const y of [79,105]){
        rod(50,y,102,y,6,9,rubber);
        rod(52,y,99,y,4,14,bronze);
        for(const x of [55,64,105])rod(x,y,x+4,y,6,14,steel);
      }
      for(const x of [77,96]){
        band(x,73,39,9,12,gunmetal);
        for(let i=0;i<6;i++)band(x,78+i*5,3,9.8,12,winding);
      }
      for(const y of [74,111]){
        box(89,y,45,9,22,ceramic,2,1.3);
        for(const x of [72,106])bolt(x,y,22);
      }
      box(89,92,43,11,24,blued,2);
      box(89,92,27,4,25,red,.7);
      break;
    default:throw new Error('Unknown gun assembly '+family);
  }
}
