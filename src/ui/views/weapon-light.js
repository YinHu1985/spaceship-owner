const tau = 2*Math.PI;
const colors = {cyan:'#00dcff',blue:'#307bff',gold:'#ff930c',rose:'#ff328b',red:'#ff3a0d',violet:'#9250ff'};

// Small baked light maps keep every glow local, with no full-screen blur pass.
function bakeLight(doc,color) {
  const tile=doc.createElement('canvas');
  tile.width=tile.height=128;
  const ctx=tile.getContext('2d'), g=ctx.createRadialGradient(64,64,0,64,64,64);
  for(const [stop,alpha] of [[0,'ff'],[.14,'b8'],[.32,'57'],[.6,'1c'],[1,'00']])
    g.addColorStop(stop,color+alpha);
  ctx.fillStyle=g; ctx.fillRect(0,0,128,128);
  return tile;
}

// Reuse immutable light maps across encounters. Positions come exclusively
// from snapshots, including the origin of each moving shot's short flash.
const atlases=new WeakMap();
export function createWeaponLight(ctx,doc) {
  if(!atlases.has(doc))atlases.set(doc,Object.fromEntries(
    Object.entries(colors).map(([k,c])=>[k,bakeLight(doc,c)])));
  const maps=atlases.get(doc);
  function light(tint,x,y,w,h=w,alpha=1) {
    const opacity=ctx.globalAlpha;
    ctx.globalAlpha=opacity*alpha;
    ctx.drawImage(maps[tint],x-w,y-h,2*w,2*h);
    ctx.globalAlpha=opacity;
  }
  function dot(x,y,r,color) {
    ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fill();
  }
  function line(x,y,u,v,color,width) {
    ctx.strokeStyle=color; ctx.lineWidth=width;
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();
  }
  function spark(f,count=17) {
    const muzzle=f.kind==='muzzle', fade=f.life/f.duration;
    if(fade<=0 || f.kind==='shield')return;
    const r=f.size*fade;
    const {x,y,tint}=f;
    light(tint,x,y,r*1.7,r*1.9,fade);
    light(tint,x,y,r*2.35,r*.148,fade*.94);
    light('gold',x,y,r*.32,r*.5,fade);
    dot(x,y,Math.max(1,r*.14),'#fffdf2');
    if(muzzle)return;
    ctx.globalAlpha=fade;
    for(let i=0;i<count;i++) {
      const a=f.seed*423+i*2.37;
      const dist=(1-fade**2)*f.size*(.6+1.8*(i*17%23)/23);
      const dx=Math.cos(a)*dist,dy=Math.sin(a)*dist;
      line(x+dx,y+dy,x+dx*(1-.3*fade),y+dy*(1-.3*fade),i%3?colors[tint]:'#fff1bb',i%2+1);
    }
    ctx.globalAlpha=1;
  }

  // Local +x follows the shot. Clamp the streak to its travelled distance,
  // leaving a visible gap between successive shells in rapid bursts.
  function tracer(b,distance) {
    const laser=b.type==='beam', tint=laser?'cyan':'gold';
    const speed=Math.hypot(b.vx,b.vy);
    const dense=b.fromDrone||b.model==='beam_uv'||b.model==='coil'||b.escortId!=null;
    const length=Math.min(distance,laser?105:66,speed*(laser?.093:.06));
    if(b.manual)ctx.scale(1.8,1.8);
    if(b.fromDrone)ctx.scale(.68,.68);
    else if(b.model==='railgun')ctx.scale(1,1.55);
    light(tint,-length*.31,0,length,dense?13:19,dense?.53:.72);
    light(tint,0,0,dense?22:31,dense?17:21);
    const width=laser?Math.min(1.5,(b.r||4)/4):1;
    for(const [w,c] of [[10,colors[tint]+'52'],[5,laser?'#1fadfb':'#ff8118'],[2.35,'#fffeec']]){
      ctx.fillStyle=c;
      ctx.beginPath();ctx.moveTo(5,0);ctx.lineTo(-5,w*.64*width);
      ctx.lineTo(-length,0);ctx.lineTo(-5,-w*.64*width);ctx.fill();
    }
    line(-length*.48,0,2,0,'#fffffd',laser?3.4:2.6);
    if(!laser&&!dense)for(let i=0;i<4;i++){
      const offset=Math.sin(i*10+distance*.005)*6;
      line(-length*.25-i*7,offset,-length*.42-i*9,offset,'#ffbc507a',1.2);
    }
  }

  function projectile(b,ink) {
    const missile=b.type==='missile', laser=b.type==='beam';
    ctx.save();
    ctx.translate(b.x,b.y);
    ctx.rotate(Math.atan2(b.vy,b.vx));
    ctx.globalCompositeOperation='lighter';
    ctx.lineCap='round';
    if(missile) {
      light(b.friendly?'blue':'red',-12,0,40*ink,16*ink,.9);
      light(b.friendly?'cyan':'gold',-11,0,20*ink,7*ink);
    } else if(b.friendly) {
      const speed=Math.hypot(b.vx,b.vy);
      const distance=b.travelled??speed*.09;
      if(b.travelled!=null&&distance<speed*.115&&!b.fromDrone) {
        const fade=1-distance/(speed*.115), r=laser?23:30;
        light(laser?'cyan':'gold',-distance,0,r,r,fade);
        light(laser?'blue':'gold',-distance,0,r*.14,r*1.7,fade);
      }
      tracer(b,distance);
    } else if(laser) {
      // Aim the glow along the wake. Keep the space ahead of the nose clear.
      const wake=Math.min(42,Math.hypot(b.vx,b.vy)*.065);
      const size=(b.heavy?24:18)*ink;
      light('violet',-wake*.5,0,size+wake*.5,size,.76);
    } else {
      const size=(b.heavy?30:b.light?15:21)*ink;
      light(b.light?'gold':'red',-6*ink,0,size*1.2,size*.8,b.light?.42:.74);
    }
    ctx.restore();
  }

  function engines(p,t,escort) {
    ctx.save();ctx.translate(p.x,p.y);
    ctx.globalCompositeOperation='lighter';
    const power=(escort?.45:.84)*(.94+.06*Math.sin(42*t));
    light('blue',0,34,38,73,power);
    light('cyan',0,32,13,46,power*.76);
    ctx.restore();
  }

  // Keep the real beam's straight edges and charge telegraph. Only the
  // internal filaments move. Nothing lights up downrange during wind-up.
  function axial(p,width,charging,t) {
    const length=p.y-25;
    if(length<=0)return;
    ctx.save();ctx.translate(p.x,length);
    ctx.globalCompositeOperation='lighter';
    if(charging) {
      light('violet',0,-14,48);
      for(let i=0;i<12;i++){
        const a=i*tau/12+t*5, r=21+Math.sin(t*21+i*2)*8;
        line(r*Math.cos(a),r*Math.sin(a)-14,r*.63*Math.cos(a),r*.63*Math.sin(a)-14,'#ecddff',1.5);
      }
    } else {
      light('violet',0,-length/2,width*1.25,length,.7);
      line(0,0,0,-length,'#7027ef80',width*.53);
      line(0,0,0,-length,'#e8d3ffbe',width*.21);
      for(const side of [-1,1]){
        ctx.beginPath();ctx.moveTo(0,0);
        for(let i=1;i<=45;i++){
          const x=side*(.22+.13*Math.sin(28*i/45+17*t)+.07*Math.sin(i*83+t*50));
          ctx.lineTo(width*x,-length*i/45);
        }
        ctx.lineWidth=1.8;ctx.strokeStyle='#efe2ff';ctx.stroke();
        for(let i=0;i<16;i++){
          const y=-((i*.53+t*1.6)%1)*length, x=side*(.14+i*.021)*width;
          line(x,y,x,y-14,'#e8ceffbc',1.35);
        }
      }
      light('violet',0,0,85);
      light('violet',0,0,130,9);
      light('cyan',0,0,39);
    }
    ctx.restore();
  }

  function shield(width,height,sweep) {
    ctx.save();ctx.scale(width,height);
    ctx.beginPath();ctx.arc(0,0,1,-Math.PI/2-sweep,-Math.PI/2+sweep);ctx.clip();
    ctx.globalCompositeOperation='lighter';
    light('cyan',0,-.88,.98,.53,.78);
    ctx.lineWidth=1/width;ctx.strokeStyle='#79faff9c';ctx.fillStyle='#58ddee14';
    for(let i=-5;i<=5;i++)for(let j=0;j<3;j++){
      const x=i*.2,y=-1+.23*j+(i%2)*.115;
      ctx.beginPath();
      for(let n=0;n<6;n++)ctx.lineTo(x+.128*Math.cos(n*tau/6),y+.128*Math.sin(n*tau/6));
      ctx.closePath();ctx.fill();ctx.stroke();
    }
    ctx.restore();
  }
  return {light,line,dot,spark,tracer,projectile,engines,axial,shield};
}
