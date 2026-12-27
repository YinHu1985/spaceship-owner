// Offline orthographic product renderer. All dimensions are in plate units,
// with a 60 × 60 square under each inventory cell. The camera is above and
// to the upper left. Height affects silhouettes, occlusion and reflections.
import { tile } from '../../src/ui/views/industrial-metal.js';
const samples=2, size=tile*samples;
const TAU=Math.PI*2;
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
const unit=([x,y,z])=>{const d=Math.hypot(x,y,z)||1;return [x/d,y/d,z/d]};
const tone=x=>x<210?x:210+45*(x-210)/(x-165);
const mats = new Map();
export function paint(hex,metal=.48,shine=0){
  if(!mats.has(hex+metal+':'+shine))mats.set(hex+metal+':'+shine,
    {rgb:[hex>>16&255,hex>>8&255,hex&255],metal,shine});
  return mats.get(hex+metal+':'+shine);
}
export const gunmetal=paint(0x415369,.72), rubber=paint(0x121d28,.14), steel=paint(0x8799a9,.8),
  silver=paint(0xc8d4da,.88), ivory=paint(0xffffed,.24), copper=paint(0xd2804b,.65),
  plate=paint(0x627989,.73), orange=paint(0xf19b3b,.32), brass=paint(0xe5aa5c,.77),
  glow=rgb=>paint(rgb,.22,.62), cyan=glow(0x62eaff), red=glow(0xff5740), amber=glow(0xffb236), mint=glow(0x48fbd0);

// Rasterize world-space triangles directly into a depth and material buffer.
// Interpolated normals are used for machined tubes and glass domes.
export class Studio {
  constructor(cols=1,rows=1){
    this.scale=(size-18)/(Math.max(cols,rows)*60);
    this.center=[30*cols,30*rows];
    this.z=new Float32Array(size*size).fill(-1e4);
    this.mat=new Array(size*size);
    this.normal=new Float32Array(size*size*3);
    this.view=[1,0,0,1,0,0];
  }
  at(x,y,angle,draw){
    const old=this.view;
    const [a,b,c,d,tx,ty]=old, u=Math.cos(angle),v=Math.sin(angle);
    this.view=[a*u+c*v,b*u+d*v,c*u-a*v,d*u-b*v,a*x+c*y+tx,b*x+d*y+ty];
    draw();
    this.view=old;
  }
  vertex([x,y,z,nx,ny,nz]){
    const [a,b,c,d,tx,ty]=this.view;
    const X=x*a+y*c+tx,Y=x*b+y*d+ty;
    return [size/2+this.scale*(X-this.center[0]-.25*(z-7)),
      size/2+this.scale*(Y-this.center[1]-.38*(z-7)),z,X,Y,nx*a+ny*c,nx*b+ny*d,nz];
  }
  face(points,material){
    const v=points.map(p=>this.vertex(p));
    for(let i=1;i<v.length-1;i++)this.triangle(v[0],v[i],v[i+1],material);
  }
  triangle(a,b,c,material){
    const x0=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),
      y0=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),
      x1=Math.min(size-1,Math.ceil(Math.max(a[0],b[0],c[0]))),
      y1=Math.min(size-1,Math.ceil(Math.max(a[1],b[1],c[1])));
    const dx=b[0]-a[0],dy=b[1]-a[1],ex=c[0]-a[0],ey=c[1]-a[1];
    const det=dx*ey-dy*ex;
    if(Math.abs(det)<.00001)return;
    const smooth=a[7]!=null;
    let nx,ny,nz;
    if(!smooth){
      const u=b[3]-a[3],v=b[4]-a[4],w=b[2]-a[2],r=c[3]-a[3],s=c[4]-a[4],t=c[2]-a[2];
      [nx,ny,nz]=unit([v*t-w*s,w*r-u*t,u*s-v*r]);
      if(nz+.25*nx+.38*ny<0){nx=-nx;ny=-ny;nz=-nz;}
    }
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const m=((x-a[0])*ey-(y-a[1])*ex)/det;
      const n=((y-a[1])*dx-(x-a[0])*dy)/det;
      const p=1-m-n;
      if(Math.min(m,n,p)<-1e-6)continue;
      const z=p*a[2]+m*b[2]+n*c[2], k=y*size+x;
      if(z<this.z[k]-.0001)continue;
      this.mat[k]=material;this.z[k]=z;
      if(smooth){
        nx=p*a[5]+m*b[5]+n*c[5];ny=p*a[6]+m*b[6]+n*c[6];nz=p*a[7]+m*b[7]+n*c[7];
      }
      this.normal[k*3]=nx;this.normal[k*3+1]=ny;this.normal[k*3+2]=nz;
    }
  }
  // Raised octagonal planform with chamfered rim, and a darker lower wall.
  box(x,y,w,h,z,m,cut=2,bevel=1,depth=5){
    cut=Math.min(w/2,h/2,cut);
    bevel=Math.min(w*.39,h*.39,bevel);
    const layer=(inset,height)=>{
      const l=x-w/2+inset,r=x+w/2-inset,t=y-h/2+inset,b=y+h/2-inset;
      const c=Math.max(0,Math.min(cut-inset*.58,(r-l)/2,(b-t)/2));
      return [[l+c,t],[r-c,t],[r,t+c],[r,b-c],[r-c,b],[l+c,b],[l,b-c],[l,t+c]].map(p=>[...p,height]);
    };
    const rim=layer(0,z-bevel*.75),foot=layer(0,z-depth),top=layer(bevel,z);
    for(let i=0;i<8;i++){
      const j=(i+1)%8;
      this.face([foot[i],foot[j],rim[j],rim[i]],m);
      this.face([rim[i],rim[j],top[j],top[i]],m);
    }
    this.face(top,m);
  }
  // Turn a profile about the axis through the emblem. Each profile segment
  // is flat in section, smooth circumferentially.
  lathe(x,y,profile,sides=36){
    for(let i=1;i<profile.length;i++){
      const [r,z]=profile[i-1], [R,Z,m]=profile[i];
      const [nr,nh]=unit([z-Z,R-r,0]);
      const p=(radius,height,a)=>[x+Math.cos(a)*radius,y+Math.sin(a)*radius,height,Math.cos(a)*nr,Math.sin(a)*nr,nh];
      for(let j=0;j<sides;j++){
        const a=TAU*j/sides,b=TAU*(j+1)/sides;
        this.face([p(r,z,a),p(r,z,b),p(R,Z,b),p(R,Z,a)],m);
      }
    }
  }
  disk(x,y,r,z,m,bevel=1){
    const k=Math.min(bevel,r*.4);
    this.lathe(x,y,[[0,z],[r-k,z,m],[r,z-k,m],[r,z-4,m]],r<6?16:36);
  }
  dome(x,y,r,z,m,height=r*.66){
    const profile=[];
    for(let i=0;i<=8;i++)profile.push([r*Math.sin(i*.19635),z+height*Math.cos(i*.19635),m]);
    this.lathe(x,y,profile,r<5?12:30);
  }
  rod(x,y,X,Y,r,z,m,r2=r){
    const a=Math.atan2(Y-y,X-x),u=-Math.sin(a),v=Math.cos(a);
    const p=(x,y,r,t)=>[x+r*u*Math.cos(t),y+r*v*Math.cos(t),z+r*Math.sin(t),u*Math.cos(t),v*Math.cos(t),Math.sin(t)];
    for(let i=-1;i<=12;i++){
      const l=i*Math.PI/12,h=(i+1)*Math.PI/12;
      const a=p(x,y,r,l),b=p(x,y,r,h),c=p(X,Y,r2,h),d=p(X,Y,r2,l);
      this.face([a,b,c,d],m);
      // Flat end caps give tanks and nozzles a visible thickness.
      this.face([[x,y,z],a,b],m);
      this.face([[X,Y,z],c,d],m);
    }
  }
  shade(equipmentFinish=false){
    const result=Buffer.alloc(tile*tile*4);
    const steps=[.65,1.7,3.4,6.8,13].map(d=>Math.max(1,Math.round(d*this.scale)));
    const data=this.normal,depth=this.z;
    for(let j=0;j<tile;j++)for(let i=0;i<tile;i++){
      const dst=4*(j*tile+i);
      let count=0,r=0,g=0,b=0;
      for(let v=0;v<samples;v++)for(let u=0;u<samples;u++){
        const x=i*samples+u,y=j*samples+v,k=y*size+x;
        const mat=this.mat[k];
        if(!mat)continue;
        const {rgb,metal,shine}=mat;
        const X=data[k*3],Y=data[k*3+1],Z=data[k*3+2],z=depth[k];
        let occlusion=0,shadow=0,edge=0;
        for(const step of steps){
          const d=step/this.scale;
          const higher=(index)=>clamp((depth[index]-z)/d-.1);
          if(y>step){
            occlusion+=higher(k-step*size);
            if(x>step)shadow=Math.max(shadow,clamp((depth[k-step*size-step]-z)/d-1));
          }
          if(x>=step)occlusion+=higher(k-step);
          if(x+step<size)occlusion+=higher(k+step);
          if(y+step<size)occlusion+=higher(k+step*size);
        }
        if(z-depth[k-1]>.65||z-depth[k-size]>.65)edge=.28;
        const ao=Math.max(.3,1-occlusion*.052);
        const key=clamp(-.38*X-.68*Y+.63*Z)*(1-.71*shadow);
        const rim=clamp(.86*X+.3*Y+.13*Z);
        const fresnel=Math.pow(1-clamp(.23*X+.34*Y+.91*Z),3);
        if(equipmentFinish){
          // A warm directional key and narrow cool rim expose machining and
          // preserve the dark recesses between components at inventory scale.
          const grain=(Math.imul(x^Math.imul(y,85711),257479511)>>>16)/65535-.5;
          const brush=(Math.imul((x+3*y)>>1,73513571)>>>16)/65535-.5;
          const age=(Math.sin(x*.031+z*.41)+Math.sin(x*.078+y*.13)+Math.cos(y*.35-x*.09))*.016;
          const patina=clamp(1+age+grain*.19+brush*.083,.75,1.16);
          const lambert=clamp(-.59*X-.49*Y+.64*Z);
          const refl=X*.8+Y*.27+Z*.12+(x-y*.26)*.52/size;
          const strip=Math.exp(-((refl-.24)**2)*155)+.55*Math.exp(-((refl+.25)**2)*290);
          const glint=clamp(X*(-.19)+Y*(-.08)+Z*.978)**68;
          const gloss=(.56*strip+.23*glint)*metal*metal;
          const lit=(.16+lambert*(1.07-.68*shadow)+.11*(1-y/size))*patina;
          const occluded=ao**1.22;
          const buff=(gloss*(1-shadow*.81)+edge*(.67+.46*grain)+fresnel*.105)*occluded;
          const cool=rim*(12+metal*29)*occluded;
          const intensity=lit*occluded;
          // Keep emissive points chromatic. Clip only above the diffuse range.
          const power=shine*(1.04-.54*intensity);
          const luma=(rgb[0]*.23+rgb[1]*.63+rgb[2]*.14)*(shine ? .02 : .09);
          const diffuse=intensity*(shine ? .81 : .91);
          r+=tone((rgb[0]+luma)*diffuse*1.035+rgb[0]*power+253*buff+cool*.39);
          g+=tone((rgb[1]+luma)*diffuse+rgb[1]*power+244*buff+cool*.68);
          b+=tone((rgb[2]+luma)*diffuse*.96+rgb[2]*power+228*buff+cool);
          count++;
          continue;
        }
        // Broad studio softbox, thin strip lights and a very fine brushed finish.
        const reflection=(X*.81+Y*.24+Z*.07)+(x+y*.36)/size*.74;
        const strip=Math.exp(-((reflection-.36)**2)*96)+Math.exp(-((reflection+.55)**2)*190);
        const noise=((Math.imul(x^Math.imul(y,85711),257479511)>>>16)/65535-.5);
        const keyTint=(.23+key*.98+strip*metal*.37+noise*.085+(1-y/size)*.12)*ao;
        const spec=(strip*.27*metal*(1-shadow*.65)+fresnel*.22+edge)*ao;
        const tint=shine*(1-keyTint*.33);
        r+=clamp(rgb[0]*(keyTint+tint)+232*spec+rim*24,0,255);
        g+=clamp(rgb[1]*(keyTint*.98+tint)+247*spec+rim*35,0,255);
        b+=clamp(rgb[2]*(keyTint*.95+tint)+255*spec+rim*52,0,255);
        count++;
      }
      if(count){
        result[dst]=r/count;result[dst+1]=g/count;result[dst+2]=b/count;
        result[dst+3]=Math.round(count*255/(samples*samples));
      }
    }
    return result;
  }
}
