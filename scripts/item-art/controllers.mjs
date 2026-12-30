import { paint, rubber, gunmetal, steel, silver, plate, brass, copper, cyan, red, amber, mint } from './studio.mjs';
import { missileControl } from './missiles.mjs';

const ceramic=paint(0xb4b6aa,.38),casework=paint(0x545e60,.68),strut=paint(0x303a3d,.64);
const winding=paint(0xad6034,.58),glass=paint(0x132939,.64);

export function controller(s,family,kit){
  const {box,rod,disk,at,bolt,vent,bezel}=kit;
  // Service cartridges share runners, connector block and a finned cold plate.
  // Leave the central well unobstructed for the family-specific mechanism.
  box(31,61,47,108,5,rubber,4,1);
  box(31,51,45,79,8,strut,3,1);
  box(31,53,38,70,9,rubber,2,.5);
  const marker=family.startsWith('missile_')?paint(0xcf8741,.44):
    family.startsWith('beam_')?paint(0xab4639,.46):
    family==='kinetic_spread'||family==='swing_mount'?paint(0xb3a676):paint(0x458d8b);
  for(const d of [-1,1]){
    const x=31+d*22;
    box(x,55,6,93,11,plate,2,1.2,8);
    box(x,52,2,70,12,casework,.2,.35);
    for(const y of [21,83]){
      box(x,y,8,13,13,steel,1.5,.6);
      bolt(x,y,13,2);
    }
    box(x,35,6,13,12.2,marker,.35,.2,1);
    box(x,45,6,2.2,12.2,marker,.35,.2,1);
    box(x,98,8,18,11,gunmetal,2,.8,8);
    bolt(x,101,11);
    rod(31+d*18,31,31+d*18,73,1,10,d>0?steel:copper);
  }
  box(31,14,39,9,11,gunmetal,1,1);
  box(31,13,28,5,12,rubber,.7,.5);
  for(let j=-4;j<=4;j++)box(31+j*2.8,13,1.4,4,12.7,brass,.2,.15,.9);
  box(31,97,37,19,10,casework,2,1.1);
  vent(31,97,11,24,5,2.6);
  box(31,109,29,7,8,rubber,1,.5);
  for(const x of [20,26,32,38])box(x,111,4,5,9,brass,.6,.5);
  function socket(x,y,z,r,color){
    bezel(x,y,z,r,steel);
    disk(x,y,r*.55,z+1,glass,.4);
    disk(x,y,r*.33,z+1.6,color,.5);
    rod(x-r*.25,y-r*.08,x-r*.11,y-r*.23,.43,z+1.7,silver);
  }
  switch(family){
    case 'missile_salvo':
    case 'missile_side':
    case 'missile_cluster':
      missileControl(s,family,kit);break;
    case 'beam_ripple':
      // Nested resonators over a ribbed ceramic feed.
      box(31,56,17,49,11,gunmetal,2,.8);
      for(let i=0;i<3;i++){
        const r=16-2.7*i,z=13+3*i,y=40+15*i;
        s.lathe(31,y,[[r*.55,z-1],[r*.55,z+1,copper],[r*.75,z+2,red],
          [r*.86,z+2.4,silver],[r,z,plate],[r,z-3,strut]]);
        box(31,y-r*.89,6,3,z+3,ceramic,.6,.25,2);
      }
      break;
    case 'beam_charge':
      rod(31,29,31,79,10,11,rubber);
      for(let i=0;i<7;i++)rod(31,43+5*i,31,46+5*i,11,11,winding);
      for(const x of [18,44])rod(x,35,x,75,2.1,14,steel);
      box(31,76,33,7,21,plate,1,.6);
      box(31,60,4,29,23,gunmetal,.5,.5);
      box(31,59,2,25,23.2,red,.2,.15,.3);
      socket(31,35,20,14,red);
      break;
    case 'kinetic_spread':
      for(const d of [-1,0,1]){
        at(31,69,d*.35,()=>{
          rod(0,0,0,-34,4,13,plate);
          rod(0,-27,0,-40,4.7,13,ceramic);
          rod(0,-33,0,-36,4.9,13,brass);
          box(0,-40,10,5,16,gunmetal,.8,.8);
        });
      }
      box(31,71,32,16,18,gunmetal,2,.7);
      socket(31,68,20,10,amber);
      break;
    case 'swing_mount':
      for(let j=0;j<=10;j++)at(31,67,(j-5)*.11,()=>box(0,-34,2.7,8,12,j===5?amber:steel,.4,.4));
      rod(31,68,15,41,5,14,silver);
      rod(31,68,22,53,7,14,plate);
      socket(31,67,23,13,amber);
      break;
    case 'servo_mount':
      // Paired servo drives behind a four-point optical sight.
      for(const d of [-1,1]){
        const x=31+d*9;
        rod(x,44,x,72,6,12,steel);
        rod(x,57,x,69,7,13,winding);
        socket(x,74,18,8,mint);
      }
      socket(31,42,21,17,cyan);
      for(let i=0;i<4;i++)at(31,42,i*Math.PI/2,()=>box(0,-13,3,11,24,mint,.5,.4));
      break;
    case 'linked_fire':
      for(const d of [-1,1]){
        rod(22,54+d*21,42,54,4.8,12,steel);
        rod(22,54+d*21,42,54,1.5,16,cyan);
        socket(22,54+d*21,18,9,cyan);
      }
      socket(42,54,18,10,mint);
      break;
    case 'drone_autonomy':
      box(31,52,33,62,10,paint(0x264341,.17),1,.6);
      for(const d of [-1,1]){
        const x=31+13*d;
        box(x,40,8,28,12,gunmetal,1,.4);
        for(let j=0;j<5;j++)box(x,32+j*4.5,8,2,13,brass,.2,.2);
      }
      socket(31,36,13,9,red);
      // The parked drone itself uses the ship recognition texture.
      break;
    default:throw new Error('No inventory model for '+family);
  }
}
