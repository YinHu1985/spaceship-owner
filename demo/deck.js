import { icon } from '../src/art.js';
import { createCombatRenderer } from '../src/combat-renderer.js';
import { COMBAT_WIDTH as W, COMBAT_HEIGHT as H, COMBAT_STEP } from '../src/combat-world.js';
import { createRange,paint } from './range.js';
import { createFlight } from './flight.js';
import { loadouts, rateOfFire } from './loadouts.js';

const $=selector=>document.querySelector(selector);
const root=document.documentElement, bay=$('#panels'), field=$('#field'), pause=$('#pause');
const flight=createFlight($('#enhanced'));
const classicOptions={shipAppearance:paint,seed:5,lighting:false};
let classic=createCombatRenderer($('#classic'),classicOptions);
const motion=window.matchMedia('(prefers-reduced-motion:reduce)');
const radar=$('#radar').getContext('2d');
const currentPreset=()=>location.hash==='#rapid'?'rapid':location.hash==='#starter'?'starter':'showcase';
const route=preset=>preset==='showcase'?'battle':preset;
let range=createRange(currentPreset());
let playing=!motion.matches,speed=1,prev=0,partial=0,frameId;
const meters=[
  ['hull','船体','maxHull','armor','#7bf2c4'],
  ['shield','护盾','maxShield','shield','#6ccfff'],
  ['energy','能量','maxEnergy','bolt','#ffd17e'],
];
const weapons=[
  ['beam','双联激光','TWIN LASER','#69efff','Q','双联激光上线。两束蓝光会同时命中目标。'],
  ['kinetic','线圈炮','COILGUN','#ffbc61','E','切换到线圈炮。注意三发点射时的炮口焰。'],
  ['missile','蜂群导弹','SWARM','#90baff','R','导弹已出舱，正在分头追踪两翼敌机。'],
  ['axial','轴向粒子炮','PARTICLE','#c6a0ff','T','主炮已充能。持续照射敌舰核心。'],
  ['all','全武器齐射','','#fbd487','A',$('#message').textContent],
];
for(const el of document.querySelectorAll('[data-icon]'))el.innerHTML=icon(el.dataset.icon);
$('.meters').innerHTML=meters.map(([key,name,max,glyph,color])=>
  `<div class="meter" style="--tint:${color}">${icon(glyph,17)}${name}<span><b id="${key}"></b> / ${range.frame[max]}</span><div class="track"><i id="bar-${key}"></i></div></div>`).join('');

function glyph(type) {
  const rays={
    beam:'<path d="M8 46L48 6M21 49L61 9" stroke-width="5"/><path d="M25 29L48 6M38 32L61 9" stroke="white" stroke-width="2.5"/>',
    kinetic:'<path d="M5 46L30 21M19 49L47 21M6 31L23 14" stroke-width="2"/><path d="M26 25l14-14M41 27l16-16M16 21l12-12" stroke-width="6"/><path d="M26 25l14-14M41 27l16-16M16 21l12-12" stroke="white" stroke-width="2"/>',
    missile:[[-9,7],[8,8],[19,20]].map(([x,y])=>`<g transform="translate(${x} ${y})"><path d="M16 32Q18 20 24 16"/><path d="M19 16l5-1L34 5l7-2-2 7-10 10-1 5-8-8Z" fill="currentColor"/><path stroke="#eefaff" d="M25 16L37 5"/></g>`).join(''),
    axial:'<path d="M7 51L54 4" stroke-width="10" opacity=".4"/><path d="M8 50L52 6" stroke-width="4" stroke="white"/><path d="M5 36l19-9-3-8 17 1 5-16m-27 46 8-11 14-9-2-9 22-6"/><ellipse cx="32" cy="26" rx="18" ry="7" transform="rotate(45 32 26)"/>',
  };
  return `<svg viewBox="0 0 68 56" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2">${rays[type]}</svg>`;
}
function loadWeapons() {
  const {mode,preset}=range.frame,racks=loadouts[preset];
  buttons('preset',preset);
  $('.loadout').innerHTML=weapons.map(([key,label,en,tone,hotkey])=>{
    const w=racks?.find(gun=>gun.attackType===key);
    if(w) {
      label=w.name.replace('发射器','');
      en=(w.spare?'备用':w.offsets.length+' 门')+' · 弹速 '+w.projectileSpeed;
    }
    const detail=racks&&key==='all'?' · '+rateOfFire(racks).toFixed(1)+' 发/秒':'';
    const content=key==='all'?icon('fleet')+'<div><span class="prefix">全武器</span>齐射<span class="prefix">'+detail+'</span></div>':
      glyph(key)+'<span>'+label+'<small>'+en+'</small></span><kbd>'+hotkey+'</kbd>';
    return `<button class="${key}" data-mode="${key}" style="--tone:${tone}" aria-pressed="${key===mode}" aria-keyshortcuts="${hotkey}" title="${label} (${hotkey})">${content}</button>`;
  }).join('');
  describe();
}
function describe() {
  const {mode,preset}=range.frame,racks=loadouts[preset];
  const w=racks?.find(gun=>gun.attackType===mode);
  let message=weapons.find(option=>option[0]===mode)[5];
  if(w)message=(w.spare?'备用导弹单独试射。':'')+'每门每 '+w.interval+' 秒发射 '+(w.projectileCount||1)+' 发，弹速 '+w.projectileSpeed+'。';
  if(racks&&mode==='all')message=preset==='starter'?'主炮舰出厂装配。红激光炮和物质炮齐射，导弹在货舱备用。':'八门武器持续供电，射速 +25%，弹速 +30%。可用慢放观察弹道。';
  if(racks&&mode==='axial')message='蓄力 0.45 秒，持续照射 3 秒。单独试射时跳过冷却。';
  $('#message').textContent=message;
}
const buttons=(attr,active)=>document.querySelectorAll('[data-'+attr+']').forEach(b=>b.setAttribute('aria-pressed',b.dataset[attr]===active));
const pad=n=>String(n).padStart(2,'0');
function updateLabel(id,value) {
  const node=document.getElementById(id);
  if(node.textContent!==String(value))node.textContent=value;
}

function drawScope({enemies,elapsed,player}) {
  const c=radar;
  c.clearRect(0,0,480,480);
  c.save();c.translate(240,240);
  const turn=Math.PI*2,a=elapsed*1.62;
  const arc=(r,color,w,from=0,to=turn)=>{
    c.beginPath();c.arc(0,0,r,from,to);c.strokeStyle=color;c.lineWidth=w;c.stroke();
  };
  arc(196,'#66d7dd88',2);
  if(c.createConicGradient) {
    const sweep=c.createConicGradient(a,0,0);
    sweep.addColorStop(.72,'#45fbea00');sweep.addColorStop(1,'#45fbea58');
    c.fillStyle=sweep;c.fill();
  }
  for(const r of [61,126,184])arc(r,'#4caeba9e',1.5);
  for(let i=0;i<4;i++)arc(217,'#58a1a9',4,i*turn/4+.13,(i+1)*turn/4-.13);
  for(let i=0;i<120;i++) {
    c.save(); c.rotate(i*turn/120); c.fillStyle=i%5?'#40757e':'#9bdcda';
    c.fillRect(-1,-205,2,i%5?5:10);
    if(i%15===0)c.fillRect(0,-194,1,194);
    c.restore();
  }
  c.save();c.rotate(a);c.fillStyle='#7ffff8';c.fillRect(0,0,194,2);c.restore();
  const mark=(x,y,color,r)=>{
    c.save();c.translate((x-W*.5)*.31,(y-H*.5)*.30);
    c.fillStyle=color;c.shadowColor=color;c.shadowBlur=13;
    c.beginPath();c.moveTo(0,-r);c.lineTo(r*.84,r*.65);c.lineTo(0,r*.34);c.lineTo(-r*.84,r*.65);c.fill();c.restore();
  };
  for(const e of enemies)if(e.y>0)mark(e.x,e.y,'#ff7356',e.boss?-21:-12);
  mark(player.x,player.y,'#acffff',19);
  c.restore();
}
function draw() {
  const f=range.frame;
  if(root.dataset.skin==='enhanced')flight.draw(f);else classic.draw(f);
  drawScope(f);
  for(const [key,,max] of meters) {
    const n=Math.round(f.player[key]);
    updateLabel(key,n);
    $('#bar-'+key).style.setProperty('--lost',100*(1-n/f[max])+'%');
  }
  updateLabel('count',pad(f.enemies.filter(e=>e.y>0).length));
  updateLabel('kills',pad(f.kills));
  updateLabel('time',pad(Math.floor(f.elapsed/60))+':'+pad(Math.floor(f.elapsed%60)));
  const health=Math.ceil(100*f.boss.hp/f.boss.maxHp);
  updateLabel('enemy-name',f.boss.dead?'目标已击毁':'攻城主炮舰');
  updateLabel('percent',health+'%');
  $('#enemy-hull').style.setProperty('--lost',100-health+'%');
}
function advance(ticks) {
  while(ticks-->0)range.advance();
  for(const event of range.drain())classic.acceptEvent(event);
}
function tick(now) {
  frameId=0;
  if(!playing||document.hidden||!bay.hidden)return;
  if(prev)partial+=Math.min(100,now-prev)*speed;
  prev=now;
  const dt=1000*COMBAT_STEP,n=Math.floor(partial/dt);
  if(n){advance(n);partial-=dt*n;draw();}
  frameId=requestAnimationFrame(tick);
}
function sync() {
  if(frameId)cancelAnimationFrame(frameId);
  prev=0;frameId=0;
  pause.innerHTML=icon(playing?'pause':'play',18);
  pause.title=(playing?'暂停':'继续')+' (空格)';
  pause.setAttribute('aria-label',playing?'暂停':'继续');
  $('#resume').hidden=playing;
  $('.signal').style.animationPlayState=playing?'running':'paused';
  if(playing&&bay.hidden&&!document.hidden)frameId=requestAnimationFrame(tick);
}
function resize() {
  if(!bay.hidden)return;
  const {width,height}=field.getBoundingClientRect();
  if(!width||!height)return;
  const ratio=Math.min(window.devicePixelRatio||1,2);
  flight.resize(width,height,ratio);classic.resize(width,height,ratio);
  draw();
}
function sendSkin(){
  if(bay.hasAttribute('src')&&location.origin!=='null')bay.contentWindow?.postMessage({skin:root.dataset.skin},location.origin);
}
function view(name) {
  const show=name==='panels';
  $('.brand small').textContent=show?'临时航程 · 刷新重置':'FRONTIER DRIFTER';
  $('#battle').hidden=show;
  bay.hidden=!show;
  if(show&&!bay.hasAttribute('src'))bay.src='./demo/panels.html';
  buttons('view',name);resize();sync();
}
function select(mode) {
  range.select(mode);buttons('mode',mode);
  describe();
  playing=true;sync();
}
bay.addEventListener('load',sendSkin);
document.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b)return;
  const {theme,view:scene,speed:rate,mode,preset}=b.dataset;
  if(theme){
    root.dataset.skin=theme;buttons('theme',theme);
    $('#classic').hidden=theme!=='classic';
    $('#enhanced').hidden=theme!=='enhanced';
    sendSkin();draw();
  }
  if(scene==='panels')location.hash=scene;
  if(scene==='battle'||preset) {
    location.hash=route(preset||range.frame.preset);
    playing=true;sync();
  }
  if(rate){speed=Number(rate);buttons('speed',rate)}
  if(mode)select(mode);
});
field.addEventListener('click',e=>{
  if(e.target.closest('button,.transport'))return;
  const rect=field.getBoundingClientRect(),scale=Math.min(rect.width/W,rect.height/H);
  const x=W/2+(e.clientX-rect.left-rect.width/2)/scale,y=H/2+(e.clientY-rect.top-rect.height/2)/scale;
  range.strike(root.dataset.skin==='classic'?Math.max(0,Math.min(W,x)):x,Math.max(0,Math.min(H,y)));
  playing=true;sync();
});
pause.onclick=()=>{playing=!playing;sync()};
$('#resume').onclick=()=>{playing=true;sync()};
function reset(preset,ticks) {
  const mode=range.frame.mode;
  range=createRange(preset);range.select(mode);
  classic.destroy();
  flight.reset();
  classic=createCombatRenderer($('#classic'),classicOptions);
  partial=0;advance(ticks);loadWeapons();
}
$('#restart').onclick=()=>{reset(range.frame.preset,1);resize();playing=true;sync()};
$('#full').hidden=!document.fullscreenEnabled;
$('#full').onclick=()=>document.fullscreenElement?document.exitFullscreen():root.requestFullscreen();
document.addEventListener('keydown',ev=>{
  if(ev.metaKey||ev.ctrlKey||ev.altKey||ev.repeat||!bay.hidden)return;
  if(ev.code==='Space'){ev.preventDefault();pause.click();return}
  const key=weapons.find(w=>ev.code==='Key'+w[4]);
  if(key)select(key[0]);
});
document.addEventListener('visibilitychange',sync);
advance(248);
loadWeapons();
if(window.ResizeObserver)new ResizeObserver(resize).observe(field);
else window.addEventListener('resize',resize);
function navigate() {
  const showPanels=location.hash==='#panels'&&!root.hasAttribute('data-standalone');
  if(!showPanels&&currentPreset()!==range.frame.preset)reset(currentPreset(),248);
  view(showPanels?'panels':'battle');
}
window.addEventListener('hashchange',navigate);
navigate();
$('#boot').hidden=true;
