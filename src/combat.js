import { planAutopilot, autopilotDecisionTicks } from './autopilot.js';
import { resolveHit } from './combat-damage.js';
import { getSectorInfo, getDifficultyInfo } from './campaign.js';
import { ENEMY_MODELS, ENEMY_RANKS, getEnemyRank } from './enemy-types.js';
import { drawEnemyHull } from './enemy-art.js';
import { CATALOG } from './catalog.js';
import { drawPlayerShip, normalizeShipIdentity } from './player-art.js';
import { createBattleEnvironment, getSurfacePatches, getSurfacePatch, drawBattleEnvironment } from './battle-environment.js';

/** Fixed-step vertical shooter. Presentation never changes simulation state. */
export function startCombat(canvas, { stats, hull, encounter = {}, onUpdate = () => {}, onComplete = () => {}, onSound = () => {}, autopilot = false, simulationSpeed = 1, testAutopilot = false, shipAppearance = {} }) {
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('当前浏览器不支持 Canvas 2D');
  const palette = { beam: '#7cf5ee', kinetic: '#ffcb7b', missile: '#ff857b' };
  const danger = Math.max(1, Math.min(5, Number(encounter.danger) || 1));
  const sectorInfo = Number.isInteger(encounter.difficulty)&&encounter.difficulty>=1&&encounter.difficulty<=10?getDifficultyInfo(encounter.difficulty):getSectorInfo(encounter.sector || 1);
  const sector = Math.max(1,Math.floor(Number(encounter.sector)||1)), difficulty=sectorInfo.difficulty||sectorInfo.id, enemyScale = sectorInfo.enemyScale;
  const enemyRank = getEnemyRank(sector, danger, difficulty).index;
  const finalEncounter=encounter.finalBoss===true;
  const environment = createBattleEnvironment(encounter);
  let finalBossDefeated=false;
  const patrolModels = ['dart','skimmer','lancer','gunship','bomber','suppressor'];
  const bossModels = ['prism','bastion','hive','lance','arsenal','scythe'];
  const bossMovement={prism:[.48,195],bastion:[.36,160],hive:[.42,170],lance:[.28,135],arsenal:[.4,180],scythe:[.65,205],siege:[.22,125],warden:[.18,115]};
  // Regional difficulty changes encounter pressure as well as durability.
  // Weapon roles and readable charge windows remain intact at every level.
  const pressure = (difficulty - 1) / 9;
  const waveExtra = Math.floor((difficulty - 1) / 4);
  const waveInterval = Math.max(2.1, (4.1 - danger * .17) * (1 - pressure * .22));
  const fireIntervalScale = 1 - pressure * .18;
  const patrolLimit = 22 + Math.floor(pressure * 4);
  const bossFanExtra = difficulty >= 6 ? 1 : 0;
  // Reduction grows more slowly than hull so weaker weapons still have uses.
  const defenseScale = 1 + (enemyScale - 1) * .4;
  const bossCount = finalEncounter?1:Math.max(1, Math.min(2, Number(encounter.bossCount) || 1));
  const duration = finalEncounter?60:bossCount === 2 ? 56 : 39;
  let randomSeed = (Number(encounter.seed) || 1597334677) >>> 0;
  const random = () => { randomSeed = (Math.imul(randomSeed, 1664525) + 1013904223) >>> 0; return randomSeed / 4294967296; };
  const featureSeed = (randomSeed ^ 0x5bd1e995) >>> 0;
  const supplyRun = encounter.supplyRun === undefined ? !finalEncounter&&featureSeed % 100 < 35 : Boolean(encounter.supplyRun);
  const majorBoss = finalEncounter||(encounter.majorBoss === undefined ? danger >= 3 && (featureSeed >>> 8) % 100 < 35 : Boolean(encounter.majorBoss));
  let supplySpawned = false;
  const recoveredDrops = [];
  const pulseEffects = [];
  let visualSeed = (randomSeed ^ 0x9e3779b9) >>> 0;
  const visualRandom = () => { visualSeed = (Math.imul(visualSeed, 1664525) + 1013904223) >>> 0; return visualSeed / 4294967296; };
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const W = 720, H = 900, STEP = 1 / 60, MAX_STEPS_PER_FRAME = 32;
  stats = copyStats(stats);
  const appearance = normalizeShipIdentity(shipAppearance);
  let aiLevel = clamp(Math.floor(Number(stats.aiLevel) || 1), 1, 3);
  let autoEnabled = Boolean(autopilot);
  testAutopilot = testAutopilot === true;
  let speedMultiplier = autoEnabled && [1, 2, 4].includes(simulationSpeed) ? simulationSpeed : 1;
  let aiPlan = null;
  let aiDecision = autoEnabled ? '自动驾驶已接管 · 正在扫描' : '手动驾驶';
  let simTick = 0;
  let loadoutVersion = 0;
  let accumulator = 0;
  let viewport = { scale: 1, x: 0, y: 0 };
  let quality = true;
  let alive = true;
  let paused = false;
  let autoPaused = false;
  let done = false;
  let raf = 0;
  let previous = performance.now();
  let elapsed = 0;
  let lastUpdateWall = -Infinity;
  let spawnAt = 0.8;
  let waveIndex = 0;
  let patrolSpawned = 0, hostileShotsFired = 0;
  let surfaceSpawned = 0;
  const defendedPatches = new Set(), surfaceWrecks = [];
  let bossesSpawned = 0;
  const spawnedBossModels = new Set();
  let kills = 0;
  let bosses = 0;
  let shake = 0;
  let flash = 0;
  let banner = { title: environment.name, subtitle: autoEnabled ? `AI ${aiLevel} / 自动驾驶` : '手动驾驶', until: 3.5 };
  let maxHull = Math.max(1, Number(stats.maxHull) || 120);
  let maxShield = Math.max(0, Number(stats.shield) || 0);
  let maxEnergy = Math.max(0, Number(stats.energy) || 0);
  let speed = stats.speed > 30 ? stats.speed : 160 + Math.max(0, stats.speed || 0) * 24;
  const player = { x: W / 2, y: H - 120, hull: clamp(Number(hull) || maxHull, 1, maxHull), shield: maxShield, energy: maxEnergy, hitAt: -20, antiAirAt: 0,
    armorReduction: Math.max(0, stats.armorReduction || 0), shieldReduction: Math.max(0, stats.shieldReduction || 0), antiAirReduction: Math.max(0, stats.antiAirReduction || 0), antiAir: Math.max(0, stats.antiAir || 0) };
  // Keep runtime history by permanent instance ID, including weapons that are
  // switched off or temporarily absent from a loadout update.
  const weaponMemory = new Map();
  let weaponStates = prepareWeapons(stats.weapons);
  const projectileCounts = { friendly: 0, hostile: 0 };
  const projectileLimits = { friendly: 240, hostile: 160 };
  let incomingHits = 0, incomingDamage = 0;
  let intercepted = 0;
  const bullets = [];
  const enemies = [];
  const particles = [];
  const interceptEffects = [];
  const pickups = [];
  const keys = new Set();
  const stars = Array.from({ length: 94 }, () => ({ x: visualRandom() * W, y: visualRandom() * 1400, z: .3 + visualRandom() * .7 }));
  let target = null;
  let dragging = false;
  let pointerId = null;
  canvas.style.touchAction = 'none';
  canvas.setAttribute('tabindex', '0');
  canvas.setAttribute('aria-label', '纵版射击战场。WASD 或方向键移动，也可在战场中拖动；武器按各自运行模式开火，Q / E / R / T 发射绑定武器；P 或 Escape 暂停。');

  function copyStats(source) {
    return { ...source, weapons: (source.weapons || []).map(w => ({ ...w })) };
  }
  function prepareWeapons(weapons) {
    return (weapons || []).filter(w => palette[w.attackType]).map((weapon, index) => {
      const remembered = weaponMemory.get(weapon.id);
      const current = { ...weapon, index, mode: weapon.mode || 'auto', nextTick: remembered?.nextTick ?? simTick, shots: remembered?.shots ?? 0,
        activeUntil: remembered?.activeUntil ?? 0, beamTick: remembered?.beamTick ?? 0,
        durationTicks: Math.max(1, Math.round((weapon.duration || 3) / STEP)), beamTickInterval: Math.max(1, Math.round((weapon.tickInterval || .15) / STEP)), width: Math.max(10, weapon.width || 65),
        energyCost: Math.max(0, Number(weapon.energyCost) || 0), damage: Math.max(0, Number(weapon.damage) || 0),
        intervalTicks: Math.max(1, Math.ceil((Number(weapon.interval) || .25) / STEP - 1e-9)) };
      weaponMemory.set(weapon.id, current);
      return current;
    });
  }

  function resize() {
    const bounds = canvas.getBoundingClientRect();
    if (bounds.width < 1 || bounds.height < 1) return;
    const dpr = Math.min(quality ? 2 : 1, window.devicePixelRatio || 1);
    canvas.width = Math.round(bounds.width * dpr);
    canvas.height = Math.round(bounds.height * dpr);
    const scale = Math.min(canvas.width / W, canvas.height / H);
    viewport = { scale, x: (canvas.width - W * scale) / 2, y: (canvas.height - H * scale) / 2 };
  }

  function snapshot() {
    const boss = enemies.find(e => e.boss && !e.dead);
    const progress=finalEncounter?(finalBossDefeated ? .99 : boss?.final ? .2+.79*(1-(Math.max(0,boss.hp)+boss.shield)/(boss.maxHp+boss.maxShield)):Math.min(.18,elapsed/8*.18)):Math.min(.99,elapsed/duration);
    return { hull: Math.max(0, player.hull), shield: player.shield, energy: player.energy, progress: done && player.hull > 0 ? 1 : progress, wave: finalEncounter?(boss?'最终防卫系统 · '+(boss.combatPhase===2?'过载阶段':'归零者'):finalBossDefeated?'回收战场':'接近核心控制站'):elapsed < 16 ? '清理外围' : boss ? (boss.major?'重型旗舰交战':'精英交战') : elapsed < duration ? '穿越封锁' : '清理战场', kills, bosses, elapsed, paused, autopilot: autoEnabled, aiLevel, speedMultiplier, aiDecision, simTick, player: { x: player.x, y: player.y }, boss: boss ? { name: boss.name, modelId: boss.modelId, rank: boss.rank, role: ENEMY_MODELS[boss.modelId].role, major:!!boss.major, final:!!boss.final, combatPhase:boss.combatPhase||1, attackPhase:boss.major?(boss.attackPhase||null):null, x: boss.x, y: boss.y, hull: Math.max(0, boss.hp), maxHull: boss.maxHp, shield: boss.shield, maxShield: boss.maxShield, armorReduction: boss.armorReduction, shieldReduction: boss.shieldReduction, antiAirReduction: boss.antiAirReduction } : null,
      sector, difficulty, enemyScale, finalEncounter, finalBossDefeated, testAutopilot, scene:{id:environment.id,name:environment.name,stellarType:environment.stellarType,surface:environment.surface}, enemyActivity:{waves:waveIndex,spawned:patrolSpawned,surfaceSpawned,shots:hostileShotsFired}, recoveredDrops:[...recoveredDrops], pickups:pickups.filter(p=>p.life>0).map(p=>({...p})), hazards:visibleHazards(), enemies: enemies.filter(e=>!e.dead).map(e=>({modelId:e.modelId,surface:!!e.surface,patchIndex:e.patchIndex??null,localX:e.localX??null,localY:e.localY??null,rank:e.rank,type:e.type,defenseType:e.defenseType,special:!!e.special,boss:!!e.boss,hp:e.hp,maxHp:e.maxHp,shield:e.shield,maxShield:e.maxShield,shieldReduction:e.shieldReduction,armorReduction:e.armorReduction,antiAirReduction:e.antiAirReduction,x:e.x,y:e.y,shots:e.shots||0,charge:e.charge||0,major:!!e.major,final:!!e.final,combatPhase:e.combatPhase||1,supply:!!e.supply,attackPhase:e.major?(e.attackPhase||null):null,beamX:e.beamX??null,phaseUntil:e.phaseUntil??null})), shotsFired: weaponStates.map(w => ({ id: w.id, shots: w.shots })), projectiles: { ...projectileCounts }, incomingHits, incomingDamage, intercepted,
      maxHull, maxShield, maxEnergy, loadoutVersion, liveStats: { ...Object.fromEntries(Object.entries(stats).filter(([, value]) => typeof value === 'number')), maxHull, shield: maxShield, energy: maxEnergy, aiLevel },
      weaponStatus: weaponStates.map(w => { const blockedReason = manualFireBlock(w); return { id: w.id, mode: w.mode, behavior:w.behavior||'projectile', activeRemaining:Math.max(0,w.activeUntil-simTick)*STEP, ready: w.nextTick <= simTick,
        cooldownRemaining: Math.max(0, w.nextTick - simTick) * STEP, energyCost: w.energyCost, shots: w.shots, canFire: !blockedReason, blockedReason }; }) };
  }
  function notify() { onUpdate(snapshot()); }
  // Sound is presentation only. The mixer coalesces salvos using wall-clock time;
  // its failure must never affect fixed-step damage, energy or random outcomes.
  function sound(event) {
    if (!alive || done || paused || typeof onSound !== 'function') return;
    try { onSound({ ...event, tick: simTick }); } catch { /* Audio may be unavailable. */ }
  }
  function updateLoadout(nextStats) {
    if (!alive || done || player.hull <= 0) return { ok: false, message: '战斗已结束，无法调整装备。' };
    if (!nextStats || typeof nextStats !== 'object' || !Array.isArray(nextStats.weapons)
      || ['maxHull', 'shield', 'energy', 'speed', 'regen', 'aiLevel', 'armorReduction', 'shieldReduction', 'antiAirReduction', 'antiAir'].some(key => nextStats[key] !== undefined && (!Number.isFinite(nextStats[key]) || nextStats[key] < 0))
      || nextStats.weapons.some(w => !w || typeof w.id !== 'string' || !palette[w.attackType] || !Number.isFinite(w.damage) || w.damage < 0
        || (w.behavior!==undefined&&!['projectile','emp','sustained'].includes(w.behavior))
        || ['duration','tickInterval','width'].some(key=>w[key]!==undefined&&(!Number.isFinite(w[key])||w[key]<=0))
        || !Number.isFinite(w.interval) || w.interval <= 0 || !Number.isFinite(w.energyCost) || w.energyCost < 0 || (w.mode !== undefined && !['off', 'auto', 'manual'].includes(w.mode)))
      || new Set(nextStats.weapons.map(w => w.id)).size !== nextStats.weapons.length) return { ok: false, message: '装备配置无效，未改变战场。' };
    stats = copyStats(nextStats);
    weaponStates = prepareWeapons(stats.weapons);
    for (const memory of weaponMemory.values()) if (!weaponStates.some(w=>w.id===memory.id&&w.mode!=='off')) memory.activeUntil=0;
    maxHull = Math.max(1, Number(stats.maxHull) || 120);
    maxShield = Math.max(0, Number(stats.shield) || 0);
    maxEnergy = Math.max(0, Number(stats.energy) || 0);
    speed = stats.speed > 30 ? stats.speed : 160 + Math.max(0, stats.speed || 0) * 24;
    player.hull = Math.min(player.hull, maxHull);
    player.shield = Math.min(player.shield, maxShield);
    player.energy = Math.min(player.energy, maxEnergy);
    for (const key of ['armorReduction', 'shieldReduction', 'antiAirReduction', 'antiAir']) player[key] = Math.max(0, stats[key] || 0);
    aiLevel = clamp(Math.floor(Number(stats.aiLevel) || 1), 1, 3);
    aiPlan = null;
    aiDecision = autoEnabled ? '自动驾驶已接管 · 正在扫描' : '手动驾驶';
    loadoutVersion++;
    notify();
    return { ok: true, message: '装备设置已应用。' };
  }
  function manualFireBlock(weapon) {
    if (!alive || done || player.hull <= 0) return '战斗已结束';
    if (paused) return '战斗暂停中';
    if (!weapon) return '未找到这门已安装武器';
    if (weapon.mode === 'off') return '武器已关闭';
    if (weapon.mode !== 'manual') return '请先切换为手动模式';
    if (weapon.damage <= 0) return '武器无法造成伤害';
    if (weapon.nextTick > simTick) return '武器冷却中';
    if (weapon.energyCost > maxEnergy) return '电池容量不足';
    if (player.energy + 1e-9 < weapon.energyCost) return '能量不足';
    if (!['emp','sustained'].includes(weapon.behavior) && projectileCounts.friendly >= projectileLimits.friendly) return '当前弹体过多，请稍后重试';
    return '';
  }
  function manualFire(id) {
    const weapon = weaponStates.find(w => w.id === id), blockedReason = manualFireBlock(weapon);
    if (blockedReason) return { ok: false, message: blockedReason };
    if (!emitWeapon(weapon)) return { ok: false, message: '当前弹体过多，请稍后重试' };
    notify();
    return { ok: true, message: '已发射一次。' };
  }
  function setAutopilot(enabled) {
    if (!alive || done) return autoEnabled;
    autoEnabled = Boolean(enabled);
    if (!autoEnabled) speedMultiplier = 1;
    aiPlan = null;
    aiDecision = autoEnabled ? '自动驾驶已接管 · 正在扫描' : '手动驾驶';
    keys.clear(); clearPointerInput();
    notify();
    return autoEnabled;
  }
  function setTestAutopilot(enabled) {
    if (!alive || done) return testAutopilot;
    testAutopilot = enabled === true;
    aiPlan = null;
    aiDecision = autoEnabled ? '自动驾驶已接管 · 正在扫描' : '手动驾驶';
    notify();
    return testAutopilot;
  }
  function setSpeed(multiplier) {
    if (!alive || done) return speedMultiplier;
    speedMultiplier = autoEnabled && [1, 2, 4].includes(multiplier) ? multiplier : 1;
    notify();
    return speedMultiplier;
  }
  function manualTakeover() {
    if (autoEnabled || speedMultiplier !== 1) setAutopilot(false);
  }
  function setPaused(value) {
    if (!alive || done) return;
    paused = value;
    previous = performance.now();
    keys.clear();
    clearPointerInput();
    notify();
  }
  function finish(victory) {
    if (done || !alive) return;
    done = true;
    notify();
    onComplete({ victory, hull: Math.max(0, Math.round(player.hull)), kills, bosses, escaped: false, finalBossDefeated, recoveredDrops:[...recoveredDrops] });
  }
  function burst(x, y, color, count = 12, force = 1) {
    const limit = quality ? 150 : 45;
    for (let i = 0; i < count && particles.length < limit; i++) {
      const angle = visualRandom() * Math.PI * 2;
      const speed = (35 + visualRandom() * 155) * force;
      particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: .25 + visualRandom() * .4, color, size: 1.5 + visualRandom() * 2.3 });
    }
  }
  function bullet(data) {
    const side = data.friendly ? 'friendly' : 'hostile';
    if (projectileCounts[side] >= projectileLimits[side]) return false;
    bullets.push(data);
    projectileCounts[side]++;
    return true;
  }
  function enemyBullet(e, angle, type, damage = 8, speed = 210, offset = 0) {
    const x = e.surface ? e.x + Math.sin(angle) * e.r * .8 + Math.cos(angle) * offset : e.x + offset;
    const y = e.surface ? e.y + Math.cos(angle) * e.r * .8 - Math.sin(angle) * offset : e.y + e.r * .65;
    if(bullet({ x, y, vx: Math.sin(angle) * speed, vy: Math.cos(angle) * speed, type, friendly: false, damage: damage * enemyScale, r: type === 'missile' ? 6 : 4, life: 12 })) {e.shots=(e.shots||0)+1;hostileShotsFired++;}
  }
  function fire() {
    // Oldest ready weapon gets the next energy allocation. Reserving for it
    // prevents cheap rapid-fire guns from permanently starving a missile rack.
    const ready = weaponStates.filter(w => w.mode === 'auto' && w.damage > 0 && w.nextTick <= simTick && w.energyCost <= maxEnergy).sort((a, b) => a.nextTick - b.nextTick || a.index - b.index);
    // Self-charging specials are independent of the battery/projectile queues.
    // An energy-starved ordinary cannon must not block an armed EMP or beam.
    const independent=ready.filter(w=>w.energyCost===0&&['emp','sustained'].includes(w.behavior));
    for(const weapon of independent)emitWeapon(weapon);
    for (const weapon of ready.filter(w=>!independent.includes(w))) {
      if (player.energy + 1e-9 < weapon.energyCost) {
        if (stats.regen > 0) break;
        continue; // No recharge: spend remaining energy on any affordable gun.
      }
      if (!emitWeapon(weapon)) break;
    }
  }
  function emitWeapon(weapon) {
    const type = weapon.attackType;
    const offset = weaponStates.length > 1 ? (weapon.index / (weaponStates.length - 1) - .5) * 32 : 0;
    if (weapon.behavior === 'emp') {
      for (const b of bullets) if (!b.friendly && !b.dead) b.dead=true;
      for (const e of enemies) {
        if (e.dead || e.y+e.r<0 || e.y-e.r>H) continue;
        if (e.boss) { damageEnemy(e,{type,damage:weapon.damage,x:e.x,y:e.y}); if(!e.dead&&e.major){e.attackPhase='cooling';e.phaseUntil=elapsed+2;e.charge=0;} }
        else destroyEnemy(e,'emp');
      }
      if(pulseEffects.length<4)pulseEffects.push({x:player.x,y:player.y,life:.65});
      banner={title:'EMP 脉冲释放',subtitle:'敌弹已清除',until:elapsed+1.1};
      for(let i=bullets.length-1;i>=0;i--)if(bullets[i].dead){projectileCounts[bullets[i].friendly?'friendly':'hostile']--;bullets.splice(i,1);}
    } else if(weapon.behavior === 'sustained') {
      weapon.activeUntil=simTick+weapon.durationTicks;weapon.beamTick=simTick+1;
    } else if (!bullet({ x: player.x + offset, y: player.y + (type === 'missile' ? 4 : -29), vx: type === 'missile' ? offset * 2 : 0,
      vy: type === 'beam' ? -740 : type === 'kinetic' ? -640 : -340, type, friendly: true, weaponId: weapon.id,
      damage: weapon.damage, r: type === 'missile' ? 6 : 4, life: type === 'missile' ? 6 : 3 })) return false;
    player.energy = Math.max(0, player.energy - weapon.energyCost);
    weapon.nextTick = simTick + weapon.intervalTicks;
    weapon.shots++;
    sound({ type: 'weapon', attackType: type, weaponId: weapon.id, damage: weapon.damage, ...(weapon.behavior?{behavior:weapon.behavior}:{}) });
    return true;
  }
  function spawnWave() {
    const activePatrols=enemies.filter(e => !e.dead&&!e.boss&&!e.supply&&!e.surface).length;
    if ((finalEncounter&&bossesSpawned>0)||elapsed > duration - 4 || activePatrols >= patrolLimit) return;
    waveIndex++;
    const count = Math.min(patrolLimit-activePatrols,7,Math.min(5, 2 + Math.floor(danger / 2) + (waveIndex % 3))+waveExtra);
    patrolSpawned+=count;
    const center = 150 + random() * (W - 300);
    for (let i = 0; i < count; i++) {
      const special = waveIndex > 2 && i === 0 && waveIndex % 4 === 0;
      const modelId=special?['lancer','gunship','bomber'][(waveIndex/4-1)%3]:patrolModels[(waveIndex-1+i)%patrolModels.length],model=ENEMY_MODELS[modelId],type=model.attackType;
      const hp = ((special ? 55 : 22) + danger * 5) * enemyScale * model.hull;
      const x = clamp(center + (i - (count - 1) / 2) * 72, 55, W - 55);
      enemies.push({ x, y: -65 - Math.abs(i - (count - 1) / 2) * 38, baseX: x, r: special ? 22 : 17, hp, maxHp: hp, type, modelId, rank:enemyRank, defenseType:special?type:null, special, boss: false, age: 0, phase: random() * 6.28, speed: (48 + danger * 6 + random() * 18)*model.speed, shotAt: 1.1 + random() * 1.5, shots:0, dead: false,
        ...enemyDefense(special ? type : null, special ? 2 + danger * .5 : 0, special ? 24 + danger * 6 : 0), contactAt: 0, hitAt: -20 });
    }
  }
  function spawnSurfaceDefenders() {
    if (!environment.surface || elapsed > duration - 10 || finalBossDefeated || surfaceSpawned >= 6) return;
    // Additional ground support never replaces the regular flight formations.
    // Even an unarmed run spawns at least five patrol aircraft per ground unit.
    let available = Math.min(3 - enemies.filter(e => e.surface && !e.dead).length, 6 - surfaceSpawned, Math.floor(patrolSpawned / 5) - surfaceSpawned);
    if (available < 1) return;
    for (const patch of getSurfacePatches(environment, elapsed)) {
      if (patch.index < 0 || defendedPatches.has(patch.index)) continue;
      const bounds = patch.localSupport, localY = bounds.y + bounds.height * .5;
      if (patch.y + localY < -45) continue;
      if (patch.y + localY > -23) { defendedPatches.add(patch.index); continue; }
      const count = Math.min(available, difficulty >= 6 ? 2 : 1);
      defendedPatches.add(patch.index);
      for (let i = 0; i < count; i++) {
        const modelId = (patch.index + i) % 2 ? 'crawler' : 'turret', model = ENEMY_MODELS[modelId];
        const laneWidth = bounds.width / count;
        const left = bounds.x + i * laneWidth + 30, right = bounds.x + (i + 1) * laneWidth - 30;
        const localX = (left + right) / 2, hp = (24 + danger * 5) * enemyScale * model.hull;
        enemies.push({ x: patch.x + localX, y: patch.y + localY, r: 23, hp, maxHp: hp, type: model.attackType, modelId, rank: enemyRank,
          surface: true, patchIndex: patch.index, localX, localY, laneLeft: left, laneRight: Math.max(left, right),
          defenseType: null, special: false, boss: false, age: 0, phase: patch.index * 1.7 + i, speed: environment.scrollSpeed,
          shotAt: 2.2 + i * .8, shots: 0, charge: 0, dead: false, ...enemyDefense(null, 0, 0), contactAt: 0, hitAt: -20 });
        surfaceSpawned++;
      }
      available -= count;
      if (available < 1) break;
    }
  }
  function updateSurfaceEnemy(e) {
    const patch = getSurfacePatch(environment, e.patchIndex, elapsed);
    if (e.modelId === 'crawler') e.localX = (e.laneLeft + e.laneRight) / 2 + Math.sin(e.age * .65 + e.phase) * (e.laneRight - e.laneLeft) / 2;
    e.x = patch.x + e.localX; e.y = patch.y + e.localY;
    const canFire = e.y > 25 && e.y < Math.min(H - 190, player.y - 70);
    if (!canFire) { e.shotAt = Math.max(e.shotAt, e.age + .9); e.aimAngle = null; e.charge = 0; }
    else {
      if (e.age >= e.shotAt - .6) {
        e.aimAngle ??= aimEnemy(e, 1.15);
        e.charge = clamp(1 - (e.shotAt - e.age) / .6, 0, 1);
      }
      if (e.age >= e.shotAt) firePatrol(e);
    }
    e.turretAngle = e.aimAngle ?? aimEnemy(e, 1.15);
    if (e.y > H + 65) e.dead = true;
  }
  function spawnBoss() {
    let modelIndex=(bossesSpawned+Math.floor(random()*bossModels.length))%bossModels.length;
    while(spawnedBossModels.has(bossModels[modelIndex]))modelIndex=(modelIndex+1)%bossModels.length;
    const modelId=finalEncounter?'warden':majorBoss&&bossesSpawned===0?'siege':bossModels[modelIndex];spawnedBossModels.add(modelId);
    const model=ENEMY_MODELS[modelId],type=model.attackType;
    const hp = (610 + danger * 110 + bossesSpawned * 120) * enemyScale * (modelId==='warden'?1.85:modelId==='siege'?1.4:1);
    const e = { x: W / 2, y: -100, baseX: W / 2, r: modelId==='warden'?98:modelId==='siege'?80:62, major:!!model.major, final:!!model.final, combatPhase:1, attackPhase:model.major?'approach':null, phaseUntil:elapsed+3, beamX:W/2, beamWidth:modelId==='warden'?128:108, beamHitAt:0, hp, maxHp: hp, type, modelId, rank:enemyRank, defenseType:model.defenseType, name:model.name, boss: true, age: 0, phase: random() * 6.28, shotAt: 2.5, salvo: 0, shots:0, dead: false,
      ...enemyDefense(model.defenseType, 4 + danger, 100 + danger * 25, true), contactAt: 0, hitAt: -20 };
    if(e.final){e.armorReduction=6*defenseScale;e.antiAirReduction=6*defenseScale;e.antiAir=4;}
    enemies.push(e);
    bossesSpawned++;
    banner = { title: e.final?'归零者 · 航道防卫中枢':`侦测到${e.major?'重型旗舰':'精英舰船'} · ${bossesSpawned}/${bossCount}`, subtitle: `${model.name} · ${model.role} · ${type === 'beam' ? '护盾强化' : type === 'kinetic' ? '装甲强化' : '防空强化'}`, until: elapsed + 3.4 };
  }
  function aimEnemy(e,limit=.8) {return clamp(Math.atan2(player.x-e.x,Math.max(30,player.y-e.y)),-limit,limit);}
  function firePatrol(e) {
    const model=ENEMY_MODELS[e.modelId],angle=e.aimAngle??aimEnemy(e),damage=(5+danger)*model.damage;
    const speed=e.type==='missile'?155:model.pattern==='heavy'?250:195;
    if(model.pattern==='twin'||model.pattern==='missile-pair') {
      const barrels=difficulty>=9?[-3,-1,1,3]:difficulty>=5?[-1,0,1]:[-1,1];
      for(const side of barrels)enemyBullet(e,angle+side*.055,e.type,damage,speed,side*9);
    }else if(model.pattern==='fan') {
      const width=1+waveExtra;
      for(let i=-width;i<=width;i++)enemyBullet(e,angle+i*.2,e.type,damage,speed);
    }else enemyBullet(e,angle,e.type,damage,speed);
    e.shotAt=e.age+(model.interval-Math.min(.65,danger*.12))*fireIntervalScale;e.charge=0;e.aimAngle=null;
  }
  function fireBoss(e) {
    const model=ENEMY_MODELS[e.modelId],aim=e.aimAngle??aimEnemy(e,1.3),damage=8+danger;
    const accelerated=(danger>3?.85:1)*fireIntervalScale;
    e.salvo++;
    switch(model.pattern) {
      case 'prism': {
        const width=(e.salvo%3===0?3:1)+bossFanExtra;
        for(let i=-width;i<=width;i++)enemyBullet(e,aim+i*.18,e.type,damage,200+danger*8);
        e.shotAt=e.age+1.3*accelerated;break;
      }
      case 'bastion':
        if(e.salvo%3===0){for(let i=-2-bossFanExtra;i<=2+bossFanExtra;i++)enemyBullet(e,aim+i*.19,e.type,damage,185+danger*8);}
        else for(const side of [-1,1])enemyBullet(e,aim+side*.06,e.type,damage*1.2,215+danger*8,side*21);
        e.shotAt=e.age+1.65*accelerated;break;
      case 'hive': {
        const width=(e.salvo%3===0?2:1)+bossFanExtra;
        for(let i=-width;i<=width;i++)enemyBullet(e,aim+i*.23,e.type,damage*.85,165+danger*5);
        e.shotAt=e.age+1.8*accelerated;break;
      }
      case 'lance':
        for(let i=-1-bossFanExtra;i<=1+bossFanExtra;i++)enemyBullet(e,aim+i*.055,e.type,damage*1.6,285+danger*5);
        e.shotAt=e.age+2.2*accelerated;break;
      case 'arsenal': {
        const side=e.salvo%2?1:-1;
        for(let i=-1-bossFanExtra;i<=1+bossFanExtra;i++)enemyBullet(e,aim+i*.15,e.type,damage*.9,175+danger*5,side*33);
        e.shotAt=e.age+1.5*accelerated;break;
      }
      case 'scythe': {
        const sweep=Math.sin(e.salvo*.6)*.55;
        for(let i=-1-bossFanExtra;i<=1+bossFanExtra;i++)enemyBullet(e,sweep+i*.19,e.type,damage*.7,205+danger*5);
        e.shotAt=e.age+.95*accelerated;break;
      }
    }
    e.charge=0;e.aimAngle=null;
  }
  function spawnCourier() {
    supplySpawned=true;
    const model=ENEMY_MODELS.courier,hp=(70+danger*10)*enemyScale;
    const equipment=['beam_green','cannon_green','shield_green','reactor_green','emp'];
    const cargo=['ore_titanium','superconducting_coil','nav_chip'];
    const pool=(featureSeed>>>16)%3===0?cargo:equipment;
    const dropType=pool[(featureSeed>>>20)%pool.length];
    enemies.push({x:W/2,y:-60,baseX:W/2,r:25,hp,maxHp:hp,type:model.attackType,modelId:'courier',rank:enemyRank,defenseType:null,special:false,supply:true,dropType,boss:false,age:0,phase:0,speed:74,shotAt:Infinity,shots:0,dead:false,...enemyDefense(null,0,0),contactAt:0,hitAt:-20});
    banner={title:'发现补给运输机',subtitle:'击毁后回收装备或货物',until:elapsed+2.5};
  }
  function destroyEnemy(e,cause='weapon') {
    if(e.dead)return;
    e.dead=true;kills++;
    if(e.surface && surfaceWrecks.length < 6) surfaceWrecks.push({patchIndex:e.patchIndex,x:e.localX,y:e.localY});
    if(e.boss){bosses++;shake=3.5;if(e.final)finalBossDefeated=true;banner={title:e.final?'归零者已停止运转':e.major?'重型旗舰已击毁':'精英舰船已击毁',subtitle:e.final?'航道封锁解除':'继续突破封锁',until:elapsed+2.5};}
    sound({type:'explosion',boss:!!e.boss,modelId:e.modelId,cause});
    burst(e.x,e.y,e.boss?'#ffb46e':'#8cced9',e.boss?45:15,e.boss?1.8:1);
    if(e.supply){
      pickups.push({x:e.x,y:e.y,type:'equipment',itemType:e.dropType,life:15});
      banner={title:'补给舱已脱落',subtitle:CATALOG[e.dropType]?.name||'待回收物品',until:elapsed+2};
    }else if(e.boss||random()<.19)pickups.push({x:e.x,y:e.y,type:e.boss?'hull':'energy',life:9});
  }
  function damageEnemy(e,attack) {
    if(e.dead)return;
    const hit=resolveHit(e,{...attack,damage:attack.damage*(e.major&&e.attackPhase==='cooling'?1.5:1)});
    e.hp=hit.hull;e.shield=hit.shield;e.hitAt=elapsed;
    burst(attack.x??e.x,attack.y??e.y,palette[attack.type],3,.5);
    if(e.hp<=0)destroyEnemy(e);
  }
  function visibleHazards(){return enemies.filter(e=>e.major&&!e.dead&&['charging','locked','firing'].includes(e.attackPhase)).map(e=>({x:e.beamX,y:e.y+45,width:e.beamWidth,phase:e.attackPhase,timeToFire:e.attackPhase==='firing'?0:Math.max(0,e.phaseUntil-elapsed)+(e.attackPhase==='charging'?1:0)}));}
  function updateSiege(e) {
    if(e.final&&e.combatPhase===1&&e.hp<=e.maxHp*.5){
      e.combatPhase=2;
      banner={title:'归零者 · 核心过载',subtitle:'散热阶段追加侧翼弹幕',until:elapsed+2.8};
    }
    const overdrive=e.final&&e.combatPhase===2;
    const chargeTime=e.final?(overdrive?1.35:1.7):1.4,lockTime=e.final?1.2:1,fireTime=e.final?1.3:1.1,coolTime=e.final?(overdrive?2.8:3.2):2.7;
    if(e.attackPhase==='charging'){e.beamX=clamp(player.x,80,W-80);e.charge=clamp(1-(e.phaseUntil-elapsed)/chargeTime,0,1);}
    if(elapsed>=e.phaseUntil){
      if(e.attackPhase==='approach'||e.attackPhase==='cooling'){e.attackPhase='charging';e.phaseUntil=elapsed+chargeTime;e.beamX=player.x;e.charge=0;}
      else if(e.attackPhase==='charging'){e.attackPhase='locked';e.phaseUntil=elapsed+lockTime;e.charge=1;}
      else if(e.attackPhase==='locked'){e.attackPhase='firing';e.phaseUntil=elapsed+fireTime;e.beamHitAt=elapsed;e.shots++;sound({type:'weapon',attackType:'beam',behavior:'boss-beam'});}
      else if(e.attackPhase==='firing'){
        e.attackPhase='cooling';e.phaseUntil=elapsed+coolTime;e.charge=0;
        // Side batteries fire only after the main beam ends, preserving a clear
        // escape lane during its warning and firing phases.
        if(overdrive)for(const side of [-1,1])for(let i=-1;i<=1;i++)enemyBullet(e,side*.32+i*.16,'kinetic',6+danger*.8,175,side*72);
      }
    }
    if(e.attackPhase==='firing'&&elapsed+1e-9>=e.beamHitAt){
      e.beamHitAt+=.22;
      if(player.y>e.y+30&&Math.abs(player.x-e.beamX)<e.beamWidth/2+12)damagePlayer({x:player.x,y:player.y,type:'beam',damage:(14+danger*2)*enemyScale});
    }
  }
  function updateSustainedWeapons(){
    for(const w of weaponStates){
      if(w.behavior!=='sustained'||w.mode==='off'||w.activeUntil<simTick||simTick<w.beamTick)continue;
      w.beamTick+=w.beamTickInterval;
      for(const e of enemies)if(!e.dead&&e.y+e.r>=0&&e.y-e.r<player.y-25&&Math.abs(e.x-player.x)<w.width/2+e.r*.7)damageEnemy(e,{type:w.attackType,damage:w.damage,x:e.x,y:e.y});
    }
  }
  function enemyDefense(type, reduction, capacity, boss = false) {
    // Ordinary fighters deliberately have zero reduction. These same fields
    // can be configured for later encounters without changing damage rules.
    const shield = type === 'beam' ? capacity * enemyScale : 0;
    return { shield, maxShield: shield, shieldReduction: type === 'beam' ? reduction * defenseScale : 0,
      armorReduction: type === 'kinetic' ? reduction * defenseScale : 0, antiAirReduction: type === 'missile' ? reduction * defenseScale : 0,
      antiAir: type === 'missile' ? (boss ? 6 : 2) : 0, antiAirAt: 0 };
  }
  function intercept(defender, b) {
    if (b.type !== 'missile' || defender.antiAir <= 0 || elapsed < defender.antiAirAt || Math.hypot(b.x - defender.x, b.y - defender.y) >= (defender === player ? 115 : defender.r + 55)) return false;
    defender.antiAirAt = elapsed + Math.max(.18, 1.4 - defender.antiAir / 40);
    b.dead = true;
    if (defender === player) intercepted++;
    if (interceptEffects.length < 24) interceptEffects.push({ x: defender.x, y: defender.y, toX: b.x, toY: b.y, life: .18 });
    burst(b.x, b.y, '#c8a8ff', 7, .5);
    return true;
  }
  function damagePlayer(b) {
    const hit = resolveHit(player, b);
    player.hull = hit.hull;
    player.shield = hit.shield;
    incomingHits++;incomingDamage+=Math.max(0,Number(b.damage)||0);
    player.hitAt = elapsed;
    shake = Math.min(4, hit.hullDamage > 0 ? 4 : 1.6);
    flash = hit.hullDamage > 0 ? .14 : .05;
    burst(b.x, b.y, hit.hullDamage > 0 ? '#ff857b' : '#7cf5ee', 7, .6);
    if (hit.hullDamage + hit.shieldDamage > 0) sound({ type: 'impact', attackType: b.type, damage: hit.hullDamage + hit.shieldDamage, hullDamage: hit.hullDamage, shieldDamage: hit.shieldDamage });
    if (player.hull <= 0) finish(false);
  }

  function tick(dt) {
    simTick++;
    elapsed = simTick * STEP;
    shake = Math.max(0, shake - dt * 15);
    flash = Math.max(0, flash - dt);
    if (autoEnabled) {
      if (!aiPlan || simTick % autopilotDecisionTicks(aiLevel,testAutopilot) === 1) {
        aiPlan = planAutopilot({ level: aiLevel, testAutopilot, player, enemies: enemies.filter(e => !e.dead && e.y + e.r >= 0 && e.y - e.r <= H), bullets: bullets.filter(b => !b.dead && !b.friendly && b.y >= 0 && b.y <= H && b.x >= 0 && b.x <= W), hazards:visibleHazards(), pickups: pickups.filter(p => p.life > 0 && p.y >= 0 && p.y <= H), stats, speed, width: W, height: H, tick: simTick, previous: aiPlan });
        // Keep a cleared, locked beam lane as a movement barrier. Without this
        // clamp a fast ship could resume target alignment and cross back into
        // the beam between the planner's observations.
        for(const hazard of visibleHazards()){
          if(!['locked','firing'].includes(hazard.phase)||player.y<hazard.y-25)continue;
          const left=hazard.x-hazard.width/2-32,right=hazard.x+hazard.width/2+32;
          const safeX=player.x<=left&&aiPlan.x>left?left:player.x>=right&&aiPlan.x<right?right:null;
          if(safeX!==null){aiPlan={...aiPlan,x:safeX,path:[{x:safeX,y:aiPlan.y}],decision:'保持轴炮安全航道'};}
        }
        aiDecision = aiPlan.decision;
      }
      target = { x: clamp(aiPlan.x, 32, W - 32), y: clamp(aiPlan.y, 55, H - 45) };
    }
    const dx = Number(keys.has('d') || keys.has('arrowright')) - Number(keys.has('a') || keys.has('arrowleft'));
    const dy = Number(keys.has('s') || keys.has('arrowdown')) - Number(keys.has('w') || keys.has('arrowup'));
    if (!autoEnabled && (dx || dy)) {
      target = null;
      const norm = dx && dy ? Math.SQRT1_2 : 1;
      player.x += dx * speed * norm * dt;
      player.y += dy * speed * norm * dt;
    } else if (target) {
      const distance = Math.hypot(target.x - player.x, target.y - player.y);
      const fraction = distance > 1 ? Math.min(1, speed * dt / distance) : 1;
      player.x += (target.x - player.x) * fraction;
      player.y += (target.y - player.y) * fraction;
    }
    player.x = clamp(player.x, 32, W - 32);
    player.y = clamp(player.y, 55, H - 45);
    player.energy = Math.min(maxEnergy, player.energy + Math.max(0, stats.regen || 0) * dt);
    if (elapsed - player.hitAt > 3.6) player.shield = Math.min(maxShield, player.shield + (2 + maxShield * .025) * dt);
    fire();
    if(supplyRun&&!supplySpawned&&elapsed>=7)spawnCourier();
    if (elapsed >= spawnAt) { spawnWave(); spawnAt = elapsed + waveInterval; }
    spawnSurfaceDefenders();
    if (bossesSpawned === 0 && elapsed >= (finalEncounter?8:16)) spawnBoss();
    if (bossCount === 2 && bossesSpawned === 1 && elapsed >= 39 && !enemies.some(e => e.boss && !e.dead)) spawnBoss();
    for (const e of enemies) {
      if (e.dead) continue;
      e.age += dt;
      const model=ENEMY_MODELS[e.modelId];
      const chargeTime=e.modelId==='lance'?.6:e.modelId==='lancer'?.4:0;
      if(chargeTime&&e.age>=e.shotAt-chargeTime&&e.age<e.shotAt) {
        if(e.aimAngle==null)e.aimAngle=aimEnemy(e,e.boss?1.3:.8);
        e.charge=clamp(1-(e.shotAt-e.age)/chargeTime,0,1);
      }
      if (e.surface) updateSurfaceEnemy(e);
      else if (e.boss) {
        const desiredY = Math.min(145, H * .2);
        e.y += (desiredY - e.y) * Math.min(1, dt * 1.7);
        const movement=bossMovement[e.modelId];
        e.x = W / 2 + Math.sin(e.age * movement[0] + e.phase) * movement[1];
        if(e.major){updateSiege(e);if(done||!alive)return;}
        else if (e.age >= e.shotAt && e.y > 60) fireBoss(e);
      } else {
        e.y += e.speed * dt;
        e.x = clamp(e.baseX + Math.sin(e.age * model.frequency + e.phase) * (e.special ? model.weave*1.2 : model.weave),26,W-26);
        if (e.age >= e.shotAt && e.y > 10 && e.y < H - 180) firePatrol(e);
        if (e.y > H + 65) e.dead = true;
      }
      if (!e.surface && elapsed >= e.contactAt && Math.hypot(e.x - player.x, e.y - player.y) < e.r + 15) {
        e.contactAt = elapsed + .6;
        damagePlayer({ x: player.x, y: player.y, type: 'kinetic', damage: (e.boss ? 23 : 13) * enemyScale });
        if (done || !alive) return;
        if (!e.boss) { if(e.supply)destroyEnemy(e,'collision');else{e.dead = true; sound({ type: 'explosion', boss: false, modelId: e.modelId, cause: 'collision' }); burst(e.x, e.y, '#ffaf83', 14);} }
      }
    }
    updateSustainedWeapons();
    for (const b of bullets) {
      if (b.dead) continue;
      b.life -= dt;
      if (b.type === 'missile') {
        const aim = b.friendly ? enemies.find(e => !e.dead && e.y < b.y + 30) : player;
        if (aim) {
          const desiredVx = clamp((aim.x - b.x) * 3, -220, 220);
          b.vx += (desiredVx - b.vx) * dt * (b.friendly ? 4 : .8);
        }
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.life <= 0 || b.y < -100 || b.y > H + 100 || b.x < -80 || b.x > W + 80) { b.dead = true; continue; }
      if (b.friendly) {
        if (b.type === 'missile' && enemies.some(e => !e.dead && intercept(e, b))) continue;
        for (const e of enemies) {
          if (e.dead || Math.abs(b.y - e.y) > e.r + 10 || Math.abs(b.x - e.x) > e.r + 8) continue;
          if (Math.hypot(b.x - e.x, b.y - e.y) > e.r + b.r) continue;
          b.dead = true;
          damageEnemy(e,b);
          break;
        }
      } else {
        const distance = Math.hypot(b.x - player.x, b.y - player.y);
        if (intercept(player, b)) continue;
        if (distance < b.r + 12) { b.dead = true; damagePlayer(b); if (done || !alive) return; }
      }
    }
    for (const p of pickups) {
      p.life -= dt;
      if(p.life<=0)continue;
      p.y += (p.type==='equipment'?100:65) * dt;
      const distance = Math.hypot(player.x - p.x, player.y - p.y);
      if (distance < (p.type==='equipment'?230:120)) { p.x += (player.x - p.x) * dt * 3; p.y += (player.y - p.y) * dt * 3; }
      if (distance < 26) {
        if(p.type==='equipment'){recoveredDrops.push(p.itemType);banner={title:'已回收补给',subtitle:CATALOG[p.itemType]?.name||'装备货物',until:elapsed+2.3};sound({type:'recovery',itemType:p.itemType});}
        else if (p.type === 'hull') player.hull = Math.min(maxHull, player.hull + 12);
        else player.energy = Math.min(maxEnergy, player.energy + 18);
        burst(p.x, p.y, p.type === 'hull' ? '#a5e5ab' : '#a899ed', 8, .5);
        p.life = 0;
      }
    }
    for (const p of particles) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - dt; p.vy *= 1 - dt; }
    for (const effect of interceptEffects) effect.life -= dt;
    for(const effect of pulseEffects)effect.life-=dt;
    for(let i=pulseEffects.length-1;i>=0;i--)if(pulseEffects[i].life<=0)pulseEffects.splice(i,1);
    for (let i = bullets.length - 1; i >= 0; i--) if (bullets[i].dead) { projectileCounts[bullets[i].friendly ? 'friendly' : 'hostile']--; bullets.splice(i, 1); }
    for (let i = interceptEffects.length - 1; i >= 0; i--) if (interceptEffects[i].life <= 0) interceptEffects.splice(i, 1);
    for (let i = enemies.length - 1; i >= 0; i--) if (enemies[i].dead) enemies.splice(i, 1);
    for (let i = particles.length - 1; i >= 0; i--) if (particles[i].life <= 0) particles.splice(i, 1);
    for (let i = pickups.length - 1; i >= 0; i--) if (pickups[i].life <= 0 || pickups[i].y > H + 30) pickups.splice(i, 1);
    if (!done && (finalEncounter?finalBossDefeated:elapsed >= duration && bosses >= bossCount) && enemies.length === 0 && !pickups.some(p=>p.type==='equipment'&&p.life>0)) finish(true);

  }

  function polygon(points, fill, stroke) {
    ctx.beginPath();
    points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.2; ctx.stroke(); }
  }
  function drawPlayer() {
    ctx.save(); ctx.translate(player.x, player.y);
    if (elapsed - player.hitAt < .12) ctx.globalAlpha = .7;
    drawPlayerShip(ctx,appearance,{detail:quality,thrust:.85+Math.sin(elapsed*38)*.15});
    if (player.shield > 0) {
      ctx.globalAlpha = .1 + player.shield / Math.max(1, maxShield) * .25;
      ctx.strokeStyle = '#83f1eb'; ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.ellipse(0, -5, 42, 54, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = '#9effe2'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(player.x, player.y, 3.5, 0, Math.PI * 2); ctx.stroke();
  }
  function drawEnemy(e) {
    ctx.save();ctx.translate(e.x,e.y);
    if(elapsed-e.hitAt<.08)ctx.globalAlpha=.7;
    drawEnemyHull(ctx,e,{elapsed,quality});
    if(e.boss) {
      const color=ENEMY_RANKS[e.rank].color,barY=-82;
      ctx.fillStyle='#0b1522';ctx.fillRect(-66,barY,132,4);
      ctx.fillStyle=color;ctx.fillRect(-66,barY,132*Math.max(0,e.hp/e.maxHp),4);
      if(e.shield>0){ctx.fillStyle='#7cf5ee';ctx.fillRect(-66,barY-6,132*e.shield/e.maxShield,2);}
    }
    ctx.restore();
  }
  function draw() {
    if (!alive) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#040b13'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(viewport.scale, 0, 0, viewport.scale, viewport.x, viewport.y);
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
    ctx.save();
    if (shake > 0 && quality) ctx.translate(Math.sin(elapsed * 117) * shake * .5, Math.cos(elapsed * 91) * shake * .5);
    drawBattleEnvironment(ctx, environment, elapsed, { width: W, height: H, quality, stars });
    for (const wreck of surfaceWrecks) {
      const patch = getSurfacePatch(environment, wreck.patchIndex, elapsed), x = patch.x + wreck.x, y = patch.y + wreck.y;
      if (y < -40 || y > H + 40) continue;
      ctx.fillStyle = '#0b1118a0'; ctx.beginPath(); ctx.ellipse(x, y, 30, 20, .3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#343b3c'; ctx.fillRect(x - 14, y - 9, 18, 14); ctx.fillRect(x + 7, y - 3, 9, 11);
      ctx.strokeStyle = '#654d3b'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - 9, y - 12); ctx.lineTo(x + 4, y + 6); ctx.stroke();
    }
    for (const e of enemies) if (e.surface && !e.dead) drawEnemy(e);
    if (environment.surface) {
      ctx.fillStyle = '#03091138';
      for (const e of enemies) if (!e.surface && !e.dead) {
        ctx.beginPath(); ctx.ellipse(e.x + 20, e.y + 28, e.r * .85, e.r * .42, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.beginPath(); ctx.ellipse(player.x + 20, player.y + 28, 26, 13, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = '#73909d22'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(20, H); ctx.moveTo(W - 20, 0); ctx.lineTo(W - 20, H); ctx.stroke();
    for (let y = elapsed * 25 % 60; y < H; y += 60) {
      ctx.fillStyle = '#7895a544'; ctx.fillRect(20, y, 7, 1); ctx.fillRect(W - 27, y, 7, 1);
    }
    for (const p of pickups) {
      if(p.type==='equipment'){const def=CATALOG[p.itemType],cargo=def?.cargoOnly;ctx.save();ctx.translate(p.x,p.y);ctx.strokeStyle=cargo?'#d6a9ff':'#81d7ef';ctx.fillStyle='#0c243a';ctx.lineWidth=2;ctx.fillRect(-17,-17,34,34);ctx.strokeRect(-17,-17,34,34);ctx.fillStyle=ctx.strokeStyle;ctx.font='bold 15px system-ui';ctx.textAlign='center';ctx.fillText(cargo?'货':'装',0,5);ctx.font='12px system-ui';ctx.fillText(def?.name||'补给',0,-25);ctx.restore();continue;}
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(elapsed * .8);
      ctx.fillStyle = p.type === 'hull' ? '#a5e5ab' : '#b6a4ec'; ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = 1; ctx.strokeRect(-8, -8, 16, 16); ctx.fillRect(-3, -3, 6, 6); ctx.restore();
    }
    for(const hazard of visibleHazards()){
      const firing=hazard.phase==='firing',locked=hazard.phase==='locked';
      ctx.fillStyle=firing?'#ff947c80':locked?'#ef846726':'#e9c97812';ctx.fillRect(hazard.x-hazard.width/2,hazard.y,hazard.width,H-hazard.y);
      ctx.strokeStyle=firing?'#ffe5ca':locked?'#ffad89':'#d4c18a';ctx.lineWidth=firing?3:1.5;ctx.setLineDash(firing?[]:[9,8]);
      ctx.strokeRect(hazard.x-hazard.width/2,hazard.y,hazard.width,H-hazard.y);ctx.setLineDash([]);
      if(firing){ctx.fillStyle='#ffe8c9a0';ctx.fillRect(hazard.x-12,hazard.y,24,H-hazard.y);}
      ctx.font='bold 15px system-ui';ctx.textAlign='center';ctx.fillStyle=locked?'#ffb591':'#e9d2a3';ctx.fillText(firing?'轴炮照射':locked?'航道锁定':'轴炮蓄力',hazard.x,H-105);
    }
    for (const e of enemies) if (!e.surface && !e.dead) drawEnemy(e);
    for(const w of weaponStates)if(w.behavior==='sustained'&&w.mode!=='off'&&w.activeUntil>simTick){
      ctx.fillStyle='#e3647e24';ctx.fillRect(player.x-w.width/2,0,w.width,Math.max(0,player.y-25));
      ctx.fillStyle='#fa7dabb0';ctx.fillRect(player.x-w.width*.23,0,w.width*.46,Math.max(0,player.y-25));
      ctx.fillStyle='#fff1eae6';ctx.fillRect(player.x-5,0,10,Math.max(0,player.y-25));
    }
    for(const p of pulseEffects){ctx.globalAlpha=p.life/.65;ctx.strokeStyle='#96eaf5';ctx.lineWidth=5;ctx.beginPath();ctx.arc(p.x,p.y,25+(1-p.life/.65)*1120,0,Math.PI*2);ctx.stroke();ctx.globalAlpha=1;}

    for (const b of bullets) {
      ctx.strokeStyle = palette[b.type]; ctx.fillStyle = palette[b.type];
      if (b.type === 'beam') {
        ctx.lineWidth = b.friendly ? 3 : 3.5;
        ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - b.vx * .02, b.y - b.vy * .023); ctx.stroke();
        if (quality && b.friendly) { ctx.lineWidth = 8; ctx.strokeStyle = '#7cf5ee18'; ctx.stroke(); }
        // Two visible cores remain one logical attack and one reduction check.
        if (b.friendly) {
          ctx.strokeStyle = '#cffff2'; ctx.lineWidth = 1;
          ctx.beginPath();
          for (const offset of [-2, 2]) { ctx.moveTo(b.x + offset, b.y); ctx.lineTo(b.x + offset, b.y + 17); }
          ctx.stroke();
        }
      } else if (b.type === 'kinetic') {
        ctx.beginPath(); ctx.ellipse(b.x, b.y, 3, b.friendly ? 5 : 4, 0, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(Math.atan2(b.vy, b.vx) + Math.PI / 2);
        polygon([[-4, 4], [0, -7], [4, 4]], palette.missile);
        ctx.fillStyle = '#ffd4a6'; ctx.fillRect(-1.5, 4, 3, 9 + Math.sin(elapsed * 30) * 3); ctx.restore();
      }
    }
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
    drawPlayer();
    for (const effect of interceptEffects) {
      ctx.globalAlpha = Math.min(1, effect.life / .12);
      ctx.strokeStyle = '#d5b8ff'; ctx.lineWidth = 1.7;
      ctx.beginPath(); ctx.moveTo(effect.x, effect.y); ctx.lineTo(effect.toX, effect.toY); ctx.stroke();
      ctx.beginPath(); ctx.arc(effect.toX, effect.toY, 4 + (1 - effect.life / .18) * 16, 0, Math.PI * 2); ctx.stroke();
    }
    for (const p of particles) { ctx.globalAlpha = Math.min(1, p.life * 3); ctx.fillStyle = p.color; ctx.fillRect(p.x, p.y, p.size, p.size); }
    ctx.globalAlpha = 1;
    if (elapsed < banner.until) {
      const alpha = Math.min(1, (banner.until - elapsed) * 2);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#07121dbb'; ctx.fillRect(70, H * .34 - 33, W - 140, 83);
      ctx.strokeStyle = '#8fe9d74a'; ctx.beginPath(); ctx.moveTo(80, H * .34 - 33); ctx.lineTo(W - 80, H * .34 - 33); ctx.stroke();
      ctx.textAlign = 'center'; ctx.font = '500 22px system-ui, sans-serif'; ctx.fillStyle = '#dfefe9'; ctx.fillText(banner.title, W / 2, H * .34);
      ctx.font = '13px system-ui, sans-serif'; ctx.fillStyle = '#8da9b3'; ctx.fillText(banner.subtitle, W / 2, H * .34 + 26);
      ctx.globalAlpha = 1;
    }
    if (elapsed < 8) {
      ctx.font = '13px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#9cb7be';
      ctx.fillText(autoEnabled ? `AI ${aiLevel} / 自动驾驶` : '手动驾驶', W / 2, H - 23);
    }
    if (weaponStates.some(w=>w.mode==='auto'&&w.energyCost>0) && (maxEnergy < 1 || player.energy < .8)) {
      ctx.font = '13px system-ui'; ctx.textAlign = 'center'; ctx.fillStyle = '#e4b976'; ctx.fillText(maxEnergy < 1 ? '未安装电池 · 武器缺少能源' : '能源不足 · 等待充能', W / 2, H - 45);
    }
    ctx.restore();
    if (flash > 0) { ctx.fillStyle = `rgba(230,94,91,${flash * .65})`; ctx.fillRect(0, 0, W, H); }
    if (paused) {
      ctx.fillStyle = '#06101cbb'; ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center'; ctx.fillStyle = '#e1ece8'; ctx.font = '500 32px system-ui'; ctx.fillText('航行暂停', W / 2, H / 2 - 10);
      ctx.fillStyle = '#99b0bb'; ctx.font = '15px system-ui'; ctx.fillText('模拟已暂停', W / 2, H / 2 + 27);
    }
    ctx.restore();
  }
  function loop(now) {
    if (!alive) return;
    const realDt = Math.min(.1, Math.max(0, (now - previous) / 1000));
    previous = now;
    if (!paused && !done) {
      accumulator = Math.min(accumulator + realDt * speedMultiplier, STEP * MAX_STEPS_PER_FRAME);
      let steps = 0;
      while (accumulator + 1e-9 >= STEP && steps < MAX_STEPS_PER_FRAME && alive && !done && !paused) {
        accumulator = Math.max(0, accumulator - STEP);
        tick(STEP);
        steps++;
      }
    }
    if (alive && !done && now - lastUpdateWall >= 100) { lastUpdateWall = now; notify(); }
    draw();
    if (alive && !done) raf = requestAnimationFrame(loop);
  }
  function keyDown(event) {
    if (!alive || done || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.isComposing || (event.target !== canvas && (event.target?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target?.tagName)
      || event.target?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]')))) return;
    const key = event.key.toLowerCase();
    // Equipment buttons keep native Enter/Space activation. Flight shortcuts
    // remain available after clicking them; Tab handles control navigation.
    if (event.target !== canvas && [' ', 'enter'].includes(key) && (['BUTTON', 'A'].includes(event.target?.tagName)
      || event.target?.closest?.('button, a, [role="button"], [role="slider"]'))) return;
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'w', 'a', 's', 'd', 'escape', 'p'].includes(key)) event.preventDefault();
    if ((key === 'p' || key === 'escape') && !event.repeat) { setPaused(!paused); return; }
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(key)) manualTakeover();
    keys.add(key);
  }
  function keyUp(event) { keys.delete(event.key.toLowerCase()); }
  function pointerPoint(event) {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / W, rect.height / H);
    const xOffset = (rect.width - W * scale) / 2, yOffset = (rect.height - H * scale) / 2;
    return { x: clamp((event.clientX - rect.left - xOffset) / scale, 32, W - 32), y: clamp((event.clientY - rect.top - yOffset) / scale, 55, H - 45) };
  }
  function pointerDown(event) {
    if (!alive || done || event.isPrimary === false || (event.button !== undefined && event.button !== 0)
      || (pointerId !== null && pointerId !== event.pointerId)) return;
    event.preventDefault();
    canvas.focus({ preventScroll: true });
    manualTakeover();
    if (paused) { setPaused(false); return; }
    dragging = true;
    pointerId = event.pointerId;
    target = pointerPoint(event);
    canvas.setPointerCapture?.(event.pointerId);
  }
  function pointerMove(event) { if (dragging && event.pointerId === pointerId) target = pointerPoint(event); }
  function clearPointerInput() {
    const captured = pointerId;
    dragging = false;
    target = null;
    pointerId = null;
    // Reset ownership before releasing capture; browsers may dispatch its loss synchronously.
    try { if (captured !== null && canvas.hasPointerCapture?.(captured)) canvas.releasePointerCapture?.(captured); } catch { /* The browser may already have released it. */ }
  }
  function pointerUp(event) {
    if (event.pointerId !== pointerId) return;
    clearPointerInput();
  }
  function visibilityChange() {
    if (document.hidden && !paused) { autoPaused = true; setPaused(true); }
    else if (!document.hidden && autoPaused) { autoPaused = false; previous = performance.now(); }
  }
  function blur() { keys.clear(); clearPointerInput(); if (!paused) setPaused(true); }
  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);
  window.addEventListener('blur', blur);
  canvas.addEventListener('pointerdown', pointerDown);
  canvas.addEventListener('pointermove', pointerMove);
  canvas.addEventListener('pointerup', pointerUp);
  canvas.addEventListener('pointercancel', pointerUp);
  canvas.addEventListener('lostpointercapture', pointerUp);
  document.addEventListener('visibilitychange', visibilityChange);
  const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  observer?.observe(canvas);
  window.addEventListener('resize', resize);
  resize();
  notify();
  raf = requestAnimationFrame(loop);
  return {
    pause: () => setPaused(true),
    resume: () => setPaused(false),
    setAutopilot,
    setTestAutopilot,
    setSpeed,
    updateLoadout,
    manualFire,
    snapshot,
    setQuality(value) { if (!alive || done) return; quality = value !== false && value !== 'low'; resize(); },
    destroy() {
      if (!alive) return;
      alive = false;
      cancelAnimationFrame(raf);
      observer?.disconnect();
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      window.removeEventListener('blur', blur);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', pointerDown);
      canvas.removeEventListener('pointermove', pointerMove);
      canvas.removeEventListener('pointerup', pointerUp);
      canvas.removeEventListener('pointercancel', pointerUp);
      canvas.removeEventListener('lostpointercapture', pointerUp);
      document.removeEventListener('visibilitychange', visibilityChange);
      keys.clear();
      clearPointerInput();
    }
  };
}
