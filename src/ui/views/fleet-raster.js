// Orthographic, depth-tested triangle renderer for small transparent tiles.
// This same renderer runs offline for the recognition cards. No DOM or GPU
// readbacks are needed. Every coordinate, including jets, uses the same basis.
const finishes = {
  ivory:['#ddd9cd',.55], alloy:['#aab3ba',.9], titanium:['#778494',.8],
  iron:['#384354',.62], black:['#151d2b',.32], gold:['#c08c52',.93],
  warning:['#e59739',.4], red:['#c44730',.42], glass:['#153b5e',1.55],
  light:['#b2f5fc',0,true], amber:['#ffb35d',0,true],
  mintGlow:['#8effcf',0,true], goldGlow:['#ffe799',0,true],
  violetGlow:['#e5b0ff',0,true], iceGlow:['#9bfaff',0,true],
  whiteGlow:['#fffbee',0,true],
  amethyst:['#8550ce',1.4], sapphire:['#368fd4',1.35],
};
export function materialSet(paint,hostile=false) {
  const resolved=new Map();
  const palette={...finishes,paint:[paint.body??paint.paint,.52],trim:[paint.edge??paint.light,.58],
    deep:[paint.dark,.63],optic:[hostile?'#ff6d42':'#68e2ff',0,true]};
  return name=>{
    if(resolved.has(name))return resolved.get(name);
    const [hex,spec,lit]=palette[name]??[name,.55];
    if(!/^#[0-9a-f]{6}$/i.test(hex))throw Error('Unknown hull material '+name);
    const rgb=parseInt(hex.slice(1),16);
    const material={r:rgb>>16,g:rgb>>8&255,b:rgb&255,spec,lit,glass:name==='glass'||name==='amethyst'||name==='sapphire'};
    resolved.set(name,material);
    return material;
  };
}

export function attitudeMatrix({yaw=0,pitch=0,roll=0}={}) {
  const a=Math.cos(yaw),b=Math.sin(yaw),c=Math.cos(pitch),d=Math.sin(pitch);
  const e=Math.cos(roll),f=Math.sin(roll);
  return [e*a,-e*b,f, c*b+d*f*a,c*a-d*f*b,-d*e, d*b-c*f*a,d*a+c*f*b,c*e];
}

// Compress specular highlights so a turn towards the sun keeps plate seams
// and the ship's paint visible, even on the warmest white panels.
const LAMP=1<<24, DECK=2<<24, SIDE=3<<24, END=4<<24;
const byte=x=>x>191?(191+64*(x-191)/(x-127))|0:Math.max(0,x)|0;
function shade(face,normal,m,ca,sa) {
  if(m.lit)return LAMP | (m.r<<16) | (m.g<<8) | m.b;
  const {nx,ny,nz}=face;
  const X=normal[0]*nx+normal[1]*ny+normal[2]*nz;
  const Y=normal[3]*nx+normal[4]*ny+normal[5]*nz;
  const Z=normal[6]*nx+normal[7]*ny+normal[8]*nz;
  // Two-sided fins and panels. Rotate the key light back into the local
  // coordinate system when the pilot turns in the playfield.
  const sign=Z<0?-1:1;
  const x=(X*ca-Y*sa)*sign,y=(X*sa+Y*ca)*sign,z=Z*sign;
  const sun=Math.max(0,-.52*x-.59*y+.62*z);
  const rim=Math.max(0,.88*x+.42*y+.2*z);
  const silver=Math.max(0,-.286*x-.327*y+.901*z);
  const sky=Math.max(0,.67*x-.29*y+.68*z);
  const spec=m.spec*(158*silver**30+35*silver**6+face.bevel*24);
  const reflection=m.spec*(120*sky**24+70*rim**9+(m.glass?32:10)*z*z);
  const ambient=.22+sun*1.02;
  const r=m.r*(ambient+rim*.11)+spec+reflection*.57;
  const g=m.g*(.305+sun*.93+rim*.19)+spec*.91+reflection*.81;
  const b=m.b*(.43+sun*.82+rim*.28)+spec*.77+reflection;
  // Choose a projection plane in model space. Seams stay attached to the
  // actual plating when the camera rotates. Leave glass and bevels polished.
  const plane=m.glass||face.bevel?0:Math.abs(nz)>.6?DECK:Math.abs(nx)>Math.abs(ny)?SIDE:END;
  return plane|(byte(r)<<16)|(byte(g)<<8)|byte(b);
}

// Edge functions and depth are linear across each triangle. Increment them
// along a scanline and shade only the nearest surface in the second pass.
function raster(face,p,depth,colors,color,size) {
  const {a,b,c}=face;
  const x=p[a],y=p[a+1],z=p[a+2];
  const ux=p[b]-x,uy=p[b+1]-y,uz=p[b+2]-z;
  const vx=p[c]-x,vy=p[c+1]-y,vz=p[c+2]-z;
  const det=ux*vy-uy*vx;
  if(Math.abs(det)<1e-6)return;
  const left=Math.max(0,Math.ceil(Math.min(x,p[b],p[c]))),right=Math.min(size-1,Math.floor(Math.max(x,p[b],p[c])));
  const top=Math.max(0,Math.ceil(Math.min(y,p[b+1],p[c+1]))),bottom=Math.min(size-1,Math.floor(Math.max(y,p[b+1],p[c+1])));
  const du=vy/det,dv=-uy/det;
  for(let row=top;row<=bottom;row++){
    let i=row*size+left, u=(left-x)*du-(row-y)*vx/det,v=(left-x)*dv+(row-y)*ux/det;
    for(let col=left;col<=right;col++,i++,u+=du,v+=dv){
      if(u<-.000001||v<-.000001||u+v>1.000001)continue;
      const height=z+uz*u+vz*v;
      if(height>=depth[i]){depth[i]=height;colors[i]=color;}
    }
  }
}

// Staggered access panels, recessed fasteners, fine brush lines and edge wear.
// Values are in local hull coordinates, independent of viewport or pose.
function panelling(u,v) {
  u=Math.abs(u);
  const strip=Math.floor((u+2)*.127),panelWidth=1/.127;
  const x=u+2-strip*panelWidth;
  const length=10+(strip*7%5)*2.9;
  const row=(v+strip*5.6+13.7)/length,cell=Math.floor(row),y=(row-cell)*length;
  const stamp=Math.imul((strip+31)*57+cell,0x1b873593)>>>24;
  const score=Math.min(x,panelWidth-x,y,length-y);
  const noise=Math.imul((u*12|0)+Math.floor(v*4)*317,0x45d9f3b)>>>24;
  const brushed=(Math.imul(u*31|0,0x1b873593)>>>24)/255;
  let value=.89+(stamp*.087+noise*.079)/255+brushed*.048;
  if(score<.13)value*=.54+noise/1600;
  else if(score<.32)value+=.10;
  else if(score<.64)value-=.066;
  else if(Math.abs(Math.min(x,panelWidth-x)-.92)<.21&&Math.abs(Math.min(y,length-y)-.96)<.21)value*=.42;
  else if(stamp<58&&x>2&&x<5.8&&y>2&&y<4.3&&y*2%1<.56)value*=.66;
  return value;
}

function finishPixels(size,depth,colors,pixels,ca,sa,detail,basis,panelled) {
  // Ambient occlusion at two scales, warm light from upper left and a cool
  // reflected edge. Sample distances are in projected pixels, just like Z.
  const step=Math.max(1,Math.round(size/120));
  const below=step*size,near=step+below;
  const closeup=detail&&size>360;
  const neighbors=[-step,step,-below,below];
  const centre=(size-1)/2;
  const units=166/size;
  const dx=-.65*ca-.74*sa,dy=.65*sa-.74*ca;
  const shadowSteps=[];
  for(let s=step;s<size*.19;s*=1.78){
    const offset=Math.round(s*dx);
    shadowSteps.push([offset+Math.round(s*dy)*size,s*1.03,offset]);
  }
  for(let i=0;i<depth.length;i++){
    const z=depth[i];
    if(z===-Infinity)continue;
    const rgb=colors[i];
    let intensity=1,edge=0;
    const material=rgb&0xff000000;
    if(material!==LAMP){
      const threshold=z+step*.88;
      const obscured=(depth[i-step]>threshold)+(depth[i+step]>threshold)+
        (depth[i-below]>threshold)+(depth[i+below]>threshold);
      const far=z+step*2.4;
      const ambient=(depth[i-3*step]>far)+(depth[i+3*step]>far)+
        (depth[i-3*below]>far)+(depth[i+3*below]>far);
      intensity=1-.104*obscured-.067*ambient;
      const column=i%size;
      for(let k=0;k<shadowSteps.length;k++){
        const s=shadowSteps[k];
        if(column+s[2]<0||column+s[2]>=size)break;
        if(depth[i+s[0]]>z+s[1]){intensity*=.62;break;}
      }
      if(depth[i-near]<z-step*1.6)edge=16;
      if(closeup&&material&&panelled){
        // Inverse of the orthonormal rotation applied by the vertex pass.
        const x=column-centre,y=Math.floor(i/size)-centre;
        const a=material===SIDE?2:0,b=material===END?2:1;
        const u=basis[a]*x+basis[a+3]*y+basis[a+6]*z;
        const v=basis[b]*x+basis[b+3]*y+basis[b+6]*z;
        intensity*=panelling(u*units,v*units);
      }
      if(detail){
        // Fine machining marks and paint variation, with no per-frame RNG.
        const grain=(Math.imul(i^(i<<13),0x45d9f3b)>>>24)/255;
        intensity+=(closeup?.102:.042)*(grain-.5);
        if(depth[i+1]<z-1.1 || depth[i-size]<z-1.1)edge+=grain*39;
      }
    }
    const k=i*4;
    pixels[k]=((rgb>>16)&255)*intensity+edge;
    pixels[k+1]=((rgb>>8)&255)*intensity+edge;
    pixels[k+2]=(rgb&255)*intensity+edge;
    pixels[k+3]=255;
    // A small amount of reflected engine light on neighboring surfaces.
    if(closeup&&material!==LAMP){
      let lamp=0;
      for(const offset of neighbors){
        const neighbor=i+offset;
        if(depth[neighbor]>z-step*1.5 && (colors[neighbor]&0xff000000)===LAMP)lamp=colors[neighbor];
      }
      if(lamp){
        pixels[k]+=((lamp>>16)&255)*.19;
        pixels[k+1]+=((lamp>>8)&255)*.19;
        pixels[k+2]+=(lamp&255)*.19;
      }
    }
  }
}

export function createRasterizer() {
  // Only the returned RGBA image belongs to the caller. Reuse the depth,
  // material and projected vertex buffers when a new orientation is requested.
  let depth=new Float32Array(),colors=new Int32Array(),p=new Float32Array();
  return function render(mesh,materials,pose,size,span,detail=true) {
    const {vertices:v,faces,jets}=mesh;
    const basis=attitudeMatrix(pose),scale=size/span,centre=(size-1)/2;
    const ca=Math.cos(pose.heading||0),sa=Math.sin(pose.heading||0);
    const area=size*size;
    if(depth.length<area){depth=new Float32Array(area);colors=new Int32Array(area);}
    if(p.length<v.length)p=new Float32Array(v.length);
    const z=depth.subarray(0,area);
    z.fill(-Infinity);
    for(let i=0;i<v.length;i+=3){
      const x=v[i],y=v[i+1],h=v[i+2];
      p[i]=centre+scale*(basis[0]*x+basis[1]*y+basis[2]*h);
      p[i+1]=centre+scale*(basis[3]*x+basis[4]*y+basis[5]*h);
      p[i+2]=scale*(basis[6]*x+basis[7]*y+basis[8]*h);
    }
    for(const f of faces)raster(f,p,z,colors,shade(f,basis,materials(f.mat),ca,sa),size);
    const pixels=new Uint8ClampedArray(area*4);
    finishPixels(size,z,colors,pixels,ca,sa,detail,basis,!mesh.natural);
    const engines=jets.map(([x,y,h,r])=>[
      basis[0]*x+basis[1]*y+basis[2]*h,basis[3]*x+basis[4]*y+basis[5]*h,r,
    ]);
    return {pixels,engines};
  };
}
