/** Local soundtrack and synthesized effects. Audio never reads or advances game RNG. */
export const AUDIO_STORAGE_KEY='frontier-audio-v1';
export const DEFAULT_AUDIO_SETTINGS=Object.freeze({muted:false,music:.18,effects:.55});
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const midi=note=>440*2**((note-69)/12);
const COOLDOWNS=Object.freeze({
  'weapon:beam':.24,'weapon:kinetic':.2,'weapon:missile':.42,'weapon:emp':.8,'weapon:sustained':.8,
  hit:.18,impact:.36,explosion:.46,recovery:.32,
});
const PICKUPS=['energy','hull','equipment'];
const PITCH_VARIANTS=[1,.964,1.032,.982,1.048];

function priority(cue){
  if(cue.type==='recovery')return 5;
  if(cue.behavior)return 4;
  if(cue.boss)return 3;
  if(cue.type==='impact')return 2;
  if(cue.type==='hit')return 1;
  return 0;
}

/** A bounded wall-clock queue: a volley is one cue, regardless of gun count. */
export function createCombatSoundQueue(){
  const pending=new Map(),last=new Map();
  let recent=[],lastAny=-Infinity;
  function clear(){pending.clear();last.clear();recent=[];lastAny=-Infinity;}
  function push(event,now){
    if(!event||event.hostile||!Number.isFinite(now))return false;
    const {type,attackType}=event;
    const behavior=type==='weapon'&&['emp','sustained'].includes(event.behavior)?event.behavior:null;
    if(type==='weapon'){
      if(!['beam','kinetic','missile'].includes(attackType))return false;
    }else if(!['hit','impact','explosion','recovery'].includes(type))return false;
    if(type==='hit'&&event.damage<=0)return false;
    const key=type==='weapon'?`weapon:${behavior||attackType}`:type;
    // Discard repeats during cooldown rather than playing a delayed echo
    // when the last pellet of a salvo lands just after the first cue.
    if(!event.boss&&now-(last.get(key)??-Infinity)<COOLDOWNS[key])return false;
    const shieldOnly=event.shieldDamage>0&&!(event.hullDamage>0);
    const pickupType=event.pickupType??(event.itemType?'equipment':'energy');
    const previous=pending.get(key);
    if(previous&&now-previous.lastAt<=.2){
      previous.lastAt=now;
      // A volley that penetrates a shield and a mixed pickup burst each
      // produce one cue, with the most informative sound in the group.
      if(type==='hit')previous.cue.shieldOnly &&= shieldOnly;
      if(type==='recovery'&&PICKUPS.indexOf(pickupType)>PICKUPS.indexOf(previous.cue.pickupType))previous.cue.pickupType=pickupType;
      if(type==='explosion'&&event.boss)previous.cue.boss=true;
      return true;
    }
    const cue={type,attackType,boss:!!event.boss};
    if(behavior)cue.behavior=behavior;
    if(type==='hit')cue.shieldOnly=shieldOnly;
    if(type==='recovery')cue.pickupType=pickupType;
    pending.set(key,{key,cue,firstAt:now,lastAt:now});
    return true;
  }
  function take(now){
    if(!Number.isFinite(now)||!pending.size)return null;
    for(const [key,event]of pending)if(now-event.lastAt>.2)pending.delete(key);
    recent=recent.filter(time=>now-time<1);
    // Keep one of eight real-time slots available for a pickup or boss kill.
    if(now-lastAny<.05||recent.length>=8)return null;
    const eligible=[...pending.values()].filter(({key,cue,firstAt})=>{
      const urgent=cue.type==='recovery'||cue.boss;
      if(!urgent&&(recent.length>=7||now-lastAny<.11))return false;
      return cue.type!=='weapon'||cue.behavior||now-firstAt>=.045;
    });
    eligible.sort((a,b)=>priority(b.cue)-priority(a.cue)||a.firstAt-b.firstAt||a.key.localeCompare(b.key));
    const selected=eligible[0];if(!selected)return null;
    pending.delete(selected.key);last.set(selected.key,now);lastAny=now;recent.push(now);
    return selected.cue;
  }
  return {push,take,clear};
}

function safeStorage(){try{return globalThis.localStorage;}catch{return null;}}
function defaultContext(){const Context=globalThis.AudioContext||globalThis.webkitAudioContext;return Context?new Context({latencyHint:'interactive'}):null;}
function readSettings(storage){
  try {const saved=JSON.parse(storage?.getItem(AUDIO_STORAGE_KEY)||'null');return normalizeSettings(saved,DEFAULT_AUDIO_SETTINGS);}
  catch{return {...DEFAULT_AUDIO_SETTINGS};}
}
function normalizeSettings(input,fallback){
  const result={...fallback};
  if(input&&typeof input==='object'){
    if(typeof input.muted==='boolean')result.muted=input.muted;
    for(const key of ['music','effects'])if(typeof input[key]==='number'&&Number.isFinite(input[key]))result[key]=clamp(input[key],0,1);
  }
  return result;
}

const SCENE_TRACKS=Object.freeze({ambient:'departure',port:'port',battle:'battle'});
async function loadMusic(context,name,signal){
  const response=await fetch(new URL(`./music/${name}.mp3`,import.meta.url),{signal});
  if(!response.ok)throw new Error(`Music unavailable: ${name}`);
  return context.decodeAudioData(await response.arrayBuffer());
}

/** Constructing this controller is silent; only unlock() may create AudioContext. */
export function createGameAudio({storage=safeStorage(),contextFactory=defaultContext,loadTrack=loadMusic,timers=globalThis,document:page=globalThis.document}={}){
  let settings=readSettings(storage),context=null,master=null,musicBus=null,effectsBus=null,compressor=null;
  let destroyed=false,unlocked=false,hidden=!!page?.hidden,paused=false,scene='ambient',timer=null,resuming=null;
  let track=null,victoryBuffer=null,noiseBuffer=null;
  let pendingUi=null,variation=0,flushPending=false;
  const voices=new Set(),queue=createCombatSoundQueue(),lastUi=new Map();
  const now=()=>context?.currentTime||0;
  const running=()=>!!context&&context.state==='running'&&!hidden&&!destroyed&&!settings.muted;
  const save=()=>{try{storage?.setItem(AUDIO_STORAGE_KEY,JSON.stringify(settings));}catch{/* Settings still work for this session. */}};
  function target(param,value,at=now(),duration=.025){
    param.cancelScheduledValues(at);
    param.setTargetAtTime(value,at,duration);
  }
  function levels(){
    if(!context)return;
    target(master.gain,settings.muted||hidden?0:.65);
    target(musicBus.gain,settings.music*(paused?.38:1),now(),.12);
    target(effectsBus.gain,settings.effects);
  }
  function cleanup(voice){
    if(!voices.delete(voice))return;
    for(const node of voice.nodes){try{node.disconnect();}catch{}}
  }
  function stopVoices(bus,fade=.035){
    const at=now();
    for(const voice of [...voices])if(!bus||voice.bus===bus){
      try{target(voice.gain.gain,0,at,Math.max(.005,fade/3));voice.source.stop(at+fade);}catch{}
      // End handlers own disconnection, while the set remains a hard source budget.
      voice.end=Math.min(voice.end,at+fade+.01);
    }
  }
  function sweep(){for(const voice of [...voices])if(voice.end<=now())cleanup(voice);}
  function tone({frequency=440,to=frequency,wave='sine',duration=.12,attack=.006,volume=.05,at=now(),noise=false,cutoff=1800,endCutoff=cutoff}){
    if(!running()||!settings.effects)return false;
    sweep();
    if([...voices].filter(voice=>voice.bus==='effects').length>=5)return false;
    let source,gain,filter;
    try{
      source=noise?context.createBufferSource():context.createOscillator();
      gain=context.createGain();filter=context.createBiquadFilter();
      if(noise)source.buffer=getNoise();
      else{source.type=wave;source.frequency.setValueAtTime(frequency,at);source.frequency.exponentialRampToValueAtTime(Math.max(20,to),at+duration);}
      filter.type='lowpass';filter.frequency.setValueAtTime(cutoff,at);filter.Q.setValueAtTime(.55,at);
      if(endCutoff!==cutoff)filter.frequency.exponentialRampToValueAtTime(endCutoff,at+duration);
      gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(volume,at+Math.min(attack,duration*.4));
      gain.gain.setValueAtTime(volume,at+Math.max(attack,duration*.24));
      gain.gain.exponentialRampToValueAtTime(.0001,at+duration);
      source.connect(filter);filter.connect(gain);gain.connect(effectsBus);
      const voice={source,gain,nodes:[source,gain,filter],end:at+duration+.02,bus:'effects'};voices.add(voice);
      source.onended=()=>cleanup(voice);
      if(noise)source.start(at,(variation%7)*.075);
      else source.start(at);
      source.stop(at+duration+.01);
      return true;
    }catch{for(const node of [source,gain,filter])try{node?.disconnect();}catch{}return false;}
  }
  function getNoise(){
    if(noiseBuffer)return noiseBuffer;
    noiseBuffer=context.createBuffer(1,Math.ceil(context.sampleRate),context.sampleRate);
    const samples=noiseBuffer.getChannelData(0);let seed=17713;
    // A private fixed noise buffer keeps visual/combat random streams untouched.
    for(let i=0;i<samples.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;samples[i]=(seed/4294967296*2-1)*.65;}
    return noiseBuffer;
  }
  function effect(name){
    const at=now();
    if(name==='recovery')return pickupCue('equipment');
    if(name==='click')return tone({frequency:760,to:610,duration:.045,volume:.07,cutoff:1500});
    if(name==='confirm'||name==='income'){
      tone({frequency:name==='income'?660:520,to:780,duration:.16,volume:.055});
      return tone({frequency:1040,to:1040,duration:.21,volume:.032,at:at+.07});
    }
    if(name==='error')return tone({frequency:190,to:130,wave:'triangle',duration:.15,volume:.065,cutoff:650});
    if(name==='travel')return tone({frequency:110,to:330,wave:'triangle',duration:.48,attack:.12,volume:.045,cutoff:700});
    if(name==='defeat'){
      const notes=[57,53,50];
      for(let i=0;i<notes.length;i++)tone({frequency:midi(notes[i]),duration:.65,attack:.035,volume:.035,at:at+i*.12});
      return true;
    }
    return false;
  }
  function pickupCue(type){
    // All pickups rise. Repair is rounder, cargo adds a quiet upper chime.
    const base=type==='hull'?390:type==='equipment'?620:790;
    const at=now();
    const played=tone({frequency:base,to:base*1.65,duration:.18,attack:.009,volume:.076,cutoff:2200,at});
    if(played&&type==='equipment')tone({frequency:1240,to:1280,duration:.18,volume:.035,cutoff:2400,at:at+.055});
    return played;
  }
  function combatCue(event){
    if(event.type==='recovery')return pickupCue(event.pickupType);
    // Vary repeated cues a little, without consuming the simulation's RNG.
    const pitch=PITCH_VARIANTS[variation%PITCH_VARIANTS.length];
    variation++;
    if(event.type==='weapon'){
      if(event.behavior==='emp')return tone({frequency:90,to:520,wave:'sine',duration:.55,attack:.02,volume:.075,cutoff:1400});
      if(event.behavior==='sustained')return tone({frequency:150,to:390,wave:'triangle',duration:.65,attack:.14,volume:.065,cutoff:1100});
      if(event.attackType==='beam')return tone({frequency:1140*pitch,to:310,wave:'sine',duration:.108,attack:.003,volume:.063,cutoff:2100});
      if(event.attackType==='kinetic')return tone({frequency:330*pitch,to:70,wave:'triangle',duration:.095,attack:.002,volume:.104,cutoff:1500});
      return tone({noise:true,duration:.24,attack:.018,volume:.31,cutoff:1900*pitch,endCutoff:480});
    }
    if(event.type==='hit'){
      // A glassy ping on shields, a short metallic knock on hull. The
      // transient gives the contact a clear edge even on phone speakers.
      const at=now(),shield=event.shieldOnly;
      const played=tone(shield
        ?{frequency:1520*pitch,to:1360,wave:'sine',duration:.145,attack:.002,volume:.053,cutoff:2900,at}
        :{frequency:545*pitch,to:320,wave:'triangle',duration:.10,attack:.002,volume:.092,cutoff:2200,at});
      if(played)tone({noise:true,duration:.072,attack:.0015,volume:shield?.13:.28,cutoff:3200,endCutoff:540,at});
      return played;
    }
    if(event.type==='impact'){
      const played=tone({frequency:228*pitch,to:82,wave:'triangle',duration:.17,attack:.004,volume:.116,cutoff:850});
      if(played)tone({noise:true,duration:.17,attack:.005,volume:.24,cutoff:1100,endCutoff:300});
      return played;
    }
    const boss=event.boss;
    const played=tone({noise:true,duration:boss?.43:.23,attack:.008,volume:boss?.52:.36,cutoff:boss?1500:980,endCutoff:210});
    if(played&&boss)tone({frequency:168,to:48,duration:.38,volume:.108,cutoff:600});
    return played;
  }
  function stopMusic(fade=.45){
    if(!track)return;
    track.request.abort();
    track=null;
    stopVoices('music',fade);
  }
  // Keep only the short fanfare cached between scenes. Long loops are decoded on demand.
  function prepareVictory(){
    return victoryBuffer??=loadTrack(context,'victory').catch(()=>{victoryBuffer=null;return null;});
  }
  function syncMusic(name=SCENE_TRACKS[scene]){
    if(!running()||!settings.music||track?.name===name)return;
    stopMusic(name==='victory'?.12:.45);
    const next={name,request:new AbortController()};
    track=next;
    // Settlement sets the return scene and then announces the outcome in the same turn.
    // Wait for both before fetching a large loop that a fanfare would immediately replace.
    queueMicrotask(()=>{
      if(track!==next)return;
      void startTrack(next);
      if(name==='battle')void prepareVictory();
    });
  }
  async function startTrack(next){
    const victory=next.name==='victory';
    let voice;
    try{
      const buffer=await (victory?prepareVictory():loadTrack(context,next.name,next.request.signal));
      // Fetch can be cancelled, but a decode already underway can still finish out of order.
      if(track!==next||destroyed)return;
      if(!buffer)throw new Error('Music unavailable');
      const at=now(),source=context.createBufferSource(),gain=context.createGain();
      voice={source,gain,nodes:[source,gain],end:Infinity,bus:'music'};
      voices.add(voice);
      source.buffer=buffer;source.loop=!victory;
      gain.gain.setValueAtTime(0,at);
      gain.gain.linearRampToValueAtTime(1,at+(victory?.035:.55));
      source.connect(gain);gain.connect(musicBus);
      source.onended=()=>{
        cleanup(voice);
        if(track!==next)return;
        track=null;
        if(victory)syncMusic();
      };
      source.start(at);
    }catch{
      if(voice)cleanup(voice);
      if(track!==next)return;
      track=null;
      if(victory)syncMusic();
    }
  }
  function tick(){
    if(!running())return;
    sweep();
    if(scene==='battle'&&!paused&&settings.effects){const cue=queue.take(now());if(cue)combatCue(cue);}
  }
  function start(){
    if(!running()||timer!==null)return;
    timer=timers.setInterval(tick,50);
    timer?.unref?.();
    tick();
  }
  function stop(){if(timer!==null){timers.clearInterval(timer);timer=null;}queue.clear();}
  async function resume(){
    if(!context||destroyed||hidden||settings.muted)return false;
    try{
      // Always enqueue resume: a just-requested suspend may not have changed state yet.
      await context.resume();
      if(destroyed||hidden||settings.muted)return false;
      unlocked=context.state==='running';
      if(unlocked){levels();start();if(!track)syncMusic();if(pendingUi){const name=pendingUi;pendingUi=null;play(name);}}
      return unlocked;
    }catch{return false;}
  }
  function unlock(){
    if(destroyed||hidden||settings.muted)return Promise.resolve(false);
    if(resuming)return resuming;
    if(unlocked&&running())return Promise.resolve(true);
    try{
      if(!context){
        context=contextFactory();if(!context)return Promise.resolve(false);
        master=context.createGain();musicBus=context.createGain();effectsBus=context.createGain();
        master.gain.value=0;musicBus.gain.value=0;effectsBus.gain.value=0;
        compressor=context.createDynamicsCompressor();
        compressor.threshold.value=-16;compressor.knee.value=20;compressor.ratio.value=4;compressor.attack.value=.005;compressor.release.value=.2;
        musicBus.connect(master);effectsBus.connect(master);master.connect(compressor);compressor.connect(context.destination);
      }
      resuming=resume().finally(()=>{resuming=null;});return resuming;
    }catch{try{Promise.resolve(context?.close()).catch(()=>{});}catch{}context=null;return Promise.resolve(false);}
  }
  function play(name){
    if(destroyed||hidden||settings.muted)return false;
    if(name==='victory'){
      if(!running()||!settings.music||track?.name==='victory')return false;
      syncMusic('victory');return true;
    }
    if(!settings.effects)return false;
    if(!running()){if(context)pendingUi=name;return false;}
    const time=now(),interval=name==='click'?.055:name==='travel'?.35:.14;
    if(time-(lastUi.get(name)??-Infinity)<interval)return false;
    lastUi.set(name,time);return effect(name);
  }
  function combatEvent(event){
    if(!running()||paused||scene!=='battle'||!settings.effects)return false;
    if(!queue.push(event,now()))return false;
    // Collect the whole simulation frame before playing a contact. The timer
    // still handles volleys and cues waiting for a free real-time slot.
    if(!flushPending&&['hit','impact','recovery'].includes(event.type)){
      flushPending=true;
      queueMicrotask(()=>{flushPending=false;tick();});
    }
    return true;
  }
  function setScene(value){
    if(!Object.hasOwn(SCENE_TRACKS,value)||scene===value)return;
    scene=value;queue.clear();
    if(!running())stopMusic();else syncMusic();
  }
  function setPaused(value){
    const next=!!value;if(next===paused)return;paused=next;queue.clear();if(paused)stopVoices('effects');levels();
  }
  function setHidden(value){
    const next=!!value;if(next===hidden)return;hidden=next;pendingUi=null;levels();
    if(hidden){stop();stopVoices('effects');if(context)try{Promise.resolve(context.suspend()).catch(()=>{});}catch{}}
    else if(unlocked)void resume();
  }
  function setSettings(patch){
    const previous=settings;settings=normalizeSettings(patch,settings);save();levels();
    if(settings.muted){pendingUi=null;stop();stopMusic(.04);stopVoices('effects');}
    else{
      if(!settings.music)stopMusic(.04);
      else if(!previous.music||previous.muted)syncMusic();
      if(!settings.effects){pendingUi=null;queue.clear();stopVoices('effects');}
      if(unlocked)void resume();
    }
    return {...settings};
  }
  const onVisibility=()=>setHidden(!!page.hidden);
  page?.addEventListener?.('visibilitychange',onVisibility);
  function destroy(){
    if(destroyed)return;destroyed=true;pendingUi=null;stop();stopMusic();victoryBuffer=null;page?.removeEventListener?.('visibilitychange',onVisibility);
    for(const voice of [...voices]){try{voice.source.stop();}catch{}cleanup(voice);}
    for(const node of [master,musicBus,effectsBus,compressor])try{node?.disconnect();}catch{}
    if(context)try{Promise.resolve(context.close()).catch(()=>{});}catch{}
    context=null;
  }
  return {unlock,setScene,setPaused,setHidden,play,combatEvent,getSettings:()=>({...settings}),setSettings,destroy};
}
