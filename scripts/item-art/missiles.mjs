// Local +Y runs from the seeker to the exhaust. Keep the same profile on
// the large paired rack and the three smaller fire-control cards.
import { paint, rubber, gunmetal, steel, silver, plate, brass, copper, amber } from './studio.mjs';

const ceramic=paint(0xd9d9ce,.28), graphite=paint(0x252c31,.47),
  oxide=paint(0xa93921,.28), band=paint(0xee9e26,.24),
  lens=paint(0x1b3840,.88), housing=paint(0x515a5c,.64),
  fin=paint(0x7f8988,.8), insulation=paint(0x292b28,.16);

// Revolve a succession of short arcs. In particular, the narrowing nose
// reflects light along its own curvature rather than like a flat cone.
function shell(s,z,sections) {
  const sides=24;
  for(let i=1;i<sections.length;i++){
    const [y,r]=sections[i-1], [Y,R,material]=sections[i];
    const length=Math.hypot(Y-y,R-r),slope=(r-R)/length,n=(Y-y)/length;
    const p=(t,d,h)=>{
      const a=t*2*Math.PI/sides,u=Math.cos(a),v=Math.sin(a);
      return [u*d,h,z+v*d,n*u,slope,n*v];
    };
    for(let j=0;j<sides;j++)s.face([p(j,r,y),p(j+1,r,y),p(j+1,R,Y),p(j,R,Y)],material);
  }
}

// A slender body, cold seeker glass, orange ID bands and swept stabilizers.
function round(s,x,y,z,length,compact=false) {
  const k=length/100, width=compact?1.25:1;
  s.at(x,y,0,()=>{
    const part=(h,r,m)=>[k*h,k*r*width,m];
    shell(s,z,[
      part(0,0),part(.7,1.35,steel),part(3,2.5,lens),part(7,4,lens),
      part(8,4.3,brass),part(13,5.6,ceramic),part(18,6.2,ceramic),
      part(20,6.35,graphite),part(23,6.55,band),part(24,6.55,rubber),
      part(31,6.6,ceramic),part(32,6.56,plate),part(51,6.56,ceramic),
      part(52,6.56,gunmetal),part(67,6.56,silver),part(68,6.6,graphite),
      part(74,6.6,oxide),part(75,6.6,graphite),part(88,6.5,ceramic),
      part(90,6.6,plate),part(93,6.6,graphite),part(96,5,steel),
      part(98,5.6,gunmetal),part(99,5.6,brass),part(100,5.6,graphite),
      part(100,0,rubber),
    ]);
    for(const d of [-1,1]){
      const wing=(start,tip,end,reach)=>{
        const P=(x,y,h)=>[x*d*k,y*k,z+h*k];
        const a=P(4,start,2),b=P(reach,tip,1),c=P(reach,tip+4,1),e=P(4,end,2),ridge=P(6,tip,5);
        s.face([a,b,ridge],silver);
        s.face([b,c,e,ridge],fin);
        s.face([ridge,e,a],gunmetal);
        s.face([b,c,P(reach,tip+4,-1),P(reach,tip,-1)],graphite);
        s.face([e,c,P(reach,tip+4,-1),P(4,end,-1)],rubber);
      };
      wing(36,53,61,compact?13:15);
      wing(78,90,95,12);
      if(compact)continue;
      // Raised weld on the spine and paired access hatches.
      s.rod(3.9*d*k,41*k,3.9*d*k,65*k,.65*k,z+5.5*k,steel);
      s.box(2.5*d*k,28*k,1.5*k,3.8*k,z+6.25*k,graphite,.2,.2,.3);
    }
    if(!compact){
      s.box(0,53*k,2.7*k,25*k,z+7*k,fin,1,.4,1.3);
      s.box(0,52*k,1*k,22*k,z+7.3*k,ceramic,0,.1,.4);
      for(const h of [35,36.5,38])s.box(0,h*k,3.8*k,.65*k,z+6.75*k,graphite,0,0,.3);
    }
  });
}

export function launcher(s,{box,bolt,rod,vent,led}) {
  // Both rails connect to a single transverse saddle. The diagonally
  // staggered rounds leave a large transparent area around their noses.
  s.at(62,62,.76,()=>{
    box(0,11,67,56,5,rubber,7,1.1);
    box(0,11,65,54,7,housing,5,1.4);
    for(const y of [-12,11,31]){
      box(0,y,72,9,8,graphite,2,.8);
      box(0,y,70,5,9,steel,1,.5);
      for(const d of [-1,1])bolt(32*d,y,9,1.6);
    }
    for(const d of [-1,1]){
      const x=d*15.6,tip=d<0?-53:-61;
      box(x,7,29,78,9,graphite,4,1.2);
      box(x,6,23,74,10,rubber,2,.6);
      for(const sign of [-1,1]){
        const X=x+sign*12.2;
        box(X,5,3,74,12,plate,.6,.4);
        rod(X,-27,X,36,.8,12,silver);
      }
      for(const h of [-20,-10,6,17,31,40]){
        box(x,h,21,3,11,gunmetal,.3,.3);
      }
      round(s,x,tip,18,101);
      const X=d*30;
      box(X,16,8,52,17,gunmetal,2,1.3,9);
      box(X,15,6.3,48,18,housing,1,.6,2);
      box(X,-2,6,8,18.6,band,.5,.25,1);
      vent(X,10,18.6,2.8,5,2.2);
      box(X,27,5,13,18.5,plate,.5,.4);
      bolt(X,36,18,1.7);
      // Shoulder catches wrap around the body without hiding the wing tips.
      for(const side of [-1,1]){
        const a=x+10.2*side;
        box(a,tip+66,5.5,10,20,housing,1,1,10);
        box(a,tip+66,4,7,21,steel,1,.45);
        bolt(a,tip+65,21,1.15);
      }
    }
    box(0,11,7,47,14,graphite,1,.6);
    rod(0,-9,0,26,1.6,15,copper);
    box(0,34,10,13,17,gunmetal,2,.8);
    led(0,34,17,amber,1.6);
    // Low-profile locking beam and its electrical connector.
    box(0,39,62,8,23,graphite,1,.8,10);
    box(0,38,60,4,24,steel,.6,.6);
    for(const d of [-1,1]){
      box(24*d,39,6,8,24.5,plate,1,.4);
      bolt(24*d,38,24.5,1.7);
    }
    box(0,40,17,9,25,gunmetal,1,.8);
    for(const x of [-5,-2,1,4])box(x,40,1.3,4,26,brass,0,.15);
  });
}

export function missileControl(s, family, {box,at,bolt}) {
  if(family==='missile_salvo'){
    for(const d of [-1,0,1]){
      const x=30+d*12,y=22+13*Math.abs(d);
      box(x,y+25,10,47,12,plate,1,.5);
      box(x,y+25,7,46,13,insulation,.5,.3);
      round(s,x,y,16,43,true);
      box(x,y+38,11,3,20,steel,.5,.4);
    }
  }else if(family==='missile_side'){
    for(const d of [-1,1]){
      at(31+d*4,54+d*15,d*Math.PI/2,()=>{
        box(0,2,16,33,12,housing,1.5,.6);
        box(0,1,12,33,13,insulation,1,.5);
        round(s,0,-17,17,35,true);
        for(const h of [-7,10])box(0,h,14,2,21,steel,.4,.2);
      });
    }
  }else{
    // Split pod cover with a rack of three independently visible submunitions.
    for(const d of [-1,0,1]){
      at(30+d*9,43,d*.31,()=>round(s,0,-17,14,31,true));
    }
    at(30,50,0,()=>shell(s,14,[[0,13],[5,14,steel],[8,14,band],[20,13,gunmetal],
      [23,13,brass],[27,11,plate],[28,0,rubber]]));
    box(30,64,5,9,28,steel,.5,.45);
    bolt(30,63,28,1.5);
  }
}
