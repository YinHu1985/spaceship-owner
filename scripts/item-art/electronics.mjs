// Optical and electronic instruments, in the same 60-unit cell space as the launchers.
import { paint, gunmetal, rubber, steel, silver, plate, orange, brass, glow, cyan, amber, mint, copper } from './studio.mjs';

const ceramic=paint(0xd0caba,.4), graphite=paint(0x273441,.68), brassWire=paint(0xb88948,.65);
const glass=paint(0x0a213a,.89), film=paint(0x296188,.78,.16), iris=paint(0x122242,.57,.18);
const purple=glow(0xbe8afa), sides=[-1,1];

export function electronics(s,family,kit){
  switch(family){
    case 'scanner':return scanner(s,kit);
    case 'repairbot':return serviceArm(s,kit);
    case 'prism':return prism(s,kit);
    case 'ai_basic':case 'ai_tactical':case 'ai_advanced':return avionics(kit,family);
    case 'emp':return pulse(s,kit);
    case 'drone':return launchRail(kit);
    default:throw Error('Unknown instrument '+family);
  }
}

// Stepped anti-reflection coating, iris leaves and an off-axis reflected strip.
function lens(s,{fan,box},x,y,r,z){
  s.lathe(x,y,[
    [0,z+1],[.24*r,z+1,glass],[.32*r,z+2,film],[.43*r,z+2.3,iris],
    [.59*r,z+1,glass],[.61*r,z+2,film],[.64*r,z+3,rubber],[.68*r,z+4,steel],
    [.72*r,z+3,graphite],[.78*r,z+4,rubber],[.83*r,z+4,gunmetal],
    [.84*r,z+4,brass],[.9*r,z+4,graphite],[.96*r,z+3,silver],[r,z+1.5,steel],[r,z-6,graphite]
  ]);
  fan(x,y,12,()=>box(0,-r*.79,r*.035,r*.09,z+4.1,steel,0,.1,.15));
  s.dome(x,y,.2*r,z+1.25,film,1.3);
  s.face([[x-.47*r,y-.22*r,z+2.6],[x-.34*r,y-.38*r,z+2.6],[x-.14*r,y-.46*r,z+2.6],[x-.28*r,y-.3*r,z+2.6]],cyan);
}

function scanner(s,k){
  const {box,bolt,vent,rod,led}=k;
  box(60,31,107,35,6,gunmetal,5,1.6);
  box(62,31,82,43,9,graphite,4,1.5);
  for(const d of sides){
    const x=61+d*45;
    box(x,31,22,44,10,plate,4);
    for(const y of [13,49]){
      box(x,y,21,7,12,ceramic,2);
      bolt(x+5*d,y,12,1.6);
    }
    vent(x,31,11,14,6,4);
    rod(x-10,50,x+10,50,1,9,brassWire);
  }
  box(48,32,50,49,11,steel,8,2);
  box(81,31,27,46,12,silver,4);
  box(81,31,21,39,13,graphite,2);
  lens(s,k,50,33,25,13);
  lens(s,k,83,23,10,14);
  box(83,41,15,9,14,rubber,1);
  for(const d of sides)led(83+d*3.5,41,15,d===1?amber:mint,1.5);
}

function serviceArm(s,k){
  const {box,rod,disk,bolt,vent}=k;
  box(31,37,41,52,8,graphite,7,2);
  box(31,19,33,20,11,plate,3,1);
  vent(31,18,12,24,3,3);
  // The two moving jaws are connected to the spindle by exposed hydraulic rams.
  for(const d of sides){
    const x=31+d*20;
    rod(x,44,x,77,6,7,steel);
    rod(x,52,x,73,4,11,rubber);
    rod(x,53,x,70,2.3,13,silver);
    box(x,46,13,21,15,orange,3);
    bolt(x,51,15,2.3);
    disk(x,79,8,15,steel);
    disk(x,79,5,15.7,graphite);
    bolt(x,79,16,2.4);
    const jaw=(x,y,z)=>[31+d*x,y,z];
    s.face([jaw(24,80,12),jaw(22,100,12),jaw(7,114,12),jaw(7,102,12),jaw(13,94,12),jaw(16,82,12)],steel);
    s.face([jaw(23,82,13),jaw(21,98,14),jaw(14,94,14),jaw(17,82,13)],orange);
    s.face([jaw(22,100,12),jaw(7,114,12),jaw(7,111,14),jaw(21,98,14)],silver);
    rod(31+8*d,66,31+13*d,87,1.6,11,brassWire);
    for(let i=0;i<3;i++)box(31+7.5*d,104+i*3,3,1,13,rubber,0,.1);
  }
  box(31,54,27,32,17,ceramic,5,2);
  box(31,66,25,11,18,graphite,2);
  vent(31,66,18,18,2,3);
  disk(32,35,19,17,silver,2);
  lens(s,k,32,35,16,18);
}

function prism(s,{box,fan,bolt,rod}){
  // Three spring clamps hold the optic clear of the bench.
  fan(31,33,3,()=>{
    box(0,-12,12,27,7,graphite,2);
    rod(-19,12,19,12,3.5,5,plate);
    box(0,-19,15,14,10,silver,3);
    box(0,-20,11,10,11,gunmetal,2);
    bolt(0,-21,11,2);
    box(0,-17,11,2,13,brassWire,.3);
  });
  const a=[31,12,13],b=[11,46,13],c=[51,46,13],d=[31,34,24];
  s.face([a,b,d],paint(0x7acada,.76,.26));
  s.face([a,d,c],paint(0x3e4582,.8,.48));
  s.face([b,c,d],paint(0xad7eea,.55,.28));
  s.face([[31,15,13.2],[16,43,13.4],[27,34,21]],paint(0x347ead,.62,.28));
  s.face([[25,24,16],[41,33,21],[45,40,16],[21,32,16.7]],paint(0xa1f1ef,.8,.25));
  for(const [p,q] of [[a,b],[a,c],[b,c]])rod(p[0],p[1],q[0],q[1],.54,13,cyan);
  s.face([a,d,[32,34,24]],silver);
}

function avionics({box,bolt,at,led,rod},family){
  const pcb=paint(0x174544,.46), level=family==='ai_basic'?0:family==='ai_tactical'?1:2;
  const pulse=[mint,cyan,purple][level];
  function carrier(x,y,w,h){
    box(x,y,w,h,5,graphite,4);
    box(x,y,w-2,h-2,7,steel,3,.8);
    box(x,y,w-5,h-5,8,pcb,2,.3);
    for(const dx of sides)for(const dy of sides)bolt(x+dx*(w/2-5),y+dy*(h/2-5),8,1.65);
  }
  carrier(30,level?60:30,52,level?110:52);
  if(level>0){
    for(let i=0;i<9;i++){
      const x=15+i*3.8;
      box(x,62,1.2,29,9,brassWire,0,.22);
      box(x,83,2.2,30,14,i%3===0?silver:plate,.25,.48);
    }
    for(const d of sides){
      box(30+19*d,79,4,38,12,ceramic,1);
      rod(30+17*d,62,30+17*d,98,1.8,15,copper);
    }
    box(30,103,30,9,10,graphite,1);
    for(let i=0;i<6;i++)box(18+5*i,105,3,7,12,brass,.4);
  }
  if(level===2){
    carrier(82,90,65,50);
    for(let i=0;i<4;i++){
      const y=73+i*11;
      box(76,y,40,1.7,9,brassWire,0,.1);
      box(67,y,16,8,11,plate,1);
      box(67,y,14,6,12,rubber,.4,.3);
    }
    at(92,91,.785,()=>die(0,0));
  }
  for(let i=0;i<4;i++)at(30,30,i*Math.PI/2,()=>{
    for(let j=0;j<7;j++)box(-12+4*j,-20,2.2,7,9.5,brassWire,.16,.3);
    box(0,-17,29,3,11,graphite,.4);
  });
  die(30,30);
  function die(x,y){
    box(x,y,32,32,12,graphite,2,.7);
    box(x,y,29,29,13,brassWire,1,.55);
    box(x,y,27,27,14,silver,1.4,.65);
    box(x,y,21,21,15,gunmetal,.8,.3);
    box(x,y,18,18,15.3,glass,.2,.15);
    for(let i=0;i<3;i++)for(let j=0;j<2;j++)box(x-5.4+i*5.4,y-4.2+j*8.3,4.65,7.55,15.55,i===j?film:iris,0,.1,.23);
    for(let i=0;i<3;i++)led(x-6+i*6,y+9,15.7,pulse,1.14);
    box(x-10,y-8,1.8,5,15.8,pulse,.1,.1);
  }
}

function pulse(s,{box,rod,fan,bolt}){
  // Concentric copper windings, split ceramic braces and a recessed discharge gap.
  const violet=paint(0x5a3e96,.42,.32);
  s.lathe(61,62,[[0,6],[22,6,rubber],[26,13,steel],[43,9,graphite],[50,9,steel],[53,7,gunmetal],[53,1,graphite]]);
  fan(61,62,12,()=>{
    box(0,-41,20,28,12,graphite,3);
    for(let i=-2;i<=2;i++)rod(i*3.35,-49,i*3.35,-31,1.55,13,i===-1?brassWire:copper);
    box(0,-53,15,5,14,steel,1);
  });
  fan(61,62,6,()=>{
    box(0,-42,9,30,17,graphite,2);
    box(0,-43,7.5,26,18,ceramic,1.5);
    bolt(0,-52,18,2);
    box(0,-42,7.7,4,18.2,orange,.1,.1);
  });
  s.lathe(61,62,[[0,9],[13,9,graphite],[16,10,violet],[19,12,gunmetal],[21,12,violet],[22,17,graphite],
    [23,18,silver],[25,17,plate],[26,17,rubber],[27,18,steel],[29,14,gunmetal],[29,9,graphite]]);
  fan(61,62,8,()=>{
    box(0,-17,5,10,14,plate,.7);
    box(0,-14,4,5,15,silver,.6);
    box(0,-11.5,3,1.7,15.1,purple,.1,.2);
  });
  for(let i=0;i<3;i++){
    const x=61+(i-1)*3;
    rod(x-6,54,x+1,62,.85,12,violet);
    rod(x+1,62,x+6,70,.7,12,purple);
  }
}

function launchRail({box,bolt,rod,vent,led,chevron}){
  box(90,31,164,51,5,plate,5);
  box(90,31,145,43,8,graphite,3);
  box(90,32,127,35,9,rubber,2);
  box(90,79,51,66,7,gunmetal,5);
  box(90,77,44,63,10,graphite,4);
  box(90,79,25,54,11,rubber,1);
  for(const d of sides){
    const x=90+d*64;
    for(const y of [14,48])rod(x,y,90,y,2.6,10,steel);
    box(x,31,34,46,12,gunmetal,4);
    box(x,31,30,43,14,ceramic,3);
    vent(x,26,15,20,5,4);
    box(x,42,29,7,15,orange,.6);
    box(x-18*d,31,10,24,16,steel,2);
    box(x-22*d,31,6,18,17,graphite,1);
    for(const y of [13,50])bolt(x+11*d,y,14,1.6);
    led(x-18*d,31,16,cyan,1.9);
    rod(90+16*d,52,90+16*d,106,3.5,12,silver);
    box(90+20*d,84,6,26,16,plate,.7);
    box(90+16*d,98,8,6,16,brassWire,.7);
  }
  for(let i=0;i<7;i++)box(90,66+i*5,20,2,12,plate,.3,.5);
  box(90,103,42,11,16,graphite,2);
  chevron(90,103,16.5,5);
}
