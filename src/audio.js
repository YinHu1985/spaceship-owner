/** Local soundtrack and synthesized effects. Audio never reads or advances game RNG. */
export const AUDIO_STORAGE_KEY='frontier-audio-v1';
export const DEFAULT_AUDIO_SETTINGS=Object.freeze({muted:false,music:.18,effects:.55});
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const midi=note=>440*2**((note-69)/12);
const COOLDOWNS=Object.freeze({'weapon:beam':.24,'weapon:kinetic':.2,'weapon:missile':.42,'weapon:emp':.8,'weapon:sustained':.8,impact:.32,explosion:.46});

/** A bounded wall-clock queue: a volley is one cue, regardless of gun count. */
export function createCombatSoundQueue(){
  const pending=new Map(),last=new Map();
  let recent=[],lastAny=-Infinity;
  function clear(){pending.clear();last.clear();recent=[];lastAny=-Infinity;}
  function push(event,now){
    if(!event||!Number.isFinite(now))return false;
    const behavior=['emp','sustained'].includes(event.behavior)?event.behavior:null;
    const key=event.type==='weapon'&&['beam','kinetic','missile'].includes(event.attackType)?`weapon:${behavior||event.attackType}`:['impact','explosion'].includes(event.type)?event.type:null;
    if(!key)return false;
    const previous=pending.get(key);
    if(previous){previous.lastAt=now;previous.boss ||= !!event.boss;return true;}
    pending.set(key,{key,type:event.type,attackType:event.attackType,...(behavior?{behavior}:{}),boss:!!event.boss,firstAt:now,lastAt:now});
    return true;
  }
  function take(now){
    if(!Number.isFinite(now))return null;
    for(const [key,event]of pending)if(now-event.lastAt>.2)pending.delete(key);
    recent=recent.filter(time=>now-time<1);
    // At most eight short cues per real second, including impacts/explosions.
    if(now-lastAny<.11||recent.length>=8)return null;
    const eligible=[...pending.values()].filter(event=>now-event.firstAt>=.045&&now-(last.get(event.key)??-Infinity)>=COOLDOWNS[event.key]);
    eligible.sort((a,b)=>((b.behavior?3:0)+(b.boss?2:0)+(b.type==='impact'?1:0))-((a.behavior?3:0)+(a.boss?2:0)+(a.type==='impact'?1:0))||a.firstAt-b.firstAt||a.key.localeCompare(b.key));
    const selected=eligible[0];if(!selected)return null;
    pending.delete(selected.key);last.set(selected.key,now);lastAny=now;recent.push(now);
    return {type:selected.type,attackType:selected.attackType,boss:selected.boss,...(selected.behavior?{behavior:selected.behavior}:{})};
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
  let pendingUi=null;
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
  function tone({frequency=440,to=frequency,wave='sine',duration=.12,attack=.006,volume=.05,at=now(),noise=false,cutoff=1800,highpass=false}){
    if(!running()||!settings.effects)return false;
    sweep();
    if([...voices].filter(voice=>voice.bus==='effects').length>=5)return false;
    let source,gain,filter;
    try{
      source=noise?context.createBufferSource():context.createOscillator();
      gain=context.createGain();filter=context.createBiquadFilter();
      if(noise)source.buffer=getNoise();
      else{source.type=wave;source.frequency.setValueAtTime(frequency,at);source.frequency.exponentialRampToValueAtTime(Math.max(20,to),at+duration);}
      filter.type=highpass?'highpass':'lowpass';filter.frequency.setValueAtTime(cutoff,at);filter.Q.setValueAtTime(.55,at);
      gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(volume,at+Math.min(attack,duration*.4));
      gain.gain.setValueAtTime(volume,at+Math.max(attack,duration*.24));
      gain.gain.exponentialRampToValueAtTime(.0001,at+duration);
      source.connect(filter);filter.connect(gain);gain.connect(effectsBus);
      const voice={source,gain,nodes:[source,gain,filter],end:at+duration+.02,bus:'effects'};voices.add(voice);
      source.onended=()=>cleanup(voice);source.start(at);source.stop(at+duration+.01);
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
  function combatCue(event){
    if(event.type==='weapon'){
      if(event.behavior==='emp')return tone({frequency:90,to:520,wave:'sine',duration:.55,attack:.02,volume:.075,cutoff:1400});
      if(event.behavior==='sustained')return tone({frequency:150,to:390,wave:'triangle',duration:.65,attack:.14,volume:.065,cutoff:1100});
      if(event.attackType==='beam')return tone({frequency:1140,to:360,wave:'sine',duration:.115,volume:.045,cutoff:1900});
      if(event.attackType==='kinetic')return tone({frequency:165,to:65,wave:'triangle',duration:.075,volume:.065,cutoff:1000});
      return tone({noise:true,duration:.21,attack:.025,volume:.055,cutoff:750});
    }
    if(event.type==='impact')return tone({frequency:230,to:90,wave:'triangle',duration:.12,volume:.048,cutoff:550});
    return tone({noise:true,duration:event.boss?.42:.25,attack:.018,volume:event.boss?.075:.05,cutoff:event.boss?330:450});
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
    return queue.push(event,now());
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
