// A repeatable firing range, independent of the campaign and its random stream.
// Both renderers consume the same frame. All positions are in combat world units.
import { COMBAT_WIDTH as W, COMBAT_HEIGHT as H, COMBAT_STEP as step } from '../src/combat-world.js';
import { createBattleEnvironment } from '../src/battle-environment-data.js';
import { bossLayout } from '../src/boss-parts.js';
import { createBattery } from './loadouts.js';

export const paint = { hullType:'spinal', color:'ivory', name:'游隼' };
const sides = [-1,1];
const mid = W / 2;
const orbit = createBattleEnvironment({seed:5,sceneContext:{stellarType:'pulsar'}});
const clamp = n => Math.max(0, Math.min(1, n));
const mix = (a,b,t) => a + (b-a)*t;
const wingTypes = ['gunship','skimmer','bomber','dart'];

export function createRange(preset='showcase') {
  const player = {x:mid, y:866, hull:1140, shield:570, energy:810};
  const frame = {
    alive:true, elapsed:0, simTick:0, environment:orbit, player, preset,
    maxEnergy:900, maxShield:640, maxHull:1200, enemies:[], bullets:[],
    pickups:[], hazards:[], weapons:[], impacts:[], kills:0, mode:'all', wave:0,
  };
  const beam = {behavior:'sustained', id:'hull-spinal', mode:'auto', width:34, activeUntil:0};
  frame.weapons.push(beam);
  const battery=preset==='showcase'?null:createBattery(frame,effect,damage);
  let nextId=0, boss, respawnAt=0, pending=[], triggerAt=0;

  function effect(kind,x,y,size,tint) {
    const fx = {kind,x,y,size,tint,tick:frame.simTick,seed:++nextId};
    frame.impacts.push(fx);
    if (kind==='blast') pending.push({type:'enemy-destroyed', x,y,boss:size>95,tick:fx.tick});
    if (kind==='shield') pending.push({type:'player-hit', x,y,shieldDamage:12,attackType:'beam',tick:fx.tick});
    if (kind==='hit') pending.push({type:'enemy-hit',x,y,hullDamage:1,attackType:tint==='gold'?'kinetic':'beam',tick:fx.tick});
  }

  function spawn(side,slot) {
    const major = !side;
    const e = {
      id:++nextId, side,slot, age:0, hitAt:-1, hp:major?260:9, rank:major?5:slot?4:5,
      modelId:major?'siege':wingTypes[(slot*2+(side===1?1:0)+frame.wave)%4],
      x:mid+side*(slot?330:200), y:-105, boss:major,major,r:major?80:33,
    };
    e.maxHp=e.hp;
    if (major) {
      frame.wave++;
      boss=e;
      e.parts=bossLayout(e.modelId);
      frame.boss=e;
      player.shield=Math.max(player.shield,560);
      player.energy=Math.max(player.energy,720);
    }
    frame.enemies.push(e);
    return e;
  }
  for(const side of sides) for(let i=0;i<2;i++) spawn(side,i).age=.4*i;

  function damage(e,n) {
    if (!e || e.dead) return;
    e.hp=Math.max(0,e.hp-n);
    e.hitAt=frame.elapsed;
    if (e.hp>0) return;
    e.dead=true;
    frame.kills++;
    effect('blast',e.x,e.y,e.boss?174:78);
    if(e.boss) respawnAt=frame.simTick+96;
  }

  function enemyRound(e,offset,angle,speed,type) {
    const x=e.x+offset,y=e.y+(e.boss?60:17);
    frame.bullets.push({friendly:false,type,x,y,vx:speed*Math.sin(angle),vy:speed*Math.cos(angle),r:5,life:0});
    effect('muzzle',x,y,e.boss?32:16,type==='beam'?'rose':'red');
  }

  function updateEnemies(tick,t) {
    if ((!boss || boss.dead) && tick>=respawnAt) spawn(0,0);
    for (const e of frame.enemies) {
      e.age+=step;
      const {side,slot,age}=e;
      const ease = 1-(1-clamp(age/(e.boss?1.18:1.75)))**3;
      if (e.boss) {
        e.x=mid+79*Math.sin(.96*t)+28*Math.sin(1.8*t);
        e.y=mix(-110,235+24*Math.cos(t*1.4),ease);
        if (e.y>125 && tick%68===8) {
          for(let i=-3;i<=3;i++) enemyRound(e,15*i,i*.19+.13*Math.sin(t*2),330,'kinetic');
        }
      } else {
        e.x=mid+side*((slot?314:197)+Math.sin(age*1.7+side*3+slot)*47);
        e.y=mix(-65,(slot?226:403)+Math.sin(age*1.87+side+slot)*55,ease);
        e.heading=.25*side+.15*Math.sin(t*2+slot);
        if(age>1 && (tick+slot*32+side*12)%90===0) {
          const aim = Math.atan2(player.x-e.x,player.y-e.y);
          for(const s of sides) enemyRound(e,s*8,aim+s*.1,355,slot?'beam':'kinetic');
        }
      }
    }
  }

  // Interpolating the target endpoint keeps range shots locked during a bank.
  // Only missiles arc away from the launch rail and record a curved flight trail.
  function launch(type,s,target,index=0) {
    const missile=type==='missile',laser=type==='beam',manual=type==='strike';
    const tint=missile?'blue':laser?'cyan':'gold';
    const x=player.x+s*(missile?41:laser?17:32),y=player.y-(missile?0:laser?38:12);
    const speed=missile?565:laser?1050:manual?1550:970;
    const duration=Math.max(.12,Math.hypot(target.x-x,target.y-y)/speed);
    const bend=missile?s*(110+index*47):0;
    frame.bullets.push({
      type:manual?'kinetic':type,friendly:true,r:laser?6:4, x,y,fromX:x,fromY:y,vx:0,vy:-speed,
      target,dx:s*(target.boss?laser?20:45:4),dy:target.boss?59:5,manual,
      bend,life:0,duration,tint,missileClass:'light',trail:[],
    });
    effect('muzzle',x,y,manual?83:missile?21:laser?37:26,tint);
  }

  function salvo(tick) {
    const {mode,enemies}=frame;
    const all=mode==='all';
    const live=enemies.filter(e=>!e.dead&&e.y>85);
    if(!live.length) return;
    const core=live.find(e=>e.boss);
    if(battery)return battery.fire(tick,live,core);
    const burst=tick%(all?38:24);
    for(const side of sides) {
      const wing=live.filter(e=>e.side===side).sort((a,b)=>b.y-a.y);
      const target=wing[0]||core||live[0];
      if((all||mode==='beam') && tick%(all?16:10)===0) launch('beam',side,core||target);
      // Solo demonstrations alternate between striking the flagship and the
      // wings. During a full salvo the lasers already cover the middle lane.
      if((all||mode==='kinetic') && burst<=12 && burst%6===0) {
        const focus=!all && core && Math.floor(tick/24)%2;
        launch('kinetic',side,focus?core:target);
      }
      const launchTick=tick+(side===1?14:0), slot=launchTick%(all?106:62);
      if((all||mode==='missile') && slot<=14 && slot%7===0) {
        const focus=!all && core && Math.floor(launchTick/62)%2;
        launch('missile',side,focus?core:wing[1]||target,slot/7);
      }
    }
    if ((all||mode==='axial') && tick>=triggerAt && core) {
      triggerAt=tick+(all?305:123);
      beam.activeUntil=tick+(all?65:79);
    }
    if(tick<=beam.activeUntil && core && tick%4===0) {
      damage(core,all?1.55:2.4);
      effect('hit',core.x+Math.cos(tick)*34,core.y+69,34,'violet');
    }
  }

  function updateRound(b) {
    if(battery&&b.friendly&&!b.manual)return battery.update(b);
    b.life+=step;
    if(!b.friendly) {
      b.x+=b.vx*step; b.y+=b.vy*step;
      if(Math.hypot(b.x-player.x,b.y-player.y)<56) {
        player.shield=Math.max(90,player.shield-37);
        effect('shield',b.x,b.y,58,'cyan');
        b.dead=true;
      }
      if(b.y>H+16 || b.x<0 || b.x>W) b.dead=true;
      return;
    }
    const f=clamp(b.life/b.duration);
    const x=mix(b.fromX,b.target.x+b.dx,f)+Math.sin(Math.PI*f)*b.bend;
    const y=mix(b.fromY,b.target.y+b.dy,f);
    if(b.bend){
      b.trail.push(b.x,b.y);
      if(b.trail.length>46) b.trail.splice(0,2);
    }
    b.vx=(x-b.x)/step; b.vy=(y-b.y)/step;
    b.x=x; b.y=y;
    if(f<1) return;
    b.dead=true;
    if(b.manual){
      effect('blast',x,y,125);
      for(const e of frame.enemies) if(Math.hypot(e.x-x,e.y-y)<148) damage(e,e.boss?95:20);
    }else if(!b.target.dead){
      damage(b.target,b.bend?3:b.type==='beam'?2.5:1.65);
      effect('hit',x,y,b.bend?48:25,b.tint);
    }
  }

  function advance() {
    const tick=++frame.simTick,t=frame.elapsed=tick*step;
    player.x=mid+99*Math.sin(t*1.16+.6)+24*Math.cos(t*2.12);
    player.y=851+27*Math.sin(t*1.54);
    player.shield=Math.min(frame.maxShield,player.shield+step*22);
    player.energy=Math.max(140,Math.min(frame.maxEnergy,player.energy+(beam.activeUntil>=tick?-5:1.65)));
    updateEnemies(tick,t);
    salvo(tick);
    for(const b of frame.bullets) updateRound(b);
    for(const e of frame.enemies.filter(e=>e.dead&&!e.boss)) spawn(e.side,e.slot);
    frame.enemies=frame.enemies.filter(e=>!e.dead);
    frame.bullets=frame.bullets.filter(b=>!b.dead);
    frame.impacts=frame.impacts.filter(fx=>tick-fx.tick<(fx.kind==='blast'?88:30));
  }

  return {
    frame, advance,
    drain(){const events=pending; pending=[]; return events;},
    select(mode){
      frame.mode=mode;
      beam.activeUntil=0;triggerAt=frame.simTick;
      battery?.reset();
      frame.bullets=frame.bullets.filter(b=>!b.friendly||b.manual);
    },
    strike(x,y){launch('strike',0,{x,y:y-5});},
  };
}
