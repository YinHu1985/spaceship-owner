import { COMBAT_WIDTH as VIEW_WIDTH, COMBAT_HEIGHT as VIEW_HEIGHT } from './combat-world.js';
import { hash } from './random.js';

/** Battle scenery is derived independently from combat's random stream and fixed-step clock. */
const SCROLL_SPEED=48,PATCH_SPACING=610,PATCH_ORIGIN=510;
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

function randomFrom(seed){return()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
const time=value=>Number.isFinite(value)?Math.max(0,value):0;

export function createBattleEnvironment(encounter={},coreBattle=encounter.finalBoss){
  const stellarType=encounter.sceneContext?.stellarType??null,nodeType=encounter.sceneContext?.nodeType??null;
  const palette=STELLAR_PALETTES[stellarType]??DEFAULT_PALETTE;
  const seed=hash(`${encounter.seed??0}:${stellarType}:${nodeType}:battle-environment`),random=randomFrom(seed),roll=random();
  let surface=null;
  // Missing context is intentionally space-only, including old saves/test encounters.
  if(STELLAR_PALETTES[stellarType]){
    const stationChance=['town','station','ruins','salvage'].includes(nodeType)?.38:.23;
    if(coreBattle||roll<stationChance)surface='station';
    else if(ORDINARY_STARS.has(stellarType)&&roll<stationChance+.12)surface='land';
    else if(ORDINARY_STARS.has(stellarType)&&roll<stationChance+.23)surface='ocean';
  }
  const names={station:coreBattle?'核心防御设施':'轨道设施外沿',land:'行星沿岸',ocean:'海洋前哨'};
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

