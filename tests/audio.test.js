import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameAudio, createCombatSoundQueue, DEFAULT_AUDIO_SETTINGS, AUDIO_STORAGE_KEY } from '../src/audio.js';

test('special activations retain distinct cues and outrank their simultaneous clear-screen explosions',()=>{
  const queue=createCombatSoundQueue();
  for(let i=0;i<40;i++)queue.push({type:'explosion'},0);
  queue.push({type:'weapon',attackType:'beam',behavior:'emp'},0);
  const cue=queue.take(.05);assert.equal(cue.behavior,'emp');
  assert.equal(queue.take(.1),null,'special weapons still obey the global real-time rate limit');
  queue.clear();queue.push({type:'weapon',attackType:'beam',behavior:'sustained'},1);
  assert.equal(queue.take(1.05).behavior,'sustained');
});

const flushMusic=()=>new Promise(resolve=>setImmediate(resolve));
function environment(saved,loadTrack=async (_context,name)=>({name,duration:name==='victory'?8:96})){
  let factories=0,clock=0,nextTimer=1;
  const intervals=new Map(),listeners=new Map(),data=new Map(saved===undefined?[]:[[AUDIO_STORAGE_KEY,JSON.stringify(saved)]]);
  const storage={getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value)};
  const page={hidden:false,addEventListener:(key,fn)=>listeners.set(key,fn),removeEventListener:key=>listeners.delete(key)};
  class Param{
    value=0;events=[];
    setValueAtTime(value,time){this.value=value;this.events.push(['set',value,time]);}
    linearRampToValueAtTime(value,time){this.events.push(['linear',value,time]);}
    exponentialRampToValueAtTime(value,time){this.events.push(['exponential',value,time]);}
    setTargetAtTime(value,time,duration){this.value=value;this.events.push(['target',value,time,duration]);}
    cancelScheduledValues(time){this.events.push(['cancel',time]);}
  }
  class Node{
    target=null;disconnected=false;
    connect(target){this.target=target;return target;}
    disconnect(){this.disconnected=true;}
  }
  class Source extends Node{
    frequency=new Param();type='sine';
    start(at){this.started=at;context.starts.push(this);if(this.buffer?.duration&&!this.loop)this.stopsAt=at+this.buffer.duration;}
    stop(at=context.currentTime){this.stopsAt=at;}
  }
  const context={
    currentTime:0,sampleRate:8000,state:'suspended',destination:new Node(),starts:[],gains:[],nodes:[],resumeCalls:0,suspendCalls:0,closeCalls:0,
    createGain(){const gain=Object.assign(new Node(),{gain:new Param()});this.gains.push(gain);this.nodes.push(gain);return gain;},
    createOscillator(){const source=new Source();this.nodes.push(source);return source;},
    createBufferSource(){const source=new Source();source.noise=true;this.nodes.push(source);return source;},
    createBiquadFilter(){const node=Object.assign(new Node(),{frequency:new Param(),Q:new Param()});this.nodes.push(node);return node;},
    createDynamicsCompressor(){const node=new Node();for(const key of ['threshold','knee','ratio','attack','release'])node[key]=new Param();this.nodes.push(node);return node;},
    createBuffer:(_channels,length)=>({getChannelData:()=>new Float32Array(length)}),
    async resume(){this.resumeCalls++;this.state='running';},
    async suspend(){this.suspendCalls++;this.state='suspended';},
    async close(){this.closeCalls++;this.state='closed';},
  };
  const timers={setInterval:fn=>{const id=nextTimer++;intervals.set(id,fn);return id;},clearInterval:id=>intervals.delete(id)};
  const audio=createGameAudio({storage,loadTrack,contextFactory:()=>{factories++;return context;},timers,document:page});
  function advance(seconds){
    for(let i=0;i<Math.round(seconds/.01);i++){
      clock+=.01;if(context.state==='running')context.currentTime+=.01;
      for(const source of context.starts)if(!source.ended&&source.stopsAt<=context.currentTime){source.ended=true;source.onended?.();}
      if(Math.round(clock*100)%5===0)for(const fn of [...intervals.values()])fn();
    }
  }
  const effects=()=>context.starts.filter(source=>source.target?.target?.target===context.gains[2]);
  const music=()=>context.starts.filter(source=>source.target?.target===context.gains[1]);
  return {audio,context,advance,effects,music,intervals,listeners,page,data,factories:()=>factories};
}

test('construction never creates audio, first gesture resumes one context, and unsupported audio fails silently',async()=>{
  const e=environment();
  assert.equal(e.factories(),0);assert.equal(e.audio.play('click'),false);assert.equal(e.factories(),0);
  const first=e.audio.unlock(),second=e.audio.unlock();e.audio.play('click');
  await Promise.all([first,second]);assert.equal(e.factories(),1);assert.equal(e.context.resumeCalls,1);assert.equal(e.intervals.size,1);
  assert.equal(e.effects().length,1,'a click during the first resume is preserved once');
  e.audio.destroy();assert.equal(e.context.closeCalls,1);assert.equal(e.intervals.size,0);assert.equal(e.listeners.size,0);
  const unsupported=createGameAudio({storage:null,contextFactory:()=>null,document:null});
  assert.equal(await unsupported.unlock(),false);assert.equal(unsupported.play('click'),false);unsupported.destroy();
  const broken=createGameAudio({storage:{getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}},contextFactory:()=>{throw Error('unavailable');},document:null});
  assert.deepEqual(broken.getSettings(),DEFAULT_AUDIO_SETTINGS);broken.setSettings({music:0});assert.equal(await broken.unlock(),false);broken.destroy();
});

test('same-type volleys collapse to one cue without increasing gain, while each weapon family has its own timbre',async()=>{
  const once=environment({music:0}),many=environment({music:0});
  await once.audio.unlock();await many.audio.unlock();once.audio.setScene('battle');many.audio.setScene('battle');
  once.audio.combatEvent({type:'weapon',attackType:'beam'});
  for(let i=0;i<100;i++)many.audio.combatEvent({type:'weapon',attackType:'beam'});
  once.advance(.1);many.advance(.1);
  assert.equal(once.effects().length,1);assert.equal(many.effects().length,1);
  assert.deepEqual(many.effects()[0].target.target.gain.events,once.effects()[0].target.target.gain.events,'100 guns have exactly the single-gun envelope');
  many.advance(.4);many.audio.combatEvent({type:'weapon',attackType:'kinetic'});many.advance(.1);
  many.advance(.4);many.audio.combatEvent({type:'weapon',attackType:'missile'});many.advance(.1);
  const cues=many.effects();assert.equal(cues.length,3);
  assert.equal(cues[0].type,'sine');assert.equal(cues[1].type,'triangle');assert.equal(cues[2].noise,true);
  once.audio.destroy();many.audio.destroy();
});

test('a volley produces a single contact on the same frame, with different shield, hull and incoming cues',async()=>{
  const e=environment({music:0});
  await e.audio.unlock();e.audio.setScene('battle');
  const sound=e.audio.combatEvent;
  const shield={type:'hit',attackType:'beam',damage:4,shieldDamage:4,hullDamage:0};
  const hull={...shield,hullDamage:3,shieldDamage:1};
  assert.equal(sound({type:'weapon',attackType:'beam',hostile:true}),false);
  assert.equal(sound({...hull,damage:0,hullDamage:0,shieldDamage:0}),false);
  for(let i=0;i<100;i++)sound(shield);
  await Promise.resolve();
  const tones=()=>e.effects().filter(node=>!node.noise);
  assert.equal(tones().length,1);
  assert.equal(tones()[0].started,0);
  assert.equal(tones()[0].type,'sine');
  e.advance(.02);sound(shield);e.advance(.32);
  assert.equal(tones().length,1,'no delayed echo for the final pellet');
  sound(shield);sound(hull);sound(shield);
  await Promise.resolve();
  assert.equal(tones().length,2);
  assert.equal(tones()[1].type,'triangle','hull contact survives a mixed volley');
  e.advance(.35);sound({type:'impact',damage:5});await Promise.resolve();
  const pitch=node=>node.frequency.events[0][1];
  assert.ok(pitch(tones()[0])>pitch(tones()[1])&&pitch(tones()[1])>pitch(tones()[2]));
  e.advance(.35);sound(hull);await Promise.resolve();
  assert.notEqual(pitch(tones()[1]),pitch(tones()[3]),'repeated hits vary slightly');
  e.audio.destroy();
});

test('real pickups rise in pitch, bundled supplies keep one cargo chime, and a pending cue cannot escape pause',async()=>{
  const e=environment({music:0});
  await e.audio.unlock();e.audio.setScene('battle');
  const collect=pickupType=>e.audio.combatEvent({type:'recovery',pickupType});
  for(const kind of ['energy','hull']){
    collect(kind);await Promise.resolve();e.advance(.4);
  }
  for(const kind of ['energy','equipment','hull','energy'])collect(kind);
  await Promise.resolve();
  const cues=e.effects();
  assert.equal(cues.length,4,'two single supplies plus a single two-layer cargo cue');
  assert.equal(new Set(cues.slice(0,3).map(node=>node.frequency.events[0][1])).size,3);
  assert.ok(cues.every(node=>node.frequency.events[1][1]>node.frequency.events[0][1]));
  e.advance(.4);collect('energy');e.audio.setPaused(true);await Promise.resolve();
  e.audio.setPaused(false);e.advance(.35);assert.equal(e.effects().length,4);
  e.audio.setScene('port');assert.equal(collect('hull'),false);
  assert.equal(e.audio.play('recovery'),true);
  assert.equal(e.audio.play('recovery'),false);
  assert.equal(e.effects().length,6);
  e.audio.destroy();
});

test('the mixer keeps room for pickups under sustained fire and drops stale contacts',()=>{
  const queue=createCombatSoundQueue(),cues=[];
  for(let frame=0;frame<100;frame++){
    const now=frame/100;
    for(const attackType of ['beam','kinetic','missile'])queue.push({type:'weapon',attackType},now);
    queue.push({type:'hit',damage:1},now);
    if(frame===90)queue.push({type:'recovery',itemType:'reactor_cell'},now);
    const cue=queue.take(now);if(cue)cues.push(cue);
  }
  assert.equal(cues.length,8);
  assert.ok(cues.some(cue=>cue.type==='hit')&&cues.some(cue=>cue.type==='weapon'));
  assert.equal(cues.at(-1).pickupType,'equipment');
  assert.equal(queue.take(2),null);
});

test('a sustained accelerated event storm respects both the real-second global cap and family cooldowns',()=>{
  function storm(multiplier){
    const q=createCombatSoundQueue(),accepted=[];
    for(let i=0;i<500;i++){
      const time=i/100;
      for(let j=0;j<10*multiplier;j++)for(const attackType of ['beam','kinetic','missile'])q.push({type:'weapon',attackType},time);
      q.push({type:'impact'},time);q.push({type:'explosion'},time);
      for(let j=0;j<multiplier;j++)q.push({type:'hit',damage:2},time);
      if(i%135===60)q.push({type:'recovery',pickupType:'energy'},time);
      const cue=q.take(time);if(cue)accepted.push({...cue,time});
    }
    return accepted;
  }
  const normal=storm(1),fast=storm(4);assert.deepEqual(fast,normal,'four times as many events do not accelerate the soundscape');
  assert.ok(normal.length>15);assert.ok(normal.length<=40);
  for(const cue of normal)assert.ok(normal.filter(other=>other.time<=cue.time&&other.time>cue.time-1).length<=8);
  for(const [type,cooldown]of [['beam',.24],['kinetic',.2],['missile',.42]]){
    const cues=normal.filter(cue=>cue.attackType===type);assert.ok(cues.length>0,`${type} is not starved`);
    for(let i=1;i<cues.length;i++)assert.ok(cues[i].time-cues[i-1].time>=cooldown-1e-9);
  }
});

test('queue drops stale effects, prioritizes hull impacts and boss death, and never replays after clearing',()=>{
  const q=createCombatSoundQueue();
  q.push({type:'weapon',attackType:'beam'},0);assert.equal(q.take(.04),null);
  q.push({type:'explosion',boss:false},.02);q.push({type:'explosion',boss:true},.03);
  assert.deepEqual(q.take(.08),{type:'explosion',attackType:undefined,boss:true});
  q.clear();assert.equal(q.take(1),null);
  q.push({type:'impact'},2);assert.equal(q.take(3),null,'past impacts do not form a playback backlog');
  assert.equal(q.push({type:'weapon',attackType:'unknown'},3),false);assert.equal(q.push(null,3),false);
});

test('one battle loop stays on the audio clock across volleys and long frames, with bounded effects',async()=>{
  const e=environment();e.audio.setScene('battle');await e.audio.unlock();await flushMusic();
  let peakMusic=0,peakEffects=0;
  for(let i=0;i<400;i++){
    for(let shot=0;shot<40;shot++)e.audio.combatEvent({type:'weapon',attackType:['beam','kinetic','missile'][shot%3]});
    e.audio.play('click');e.advance(.05);
    peakMusic=Math.max(peakMusic,e.music().filter(source=>!source.ended).length);
    peakEffects=Math.max(peakEffects,e.effects().filter(source=>!source.ended).length);
  }
  assert.equal(e.music().length,1);assert.equal(peakMusic,1);assert.ok(peakEffects<=5);
  assert.equal(e.music()[0].buffer.name,'battle');assert.equal(e.music()[0].loop,true);
  const before=e.music().length;e.context.currentTime+=60;e.advance(.05);
  assert.equal(e.music().length,before,'a stalled frame never restarts a loop');
  e.audio.destroy();assert.equal(e.context.nodes.filter(node=>!node.disconnected).length,0);
});

test('visibility, pause, music and effects settings clear pending combat sound and restore only after unlocking',async()=>{
  const e=environment();e.page.hidden=true;e.listeners.get('visibilitychange')();assert.equal(await e.audio.unlock(),false);assert.equal(e.factories(),0);
  e.page.hidden=false;e.listeners.get('visibilitychange')();assert.equal(e.factories(),0);
  await e.audio.unlock();e.audio.setScene('battle');e.audio.combatEvent({type:'weapon',attackType:'beam'});e.audio.setPaused(true);e.advance(.2);
  assert.equal(e.effects().length,0);assert.equal(e.audio.combatEvent({type:'impact'}),false);
  e.audio.setPaused(false);e.advance(.2);assert.equal(e.effects().length,0,'pause clears pending volley');
  e.audio.combatEvent({type:'weapon',attackType:'beam'});e.page.hidden=true;e.listeners.get('visibilitychange')();
  assert.equal(e.context.suspendCalls,1);assert.equal(e.intervals.size,0);const sources=e.context.starts.length;e.advance(10);assert.equal(e.context.starts.length,sources);
  e.page.hidden=false;e.listeners.get('visibilitychange')();await Promise.resolve();e.advance(.2);assert.equal(e.effects().length,0,'hidden-page effects never replay');
  e.audio.setSettings({effects:0,music:.2});e.audio.combatEvent({type:'impact'});assert.equal(e.audio.play('click'),false);e.advance(.2);assert.equal(e.effects().length,0);
  e.audio.setSettings({muted:true});assert.equal(e.intervals.size,0);assert.equal(e.audio.play('click'),false);assert.equal(e.audio.combatEvent({type:'impact'}),false);
  e.audio.destroy();await e.audio.unlock();e.audio.setHidden(false);e.advance(1);assert.equal(e.factories(),1);assert.equal(e.intervals.size,0);
});

test('volume settings are clamped, copied and persisted independently of the game save',async()=>{
  const e=environment({music:4,effects:-2,muted:'bad'});
  assert.deepEqual(e.audio.getSettings(),{music:1,effects:0,muted:false});
  const settings=e.audio.setSettings({music:.22,effects:.73,muted:true});settings.music=0;
  assert.equal(e.audio.getSettings().music,.22);assert.equal(await e.audio.unlock(),false);assert.equal(e.factories(),0);
  assert.deepEqual(JSON.parse(e.data.get(AUDIO_STORAGE_KEY)),{music:.22,effects:.73,muted:true});
  e.audio.setSettings({music:NaN,effects:Infinity,unknown:99});assert.equal(e.audio.getSettings().music,.22);assert.equal(e.audio.getSettings().effects,.73);
  e.audio.setSettings({muted:false});await e.audio.unlock();assert.equal(e.factories(),1);e.audio.destroy();
});

test('title and flight share one theme, with an independent quiet default and a single victory cue',async()=>{
  const loaded=[];
  const e=environment({effects:0},async (_context,name)=>{
    loaded.push(name);return {name,duration:name==='victory'?8:96};
  });
  assert.equal(e.audio.getSettings().music,.18);
  assert.deepEqual(loaded,[]);
  await e.audio.unlock();await flushMusic();
  const names=()=>e.music().map(source=>source.buffer.name);
  assert.deepEqual(names(),['departure']);
  e.audio.setScene('port');await flushMusic();
  e.audio.setScene('port');await e.audio.unlock();await flushMusic();
  assert.deepEqual(names(),['departure','port']);
  assert.ok(e.music()[0].stopsAt>e.context.currentTime);
  e.advance(.6);assert.ok(e.music()[0].disconnected);
  e.audio.setScene('battle');await flushMusic();
  assert.deepEqual(loaded,['departure','port','battle','victory']);
  e.audio.setPaused(true);assert.ok(e.context.gains[1].gain.value<.18);
  e.audio.setPaused(false);
  e.audio.setScene('ambient');
  assert.equal(e.audio.play('victory'),true);
  assert.equal(e.audio.play('victory'),false);
  await flushMusic();
  assert.deepEqual(names(),['departure','port','battle','victory']);
  assert.equal(e.music().at(-1).loop,false);
  e.advance(7);assert.equal(e.music().length,4);
  e.advance(1.1);await flushMusic();
  assert.deepEqual(names(),['departure','port','battle','victory','departure']);
  assert.deepEqual(loaded,names(),'no extra load between battle and victory');
  assert.equal(e.effects().length,0);
  e.audio.destroy();
});

test('late track decodes cannot replace newer scenes or restart music after mute or destruction',async()=>{
  const requests=[];
  const e=environment({},(_context,name,signal)=>new Promise(resolve=>requests.push({name,signal,finish:()=>resolve({name})})));
  await e.audio.unlock();await flushMusic();
  e.audio.setScene('port');await flushMusic();
  assert.ok(requests[0].signal.aborted);
  requests[1].finish();requests[0].finish();await flushMusic();
  assert.deepEqual(e.music().map(s=>s.buffer.name),['port']);
  e.audio.setScene('ambient');await flushMusic();
  e.audio.setSettings({music:0});
  requests[2].finish();await flushMusic();e.advance(.6);
  assert.equal(e.audio.play('victory'),false);
  assert.equal(e.music().length,1);
  assert.ok(e.audio.play('click'),'zero music does not silence effects');
  e.audio.setSettings({music:.25});await flushMusic();
  e.audio.destroy();requests[3].finish();await flushMusic();
  assert.equal(e.music().length,1);
});

test('a hidden page suspends a loop in place, and changing scenes cancels the fanfare',async()=>{
  const e=environment({music:.35});
  await e.audio.unlock();await flushMusic();e.advance(.8);
  e.audio.setHidden(true);e.advance(10);e.audio.setHidden(false);await flushMusic();
  assert.equal(e.music().length,1);assert.equal(e.context.gains[1].gain.value,.35);
  assert.ok(e.audio.play('victory'));await flushMusic();
  e.audio.setScene('port');await flushMusic();e.advance(10);await flushMusic();
  assert.deepEqual(e.music().map(s=>s.buffer.name),['departure','victory','port']);
  e.audio.setSettings({muted:true});e.advance(1);
  assert.ok(e.music().every(s=>s.disconnected));
  e.audio.setSettings({muted:false});await flushMusic();
  assert.equal(e.music().at(-1).buffer.name,'port');assert.equal(e.music().length,4);
  e.audio.destroy();
});

test('missing victory audio returns to the scene without blocking normal effects',async()=>{
  const e=environment({},async (_context,name)=>{
    if(name==='victory')throw Error('missing');
    return {name};
  });
  e.audio.setScene('battle');await e.audio.unlock();await flushMusic();
  e.audio.setScene('port');e.audio.play('victory');await flushMusic();
  assert.deepEqual(e.music().map(s=>s.buffer.name),['battle','port']);
  assert.equal(e.audio.play('click'),true);
  e.audio.destroy();
});
