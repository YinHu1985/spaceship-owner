/** Battle scenery is derived independently from combat's random stream and fixed-step clock. */
const VIEW_WIDTH=720,VIEW_HEIGHT=900,SCROLL_SPEED=48,PATCH_SPACING=610,PATCH_ORIGIN=510;
const ORDINARY_STARS=new Set(['red-dwarf','orange-dwarf','yellow-star','binary']);
const STELLAR_PALETTES={
  'red-dwarf':{id:'red-corona',name:'红矮星外围',base:'#100b10',haze:'#302027',dust:'#a9857a'},
  'orange-dwarf':{id:'amber-drift',name:'恒星尘埃带',base:'#100f0d',haze:'#2a2720',dust:'#b6a38b'},
  'yellow-star':{id:'stellar-drift',name:'恒星外轨道',base:'#080f16',haze:'#1b2a31',dust:'#a5bdc7'},
  'blue-giant':{id:'blue-corona',name:'蓝巨星日冕边缘',base:'#080c17',haze:'#17283c',dust:'#8daac5'},
  'red-giant':{id:'giant-wake',name:'红巨星抛射带',base:'#130c0c',haze:'#352321',dust:'#bb9181'},
  'white-dwarf':{id:'cold-orbit',name:'白矮星冷轨道',base:'#090f17',haze:'#1b2d37',dust:'#b0bbc6'},
  binary:{id:'binary-wake',name:'双星交汇航道',base:'#100e16',haze:'#2d2536',dust:'#afa6bf'},
  'neutron-star':{id:'neutron-reach',name:'中子星磁层',base:'#080e15',haze:'#162e36',dust:'#8caeb9'},
  pulsar:{id:'ion-wake',name:'脉冲星辐射带',base:'#090c19',haze:'#212642',dust:'#969ebf'},
  'black-hole':{id:'gravity-well',name:'吸积盘外缘',base:'#0a080c',haze:'#2c2320',dust:'#b4a08c'},
  supernova:{id:'remnant-dust',name:'超新星残骸',base:'#100c17',haze:'#302439',dust:'#b39cb9'},
};
const DEFAULT_PALETTE={id:'deep-space',name:'深空航道',base:'#070e17',haze:'#182a36',dust:'#91abbc'};

function hash(value){let seed=2166136261;for(const char of String(value))seed=Math.imul(seed^char.charCodeAt(0),16777619);return seed>>>0;}
function randomFrom(seed){return()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
const time=value=>Number.isFinite(value)?Math.max(0,value):0;

export function createBattleEnvironment(encounter={}){
  const stellarType=encounter.sceneContext?.stellarType??null,nodeType=encounter.sceneContext?.nodeType??null;
  const palette=STELLAR_PALETTES[stellarType]??DEFAULT_PALETTE;
  const seed=hash(`${encounter.seed??0}:${stellarType}:${nodeType}:battle-environment`),random=randomFrom(seed),roll=random();
  let surface=null;
  // Missing context is intentionally space-only, including old saves/test encounters.
  if(STELLAR_PALETTES[stellarType]){
    const stationChance=['town','station','ruins','salvage'].includes(nodeType)?.38:.23;
    if(encounter.finalBoss||roll<stationChance)surface='station';
    else if(ORDINARY_STARS.has(stellarType)&&roll<stationChance+.12)surface='land';
    else if(ORDINARY_STARS.has(stellarType)&&roll<stationChance+.23)surface='ocean';
  }
  const names={station:encounter.finalBoss?'核心防御设施':'轨道设施外沿',land:'行星沿岸',ocean:'海洋前哨'};
  return {
    id:surface?`${palette.id}-${surface}`:palette.id,name:names[surface]??palette.name,stellarType,nodeType,
    seed,surface,scrollSpeed:SCROLL_SPEED,patchSpacing:PATCH_SPACING,patchOrigin:PATCH_ORIGIN,
    palette:{...palette},hazeX:.2+random()*.6,hazeY:.08+random()*.38,
    // Prepared once: no RNG, noise textures or new particles during rendering.
    clouds:Array.from({length:7},()=>({x:random()*VIEW_WIDTH,y:random()*1300,rx:100+random()*150,ry:30+random()*65,tilt:(random()-.5)*.7})),
  };
}

/** Stable world patch lookup, including patches currently outside the viewport. */
export function getSurfacePatch(environment,index,elapsed=0){
  if(!environment?.surface||!Number.isInteger(index)||index<0)return null;
  const random=randomFrom(hash(`${environment.seed}:patch:${index}`)),kind=environment.surface;
  const width=Math.round((kind==='station'?300:kind==='land'?390:330)+random()*90),height=Math.round(340+random()*100);
  const left=random()<.5,x=Math.round(left?-28+random()*50:VIEW_WIDTH-width-22+random()*50);
  const localSupport=kind==='station'
    ?{x:48,y:72,width:width-96,height:height-144}
    :{x:width*.24,y:height*.25,width:width*.5,height:height*.46};
  const y=time(elapsed)*environment.scrollSpeed-environment.patchOrigin-index*environment.patchSpacing;
  return {id:`${environment.id}:${index}`,index,x,y,width,height,kind,variant:Math.floor(random()*4),
    entryTime:(environment.patchOrigin+index*environment.patchSpacing-height)/environment.scrollSpeed,
    localSupport,support:{x:x+localSupport.x,y:y+localSupport.y,width:localSupport.width,height:localSupport.height}};
}

/** At most three visible patches; support is a guaranteed driveable rectangle in screen coordinates. */
export function getSurfacePatches(environment,elapsed=0){
  if(!environment?.surface)return [];
  const offset=time(elapsed)*environment.scrollSpeed-environment.patchOrigin;
  const first=Math.max(0,Math.ceil((offset-VIEW_HEIGHT-100)/environment.patchSpacing));
  const last=Math.max(0,Math.floor((offset+540)/environment.patchSpacing)),patches=[];
  for(let index=first;index<=last;index++){
    const patch=getSurfacePatch(environment,index,elapsed);
    if(patch.y<VIEW_HEIGHT+100&&patch.y+patch.height>-100)patches.push(patch);
  }
  return patches;
}

function polygon(ctx,points){ctx.beginPath();points.forEach(([x,y],index)=>index?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();}
function stationOutline(ctx,w,h){
  polygon(ctx,[[30,0],[w-54,0],[w-22,32],[w-22,76],[w,100],[w,h-72],[w-26,h-48],[w-26,h-22],[w-50,h],[64,h],[40,h-24],[40,h-62],[0,h-98],[0,62],[30,34]]);
}
function coastOutline(ctx,w,h){
  // Broad coves remain outside the central hardstand; all gameplay support bounds are unchanged.
  const curve=(...points)=>ctx.bezierCurveTo(...points.map((coordinate,index)=>coordinate*(index%2?h:w)));
  ctx.beginPath();ctx.moveTo(.15*w,.06*h);
  curve(.27,-.015,.34,.07,.46,.025);curve(.54,.005,.6,.09,.72,.075);
  curve(.82,.08,.8,.16,.91,.2);curve(.87,.29,1,.29,.98,.44);
  curve(1,.53,.91,.55,.94,.66);curve(.89,.7,.91,.82,.81,.86);
  curve(.72,.85,.69,.98,.56,.98);curve(.44,.91,.36,1,.27,.9);
  curve(.22,.82,.11,.83,.1,.74);curve(.02,.68,.09,.61,.015,.52);
  curve(.06,.42,.005,.32,.07,.25);curve(.045,.14,.16,.17,.15,.06);ctx.closePath();
}
function drawStation(ctx,patch,quality){
  const {width:w,height:h,variant}=patch;
  ctx.save();ctx.translate(patch.x,patch.y+10);stationOutline(ctx,w,h);ctx.fillStyle='#04080d';ctx.fill();ctx.restore();
  ctx.save();ctx.translate(patch.x,patch.y);
  stationOutline(ctx,w,h);ctx.fillStyle='#25313a';ctx.fill();ctx.strokeStyle='#50606a';ctx.lineWidth=2;ctx.stroke();
  ctx.save();stationOutline(ctx,w,h);ctx.clip();
  ctx.fillStyle='#1a252e';ctx.fillRect(13,14,w-26,h-28);
  // Cargo road is also the guaranteed vehicle movement area.
  const roadY=h*.48;
  ctx.fillStyle='#26343c';ctx.fillRect(0,roadY-43,w,86);
  ctx.strokeStyle='#71827a44';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(0,roadY-43);ctx.lineTo(w,roadY-43);ctx.moveTo(0,roadY+43);ctx.lineTo(w,roadY+43);ctx.stroke();
  ctx.fillStyle='#83938a4a';for(let x=25;x<w;x+=50)ctx.fillRect(x,roadY-1,20,2);
  // Panel joints and inset machinery are static and bounded, even at high speed.
  if(quality){
    ctx.strokeStyle='#43525c66';ctx.lineWidth=1;
    for(let x=32;x<w-20;x+=72)for(let y=28;y<h-22;y+=74){
      if(y<roadY-48||y>roadY+48){ctx.strokeRect(x,y,60,62);ctx.fillStyle='#60707a44';ctx.fillRect(x+5,y+5,3,3);ctx.fillRect(x+49,y+50,3,3);}
    }
    ctx.strokeStyle='#66706b66';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(14,90);ctx.lineTo(29,90);ctx.lineTo(29,h-42);ctx.lineTo(w-65,h-42);ctx.stroke();
    ctx.strokeStyle='#171e25';ctx.lineWidth=2;ctx.stroke();
    for(let i=0;i<3;i++){
      const x=w-92,y=28+i*17;ctx.fillStyle='#101923';ctx.fillRect(x,y,49,11);ctx.fillStyle='#354651';ctx.fillRect(x+4,y+2,41,2);
    }
    ctx.fillStyle='#62748230';ctx.fillRect(57,h-92,52,35);ctx.strokeStyle='#89917c50';ctx.strokeRect(61,h-88,44,27);
    ctx.fillStyle='#0e1822';ctx.fillRect(w-100,h-105,55,42);ctx.fillStyle='#374750';ctx.fillRect(w-94,h-100,43,31);
    ctx.fillStyle='#779bbd38';ctx.fillRect(w-89,h-94,33,5);
  }
  ctx.restore();
  ctx.strokeStyle='#87918c55';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(41,10);ctx.lineTo(w-64,10);ctx.moveTo(72,h-10);ctx.lineTo(w-66,h-10);ctx.stroke();
  ctx.fillStyle='#a0a07888';for(let i=0;i<4;i++){ctx.fillRect(40+i*12,18,5,3);ctx.fillRect(w-55,h-86-i*13,3,5);}
  ctx.fillStyle=variant%2?'#82a4a57a':'#bd9c6f72';ctx.fillRect(w-30,107,3,21);ctx.fillRect(3,h-130,3,21);
  ctx.restore();
}

function drawCoast(ctx,patch,quality){
  const {width:w,height:h,kind}=patch,ocean=kind==='ocean';
  ctx.save();ctx.translate(patch.x,patch.y);
  // Thin shelves and the coastline communicate an island without bright surf obscuring bullets.
  ctx.save();ctx.translate(-9,-9);coastOutline(ctx,w+18,h+18);ctx.fillStyle='#31515042';ctx.fill();ctx.restore();
  coastOutline(ctx,w,h);ctx.fillStyle=ocean?'#455044':'#454837';ctx.fill();
  ctx.save();ctx.translate(8,7);coastOutline(ctx,w-16,h-14);ctx.fillStyle=ocean?'#263b31':'#303c2c';ctx.fill();ctx.restore();
  ctx.save();coastOutline(ctx,w,h);ctx.clip();
  ctx.fillStyle=ocean?'#192f2750':'#1c2b2255';
  for(let i=0;i<5;i++){ctx.beginPath();ctx.ellipse(w*(.17+i*.17),h*(.18+(i%3)*.29),w*.2,h*.12,(i-2)*.4,0,Math.PI*2);ctx.fill();}
  const {x,y,width,height}=patch.localSupport;
  // A continuous military hardstand, inset far enough that every supported unit stays ashore.
  ctx.fillStyle='#27312e';ctx.fillRect(x-8,y-8,width+16,height+16);
  ctx.strokeStyle='#53605770';ctx.lineWidth=1;ctx.strokeRect(x-8,y-8,width+16,height+16);
  ctx.fillStyle='#343e37';ctx.fillRect(x,y,width,height);
  ctx.fillStyle='#67706352';for(let xx=x+12;xx<x+width-5;xx+=34)ctx.fillRect(xx,y+height*.5,13,2);
  if(quality){
    ctx.strokeStyle='#62675a50';for(let yy=y+40;yy<y+height;yy+=46){ctx.beginPath();ctx.moveTo(x,yy);ctx.lineTo(x+width,yy);ctx.stroke();}
    // Low, non-colliding service buildings frame the clear driveable yard.
    for(let i=0;i<3;i++){
      const bx=x+12+i*43,by=y-37;ctx.fillStyle='#182621';ctx.fillRect(bx+3,by+5,31,20);ctx.fillStyle='#435048';ctx.fillRect(bx,by,31,20);ctx.fillStyle='#67736670';ctx.fillRect(bx+4,by+4,23,2);
    }
    ctx.fillStyle='#71807633';ctx.fillRect(x-19,y+height*.2,5,height*.52);
    ctx.strokeStyle='#7883733d';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(w*.14,h*.26);ctx.lineTo(w*.1,h*.48);ctx.lineTo(w*.17,h*.65);ctx.stroke();
  }
  ctx.restore();ctx.restore();
}

export function drawBattleEnvironment(ctx,environment,elapsed=0,{width=VIEW_WIDTH,height=VIEW_HEIGHT,quality=true,stars=[]}={}){
  const env=environment??createBattleEnvironment(),t=time(elapsed),ocean=env.surface==='ocean',coast=env.surface==='land';
  ctx.save();ctx.scale(width/VIEW_WIDTH,height/VIEW_HEIGHT);
  ctx.fillStyle=ocean?'#091c25':coast?'#122222':env.palette.base;ctx.fillRect(0,0,VIEW_WIDTH,VIEW_HEIGHT);
  if(!ocean&&!coast){
    const gradient=ctx.createRadialGradient(VIEW_WIDTH*env.hazeX,VIEW_HEIGHT*env.hazeY,10,VIEW_WIDTH*env.hazeX,VIEW_HEIGHT*env.hazeY,VIEW_WIDTH*.95);
    // Canvas mocks and reduced contexts can omit gradients; the solid palette still distinguishes scenes.
    if(gradient?.addColorStop){gradient.addColorStop(0,env.palette.haze);gradient.addColorStop(1,env.palette.base);ctx.fillStyle=gradient;ctx.fillRect(0,0,VIEW_WIDTH,VIEW_HEIGHT);}
    for(const star of stars){
      const yy=(star.y+t*(18+star.z*42))%(VIEW_HEIGHT+10);
      ctx.fillStyle=`rgba(171,191,205,${star.z*.46})`;ctx.fillRect(star.x,yy,star.z>.75?1.5:1,star.z>.75?2.7:1);
    }
    if(quality){
      // Only four local, transparent gradients: no hard-edged cloud silhouettes or full-screen blur.
      for(let index=0;index<Math.min(4,env.clouds.length);index++){
        const cloud=env.clouds[index],yy=((cloud.y+t*9)%1400)-240;
        ctx.save();ctx.translate(cloud.x,yy);ctx.rotate(cloud.tilt);ctx.scale(cloud.rx,cloud.ry);
        const mist=ctx.createRadialGradient(0,0,0,0,0,1);
        if(mist?.addColorStop){mist.addColorStop(0,`${env.palette.dust}09`);mist.addColorStop(.4,`${env.palette.dust}04`);mist.addColorStop(1,`${env.palette.dust}00`);ctx.fillStyle=mist;ctx.fillRect(-1,-1,2,2);}
        ctx.restore();
      }
    }
    // Distant particles follow the local magnetic field; they never resemble enemy fire.
    if(['ion-wake','neutron-reach','gravity-well'].includes(env.palette.id)){
      ctx.strokeStyle=`${env.palette.dust}0d`;ctx.lineWidth=1;
      for(let i=0;i<3;i++){ctx.beginPath();ctx.ellipse(360+i*110,-80+(t*5)%180,400+i*85,220+i*70,-.28,0,Math.PI*2);ctx.stroke();}
    }
  }else if(quality){
    ctx.strokeStyle=ocean?'#79959010':'#8096850b';ctx.lineWidth=1;
    for(let row=0;row<19;row++){
      const yy=(row*61+t*env.scrollSpeed*.72)%1100-80;
      for(let col=0;col<4;col++){const xx=col*190+(row%3)*33;ctx.beginPath();ctx.moveTo(xx,yy);ctx.lineTo(xx+22,yy-2);ctx.lineTo(xx+52,yy+1);ctx.stroke();}
    }
  }
  for(const patch of getSurfacePatches(env,t))patch.kind==='station'?drawStation(ctx,patch,quality):drawCoast(ctx,patch,quality);
  ctx.restore();
}
