import { drawFlightSignals, drawWarningArrows, drawBarrage, drawHitPoint } from './ui/views/combat-signals.js';
import { drawArenaCourt, drawArenaRival, drawArenaHitArea } from './ui/views/arena-field.js';
import { drawEscortMark, drawFlagshipMark } from './ui/views/formation-field.js';
import { PART_NAMES } from './boss-parts.js';
import { drawWildBurst, drawWildHazard } from './wildlife-art.js';
import { getEnemyModel, ENEMY_RANKS } from './enemy-types.js';
import { drawEnemyHull } from './enemy-art.js';
import {
  drawPilot, drawPilotDrone, drawCommanderWake, drawCommanderReactor,
  drawAxialBeam, drawChargedGuns, drawWarheadPods,
} from './ui/views/hull-effects.js';
import { normalizeShipIdentity } from './ship-identity.js';
import { CATALOG } from './catalog.js';
import { getSurfacePatch, drawBattleEnvironment } from './battle-environment.js';
import { COMBAT_WIDTH as W, COMBAT_HEIGHT as H, COMBAT_STEP as STEP, PICKUP_EFFECT_SECONDS } from './combat-world.js';
import { getRippleShape } from './combat-ripple.js';
import { drawDefensePulse, drawExplosion, drawHostileProjectile, drawCrystalSpike, drawMissile, drawMissileHealth, drawMissileTrails } from './combat-effects.js';
import { enemyHeading } from './ui/views/flight-attitude.js';
import { createFlightStage } from './ui/views/flight-stage.js';
import { createWeaponLight } from './ui/views/weapon-light.js';
import { drawEnemyBeam, drawEnemyRipple } from './ui/views/hostile-effects.js';
import { createDetonation } from './ui/views/detonation.js';

// Canvas text uses world units. Keep small fields readable in CSS pixels,
// accounting for the extra scale on the banner and the numbered escort tags.
function combatFonts(cssScale=1, ink=1, markSize=1) {
  const compact=W*cssScale<400;
  const size=(base,minPx,limit=Infinity,zoom=1)=>Math.min(limit,Math.max(base,minPx/(cssScale*zoom)));
  const bannerZoom=W/720*ink;
  return {
    warning:`bold ${size(15,compact?14:16)}px system-ui`,
    power:`${size(13,compact?13:14)}px system-ui`,
    pickup:`${size(12,compact?12:13)}px system-ui`,
    // These five labels have fixed backplates in their local coordinates.
    crate:`bold ${size(15,13,22)}px system-ui`,
    title:`600 ${size(21,18,26,bannerZoom)}px system-ui, sans-serif`,
    subtitle:`${size(16,14,21,bannerZoom)}px system-ui, sans-serif`,
    clock:`bold ${size(24,16,32)}px monospace`,
    escort:`bold ${size(18,12,22,markSize)}px monospace`,
  };
}

/** Canvas adapter. Never calls or mutates the simulation; cosmetics have their own RNG. */
export function createCombatRenderer(canvas, { shipAppearance = {}, seed, lighting=true } = {}) {
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('当前浏览器不支持 Canvas 2D');
  const appearance = normalizeShipIdentity(shipAppearance);
  const stage = createFlightStage(canvas);
  const palette = { beam: '#7cf5ee', kinetic: '#ffcb7b', missile: '#d5edff' };
  const hostilePalette = { ...palette, beam: '#eda1ff', missile: '#ff857b' };
  let quality = true;
  const canLight=lighting && !!canvas.ownerDocument?.createElement && !!ctx.drawImage;
  let light, detonate;
  const sparks=[];
  let viewport = { scale: 1, x: 0, y: 0, markSize: 1, ink: 1, fonts: combatFonts() };
  let visualSeed = (((Number(seed) || 1597334677) >>> 0) ^ 0x9e3779b9) >>> 0;
  const visualRandom = () => { visualSeed = (Math.imul(visualSeed, 1664525) + 1013904223) >>> 0; return visualSeed / 4294967296; };
  const stars = Array.from({ length: 94 }, () => ({ x: visualRandom() * W, y: visualRandom() * (H+20), z: .3 + visualRandom() * .7 }));
  const particles = [], interceptEffects = [], pulseEffects = [], surfaceWrecks = [], explosions = [];
  // One pulse per ship so crowded salvos never stack flashes on the same hull.
  const defenses = new Map();
  let shake = 0, flash = 0, effectTick = 0;
  let banner = { title: '', subtitle: '', until: 0 };

  function resize(width, height, pixelRatio = 1) {
    if (width < 1 || height < 1) return;
    const dpr = Math.min(quality ? 2 : 1, pixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const scale = Math.min(canvas.width / W, canvas.height / H);
    const markSize = Math.min(1.55,Math.max(1,.62*dpr/scale));
    // Small screens lose enemy rounds to subpixel antialiasing. Scale just
    // their ink and the banner, independently of DPR and collision radii.
    const ink=Math.min(1.5,Math.max(1,.5*dpr/scale));
    const fonts = combatFonts(Math.min(width / W, height / H), ink, markSize);
    viewport = { scale, x: (canvas.width - W * scale) / 2, y: (canvas.height - H * scale) / 2, markSize, ink, fonts };
  }
  function burst(x, y, color, count = 12, force = 1, maxLife = .65) {
    const limit = quality ? 150 : 45;
    for (let i = 0; i < count && particles.length < limit; i++) {
      const angle = visualRandom() * Math.PI * 2;
      const speed = (35 + visualRandom() * 155) * force;
      particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: .25 + visualRandom() * (maxLife - .25), color, size: 1.5 + visualRandom() * 2.3 });
    }
  }
  function advanceToTick(tick) {
    while (effectTick < tick) {
      effectTick++;
      shake = Math.max(0, shake - STEP * 15);
      flash = Math.max(0, flash - STEP);
      for (const p of particles) { p.life -= STEP; p.x += p.vx * STEP; p.y += p.vy * STEP; p.vx *= 1 - STEP; p.vy *= 1 - STEP; }
      for (const [id, effect] of defenses) {
        effect.life -= STEP;
        if (effect.life <= 0) defenses.delete(id);
      }
      for (const list of [interceptEffects, pulseEffects, explosions, sparks]) for (const effect of list) effect.life -= STEP;
      for (const list of [particles, interceptEffects, pulseEffects, explosions, sparks]) for (let i = list.length - 1; i >= 0; i--) if (list[i].life <= 0) list.splice(i, 1);
    }
  }
  function showNotice(event) {
    const set = (title, subtitle, duration) => { banner = { title, subtitle, until: event.tick * STEP + duration }; };
    switch (event.name) {
      case 'start': set(event.sceneName, event.autopilot ? `AI ${event.aiLevel} / 自动驾驶` : '手动驾驶', 3.5); break;
      case 'boss-arrival': {
        const model = getEnemyModel(event.modelId);
        if(model.family){
          set(model.name+' · '+event.spawned+'/'+event.count,
            model.family==='beasts'?'横向避开扑击 · 趁背甲舒张反击':'避开紫色分叉 · 远离折射点',2.4);
          break;
        }
        if(model.survival){set('星轨阵列舰 · 生存战','阵列自损 25 秒 · 机心亮点判定',1.5);break;}
        set(event.final ? '归零者 · 航道防卫中枢' : `侦测到${event.major ? '重型旗舰' : '精英舰船'} · ${event.spawned}/${event.count}`,
          event.final?'沿绿色缺口移动 · 优先避开锁定航道':
          `${model.name} · ${model.role} · ${event.attackType === 'beam' ? '护盾强化' : event.attackType === 'kinetic' ? '装甲强化' : '防空强化'}`, 3.4);
        break;
      }
      case 'boss-destroyed':
        shake = 3.5;
        if(event.family){set(event.family==='beasts'?'巨兽退散':'晶核崩解','留意周围动向',1.8);break;}
        set(event.final ? '归零者已停止运转' : event.major ? '重型旗舰已击毁' : '精英舰船已击毁', event.final ? '航道封锁解除' : '继续突破封锁', 2.5);
        break;
      case 'part-destroyed':
        set(PART_NAMES[event.kind]+'已破坏',event.tagged?'标记部件已损毁 · 可回收原料':event.kind==='relay'?'蓄力中断':'敌舰防护削弱',1.1);break;
      case 'boss-overdrive': set('归零者 · 核心过载', '缺口收窄 · 主炮结束后两翼补射', 2.8); break;
      case 'station-charged': set('空间站阵列充能完毕', '弹幕威力提高 · 跟随缺口移动', 2.8); break;
      case 'courier-arrival': set('发现补给运输机', '击毁后回收装备或货物', 2.5); break;
      case 'cargo-dropped': set('补给舱已脱落', CATALOG[event.itemType]?.name || '待回收物品', 2); break;
      case 'cargo-recovered': set('已回收补给', CATALOG[event.itemType]?.name || '装备货物', 2.3); break;
    }
  }
  function defend(event) {
    if (!(event.blocked > 0 || event.shieldDamage > 0)) return;
    const id = event.type==='enemy-hit' ? event.enemyId : event.escortId ?? 'player';
    const duration = event.type === 'player-hit' ? .36 : .24;
    defenses.set(id, { ...event, duration, life: duration });
  }
  function acceptEvent(event) {
    // Consume effects on simulation time, including several fixed ticks in one browser frame.
    advanceToTick(event.tick);
    switch (event.type) {
      case 'notice': showNotice(event); break;
      case 'emp':
        if (pulseEffects.length < 4) pulseEffects.push({ x: event.x, y: event.y, life: .65 });
        banner = { title: 'EMP 脉冲释放', subtitle: '敌弹已清除', until: event.tick * STEP + 1.1 };
        break;
      case 'enemy-destroyed': {
        if (event.surface && surfaceWrecks.length < 6) surfaceWrecks.push({ patchIndex: event.patchIndex, x: event.localX, y: event.localY });
        const detailed=quality && canLight && !event.family && (event.boss||explosions.filter(e=>e.detailed).length<4);
        const duration = detailed ? (event.boss ? 1.35 : .72) : event.boss ? .76 : event.family ? .52 : .35;
        if (event.boss || explosions.length < (quality ? 12 : 4)) {
          explosions.push({ x: event.x, y: event.y, boss: event.boss, family:event.family, duration, life: duration,
            detailed,seed:event.tick*31+Math.round(event.x+event.y) });
        }
        burst(event.x, event.y, event.family==='crystal'?'#caa7ff':event.family==='beasts'?'#8dfbd4':event.boss ? '#ffc977' : '#ecad78', event.boss ? 32 : 10, event.boss ? 1.8 : 1);
        break;
      }
      case 'enemy-fire': {
        // Fan volleys share one flash per muzzle, leaving space for hits.
        if(!canLight||!quality||sparks.length>=12)break;
        const {x,y,attackType,tick}=event;
        if(sparks.some(s=>s.kind==='muzzle'&&s.x===x&&s.y===y&&s.tick===tick))break;
        const duration=.136;
        sparks.push({kind:'muzzle',x,y,tick,duration,life:duration,size:attackType==='missile'?19:14,
          tint:attackType==='beam'?'violet':attackType==='missile'?'red':'gold'});
        break;
      }
      case 'enemy-hit':
        defend(event);
        if(canLight && quality && sparks.length<24 && (event.hullDamage>0||event.shieldDamage>0)) {
          const missile=event.attackType==='missile',duration=.36;
          sparks.push({x:event.x,y:event.y,size:missile?39:21,duration,life:duration,seed:event.tick+sparks.length,
            tint:missile?'blue':event.attackType==='beam'?'cyan':'gold'});
        }
        if (event.hullDamage > 0) burst(event.x, event.y, palette[event.attackType], 3, .5);
        break;
      case 'collision': burst(event.x, event.y, '#ffaf83', 14); break;
      case 'player-hit':
        defend(event);
        if (event.hullDamage > 0) {
          if(event.escortId==null){shake=4;flash=.14;}
          burst(event.x, event.y, '#ff857b', 7, .6);
        }
        break;
      case 'tank-burst':
        explosions.push({x:event.x,y:event.y,radius:155,duration:.45,life:.45});break;
      case 'intercept-hit':
      case 'intercept': {
        const destroyed = event.type === 'intercept';
        if (interceptEffects.length < 24) interceptEffects.push({
          x: event.x, y: event.y, toX: event.toX, toY: event.toY, destroyed, life: destroyed ? .18 : .11,
        });
        burst(event.toX, event.toY, destroyed ? '#c8a8ff' : '#ffdc88', destroyed ? 7 : 3, .5);
        break;
      }
      case 'pickup': burst(event.x, event.y, event.pickupType === 'hull' ? '#a5e5ab' : '#a899ed', 8, .5, PICKUP_EFFECT_SECONDS); break;
    }
  }
  function polygon(points, fill, stroke) {
    ctx.beginPath();
    points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.2; ctx.stroke(); }
  }
  function drawFriendlyShadow({player,drones}) {
    ctx.beginPath();ctx.ellipse(player.x+20,player.y+28,26,13,0,0,Math.PI*2);ctx.fill();
    for(const drone of drones||[]){
      ctx.beginPath();ctx.ellipse(drone.x+16,drone.y+22,11,5,0,0,Math.PI*2);ctx.fill();
    }
  }
  function drawSustainedFire({player,ability,weapons},tick) {
    for(const w of weapons)if(w.behavior==='sustained'&&w.mode!=='off'&&w.activeUntil>=tick&&w.activeUntil>0){
      const charging=ability?.charging&&(w.id==='hull-spinal'||w.id?.endsWith('/hull-spinal'));
      drawAxialBeam(ctx,player,w.width,charging,false,light,tick*STEP);
      light?.axial(player,w.width,charging,tick*STEP);
    }
  }
  function drawFriendlyShip({player,maxShield,ability,weapons,drones},paint,elapsed,id) {
    const hit=id==='player'?flash>0:elapsed-player.hitAt<.08;
    light?.engines(player,elapsed,id!=='player');
    for(const drone of drones||[])drawPilotDrone(ctx,drone,paint,elapsed,quality,false,stage);
    drawPilot(ctx,player,paint,{ability,elapsed,quality,maxShield,hit,stage});
    drawChargedGuns(ctx,player,weapons);
    if(defenses.has(id))drawDefensePulse(ctx,defenses.get(id),player,quality,light);
  }
  function drawEnemy(e, elapsed) {
    if(e.dashPhase==='rush')drawCommanderWake(ctx,e,quality);
    if(stage&&!e.suppressed&&(e.attackPhase==='splitLock'||e.attackPhase==='splitBeam')){
      const angle=e.age*2;
      ctx.save();ctx.translate(e.bendX,e.bendY);ctx.rotate(angle);
      stage.projectile(ctx,'crystal-prism',angle,1.55);
      ctx.restore();
    }
    ctx.save();ctx.translate(e.x,e.y);
    if(elapsed-e.hitAt<.08)ctx.globalAlpha=.7;
    // Hulls face their flight tangent, including the upward bank on withdrawal.
    const heading=enemyHeading(e);
    if(heading)ctx.rotate(heading);
    drawEnemyHull(ctx,e,{elapsed,quality,stage,light});
    if(e.modelId==='warhead')drawWarheadPods(ctx,false,1+.15*Math.sin(elapsed*29));
    if(e.boss) {
      if(e.overload&&!e.suppressed)drawCommanderReactor(ctx,elapsed);
      const color=ENEMY_RANKS[e.rank].color,barY=e.final?-116:e.major?-105:e.modelId==='prism'?-94:-82;
      ctx.fillStyle='#0b1522';ctx.fillRect(-66,barY,132,4);
      ctx.fillStyle=color;ctx.fillRect(-66,barY,132*Math.max(0,e.hp/e.maxHp),4);
      if(e.shield>0){ctx.fillStyle='#7cf5ee';ctx.fillRect(-66,barY-6,132*e.shield/e.maxShield,2);}
    }
    ctx.restore();
    if(e.modelId==='warhead')drawMissileHealth(ctx,e,viewport.ink);
    if (defenses.has(e.id)) drawDefensePulse(ctx, defenses.get(e.id), e, quality,light);
  }
  function drawFields(fields,elapsed) {
    for(const f of fields||[]){
      const progress=Math.max(0,Math.min(1,(elapsed-f.start)/(f.until-f.start)));
      ctx.save();
      const tint=f.hostile?'#fa858b':f.kind==='blast'?'#ffc282':f.kind==='emp_slow'?'#bea8ff':'#90ebfa';
      ctx.strokeStyle=tint;ctx.lineWidth=2;
      if(f.kind==='trace'){
        const length=f.hostile?f.range:-f.range;
        ctx.globalAlpha=1-progress;
        if(f.hostile&&light){
          ctx.save();ctx.translate(f.x,f.y);ctx.rotate(Math.PI/2);
          drawEnemyBeam(ctx,length,f.width,elapsed,light);
          ctx.restore();
        }else{
          ctx.fillStyle=tint+'68';ctx.fillRect(f.x-f.width/2,f.y,f.width,length);
        }
        ctx.strokeRect(f.x-f.width/2,f.y,f.width,length);
        ctx.fillStyle='#fff5df';ctx.fillRect(f.x-1,f.y,2,length);
      }else{
        const blast=f.kind==='blast',lock=f.kind==='lock';
        const radius=blast?f.radius*(1-(1-progress)**3):f.radius;
        ctx.globalAlpha=blast?.8*(1-progress):.84;
        ctx.fillStyle=tint+(blast?'42':'12');
        ctx.beginPath();ctx.arc(f.x,f.y,radius,0,Math.PI*2);ctx.fill();ctx.stroke();
        if(!blast){
          ctx.setLineDash([6,7]);
          ctx.beginPath();ctx.arc(f.x,f.y,lock?radius*(1-progress):radius-6,-Math.PI/2,Math.PI*(1.5-2*progress));ctx.stroke();
          if(lock){ctx.fillStyle=tint;ctx.fillRect(f.x-9,f.y-1,18,2);ctx.fillRect(f.x-1,f.y-9,2,18);}
        }
      }
      ctx.restore();
    }
  }
  function drawMine(b,elapsed) {
    ctx.save();
    ctx.strokeStyle=b.friendly?'#f4c783':'#ff7c80';
    if(!b.friendly&&stage){
      ctx.save();ctx.translate(b.x,b.y);ctx.rotate(elapsed);
      stage.projectile(ctx,'bolt-mine',elapsed);
      ctx.restore();
    }else{
      ctx.fillStyle='#392838';ctx.lineWidth=2;
      ctx.beginPath();ctx.arc(b.x,b.y,7,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.fillStyle=ctx.strokeStyle;ctx.fillRect(b.x-2,b.y-2,4,4);
    }
    ctx.globalAlpha=.45+.22*Math.sin(elapsed*8);ctx.lineWidth=1;ctx.setLineDash([4,6]);
    ctx.beginPath();ctx.arc(b.x,b.y,b.triggerRadius,0,Math.PI*2);ctx.stroke();
    ctx.restore();
  }
  function draw(frame) {
    const { alive, paused, elapsed, simTick, player, escorts=[], maxEnergy, environment,
      enemies, bullets, pickups, hazards, aiPlan, autopilot: autoEnabled, weapons: weaponStates } = frame;
    if (!alive) return;
    if (quality && canLight && !light) {
      light=createWeaponLight(ctx,canvas.ownerDocument);
      detonate=createDetonation(canvas.ownerDocument);
    }
    const { fonts } = viewport;
    stage?.begin(frame,quality,viewport.scale);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#040b13'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(viewport.scale, 0, 0, viewport.scale, viewport.x, viewport.y);
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
    ctx.save();
    if (shake > 0 && quality) ctx.translate(Math.sin(elapsed * 117) * shake * .5, Math.cos(elapsed * 91) * shake * .5);
    const worldTime=frame.worldElapsed??elapsed;
    drawBattleEnvironment(ctx, environment, worldTime, { width: W, height: H, quality, stars });
    const slowing=a=>a?.type==='interceptor'&&a.active;
    if(slowing(frame.ability)||escorts.some(e=>!e.disabled&&slowing(e.ability))||slowing(frame.arena?.ability)){
      ctx.fillStyle=slowing(frame.arena?.ability)?'#ff6c4610':'#477eff19';
      ctx.fillRect(0,0,W,H);
    }
    if(frame.arena){
      // The central clock and the opponent's health must remain legible when
      // a sustained column passes through the middle of the court.
      drawSustainedFire(frame,simTick);
      drawArenaCourt(ctx,frame.arena,fonts.clock);
    }
    for (const wreck of surfaceWrecks) {
      const patch = getSurfacePatch(environment, wreck.patchIndex, worldTime), x = patch.x + wreck.x, y = patch.y + wreck.y;
      if (y < -40 || y > H + 40) continue;
      ctx.fillStyle = '#0b1118a0'; ctx.beginPath(); ctx.ellipse(x, y, 30, 20, .3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#343b3c'; ctx.fillRect(x - 14, y - 9, 18, 14); ctx.fillRect(x + 7, y - 3, 9, 11);
      ctx.strokeStyle = '#654d3b'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - 9, y - 12); ctx.lineTo(x + 4, y + 6); ctx.stroke();
    }
    for (const e of enemies) if (e.surface && !e.dead) drawEnemy(e, elapsed);
    if (environment.surface) {
      ctx.fillStyle = '#03091138';
      for (const e of enemies) if (!e.surface && !e.dead) {
        if(stage && frame.arena)stage.friendlyShadow(ctx,{player:e,drones:frame.arena.drones},frame.arena.ship,true);
        else if(stage)stage.enemyShadow(ctx,e);
        else {ctx.beginPath(); ctx.ellipse(e.x + 20, e.y + 28, e.r * .85, e.r * .42, 0, 0, Math.PI * 2); ctx.fill();}
      }
      if(stage)stage.friendlyShadow(ctx,frame,appearance);
      else drawFriendlyShadow(frame);
      for(const escort of escorts)if(!escort.disabled){
        if(stage)stage.friendlyShadow(ctx,escort,escort.ship);
        else drawFriendlyShadow(escort);
      }
    }
    ctx.strokeStyle = '#73909d22'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(20, H); ctx.moveTo(W - 20, 0); ctx.lineTo(W - 20, H); ctx.stroke();
    for (let y = elapsed * 25 % 60; y < H; y += 60) {
      ctx.fillStyle = '#7895a544'; ctx.fillRect(20, y, 7, 1); ctx.fillRect(W - 27, y, 7, 1);
    }
    drawMissileTrails(ctx, bullets, enemies, quality, viewport.ink, !!light);
    drawFields(frame.fields,elapsed);
    drawFields(frame.arena?.fields,elapsed);
    for(const escort of escorts)drawFields(escort.fields,elapsed);
    for (const p of pickups) {
      if(p.type==='equipment'){
        const def=CATALOG[p.itemType],cargo=def?.cargoOnly;
        ctx.save();ctx.translate(p.x,p.y);ctx.strokeStyle=cargo?'#d6a9ff':'#81d7ef';ctx.fillStyle='#0c243a';ctx.lineWidth=2;
        ctx.fillRect(-17,-17,34,34);ctx.strokeRect(-17,-17,34,34);ctx.fillStyle=ctx.strokeStyle;
        ctx.font=fonts.crate;ctx.textAlign='center';ctx.fillText(def?.category==='material'?'材':cargo?'货':'装',0,5);
        ctx.font=fonts.pickup;ctx.fillText(def?.name||'补给',0,-25,2*Math.min(p.x,W-p.x));
        ctx.restore();continue;
      }
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(elapsed * .8);
      ctx.fillStyle = p.type === 'hull' ? '#a5e5ab' : '#b6a4ec'; ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = 1; ctx.strokeRect(-8, -8, 16, 16); ctx.fillRect(-3, -3, 6, 6); ctx.restore();
    }
    drawFlightSignals(ctx,enemies);
    for(const hazard of hazards){
      if(hazard.kind){drawWildHazard(ctx,hazard,worldTime,light,hazards);continue;}
      const firing=hazard.phase==='firing',locked=hazard.phase==='locked';
      ctx.save();ctx.translate(hazard.x,hazard.y);
      if(firing){
        ctx.rotate(Math.PI/2);
        drawEnemyBeam(ctx,H-hazard.y,hazard.width,worldTime,light);
      }else{
        drawWarningArrows(ctx,H-hazard.y,hazard.width,locked?'#ff9b78':'#d4c18a',worldTime);
      }
      ctx.restore();
      ctx.font=fonts.warning;ctx.textAlign='center';ctx.fillStyle=locked?'#ffb591':'#e9d2a3';
      ctx.fillText(firing?'轴炮照射':locked?'航道锁定':'轴炮蓄力',hazard.x,H-105,2*Math.min(hazard.x,W-hazard.x));
    }
    for (const e of enemies) if (!e.surface && !e.dead) {
      if(frame.arena){
        drawArenaRival(ctx,e,frame,quality,stage,light);
        if(defenses.has(e.id))drawDefensePulse(ctx,defenses.get(e.id),e,quality,light);
      }else drawEnemy(e, elapsed);
    }
    // Bound the cost of simultaneous kills. Preserve wildlife silhouettes
    // and the precise blast radius of area attacks in both quality modes.
    for (const effect of explosions) {
      if(effect.family)drawWildBurst(ctx,effect,quality,stage);
      else if(light && effect.detailed){
        detonate(ctx,effect.x,effect.y,1.45*(1-effect.life/effect.duration),effect.boss?125:49,effect.seed);
      }
      else drawExplosion(ctx,effect,quality);
    }
    if(light && sparks.length){
      ctx.save();ctx.globalCompositeOperation='lighter';
      for(const s of sparks)light.spark(s,sparks.length>10?5:11);
      ctx.restore();
    }
    if(escorts.length){
      ctx.globalAlpha=.46;
      for(const escort of escorts)if(!escort.disabled)drawSustainedFire(escort,simTick);
      ctx.globalAlpha=1;
    }
    if(!frame.arena)drawSustainedFire(frame,simTick);
    for(const p of pulseEffects){ctx.globalAlpha=p.life/.65;ctx.strokeStyle='#96eaf5';ctx.lineWidth=5;ctx.beginPath();ctx.arc(p.x,p.y,25+(1-p.life/.65)*Math.hypot(W,H),0,Math.PI*2);ctx.stroke();ctx.globalAlpha=1;}

    for (const b of bullets) {
      if (!b.friendly || b.dead) continue;
      const escort=b.escortId!=null;
      ctx.globalAlpha=escort?.58:1;
      ctx.strokeStyle = palette[b.type]; ctx.fillStyle = palette[b.type];
      if(b.mined)drawMine(b,elapsed);
      else if (b.type==='missile') {
        light?.projectile(b,viewport.ink);
        drawMissile(ctx,b,quality&&!escort,viewport.ink,stage);
      } else if (b.projectilePattern === 'ripple') {
        const shape = getRippleShape(b.rippleDistance, { maxWidth: b.rippleMaxWidth, growthDistance: b.rippleGrowthDistance,initialWidth:0 });
        ctx.beginPath(); ctx.ellipse(b.x, b.y, shape.radiusX, shape.radiusY, 0, 0, Math.PI * 2);
        ctx.strokeStyle = '#7cf5ee88'; ctx.lineWidth = shape.thickness; ctx.stroke();
        if(light){ctx.strokeStyle='#36adff30';ctx.lineWidth=shape.thickness+10;ctx.stroke();}
        ctx.strokeStyle = '#d0fff8'; ctx.lineWidth = 1.5; ctx.stroke();
      } else if (light && (b.type==='beam'||b.type==='kinetic')) {
        light.projectile(b,viewport.ink);
      } else if (b.fromDrone&&b.type==='beam') {
        ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x, b.y + 12);
        if (quality&&!escort) { ctx.strokeStyle = '#74eafa50'; ctx.lineWidth = 6; ctx.stroke(); }
        ctx.strokeStyle = '#adf4ff'; ctx.lineWidth = 2.5; ctx.stroke();
      } else if (b.type === 'beam') {
        ctx.lineWidth = Math.max(1,b.r);
        ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - b.vx * .02, b.y - b.vy * .023); ctx.stroke();
        if(escort)continue;
        if (quality) { ctx.lineWidth = b.r*2; ctx.strokeStyle = '#7cf5ee38'; ctx.stroke(); }
        ctx.strokeStyle = '#cffff2'; ctx.lineWidth = 1;
        ctx.stroke();
      } else if (b.type === 'kinetic') {
        ctx.beginPath(); ctx.ellipse(b.x, b.y, 2.5, 6, Math.atan2(-b.vx, b.vy), 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha=1;
    if (autoEnabled && aiPlan) {
      ctx.save();
      ctx.strokeStyle = '#91e9c46b'; ctx.lineWidth = 1.3; ctx.setLineDash([5, 7]);
      ctx.beginPath(); ctx.moveTo(player.x, player.y);
      for (const point of aiPlan.path || [{ x: aiPlan.x, y: aiPlan.y }]) ctx.lineTo(point.x, point.y);
      ctx.stroke(); ctx.setLineDash([]);
      if (aiPlan.target) {
        const { x, y } = aiPlan.target;
        ctx.strokeStyle = '#d9b87d88';
        ctx.beginPath(); ctx.arc(x, y, 30, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x - 36, y); ctx.lineTo(x - 24, y); ctx.moveTo(x + 24, y); ctx.lineTo(x + 36, y); ctx.moveTo(x, y - 36); ctx.lineTo(x, y - 24); ctx.stroke();
      }
      ctx.restore();
    }
    for (const effect of interceptEffects) {
      ctx.globalAlpha = Math.min(1, effect.life / .12);
      ctx.strokeStyle = effect.destroyed ? '#d5b8ff' : '#ffdc88'; ctx.lineWidth = 1.7;
      ctx.beginPath(); ctx.moveTo(effect.x, effect.y); ctx.lineTo(effect.toX, effect.toY); ctx.stroke();
      if (effect.destroyed) {
        ctx.beginPath(); ctx.arc(effect.toX, effect.toY, 4 + (1 - effect.life / .18) * 16, 0, Math.PI * 2); ctx.stroke();
      }
    }
    for (const p of particles) { ctx.globalAlpha = Math.min(1, p.life * 3); ctx.fillStyle = p.color; ctx.fillRect(p.x, p.y, p.size, p.size); }
    ctx.globalAlpha = 1;
    if (!frame.arena && elapsed < banner.until) {
      const alpha = Math.min(1, (banner.until - elapsed) * 2);
      const bannerScale=W/720*viewport.ink;
      ctx.save();ctx.translate(W/2,10);ctx.scale(bannerScale,bannerScale);
      ctx.globalAlpha = alpha;
      polygon([[-210,0],[210,0],[210,51],[197,64],[-197,64],[-210,51]], '#07121dcc', '#5685818c');
      ctx.fillStyle = '#99ccc4';
      ctx.fillRect(-44, 63, 88, 2);
      ctx.textAlign = 'center'; ctx.font = fonts.title; ctx.fillStyle = '#dfefe9'; ctx.fillText(banner.title, 0, 26, 396);
      ctx.font = fonts.subtitle; ctx.fillStyle = '#b2cace'; ctx.fillText(banner.subtitle, 0, 50, 396);
      ctx.restore();
    }
    // A free-moving escort can overlap the controlled ship. Keep the flagship,
    // its mark and its hit point on top of all friendly craft.
    for(let i=0;i<escorts.length;i++){
      const escort=escorts[i];
      if(escort.disabled)continue;
      drawFriendlyShip(escort,escort.ship,elapsed,escort.ship.id);
      drawEscortMark(ctx,escort,i+1,player,viewport.markSize,fonts.escort);
    }
    drawFriendlyShip(frame,appearance,elapsed,'player');
    if(escorts.length)drawFlagshipMark(ctx,player,viewport.markSize);
    ctx.strokeStyle='#9effe2';ctx.lineWidth=1.2;
    ctx.beginPath();ctx.arc(player.x,player.y,3.5,0,Math.PI*2);ctx.stroke();
    if(frame.arena&&frame.ability?.type!=='interceptor')drawArenaHitArea(ctx,player);
    // Draw threats last so friendly fire, ship wings and explosions cannot hide them.
    ctx.lineCap = 'round';
    // Draw all halos first so no later halo can wash out a neighbouring rim.
    if(light)for(const b of bullets){
      if(!b.friendly&&!b.dead&&!b.mined&&!b.barrage&&!b.projectilePattern)light.projectile(b,viewport.ink);
    }
    for(const b of bullets)if(!b.friendly&&!b.dead){
      if(b.crystalSpike)drawCrystalSpike(ctx,b,viewport.ink,stage);
      else if(b.mined)drawMine(b,elapsed);
      else if(b.projectilePattern==='ripple'){
        const shape=getRippleShape(b.rippleDistance,{maxWidth:b.rippleMaxWidth,growthDistance:b.rippleGrowthDistance,initialWidth:0});
        drawEnemyRipple(ctx,b,shape,light);
      }else if(b.barrage)drawBarrage(ctx,b,hostilePalette[b.type],viewport.ink,stage);
      else drawHostileProjectile(ctx,b,hostilePalette[b.type],quality,viewport.ink,stage);
    }
    if(enemies.some(e=>e.survival&&!e.dead))drawHitPoint(ctx,player,simTick);
    else if(frame.ability?.type==='interceptor')drawHitPoint(ctx,player,simTick,true);
    const poweredAuto=weaponStates.filter(w=>w.mode==='auto'&&w.damage>0&&w.energyCost>0);
    const cheapest=Math.min(...poweredAuto.map(w=>w.energyCost));
    if (poweredAuto.length&&(frame.weaponEnergy??player.energy)+1e-9<cheapest) {
      const reason=maxEnergy<1?'未安装电池 · 武器缺少能源':cheapest>maxEnergy?'电池容量不足 · 武器缺少能源':
        player.energy+1e-9>=cheapest?'电量已预留 · 暂停可调整供电':'能源不足 · 等待充能';
      ctx.font = fonts.power; ctx.textAlign = 'center'; ctx.fillStyle = '#e4b976'; ctx.fillText(reason, W / 2, H - 45, W - 40);
    }
    ctx.restore();
    if (flash > 0) { ctx.fillStyle = `rgba(230,94,91,${flash * .65})`; ctx.fillRect(0, 0, W, H); }
    if (paused) {
      ctx.fillStyle = '#06101cbb'; ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
  }
  return {
    draw(frame) { advanceToTick(frame.simTick); draw(frame); },
    acceptEvent, resize,
    destroy(){stage?.dispose();},
    setQuality(value) {
      quality = value !== false && value !== 'low';
      if(!quality){light=null;sparks.length=0;}
    },
  };
}
