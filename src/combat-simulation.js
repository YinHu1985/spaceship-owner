import { escortPilots, escortStation, fleetPressure } from './combat-fleet.js';
import { applyEscortPolicy, createTacticalFleet, tacticalOrders } from './combat-tactics.js';
import { validPolicy } from './fleet-formation.js';
import { rollHullParts } from './fleet-rules.js';
import { armEnemy, hostilePower } from './enemy-loadouts.js';
import { createHullController } from './combat-hulls.js';
import { abilityProfile } from './hull-abilities.js';
import { createPhaseProjector } from './combat-projections.js';
import { CATALOG } from './catalog.js';
import { createPointDefense, validPointDefenses } from './combat-point-defense.js';
import { createCombatPower, flightSpeedFor } from './combat-power.js';
import { SYSTEM_POWER_COSTS } from './system-models.js';
import { clusterFragments } from './combat-attachments.js';
import { outsideIn, volleyAngles, shotVector, validAttachments, commitVolley, energyDue } from './combat-volley.js';
import { createArenaCombat, ARENA_DAMAGE_SCALE, ARENA_HIT_RADIUS } from './arena-combat.js';
import { fitBossParts, disablePart, recoverPart } from './boss-parts.js';
import { moveBoss, fireCommander, fireOccupationRow, fireStationRow } from './combat-bosses.js';
import { createMissileSalvo, MISSILE_GAP_TICKS } from './missile-salvo.js';
import { createMissileTrails } from './missile-trails.js';
import { auxiliaryStats, escortPlan, moveAuxiliary } from './combat-auxiliaries.js';
import { SURVIVAL_TICKS, updateSurvival } from './combat-survival.js';
import { planAutopilot, autopilotDecisionTicks, beamClearance } from './autopilot.js';
import { resolveHit } from './combat-damage.js';
import { getSectorInfo, getDifficultyInfo } from './campaign.js';
import { ENEMY_MODELS, getEnemyModel, getEnemyRank } from './enemy-types.js';
import { spawnWild, updateWild, wildHazards, distanceToLane } from './combat-wildlife.js';
import { createBattleEnvironment, getSurfacePatches, getSurfacePatch } from './battle-environment-data.js';
import { COMBAT_WIDTH as W, COMBAT_HEIGHT as H, COMBAT_STEP as STEP, PICKUP_EFFECT_SECONDS } from './combat-world.js';
import {
  MISSILE_SPEED, missileBody, isGuidedMissile, weaponProjectilesPerShot, selectMissileTarget,
  createLaunchDistance, shapeMissileLaunch, guidanceStart, aheadOfMissile, updateMissileGuidance, guideHostileMissile,
} from './combat-guidance.js';
import { createGunQueue, inFiringArc, moveShot, payload, resolveProjectile } from './combat-ballistics.js';
import { createPulseController, advanceSuppression, applyAfterSlow } from './combat-pulses.js';
import { getEncounterPlan } from './encounter-plan.js';
import { rollLoot } from './loot-rules.js';
import { rng } from './random.js';
import { planCombatFormation } from './combat-formations.js';
import { sampleCombatManeuver } from './combat-maneuvers.js';
import { createCombatTelemetry } from './combat-telemetry.js';
import { createDroneWing, DRONE_MUZZLE_Y, isDrone } from './combat-drones.js';
import { createDroneGuidance } from './combat-drone-guidance.js';

const defenseFields = ['armorReduction','shieldReduction','antiAirReduction','antiAir','armorBeamReduction',
  'shieldKineticReduction','shieldRegen','shieldDelayCut','interceptRange','collisionReduction'];
function equipDefense(player,stats){
  for(const key of defenseFields)player[key]=Math.max(0,stats[key]||0);
}

/**
 * Deterministic battle rules. One step is exactly 1/60 s; callers own clocks and input devices.
 * Commands accept plain data. snapshot()/frame() return detached data, never live entities.
 * Optional events describe outcomes; rendering/audio failures cannot change the random stream.
 */
export function createCombatSimulation(options) {
  return options.arena ? createArenaCombat(options, createFlight) : createFlight(options);
}

// An arena runs the same ship, weapon, movement and projectile code in two local
// coordinate systems. Only campaign flights advance the encounter director.
function createFlight({ stats, hull, escorts=[], formation, manualEscortPolicy='follow', encounter = {}, onUpdate = () => {}, onComplete = () => {}, onEvent = () => {}, autopilot = false, simulationSpeed = 1, testAutopilot = false }, duelConfig = null, support = null) {
  const dueling = !!duelConfig;
  let opponent = null;
  const damageScale = dueling ? ARENA_DAMAGE_SCALE : 1;
  const attackTypes = new Set(['beam', 'kinetic', 'missile']);
  const danger = Math.max(1, Math.min(5, Number(encounter.danger) || 1));
  const sectorInfo = Number.isInteger(encounter.difficulty)&&encounter.difficulty>=1&&encounter.difficulty<=10?getDifficultyInfo(encounter.difficulty):getSectorInfo(encounter.sector || 1);
  const sector = Math.max(1,Math.floor(Number(encounter.sector)||1)), difficulty=sectorInfo.difficulty||sectorInfo.id, enemyScale = sectorInfo.enemyScale;
  const enemyRank = getEnemyRank(sector, danger, difficulty).index;
  const encounterPlan=getEncounterPlan(encounter),battleType=encounterPlan.battleType;
  // The same core guardian can be hunted without completing the campaign.
  const finalEncounter=encounterPlan.bosses[0].modelId==='warden';
  const family=encounterPlan.family;
  const swarm=!finalEncounter&&battleType==='swarm',fortified=!finalEncounter&&battleType==='fortified';
  const environment = createBattleEnvironment(encounter,finalEncounter);
  let finalBossDefeated=false;
  let survivalActive=false;
  const escort=finalEncounter||family?null:escortPlan(encounter.seed,environment.surface);
  // Regional difficulty changes encounter pressure as well as durability.
  // Weapon roles and readable charge windows remain intact at every level.
  const pressure = (difficulty - 1) / 9;
  const pilots=[];
  const lineup=dueling||support?[]:escortPilots(escorts);
  const fleet = support?.fleet ?? createTacticalFleet(dueling ? null : formation, lineup.length + 1);
  const member = fleet[support?.index ?? 0];
  const density=fleetPressure(lineup.length,swarm,pressure,finalEncounter);
  const waveExtra = Math.floor((difficulty - 1) / 4)+density.waveExtra;
  const waveInterval = density.interval * Math.max(2.1, (4.1 - danger * .17) * (1 - pressure * .22)) * (swarm?.7:fortified?1.25:1);
  const fireIntervalScale = (1 - pressure * .18)*density.volleyInterval;
  const patrolLimit = density.patrolLimit;
  // Density and rolled power also grow with difficulty. Reserve the full
  // regional multiplier for hulls, not each pellet in a late-game volley.
  const attackScale = 1 + (enemyScale - 1) * .5;
  const defenseScale = 1 + (enemyScale - 1) * .1;
  const bossCount = encounterPlan.bosses.length;
  const survivalEnd = encounterPlan.bosses.at(-1).modelId==='orrery';
  const duration = finalEncounter?60:survivalEnd?(bossCount===2?65.5:42.5):bossCount===2?56:39;
  let randomSeed = (Number(encounter.seed) || 1597334677) >>> 0;
  const random = () => { randomSeed = (Math.imul(randomSeed, 1664525) + 1013904223) >>> 0; return randomSeed / 4294967296; };
  const featureSeed = (randomSeed ^ 0x5bd1e995) >>> 0;
  const missileSeed = `${featureSeed}:missiles:${support?.ship.id ?? (duelConfig?.steer ? 'rival' : 'pilot')}`;
  const launchDistance = createLaunchDistance(missileSeed);
  const flightRandom = rng(missileSeed + ':flight');
  const trails = createMissileTrails();
  const hostileDistance = createLaunchDistance(`${featureSeed}:hostile-missiles`);
  const supplyRun = encounter.supplyRun === undefined ? !finalEncounter&&featureSeed % 100 < 35 : Boolean(encounter.supplyRun);
  let supplySpawned = false;
  const recoveredDrops = [], hullParts={};
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  stats = copyStats(stats);
  let aiLevel = clamp(Math.floor(Number(stats.aiLevel) || 1), 1, 3);
  let autoEnabled = Boolean(autopilot);
  if (dueling || !validPolicy(manualEscortPolicy)) manualEscortPolicy = 'follow';
  if (!support) applyEscortPolicy(fleet, autoEnabled ? 'follow' : manualEscortPolicy, 0);
  testAutopilot = testAutopilot === true;
  let speedMultiplier = autoEnabled && [1, 2, 4].includes(simulationSpeed) ? simulationSpeed : 1;
  let aiPlan = null;
  let aiDecision = autoEnabled ? '自动驾驶已接管 · 正在扫描' : '手动驾驶';
  let simTick = 0;
  let loadoutVersion = 0;
  let alive = true;
  let paused = false;
  let done = false;
  let elapsed = 0;
  // The fleet shares one encounter clock. Keeping AI scripts on whole fixed
  // steps preserves scripted volleys, locks and the survival barrage rhythm.
  const world=support?.world??{ticks:0,fraction:0,elapsed:0,scale:1};
  let spawnAt = 0.8;
  let waveIndex = 0;
  let formationGap = 1;
  let patrolDeparted = 0;
  let patrolSpawned = 0, hostileShotsFired = 0;
  let surfaceSpawned = 0;
  const defendedPatches = new Set();
  let bossesSpawned = 0;
  let kills = 0;
  let bosses = 0;
  let maxHull = Math.max(1, Number(stats.maxHull) || 120);
  let maxShield = Math.max(0, Number(stats.shield) || 0);
  let maxEnergy = Math.max(0, Number(stats.energy) || 0);
  let speed = flightSpeedFor(stats.speed);
  const player = { x: duelConfig?.startX ?? W / 2 + (support?.side||0)*W*.205, y: H - (support?208:120), hull: clamp(Number(hull) || maxHull, 1, maxHull), shield: maxShield, energy: maxEnergy, hitAt: -20,
    suppressed:false };
  if (member.start) Object.assign(player, member.start);
  equipDefense(player,stats);
  // Keep runtime history by permanent instance ID, including weapons that are
  // switched off or temporarily absent from a loadout update.
  const weaponMemory = new Map();
  const droneGuidance = support?.droneGuidance ?? createDroneGuidance(dueling);
  const ability = abilityProfile(stats.hullType,stats.abilityLevel);
  const wing = createDroneWing(support?.side, droneGuidance, ability);
  const telemetry = support?.telemetry ?? createCombatTelemetry();
  const power = createCombatPower(player,telemetry,dueling);
  power.equip(stats);
  const defense=createPointDefense();
  defense.equip(stats.pointDefenses);
  const projectileCounts = support?.projectileCounts ?? { friendly: 0, hostile: 0, reserved: 0 };
  const projectileLimits = support?.projectileLimits ?? (dueling?{friendly:240,hostile:160}:
    {friendly:density.friendlyLimit,hostile:density.hostileLimit});
  const salvo = createMissileSalvo(projectileCounts, launchMissile);
  const launchBlocked = weapon => isGuidedMissile(weapon) && simTick < salvo.readyTick();
  const canFitShots = count => projectileCounts.friendly + projectileCounts.reserved + count <= projectileLimits.friendly;
  let incomingHits = 0, incomingDamage = 0;
  let intercepted = 0;
  const bullets = support?.bullets ?? [];
  const carriers=support?.carriers??{count:0};
  const enemies = support?.enemies ?? [];
  const projector=stats.hullType==='phase'?createPhaseProjector({counts:projectileCounts,canFitShots,bullet,ray,telemetry,launchMissile,weaponSound}):null;
  // Readiness and launch must quote the same reserve cost, even with barely
  // enough power left for a discounted round. Never alter the regular gun.
  const reserveShot = w => ({...w, damage:w.damage*ability.reserveDamageScale, energyCost:w.energyCost*ability.reserveCostScale});
  const chassis = createHullController(stats,player,dueling,damageScale,support?support.ship.id+'/':'',
    w=>power.canFire(reserveShot(w)),projector,ability);
  const timeScale = () => chassis.slowing()?ability.slowScale:1;
  const firepower = () => chassis.slowing()?ability.damageScale:1;
  Object.assign(member, {player, speed, maxHull, maxShield, immune:chassis.immune, radius:chassis.radius});
  let weaponStates = prepareWeapons(stats.weapons);
  weaponStates.forEach(telemetry.register);
  const pulses=createPulseController({player,enemies,damageEnemy,destroyEnemy,clearShots,opponent:()=>opponent,recordWeaponHit,emit});
  const guns=createGunQueue({player,wing,counts:projectileCounts,canFitShots,bullet,ray,telemetry});
  // Firing clocks and per-instance energy remain private to the simulation.
  const fittings = new WeakMap();
  function fitEnemy(e){
    const fit=armEnemy(e,{difficulty,swarm});
    if(fit){
      fittings.set(e,fit);
      if(e.special||e.boss){
        // The role sets a budget. The installed gear contributes secondary
        // resistance in full and a fifth of its specialist rating.
        const {stats}=fit;
        const weight=swarm?.7:1;
        e.armorBeamReduction=weight*stats.armorBeamReduction;
        e.shieldKineticReduction=weight*stats.shieldKineticReduction;
        for(const key of ['armor','shield','antiAir']){
          const field=key+'Reduction';
          if(!stats[key])e[field]=0;
          else if(e[field])e[field]+=.2*weight*stats[field];
        }
        e.shield=e.maxShield=stats.shield?e.shield*(.8+Math.min(200,stats.shield)/500):0;
      }
    }
    return e;
  }
  let nextEnemyId = 1;
  const pickups = [];
  let recoveryStartedAt = null, pickupEffectUntil = 0;
  let target = null;
  let controls = { moveX: 0, moveY: 0 };

  function copyStats(source) {
    return { ...source, weapons: (source.weapons || []).map(w => ({ ...w })),
      pointDefenses:(source.pointDefenses||[]).map(gun=>({...gun})) };
  }
  function prepareWeapons(weapons) {
    const mounted = chassis.mount(weapons || []).filter(w => attackTypes.has(w.attackType));
    const hullCount = mounted.filter(w => !isDrone(w)).length;
    let hullIndex = 0;
    const prepared = mounted.map((weapon,index) => {
      const remembered = weaponMemory.get(weapon.id);
      const mode=weapon.mode||'auto',intervalTicks=Math.max(1,(Number(weapon.interval)||.25)/STEP);
      const offset = !isDrone(weapon) && hullCount>1 ? (hullIndex++/(hullCount-1)-.5)*32 : 0;
      const current = { ...weapon, index, offset, mode, nextTick: remembered?.nextTick ?? simTick,
        reserve:remembered?.reserve??ability.initialReserve??1, linkedShot:remembered?.linkedShot,linkTick:remembered?.linkTick, nextSaving:remembered?.nextSaving, shots: remembered?.shots ?? 0,
        cadenceContinuous:!!remembered?.cadenceContinuous&&remembered.mode===mode&&mode!=='off'&&remembered.intervalTicks===intervalTicks,
        activeUntil: remembered?.activeUntil ?? 0, beamTick: remembered?.beamTick ?? 0,
        durationTicks: Math.max(1, Math.round((weapon.duration || 3) / STEP)), beamTickInterval: Math.max(1, Math.round((weapon.tickInterval || .15) / STEP)), width: weapon.width || (weapon.behavior==='sustained'?65:8),
        energyCost: Math.max(0, Number(weapon.energyCost) || 0), damage: Math.max(0, Number(weapon.damage) || 0),
        intervalTicks };
      weaponMemory.set(weapon.id, current);
      return current;
    });
    wing.sync(prepared,player,elapsed);
    return prepared;
  }

  function tacticalReadout() {
    const active = autoEnabled && player.hull > 0;
    return {
      tactic:member.tactic, cell:member.cell, guardTargets:[...member.guardTargets],
      covering:active ? member.covering : null, withdrawing:active && member.withdrawing,
    };
  }
  function snapshot() {
    const boss = enemies.find(e => e.boss && !e.dead);
    const progress=finalEncounter?(finalBossDefeated ? .99 : boss?.final ? .2+.79*(1-(Math.max(0,boss.hp)+boss.shield)/(boss.maxHp+boss.maxShield)):Math.min(.18,world.elapsed/8*.18)):Math.min(.99,world.elapsed/duration);
    return { escorts:pilots.map(p=>p.view()),hullParts:{...hullParts},ability:chassis.status(weaponStates,abilityBlock()),hull: Math.max(0, player.hull), shield: player.shield, energy: player.energy, progress: done && player.hull > 0 ? 1 : progress, wave: recoveryStartedAt !== null ? '回收战场' : finalEncounter?(boss?'最终防卫系统 · '+(boss.combatPhase===2?'过载阶段':'归零者'):finalBossDefeated?'回收战场':'接近核心控制站'):family?(boss?boss.name:encounterPlan.label):world.elapsed < 16 ? '清理外围' : boss ? (boss.major?'重型旗舰交战':'精英交战') : world.elapsed < duration ? '穿越封锁' : '清理战场', kills, bosses, elapsed, paused, autopilot: autoEnabled, aiLevel, speedMultiplier, aiDecision, simTick, player: { x: player.x, y: player.y }, boss: boss ? { name: boss.name, modelId: boss.modelId,hullType:boss.hullType,energy:boss.energy,maxEnergy:boss.maxEnergy,equipment:fittings.get(boss)?.inspect(), parts: boss.parts.map(p=>({...p})), dashPhase:boss.dashPhase, survivalPhase:boss.survivalPhase, survivalTicks:boss.survivalTicks, remainingSeconds:boss.survival?Math.ceil(Math.min(boss.survivalTicks, SURVIVAL_TICKS*boss.hp/boss.maxHp)*STEP-1e-8):undefined, rank: boss.rank, role: getEnemyModel(boss.modelId).role, major:!!boss.major, final:!!boss.final, combatPhase:boss.combatPhase||1, attackPhase:boss.attackPhase||null, x: boss.x, y: boss.y, hull: Math.max(0, boss.hp), maxHull: boss.maxHp, shield: boss.shield, maxShield: boss.maxShield, armorReduction: boss.armorReduction, armorBeamReduction:boss.armorBeamReduction, shieldReduction: boss.shieldReduction, shieldKineticReduction:boss.shieldKineticReduction, antiAirReduction: boss.antiAirReduction } : null,
      sector, difficulty, enemyScale, battleType, battleLabel:encounterPlan.label, finalEncounter, finalBossDefeated, testAutopilot, scene:{id:environment.id,name:environment.name,stellarType:environment.stellarType,surface:environment.surface}, enemyActivity:{waves:waveIndex,spawned:patrolSpawned,departed:patrolDeparted,surfaceSpawned,shots:hostileShotsFired}, recoveredDrops:[...recoveredDrops], pickups:pickups.filter(p=>p.life>0).map(p=>({...p})), hazards:visibleHazards(), enemies: enemies.filter(e=>!e.dead).map(e=>({id:e.id,formation:e.formation??null,formationId:e.formationId??null,maneuver:e.flight?.maneuver??null,flightPhase:e.flightPhase??null,heading:e.heading||0,volleys:e.volleyCount||0,modelId:e.modelId,hullType:e.hullType,surface:!!e.surface,patchIndex:e.patchIndex??null,localX:e.localX??null,localY:e.localY??null,rank:e.rank,type:e.type,defenseType:e.defenseType,special:!!e.special,boss:!!e.boss,hp:e.hp,maxHp:e.maxHp,shield:e.shield,maxShield:e.maxShield,shieldReduction:e.shieldReduction,armorReduction:e.armorReduction,armorBeamReduction:e.armorBeamReduction,shieldKineticReduction:e.shieldKineticReduction,antiAirReduction:e.antiAirReduction,x:e.x,y:e.y,shots:e.shots||0,charge:e.charge||0,major:!!e.major,final:!!e.final,combatPhase:e.combatPhase||1,supply:!!e.supply,attackPhase:e.attackPhase||null,beamX:e.beamX??null,phaseUntil:e.phaseUntil??null})), shotsFired: weaponStates.map(w => ({ id: w.id, shots: w.shots })), projectiles: { friendly: projectileCounts.friendly, hostile: projectileCounts.hostile }, incomingHits, incomingDamage, intercepted,
      drones:wing.snapshot(), maxHull, maxShield, maxEnergy, loadoutVersion, powerPriority:power.priority(), report:telemetry.snapshot(recoveryStartedAt ?? elapsed), liveStats: { ...Object.fromEntries(Object.entries(stats).filter(([, value]) => typeof value === 'number')), maxHull, shield: maxShield, energy: maxEnergy, aiLevel },
      ...tacticalReadout(), manualEscortPolicy,
      weaponStatus: weaponStates.map(w => {
        const blockedReason = manualFireBlock(w);
        const readyAt = isGuidedMissile(w) ? Math.max(w.nextTick, salvo.readyTick()) : w.nextTick;
        return { id: w.id, mode: w.mode, behavior:w.behavior||'projectile', activeRemaining:Math.max(0,w.activeUntil-simTick)*STEP, ready: readyAt <= simTick,
        cooldownRemaining: Math.max(0, readyAt - simTick) * STEP, energyCost: energyDue(w), shots: w.shots, canFire: !blockedReason, blockedReason }; }) };
  }
  function notify() { onUpdate(snapshot()); }
  function emit(event) {
    if (typeof onEvent !== 'function') return;
    try { onEvent({ ...event, tick: simTick }); } catch { /* Observers cannot interrupt battle rules. */ }
  }
  function sound(event) {
    // The fleet shares fire and hit feedback. Damage alerts are for the flagship only.
    if (support && event.type !== 'weapon' && event.type !== 'hit') return;
    if (alive && !done && !paused) emit({ type: 'sound', sound: { ...event, tick: simTick } });
  }
  function weaponSound(shot) {
    sound({ type: 'weapon', attackType: shot.attackType, weaponId: shot.id, damage: shot.damage,
      ...(shot.behavior ? { behavior: shot.behavior } : {}) });
  }
  function recordWeaponHit(weaponId, attackType, hit, kill) {
    telemetry.recordHit(weaponId, hit, { kill });
    const { hullDamage, shieldDamage } = hit;
    const damage = hullDamage + shieldDamage;
    if (damage > 0) sound({ type: 'hit', weaponId, attackType, damage, hullDamage, shieldDamage });
  }
  function notice(name, data = {}) { emit({ type: 'notice', name, ...data }); }
  function updateLoadout(nextStats) {
    if (!alive || done || player.hull <= 0) return { ok: false, message: '战斗已结束，无法调整装备。' };
    if (!nextStats || nextStats.hullType!==chassis.type || (nextStats.abilityLevel??0)!==ability.level || typeof nextStats !== 'object' || !Array.isArray(nextStats.weapons)
      || (nextStats.pointDefenses!==undefined&&!validPointDefenses(nextStats.pointDefenses))
      || ['maxHull', 'maxInterceptCost', 'shield', 'energy', 'speed', 'regen', 'aiLevel', ...defenseFields, ...SYSTEM_POWER_COSTS].some(key => nextStats[key] !== undefined && (!Number.isFinite(nextStats[key]) || nextStats[key] < 0))
      || nextStats.weapons.some(w => !w || typeof w.id !== 'string' || !validAttachments(w) || !attackTypes.has(w.attackType) || !Number.isFinite(w.damage) || w.damage < 0
        || (isDrone(w) && (w.projectilePattern || (w.behavior && w.behavior!=='projectile')))
        || (w.droneCount!==undefined&&(!isDrone(w)||![1,2].includes(w.droneCount)))
        || (w.autonomous!==undefined && (!isDrone(w) || typeof w.autonomous!=='boolean'))
        || (w.behavior!==undefined&&!['projectile','emp','sustained'].includes(w.behavior))
        || (w.missileClass!==undefined&&!['light','medium','heavy','torpedo'].includes(w.missileClass))
        || ['duration','tickInterval','width','missileHp'].some(key=>w[key]!==undefined&&(!Number.isFinite(w[key])||w[key]<=0))
        || (w.projectilePattern!==undefined&&!['ripple','spread'].includes(w.projectilePattern))
        || (w.projectilePattern==='ripple'&&(w.attackType!=='beam'||w.behavior!==undefined
          || !Number.isFinite(w.rippleMaxWidth)||w.rippleMaxWidth<24||!Number.isFinite(w.rippleGrowthDistance)||w.rippleGrowthDistance<=0))
        || (w.projectilePattern==='spread'&&(w.attackType!=='kinetic'||!Number.isFinite(w.spreadAngle)||w.spreadAngle<=0||w.spreadAngle>Math.PI))
        || (w.projectileCount!==undefined&&(!Number.isInteger(w.projectileCount)||w.projectileCount<1||w.projectileCount>7))
        || (w.launchMode!==undefined&&(w.launchMode!=='side'||!isGuidedMissile(w)))
        || !Number.isFinite(w.interval) || w.interval <= 0 || !Number.isFinite(w.energyCost) || w.energyCost < 0 || (w.mode !== undefined && !['off', 'auto', 'manual'].includes(w.mode)))
      || new Set(nextStats.weapons.map(w => w.id)).size !== nextStats.weapons.length) return { ok: false, message: '装备配置无效，未改变战场。' };
    stats = copyStats(nextStats);
    power.equip(stats);
    defense.equip(stats.pointDefenses);
    chassis.equip(stats);
    weaponStates = prepareWeapons(stats.weapons);
    for (const weapon of weaponStates) telemetry.register(weapon);
    for (const memory of weaponMemory.values()) if (!weaponStates.some(w=>w.id===memory.id&&w.mode!=='off')) {memory.activeUntil=0;memory.cadenceContinuous=false;}
    maxHull = Math.max(1, Number(stats.maxHull) || 120);
    maxShield = Math.max(0, Number(stats.shield) || 0);
    maxEnergy = Math.max(0, Number(stats.energy) || 0);
    speed = flightSpeedFor(stats.speed);
    player.hull = Math.min(player.hull, maxHull);
    player.shield = Math.min(player.shield, maxShield);
    player.energy = Math.min(player.energy, maxEnergy);
    equipDefense(player,stats);
    aiLevel = clamp(Math.floor(Number(stats.aiLevel) || 1), 1, 3);
    Object.assign(member, {speed, maxHull, maxShield, goal:null});
    aiPlan = null;
    aiDecision = autoEnabled ? '自动驾驶已接管 · 正在扫描' : '手动驾驶';
    loadoutVersion++;
    notify();
    return { ok: true, message: '装备设置已应用。' };
  }
  function abilityBlock(allowPaused=false){
    if(!alive||done||player.hull<=0)return '战斗已结束';
    if(recoveryStartedAt!==null)return '正在回收战场';
    return paused&&!allowPaused?'战斗暂停中':'';
  }
  function activateAbility(direction) {
    const reason=abilityBlock();
    if(reason)return {ok:false,message:reason};
    const axis=controls.moveX||controls.moveY?{x:controls.moveX,y:controls.moveY}:
      target&&Math.hypot(target.x-player.x,target.y-player.y)>8?{x:target.x-player.x,y:target.y-player.y}:{x:0,y:-1};
    const result=chassis.activate({weapons:weaponStates,telemetry,sound,direction:direction||axis});
    if(!direction&&result.ok)notify();
    return result;
  }
  function escortCommand(index, mode) {
    const pilot = Number.isInteger(index) && pilots[index];
    if (!pilot || pilot.player.hull <= 0) return {ok:false, message:'僚舰无法行动'};
    const reason = abilityBlock(Boolean(mode));
    if (reason) return {ok:false, message:reason};
    let result;
    if (mode) {
      fleet[index + 1].abilityMode = mode;
      result = {ok:true};
    } else result = pilot.activate();
    if (result.ok) notify();
    return result;
  }
  function setEscortAbilityMode(index, mode) {
    if (mode !== 'manual' && mode !== 'auto') return {ok:false, message:'无效的能力模式'};
    return escortCommand(index, mode);
  }
  function setManualEscortPolicy(policy) {
    if (!pilots.some(p=>p.player.hull>0) || abilityBlock(true)) return {ok:false, message:'当前无法调整僚舰策略'};
    if (!validPolicy(policy)) return {ok:false, message:'无效的僚舰策略'};
    manualEscortPolicy = policy;
    if (!autoEnabled) applyEscortPolicy(fleet, policy, simTick);
    notify();
    return {ok:true};
  }
  function manualFireBlock(weapon) {
    if (!alive || done || player.hull <= 0) return '战斗已结束';
    if (recoveryStartedAt !== null) return '正在回收战场';
    if (paused) return '战斗暂停中';
    if (!weapon) return '未找到这门已安装武器';
    if (weapon.mode === 'off') return '武器已关闭';
    if (player.suppressed) return '电磁压制中';
    if (isDrone(weapon)&&!wing.ready(weapon.id,elapsed).length)return '舰载机重建中';
    if (weapon.mode !== 'manual') return '请先切换为手动模式';
    if (weapon.damage <= 0 && weapon.behavior!=='emp') return '武器无法造成伤害';
    if (weapon.nextTick > simTick) return '武器冷却中';
    if (energyDue(weapon) > maxEnergy) return '电池容量不足';
    if (player.energy + 1e-9 < energyDue(weapon)) return '能量不足';
    if (!power.canFire(weapon)) return '电量已预留';
    if (launchBlocked(weapon)) return '导弹发射间隔中';
    const count=weapon.droneCount>1?wing.ready(weapon.id,elapsed).length:weaponProjectilesPerShot(weapon);
    if (weapon.model!=='beam_red'&&!['emp','sustained'].includes(weapon.behavior) && !canFitShots(count)) return '当前弹体过多，无法完整发射，请稍后重试';
    return '';
  }
  function manualFire(id) {
    const weapon = weaponStates.find(w => w.id === id), blockedReason = manualFireBlock(weapon);
    if (blockedReason) return { ok: false, message: blockedReason };
    if (!emitWeapon(weapon)) return { ok: false, message: '当前弹体过多，请稍后重试' };
    notify();
    return { ok: true, message: '已发射一次。' };
  }
  function setPowerPriority(value) {
    if (!alive || done || !power.setPriority(value)) return false;
    notify();
    return true;
  }
  function setAutopilot(enabled) {
    if (!alive || done) return autoEnabled;
    autoEnabled = Boolean(enabled);
    applyEscortPolicy(fleet, autoEnabled ? 'follow' : manualEscortPolicy, simTick);
    member.goal = null;
    member.covering = null;
    member.withdrawing = false;
    if (!autoEnabled) speedMultiplier = 1;
    aiPlan = null;
    aiDecision = autoEnabled ? '自动驾驶已接管 · 正在扫描' : '手动驾驶';
    clearControls();
    notify();
    return autoEnabled;
  }
  function setTestAutopilot(enabled) {
    if (!alive || done) return testAutopilot;
    testAutopilot = enabled === true;
    for(const pilot of pilots)pilot.setTestAutopilot(testAutopilot);
    aiPlan = null;
    aiDecision = autoEnabled ? '自动驾驶已接管 · 正在扫描' : '手动驾驶';
    if(!support)notify();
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
    clearControls();
    notify();
  }
  function finish(victory, extra = {}) {
    if (done || !alive) return;
    done = true;
    notify();
    const escortResults=pilots.map(p=>({shipId:p.id,hull:p.player.hull<=0?0:Math.max(1,Math.round(p.player.hull))}));
    onComplete({ victory, ...extra, escorts:escortResults,hullParts:{...hullParts}, hull: Math.max(0, Math.round(player.hull)), kills, bosses, escaped: false, finalBossDefeated, recoveredDrops:[...recoveredDrops], report:telemetry.snapshot(recoveryStartedAt ?? elapsed) });
  }
  function bullet(data) {
    const side = data.friendly ? 'friendly' : 'hostile';
    if (data.friendly ? !canFitShots(1) : projectileCounts.hostile >= projectileLimits.hostile) return false;
    if (data.type === 'missile' && !data.friendly) {
      data.guidanceTick = guidanceStart(simTick, data, hostileDistance(simTick));
    }
    if(!data.friendly)hostileShotsFired++;
    if(support&&data.friendly)data.escortId=support.ship.id;
    bullets.push(data);
    if(data.clusterCount)carriers.count++;
    projectileCounts[side]++;
    return true;
  }
  // The volley pays once at trigger time. Keep its aim and target but launch
  // each missile from the craft's current position, including moving racks.
  function queueMissile(e,release) {
    const fit=fittings.get(e);
    (fit.pendingMissiles??=[]).push(release);
  }
  function advanceEnemyMissiles(e) {
    const fit=fittings.get(e);
    if(!fit?.pendingMissiles?.length)return;
    if(e.dead||e.suppressed||e.retreat||e.x<=0||e.x>=W||e.y<=0||e.y>=H){
      fit.pendingMissiles.length=0;
    }else if(world.ticks>=(fit.nextMissileTick??0)){
      fit.pendingMissiles.shift()();
      fit.nextMissileTick=world.ticks+MISSILE_GAP_TICKS;
    }
    if(e.surface)e.charge=fit.pendingMissiles.length?1:0;
  }
  function enemyBullet(e, angle, type, damage = 8, speed = 210, offset = 0, weaponId, aim=angle) {
    if(type!=='missile')return releaseEnemyBullet(e,angle,type,damage,speed,offset,weaponId);
    const mark=targetFor(e);
    const lock=mark===player?-1:pilots.findIndex(p=>p.player===mark);
    queueMissile(e,()=>{
      const range=mark.y-e.y;
      const room=Math.min(e.x,W-e.x,mark.x,W-mark.x);
      const scale=clamp(Math.min((range-110)/330,(room-12)/110),0,1);
      const spread=angle-aim,side=Math.sign(spread);
      const muzzle=offset*scale;
      // High-tier swarm bombers keep separate terminal lanes. They only
      // need a slight extra bend to keep the middle of the fan readable.
      const laneOffset=swarm&&difficulty>=5&&e.modelId==='bomber'?muzzle:0;
      const arcOffset=(side*22+spread*145)*scale*(laneOffset?.25:1);
      const heading=aim+(side*.06+spread*.9)*scale;
      releaseEnemyBullet(e,heading,type,damage,speed,muzzle,weaponId,{
        ...(arcOffset?{arcOffset,launchRange:range,launchY:e.y}:{}),
        ...(laneOffset?{laneOffset}:{}), ...(lock>=0?{escortTarget:lock}:{})
      });
    });
  }
  function releaseEnemyBullet(e,angle,type,damage,speed,offset,weaponId,guidance) {
    const heading=e.heading||0;
    const x = e.surface ? e.x + Math.sin(angle) * e.r * .8 + Math.cos(angle) * offset : e.x + Math.cos(heading)*offset-Math.sin(heading)*e.r*.65;
    const y = e.surface ? e.y + Math.cos(angle) * e.r * .8 - Math.sin(angle) * offset : e.y + Math.sin(heading)*offset+Math.cos(heading)*e.r*.65;
    const launchAngle = type==='missile' ? clamp(angle,-1.35,1.35) : angle;
    const rack=type==='missile'?fittings.get(e)?.guns.find(g=>g.id===weaponId):null;
    if (bullet({ x, y, ...shotVector(launchAngle,speed,false),
      ...(type==='missile'?missileBody(rack):{}),
      ...(ENEMY_MODELS[e.modelId].pattern==='heavy'||(e.modelId==='lance'&&offset===0)?{heavy:true}:{}),
      type, weaponId, friendly: false, damage: damage * attackScale, r: type === 'missile' ? 6 : 4, life: 12,
      ...guidance })) {
      e.shots = (e.shots || 0) + 1;
      emit({type:'enemy-fire',x,y,attackType:type});
    }
  }
  function cleanupShots(){
    for(let i=bullets.length-1;i>=0;i--){
      const b=bullets[i];
      if(!b.dead&&!b.expired)continue;
      if(b.clusterCount)carriers.count--;
      projectileCounts[b.friendly?'friendly':'hostile']--;
      bullets.splice(i,1);
    }
  }
  function removeShots(x,y,radius,friendly){
    let count=0;
    for(const b of bullets)if(b.friendly===friendly&&!b.dead&&Math.hypot(b.x-x,b.y-y)<=radius){
      b.dead=true;
      count++;
    }
    cleanupShots();
    return count;
  }
  function clearShots(x,y,radius){
    const count=opponent?opponent.clearShots(x,H-y,radius):removeShots(x,y,radius,false);
    telemetry.recordClear(count);
  }
  function blast(point,radius){pulses.blast(point,radius,elapsed);}
  function ray(shot){
    pulses.trace(shot,shot.r*2,shot.range,elapsed);
    resolveProjectile({...shot,y:shot.y-shot.range},shot,combatTargets(),damageEnemy,blast);
  }
  function tacticalReady(w){
    const threats=opponent?opponent.threats():bullets;
    const danger=()=>threats.some(b=>!b.dead&&!b.friendly&&Math.hypot(player.x-b.x,player.y-b.y)<(w.radius||95));
    if(w.model==='emp_local'||w.model==='emp_slow')return danger();
    if(w.model==='emp_line')return enemies.some(e=>!e.dead&&e.y>=0&&e.y<player.y&&Math.abs(e.x-player.x)<=w.width/2+e.r);
    if(w.model==='emp_blast')return [...decoys,...enemies].some(e=>!e.dead&&e.y>=0&&e.y<player.y&&Math.hypot(e.x-player.x,e.y-player.y)<=w.range);
    if(w.model==='emp_lock')return enemies.some(e=>!e.dead&&e.y>60);
    return enemies.some(e=>(opponent||e.boss)&&!e.dead&&e.y>60)||danger();
  }
  function fire() {
    pulses.advance(elapsed);
    const targets=aimTargets();
    projector?.fire(simTick,elapsed,targets);
    if(player.suppressed)return;
    salvo.advance(simTick);
    guns.advance(simTick);
    chassis.volley(weaponStates,emitWeapon);
    // Oldest ready weapon gets the next energy allocation. Don't hold
    // energy for an out-of-range gun that cannot use it this tick.
    const ready = weaponStates.filter(w=>{
      if(w.mode!=='auto'||w.nextTick>simTick)return false;
      if(w.behavior==='emp')return !w.model&&!w.tactical||tacticalReady(w);
      if(!w.damage||isDrone(w)&&!wing.ready(w.id,elapsed).length)return false;
      return inFiringArc(w,player,wing,elapsed,targets);
    }).sort((a,b)=>a.nextTick-b.nextTick||a.index-b.index);
    for(const weapon of ready)if(energyDue(weapon)===0)emitWeapon(weapon);
    let waiting=false;
    for(const weapon of ready){
      const cost=energyDue(weapon);
      if(!cost||launchBlocked(weapon))continue;
      if(waiting||cost>maxEnergy||!power.canFire(weapon)){
        telemetry.recordStarved(weapon,STEP);
        // Never hold up smaller guns for a shot that cannot fit even at full charge.
        if(cost<=power.weaponEnergy(maxEnergy)+1e-9&&stats.regen>0)waiting=true;
        continue;
      }
      if (!emitWeapon(weapon)) break;
    }
  }
  function launchMissile(weapon, i, angle, lane, origin=player) {
    const sideLaunch=weapon.launchMode==='side',drone=weapon.launchers?.[i];
    const missile = { ...payload(weapon), ...missileBody(weapon), x:drone?.x??origin.x+weapon.offset, y:drone?drone.y+DRONE_MUZZLE_Y:origin.y+4,
      ...shotVector(angle,MISSILE_SPEED,true),
      ...(weapon.clusterCount?{clusterCount:weapon.clusterCount,clusterAngle:weapon.clusterAngle,splitRange:weapon.splitRange,
        fragmentSpeed:weapon.fragmentSpeed,fragmentRange:weapon.fragmentRange}:{}),
      ...(drone?{fromDrone:true}:{}),
      ...(weapon.loiterTime?{loiterTime:weapon.loiterTime,seekRadius:weapon.seekRadius}:{}),
      speed:weapon.projectileSpeed,turnRate:weapon.turnRate,
      guided:true,r:6,life:weapon.range?weapon.range/weapon.projectileSpeed+1:6,
      ...(sideLaunch ? { launchMode: 'side', banking:true,sideDistance:weapon.sideDistance } : {}), targetId: null };
    const targets=aimTargets();
    const aim=targets.find(t=>t.id===weapon.pairLock&&!t.dead)??selectMissileTarget(missile, targets, bullets, W, H);
    if(drone){weapon.pairLock=aim?.id;drone.flash=1;}
    missile.targetId = aim?.id ?? null;
    const side = (weapon.shots + i) % 2 ? 1 : -1;
    let distance = shapeMissileLaunch(missile, aim, lane, side, launchDistance(simTick, sideLaunch), flightRandom, W);
    if(weapon.model==='torpedo'||weapon.loiterTime){
      if(weapon.loiterTime)missile.targetId=null;
      if(!sideLaunch){
        distance=weapon.armingDistance||200;
        missile.vx=0;missile.vy=-missile.speed;
      }
      missile.arcOffset=0;
    }
    missile.guidanceTick = guidanceStart(simTick, missile, distance);
    if (bullet(missile)) telemetry.recordProjectile(weapon.id);
  }
  function emitWeapon(weapon,reserveTicks=0) {
    // A paid shot keeps its launch-time damage through delayed bursts. Only
    // the original weapon owns cooldown, link savings and shot counters.
    const reserve=reserveTicks>0, scale=firepower();
    const shot=reserve?reserveShot(weapon):scale===1?weapon:{...weapon,damage:weapon.damage*scale};
    if(!power.canFire(shot))return false;
    if (weapon.behavior === 'emp') {
      pulses.fire(shot,elapsed,world.elapsed,decoys);
    } else if(weapon.behavior === 'sustained') {
      weapon.activeUntil=simTick+weapon.durationTicks;weapon.beamTick=simTick+1;
    } else if (isGuidedMissile(weapon)) {
      const launchers=isDrone(weapon)?wing.ready(weapon.id,elapsed):null;
      const rack=launchers?{...shot,launchers,projectileCount:launchers.length}:shot;
      if (launchBlocked(weapon)||!canFitShots(weaponProjectilesPerShot(rack))||launchers?.length===0)return false;
      salvo.start(rack, weaponStates, simTick, elapsed, chassis.delayScale, reserveTicks);
    } else if(!guns.start(shot,simTick,elapsed,weapon.servoAngle?aimTargets():undefined))return false;
    const energyCost=commitVolley(player,weapon,weaponStates,simTick,chassis.delayScale(weapon),reserve,energyDue(shot));
    telemetry.recordVolley({...shot,energyCost});
    weaponSound(shot);
    return true;
  }
  function decoy(){
    const own=projector?.latest();
    if(own)return own;
    for(const p of pilots)if(p.player.hull>0&&p.projector?.latest())return p.projector.latest();
  }
  function targetFor(e){
    const lure=decoy();
    if(lure)return lure;
    if(e.boss||!pilots.length)return player;
    const target=pilots[(e.id+(e.volleyCount||0))%(pilots.length+1)];
    return target?.player.hull>0?target.player:player;
  }
  // Ease in the larger damage budget so starter weapons can still clear lanes.
  const patrolHull = 1 + .8 * pressure;
  const eliteHull = 1.1 + 1.4 * pressure;
  function spawnWave() {
    const {elapsed}=world;
    const activePatrols=enemies.filter(e => !e.dead&&!e.boss&&!e.supply&&!e.surface).length;
    if ((finalEncounter&&bossesSpawned>0)||elapsed > duration - 4 || activePatrols >= patrolLimit) return;
    waveIndex++;
    if(family){
      const count=Math.min(patrolLimit-activePatrols, 2+Math.floor((waveExtra+danger)/3));
      const beasts=family==='beasts';
      const hp=(beasts?28:36)*patrolHull*enemyScale;
      patrolSpawned+=count;
      formationGap=beasts?1.05:1.3;
      for(let i=0;i<count;i++) {
        const x=70+(W-140)*(i+.25+random()*.5)/count;
        enemies.push(spawnWild({id:nextEnemyId++,modelId:beasts?'skate':'shard',rank:enemyRank,
          hp,defense:enemyDefense(null,0,0),x,y:155+random()*185,delay:i*.46,angle:random()*Math.PI*2}));
      }
      return;
    }
    if(waveIndex===2&&escort)launch(escort.modelId,escort.x,-45);
    const count = Math.min(patrolLimit-activePatrols,density.waveLimit,Math.max(1,Math.min(5, 2 + Math.floor(danger / 2) + (waveIndex % 3))+waveExtra+(swarm?2:fortified?-1:0)));
    patrolSpawned+=count;
    const formation = planCombatFormation({seed:encounter.seed,wave:waveIndex,count,difficulty,width:W});
    // The extra salvos at high difficulty also need time to leave the screen.
    // Stretch only the breather after a group of waves, not the rush itself.
    const breather = swarm && formation.gap > 1 ? Math.max(0, difficulty - 5) * .06 : 0;
    formationGap = formation.gap + breather;
    for (let i = 0; i < count; i++) {
      const flight = formation.slots[i];
      const special = waveIndex > 2 && i === 0 && waveIndex % 4 === 0;
      const modelId=special?['lancer','gunship','bomber'][(waveIndex/4-1)%3]:flight.modelId,model=ENEMY_MODELS[modelId],type=model.attackType;
      const hp = ((special ? 55 : 22) + danger * 5) * enemyScale * model.hull * (special?eliteHull:patrolHull) * (swarm?.72:1);
      const defense = special ? (swarm?.7:1) : 0;
      const pose = sampleCombatManeuver(flight,0,{width:W,height:H});
      enemies.push(fitEnemy({ id: nextEnemyId++, x:pose.x,y:pose.y,heading:pose.heading,flight,formation:formation.kind,flightPhase:pose.phase,formationId:waveIndex,volleyCount:0,entered:false,r: special ? 22 : 17, hp, maxHp: hp, type, modelId, rank:enemyRank, defenseType:special?type:null, special, boss: false, age: 0, phase: 0, shotAt: 1.8 + flight.delay + i*.12, shots:0, dead: false,
        ...enemyDefense(special ? type : null, defense*(2 + danger * .5)*(1+.2*pressure), defense*(24 + danger * 6)*(1.1+.9*pressure)), contactAt: 0, hitAt: -20 }));
    }
  }
  function updatePatrol(e) {
    const pose = sampleCombatManeuver(e.flight,e.age,{width:W,height:H,retreat:e.retreat});
    e.x=pose.x;e.y=pose.y;e.heading+=clamp(Math.atan2(Math.sin(pose.heading-e.heading),Math.cos(pose.heading-e.heading)),-STEP*4.5,STEP*4.5);e.flightPhase=pose.phase;
    const visible=e.x+e.r>=0&&e.x-e.r<=W&&e.y+e.r>=0&&e.y-e.r<=H;
    if (visible) e.entered=true;
    const outside=e.x+40<0||e.x-40>W||e.y+40<0||e.y-40>H;
    if (pose.done || (e.entered&&outside)) { e.dead=true;patrolDeparted++;return; }
    const canFire=!e.suppressed&&pose.canFire&&!e.retreat&&e.volleyCount<e.flight.volleyLimit&&e.x>e.r&&e.x<W-e.r&&e.y>35&&e.y<Math.min(H-180,player.y-65);
    const fit=fittings.get(e),chargeTime=fit?.main.chargeTime||0;
    // A heavy gun coming on screen late still owes the full aiming warning.
    if(canFire&&chargeTime&&e.age>=e.shotAt-chargeTime){
      if(e.aimAngle==null){e.aimAngle=aimEnemy(e);e.shotAt=e.age+chargeTime;}
      e.charge=clamp(1-(e.shotAt-e.age)/chargeTime,0,1);
    }
    if(canFire&&e.age>=e.shotAt){firePatrol(e);e.volleyCount++;}
    if (!canFire) { e.charge=0;e.aimAngle=null; }
    if (!e.retreat&&!fit?.pendingMissiles?.length&&['dive','suppress'].includes(e.flight.maneuver)&&(e.volleyCount>=e.flight.volleyLimit||e.age>=e.flight.duration-.5)) {
      e.retreat={at:e.age,x:e.x,y:e.y};e.charge=0;e.aimAngle=null;e.flightPhase='retreat';
    }
  }
  function spawnSurfaceDefenders() {
    const {elapsed}=world;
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
        const localX = (left + right) / 2, hp = (24 + danger * 5) * enemyScale * model.hull * patrolHull;
        enemies.push({ id: nextEnemyId++, x: patch.x + localX, y: patch.y + localY, r: 23, hp, maxHp: hp, type: model.attackType, modelId, rank: enemyRank,
          surface: true, patchIndex: patch.index, localX, localY, laneLeft: left, laneRight: Math.max(left, right),
          defenseType: null, special: false, boss: false, age: 0, phase: patch.index * 1.7 + i, speed: environment.scrollSpeed,
          shotAt: 2.2 + i * .8, shots: 0, charge: 0, dead: false, ...enemyDefense(null, 0, 0), contactAt: 0, hitAt: -20 });
        fitEnemy(enemies.at(-1));
        surfaceSpawned++;
      }
      available -= count;
      if (available < 1) break;
    }
  }
  function updateSurfaceEnemy(e) {
    const {elapsed}=world;
    const patch = getSurfacePatch(environment, e.patchIndex, elapsed);
    if (e.modelId === 'crawler') e.localX = (e.laneLeft + e.laneRight) / 2 + Math.sin(e.age * .65 + e.phase) * (e.laneRight - e.laneLeft) / 2;
    e.x = patch.x + e.localX; e.y = patch.y + e.localY;
    // Maintain the crawler's telegraphed turret heading until the salvo ends.
    if(fittings.get(e).pendingMissiles?.length)return;
    const canFire = !e.suppressed && e.y > 25 && e.y < Math.min(H - 190, player.y - 70);
    if (!canFire) { e.shotAt = Math.max(e.shotAt, e.age + .9); e.aimAngle = null; e.charge = 0; }
    else if (e.age >= e.shotAt - .6) {
      e.aimAngle ??= aimEnemy(e, 1.15);
      e.charge = clamp(1 - (e.shotAt - e.age) / .6, 0, 1);
    }
    e.turretAngle = e.aimAngle ?? aimEnemy(e, 1.15);
    if (canFire && e.age >= e.shotAt) firePatrol(e);
    if (e.y > H + 65) e.dead = true;
  }
  function spawnBoss() {
    const {elapsed}=world;
    // Resolve silhouettes and defenses before combat. Keep one simulation draw
    // here so locking intelligence does not shift existing final-boss phases.
    random();
    const {modelId,defenseType,name}=encounterPlan.bosses[bossesSpawned];
    const model=getEnemyModel(modelId),type=model.attackType;
    if(family){
      const hp=(620+danger*95+bossesSpawned*120)*enemyScale*(1+pressure*.7);
      const e=spawnWild({id:nextEnemyId++,modelId,rank:enemyRank,hp,
        defense:enemyDefense(defenseType,2+danger*.35,88+danger*22),
        x:W/2,y:196,angle:random()*Math.PI*2});
      if(name)e.name=name;
      enemies.push(e);
      bossesSpawned++;
      notice('boss-arrival',{spawned:bossesSpawned,count:bossCount,modelId,attackType:type});
      return;
    }
    // Increase attrition chiefly through hull and shield pools. Fixed
    // reductions grow more slowly so rapid-fire builds can still contribute.
    const strength=model.final?1:model.survival?0:pressure*(danger-1)/4;
    const baseHull=(610+danger*110+bossesSpawned*120)*(model.final?1.85:modelId==='siege'?1.4:1);
    const hp=baseHull*enemyScale*(1+(model.major?1.4:1)*strength)*(swarm?.7:1);
    const protection=1+.25*strength;
    const reduction=fortified?({beam:6+danger,kinetic:8+danger,missile:23+2*danger}[defenseType]):(3+danger*.4)*protection*(swarm?.7:1);
    const capacity=(100+danger*25)*(fortified?1.8:swarm?.7:1)*(1+(model.major?2:1.2)*strength);
    const e = { id: nextEnemyId++, x: W / 2, y: -100, baseX: W / 2, r: model.survival?78:modelId==='warden'?98:modelId==='siege'?80:62, major:!!model.major, final:!!model.final, combatPhase:1, attackPhase:model.major?'approach':null, phaseUntil:elapsed+3, beamX:W/2, beamWidth:modelId==='warden'?128:108, beamHitAt:0, hp, maxHp: hp, type, modelId, rank:enemyRank, defenseType, name:model.name, boss: true, age: 0, phase: random() * 6.28, shotAt: 2.5, salvo: 0, shots:0, dead: false,
      ...enemyDefense(defenseType, reduction, capacity), contactAt: 0, hitAt: -20 };
    if(name)e.name=name;
    if(e.final){e.armorReduction=4*defenseScale*protection;e.antiAirReduction=7*defenseScale*protection;}
    fitBossParts(e,encounter,bossesSpawned);
    if(model.survival){
      survivalActive=true;
      e.survival=true;e.attackPhase=null;e.survivalTicks=SURVIVAL_TICKS;
      // Withdraw the escorts without a kill or drop. Leave existing pickups in play.
      for(const other of enemies)other.dead=true;
      for(const b of bullets)if(!b.friendly)b.dead=true;
      aiPlan=null;
    }
    enemies.push(fitEnemy(e));
    bossesSpawned++;
    notice('boss-arrival', { final: !!e.final, major: !!e.major, spawned: bossesSpawned, count: bossCount, modelId: model.id, attackType: type });
  }
  function aimEnemy(e,limit=.8) {
    const mark=targetFor(e);
    return clamp(Math.atan2(mark.x-e.x,Math.max(30,mark.y-e.y)),-limit,limit);
  }
  function firePatrol(e) {
    const model=ENEMY_MODELS[e.modelId],fit=fittings.get(e);
    const angle=e.aimAngle??aimEnemy(e),base=(5+danger)*model.damage;
    const speed=e.type==='missile'?155:model.pattern==='heavy'?250:195;
    const paired=fit.guns.length>1;
    for(let i=0;i<fit.guns.length;i++){
      const index=e.type==='missile'?outsideIn(i,fit.guns.length):i;
      const gun=fit.guns[index];
      if(!fit.discharge(gun))continue;
      const barrel=2*index-fit.guns.length+1;
      // Low-impact lateral fire comes from the same mount and costs one volley.
      let pattern=gun;
      if(model.pattern==='fan'){
        const count=difficulty>=9?11:difficulty>=5?7:5;
        pattern={...gun,projectileCount:count+(swarm?2:0),spreadAngle:gun.spreadAngle+(swarm?.4:0)};
      }else if(model.pattern==='beam-fan'&&difficulty>=5){
        pattern={...gun,projectileCount:3,spreadAngle:.24};
      }
      const power=hostilePower(gun,base*(gun.chargeTime?.4:1));
      for(const heading of volleyAngles(pattern,e.age,angle+barrel*.055)){
        enemyBullet(e,heading,gun.attackType,power,speed,paired?barrel*9:0,gun.id,angle);
      }
    }
    e.shotAt=e.age+(model.interval-Math.min(.65,danger*.12))*fireIntervalScale*(swarm&&!e.surface?.92:1);
    e.charge=0;e.aimAngle=null;
  }
  function launch(modelId,x,y,side=1,payload={}) {
    const e={id:nextEnemyId++,modelId,type:ENEMY_MODELS[modelId].attackType,defenseType:null,rank:enemyRank,age:0,shots:0,dead:false,
      contactAt:0,hitAt:-20,...enemyDefense(null,0,0),...auxiliaryStats(modelId,x,y,side,enemyScale),
      ...(modelId==='warhead'?{coastDistance:hostileDistance(simTick)}:{}),...payload};
    if(modelId==='aegis'){
      // Scripted support craft have a single self-powered mount.
      const gun={...CATALOG.pointdefense.stats,id:'aegis-'+e.id,interceptEnergyCost:0};
      const defense=createPointDefense();
      defense.equip([gun]);
      e.antiAir=gun.antiAir;
      e.interceptDps=gun.antiAir*gun.interceptPower;
      e.interceptRange=gun.interceptRange;
      fittings.set(e,{batteries:new Map([[gun.id,{origin:e,defense}]]),tryIntercept:()=>true});
    }
    enemies.push(e);
  }
  function combatTargets(){
    const boss=enemies.find(e=>e.boss&&!e.dead);
    return boss?.parts.length?[...boss.parts.filter(p=>!p.dead),...enemies]:enemies;
  }
  // A decoy attracts fire but never enters the damage, collision or loot lists.
  function aimTargets(){
    if (decoys.length) return [...decoys,...enemies];
    const targets = combatTargets();
    const focusId = member.tactic === 'focus' && autoEnabled ? aiPlan?.target?.id : null;
    // Mark a private aiming copy only. Sibling pilots share the real enemies.
    return focusId == null ? targets : targets.map(t => t.id === focusId ? {...t, focused:true} : t);
  }
  let decoys=[];
  function updateBoss(e){
    const {elapsed}=world;
    moveBoss(e,elapsed);
    if(e.survival){
      // Each emitter pays once per timed row, independent of ray count.
      const fit=fittings.get(e);
      updateSurvival(e,{difficulty,enemyScale:(5+2*pressure)/8,emitBullet:b=>{
        const gun=fit.guns[b.type==='beam'?0:1];
        if(gun.rowTick!==simTick){
          gun.rowTick=simTick;
          gun.rowReady=fit.discharge(gun);
        }
        if(gun.rowReady&&bullet({...b,damage:hostilePower(gun,b.damage),weaponId:gun.id,friendly:false}))e.shots++;
      }});
      if(e.hp<=0)destroyEnemy(e,'exhaustion');
    }else if(e.major)updateSiege(e);
    else if(e.hullType==='spinal'&&e.attackPhase)updateLance(e);
    else if(!e.dashPhase&&!e.suppressed&&e.age>=e.shotAt&&e.y>60){
      fireCommander(e,{fit:fittings.get(e),aim:e.aimAngle??aimEnemy(e,1.3),damage:8+danger,difficulty,danger,enemyScale:attackScale,bullet,enemyBullet,launch,queueMissile,elapsed});
    }
  }
  function spawnCourier() {
    supplySpawned=true;
    const model=ENEMY_MODELS.courier,hp=(70+danger*10)*enemyScale;
    const dropType=rollLoot(rng(`${encounter.seed}:courier-loot`),{source:'courier',difficulty,danger,profile:encounter.sceneContext?.lootProfile});
    enemies.push({id:nextEnemyId++,x:W/2,y:-60,baseX:W/2,r:25,hp,maxHp:hp,type:model.attackType,modelId:'courier',rank:enemyRank,defenseType:null,special:false,supply:true,dropType,boss:false,age:0,phase:0,speed:74,shotAt:Infinity,shots:0,dead:false,...enemyDefense(null,0,0),contactAt:0,hitAt:-20});
    notice('courier-arrival');
  }
  function destroyEnemy(e,cause='weapon') {
    if(support)return support.destroyEnemy(e,cause);
    if(e.dead)return;
    const recovery=rollHullParts(encounter.seed,e,cause);
    if(recovery)hullParts[recovery.type]=(hullParts[recovery.type]||0)+recovery.count;
    e.dead=true;
    if(!getEnemyModel(e.modelId).object)kills++;
    if(e.boss){
      const itemType=recoverPart(e.parts);
      for(const part of e.parts)part.dead=true;
      if(itemType)pickups.push({x:clamp(e.x+28,20,W-20),y:Math.max(25,e.y),type:'equipment',itemType,life:15});
      if(e.survival)for(const b of bullets)if(!b.friendly)b.dead=true;
    }
    if(e.boss){bosses++;if(e.final)finalBossDefeated=true;notice('boss-destroyed', { final: !!e.final, major: !!e.major, ...(e.family?{family:e.family}:{}) });}
    sound({type:'explosion',boss:!!e.boss,modelId:e.modelId,cause});
    emit({ type: 'enemy-destroyed', x: e.x, y: e.y, boss: !!e.boss, ...(e.family?{family:e.family}:{}), surface: !!e.surface, patchIndex: e.patchIndex, localX: e.localX, localY: e.localY });
    if(getEnemyModel(e.modelId).object){
      if(e.modelId==='tank'&&cause!=='emp'){
        const near=p=>Math.hypot(e.x-p.x,e.y-p.y)<155;
        for(const b of bullets)if(!b.friendly&&!b.dead&&near(b)){b.dead=true;telemetry.recordClear();}
        for(const other of enemies)if(!other.dead&&near(other))damageEnemy(other,{damage:80*enemyScale,type:'beam'});
        emit({type:'tank-burst',x:e.x,y:e.y});
      }
      return;
    }
    if(e.supply){
      pickups.push({x:e.x,y:e.y,type:'equipment',itemType:e.dropType,life:15});
      notice('cargo-dropped', { itemType: e.dropType });
    }else if(e.boss||random()<.19)pickups.push({x:e.x,y:e.y,type:e.boss?'hull':'energy',life:9});
  }
  function damageEnemy(e,attack) {
    if(support)return support.damageEnemy(e,attack);
    if(e.dead)return;
    const parent=e.bossId?enemies.find(p=>p.id===e.bossId):null;
    if(e.bossId&&(!parent||parent.dead))return;
    const exposed=e.attackPhase==='cooling'||e.dashPhase==='stagger'||e.stripped;
    const hit=opponent ? opponent.receive(attack) : resolveHit(e,{...attack,damage:attack.damage*(exposed?1.5:1)});
    if(e.survival){
      // Direct fire may save up to a quarter of the pattern, never skip it.
      const floor=e.survivalTicks===SURVIVAL_TICKS?e.maxHp:Math.max(0,e.maxHp*(e.survivalTicks/SURVIVAL_TICKS-.25));
      hit.hull=Math.max(hit.hull,Math.min(e.hp,floor));
      hit.hullDamage=e.hp-hit.hull;
    }
    if(hit.evaded)return;
    e.hp = hit.hull;
    if(e.shield>0&&hit.shield<=0)fittings.get(e)?.advancePower();
    e.shield = hit.shield;
    if (hit.hullDamage > 0) e.hitAt = elapsed;
    if (attack.weaponId) {
      const kill = e.hp <= 0 && !parent && (dueling || !getEnemyModel(e.modelId).object);
      recordWeaponHit(attack.weaponId, attack.type, hit, kill);
    }
    emit({ type: 'enemy-hit', enemyId: e.id, x: attack.x ?? e.x, y: attack.y ?? e.y,
      attackType: attack.type, blocked: hit.blocked, shieldDamage: hit.shieldDamage, hullDamage: hit.hullDamage });
    if(e.hp<=0){
      if(dueling){e.dead=true;kills++;}
      else if(!parent)destroyEnemy(e);
      else {
        if(e.kind==='shield')fittings.get(parent)?.advancePower();
        disablePart(parent,e,world.elapsed);
        fittings.get(parent)?.disable(e);
        emit({type:'enemy-destroyed',x:e.x,y:e.y,boss:false,part:e.kind});
        notice('part-destroyed',{kind:e.kind,tagged:e.tagged});
      }
    }
  }
  function burnSplit(lanes,damage) {
    // Branches share a pulse. A pilot touching the junction takes one hit.
    const touches=(p,r)=>p.hull>0&&lanes.some(line=>distanceToLane(p,line)<line.width/2+r);
    if(touches(player,chassis.radius(12)))damagePlayer({x:player.x,y:player.y,type:'beam',damage});
    for(const p of pilots)if(touches(p.player,p.radius(12)))p.receive({x:p.player.x,y:p.player.y,type:'beam',damage});
  }
  function visibleHazards(){
    if(family)return enemies.flatMap(wildHazards);
    return enemies.filter(e=>e.boss&&!e.dead&&['charging','locked','firing'].includes(e.attackPhase)).map(e=>({x:e.beamX,y:e.y+45,width:e.beamWidth,phase:e.attackPhase,timeToFire:e.attackPhase==='firing'?0:Math.max(0,e.phaseUntil-world.elapsed)+(e.attackPhase==='charging'?1:0)}));}
  // Escort version: one short, stationary lane. Breaking a relay or firing
  // an EMP cancels the shot through the same part interrupt as the flagship.
  function burnLane(e,damage){
    const touches=(p,r)=>p.hull>0&&p.y>e.y+30&&Math.abs(p.x-e.beamX)<e.beamWidth/2+r;
    if(touches(player,chassis.radius(12)))damagePlayer({x:player.x,y:player.y,type:'beam',damage});
    for(const p of pilots)if(p.player.hull>0&&touches(p.player,p.radius(12)))p.receive({x:p.player.x,y:p.player.y,type:'beam',damage});
  }
  function updateLance(e){
    const {elapsed}=world;
    if(elapsed>=e.phaseUntil){
      if(e.attackPhase==='locked'){
        e.attackPhase='firing';e.phaseUntil=elapsed+.75;e.beamHitAt=elapsed;e.shots++;
        sound({type:'weapon',attackType:'beam',behavior:'boss-beam',hostile:true});
      }else {e.attackPhase=null;return;}
    }
    if(e.attackPhase==='firing'&&elapsed+1e-9>=e.beamHitAt){
      e.beamHitAt+=.15;
      burnLane(e,hostilePower(fittings.get(e).main,(7+danger)*attackScale/2.4));
    }
  }
  function updateSiege(e) {
    const {elapsed}=world;
    const mark=decoy()||player;
    if(e.final&&e.combatPhase===1&&e.hp<=e.maxHp*.5){
      e.combatPhase=2;
      notice('boss-overdrive');
    }
    const overdrive=e.final&&e.combatPhase===2;
    if(e.final){
      if(!e.chargedArray&&e.age>=55){
        e.chargedArray=true;
        notice('station-charged');
      }
      fireStationRow(e,fittings.get(e),bullet,attackScale,elapsed);
    }
    const lostRelays=e.parts.filter(p=>p.kind==='relay'&&p.dead).length;
    const lostCoolers=e.parts.filter(p=>p.kind==='cooler'&&p.dead).length;
    e.beamWidth=(e.final?128:108)-lostRelays*28;
    const chargeTime=e.final?(overdrive?1.35:1.7):1.4,lockTime=e.final?1.2:1,fireTime=e.final?1.3:1.1,coolTime=(e.final?(overdrive?2.8:3.2):2.7)+lostCoolers*1.1;
    if(e.attackPhase==='charging'){e.beamX=clamp(mark.x,80,W-80);e.charge=clamp(1-(e.phaseUntil-elapsed)/chargeTime,0,1);}
    if(elapsed>=e.phaseUntil){
      if(e.attackPhase==='approach'||e.attackPhase==='cooling'){e.attackPhase='charging';e.phaseUntil=elapsed+chargeTime+lostRelays*.45;e.beamX=mark.x;e.charge=0;}
      else if(e.attackPhase==='charging'){e.attackPhase='locked';e.phaseUntil=elapsed+lockTime;e.charge=1;}
      else if(e.attackPhase==='locked'){
        if(!fittings.get(e).discharge()){e.attackPhase='cooling';e.phaseUntil=elapsed+coolTime;e.charge=0;return;}
        e.attackPhase='firing';e.phaseUntil=elapsed+fireTime;e.beamHitAt=elapsed;e.shots++;
        sound({type:'weapon',attackType:'beam',behavior:'boss-beam',hostile:true});
      }
      else if(e.attackPhase==='firing'){
        e.attackPhase='cooling';e.phaseUntil=elapsed+coolTime;e.charge=0;
        // Side batteries fire only after the main beam ends, preserving a clear
        // escape lane during its warning and firing phases.
        if(overdrive)for(const side of [-1,1]){
          const fit=fittings.get(e),gun=fit.guns[side<0?1:2];
          if(!fit.discharge(gun))continue;
          const muzzle=side*72;
          const aim=Math.atan2(mark.x-e.x-muzzle,Math.max(50,mark.y-e.y));
          const spacing=gun.spreadAngle/(gun.projectileCount-1);
          for(let i=-1;i<=1;i++)enemyBullet(e,aim+(i+side*.25)*spacing,gun.attackType,
            hostilePower(gun,3+danger*.45),210+danger*9,muzzle,gun.id);
        }
      }
    }
    if(e.attackPhase==='firing'&&elapsed+1e-9>=e.beamHitAt){
      e.beamHitAt+=.22;
      burnLane(e,hostilePower(fittings.get(e).main,(14+danger*2)*attackScale));
    }
  }
  function updateSustainedWeapons(){
    if(player.suppressed)return;
    for(const w of chassis.beam?[...weaponStates,chassis.beam]:weaponStates){
      if(w.behavior!=='sustained'||w.mode==='off'||w.activeUntil<simTick||simTick<w.beamTick)continue;
      w.beamTick+=w.beamTickInterval;
      for(const e of enemies){
        if(e.dead)continue;
        // One hit per hull per pulse. Aim at a side module or the central core.
        const overlaps=t=>!t.dead&&t.x+t.r>=0&&t.x-t.r<=W&&t.y+t.r>=0&&t.y-t.r<player.y-25&&Math.abs(t.x-player.x)<w.width/2+(t.coreRadius??t.r)*.7;
        const coversHull=e.boss&&w.width/2>=e.r+Math.abs(e.x-player.x);
        const target=coversHull&&overlaps(e)?e:e.boss?[e,...e.parts].filter(overlaps).sort((a,b)=>
          Math.abs(a.x-player.x)-Math.abs(b.x-player.x)||b.y-a.y)[0]:overlaps(e)?e:null;
        if(target)damageEnemy(target,{type:w.attackType,damage:w.damage*firepower(),x:target.x,y:target.y,weaponId:w.id});
      }
    }
  }
  function enemyDefense(type, reduction, capacity) {
    // Ordinary fighters deliberately have zero reduction. These same fields
    // can be configured for later encounters without changing damage rules.
    const shield = type === 'beam' ? capacity * enemyScale : 0;
    return { shield, maxShield: shield, shieldReduction: type === 'beam' ? reduction * defenseScale : 0,
      armorReduction: type === 'kinetic' ? reduction * defenseScale : 0, antiAirReduction: type === 'missile' ? reduction * defenseScale : 0,
      antiAir: 0 };
  }
  function defenseEvent(defender,gun,b,damage,killed,mirror=false){
    emit({type:killed?'intercept':'intercept-hit',weaponId:gun.id,damage,hp:b.hp,maxHp:b.maxHp,
      x:defender.x,y:defender.y,toX:b.x,toY:mirror?H-b.y:b.y});
  }
  function defendMissiles(targets,mirror=false){
    if(player.hull<=0||player.suppressed||!stats.pointDefenses.length)return;
    // Leave the actual projectile in the firing pilot's coordinate system.
    // Mirroring the defender preserves both velocity and partial damage.
    defense.fire({defender:mirror?{x:player.x,y:H-player.y}:player,targets,elapsed,pay:power.intercept,
      onHit(gun,b,damage,killed){
        telemetry.recordDefenseShot(gun,damage,killed);
        if(killed){intercepted++;telemetry.recordIntercept();}
        defenseEvent(player,gun,b,damage,killed,mirror);
      }});
  }
  function defendFleet(){
    const targets=bullets.filter(b=>!b.friendly&&!b.dead&&b.type==='missile'&&fieldEffect(b)!==1);
    // Arsenal carriers are also destructible enemies. Give every gun one
    // shared target list before these carriers move and release fragments.
    for(const e of enemies)if(!e.dead&&e.modelId==='warhead')targets.push(e);
    if(!targets.length)return;
    defendMissiles(targets);
    for(const p of pilots)p.defendMissiles(targets);
  }
  function defendOpposition(){
    const targets=bullets.filter(b=>b.friendly&&!b.dead&&b.type==='missile'&&fieldEffect(b)!==1);
    if(!targets.length)return;
    if(opponent)return opponent.defendMissiles(targets,true);
    for(const e of enemies){
      if(e.dead||e.suppressed||!e.antiAir)continue;
      const fit=fittings.get(e);
      for(const {origin,defense} of fit.batteries.values()){
        defense.fire({defender:origin,radius:0,targets,elapsed:world.elapsed,pay:fit.tryIntercept,
          onHit:(gun,b,damage,killed)=>defenseEvent(origin,gun,b,damage,killed)});
      }
    }
  }
  function screenShot(b,from){
    if(!chassis.absorb(b,from)&&!wing.absorb(b,elapsed))return false;
    reportCover(b);
    b.dead=true;telemetry.recordIntercept();intercepted++;
    emit({type:'intercept',x:b.x,y:b.y,toX:b.x,toY:b.y});
    return true;
  }
  function reportCover(b) {
    if (member.covering === null || b.type === 'missile' || b.vy <= 0) return;
    const ward = fleet[member.covering];
    const t = (ward.player.y - b.y) / b.vy;
    if (ward.player.hull <= 0 || t <= 0 || t > b.life) return;
    if (Math.abs(b.x + b.vx * t - ward.player.x) < b.r + ward.radius(b.barrage ? 5 : 12))
      emit({type:'cover', guardIndex:member.index, wardIndex:ward.index});
  }
  function damagePlayer(b) {
    if(player.hull<=0)return;
    if(chassis.immune(b))return {evaded:true};
    if(b.barrage){
      if(simTick<(player.barrageGraceUntil||0))return;
      player.barrageGraceUntil=simTick+27;
    }
    const hit = resolveHit(player, b, damageScale);
    if(!support)telemetry.recordIncoming(b.type,hit,{source:b.source});
    player.hull = hit.hull;
    player.shield = hit.shield;
    incomingHits++;incomingDamage+=Math.max(0,Number(b.damage)||0);
    player.hitAt = elapsed;
    emit({ ...(support?{escortId:support.ship.id}:{}), type: 'player-hit', x: b.x, y: b.y, attackType: b.type, blocked: hit.blocked,
      hullDamage: hit.hullDamage, shieldDamage: hit.shieldDamage });
    if (hit.hullDamage + hit.shieldDamage > 0) sound({ type: 'impact', attackType: b.type, damage: hit.hullDamage + hit.shieldDamage, hullDamage: hit.hullDamage, shieldDamage: hit.shieldDamage });
    if (player.hull<=0){
      salvo.cancel();guns.cancel();projector?.expire(Infinity);
      for(const guard of fleet)if(guard.covering===member.index)guard.covering=null;
    }
    if (support&&player.hull<=0){
      emit({type:'enemy-destroyed',x:player.x,y:player.y,boss:false,escortId:support.ship.id});
    }else if(!dueling&&player.hull<=0)finish(false);
    return hit;
  }

  function beginRecovery() {
    // Lock the winning frame before another drift/expiry step. A partially
    // visible crate or rotating supply is still on screen; missed ones stay lost.
    recoveryStartedAt = elapsed;
    for (const p of pickups) {
      const radius = p.type === 'equipment' ? 17 : 12;
      if (p.x < -radius || p.x > W + radius || p.y < -radius || p.y > H + radius) p.life = 0;
    }
    bullets.length = 0;
    projectileCounts.friendly = projectileCounts.hostile = 0;
    for (const w of weaponStates) w.activeUntil = 0;
    if(chassis.beam)chassis.beam.activeUntil=-1;
    aiPlan = null;
  }

  function updatePickups(dt) {
    const recovering = recoveryStartedAt !== null;
    for (const p of pickups) {
      if (!recovering) p.life -= dt;
      if (p.life <= 0) continue;
      if (!recovering) p.y += (p.type === 'equipment' ? 100 : 65) * dt;
      const distance = Math.hypot(player.x - p.x, player.y - p.y);
      if (recovering || distance < (p.type === 'equipment' ? 230 : 120)) {
        const fraction = recovering ? Math.min(1, dt * (2 + 700 / Math.max(distance, 1))) : dt * 3;
        p.x += (player.x - p.x) * fraction;
        p.y += (player.y - p.y) * fraction;
      }
      if (distance < 26) {
        if(p.type==='equipment'){recoveredDrops.push(p.itemType);notice('cargo-recovered', { itemType: p.itemType });}
        else if (p.type === 'hull') player.hull = Math.min(maxHull, player.hull + 12);
        else player.energy = Math.min(maxEnergy, player.energy + 8);
        sound({ type: 'recovery', pickupType: p.type, ...(p.itemType ? { itemType: p.itemType } : {}) });
        emit({ type: 'pickup', x: p.x, y: p.y, pickupType: p.type });
        pickupEffectUntil = simTick + Math.ceil(PICKUP_EFFECT_SECONDS / STEP);
        p.life = 0;
      }
    }
    for (let i = pickups.length - 1; i >= 0; i--) if (pickups[i].life <= 0 || pickups[i].y > H + 30) pickups.splice(i, 1);
    if (recovering && !pickups.length && simTick >= pickupEffectUntil) finish(true);
  }

  function tick(dt) {
    simTick++;
    elapsed = simTick * STEP;
    if (recoveryStartedAt !== null) {
      wing.update(player, elapsed);
      updatePickups(dt);
      return;
    }

    movePlayer(dt);
    for(const p of pilots)if(p.player.hull>0)p.move(simTick);
    fire();
    for(const p of pilots)if(p.player.hull>0)p.fire();
    defendFleet();
    // Interceptors share one world clock. Use the strongest active slowdown
    // without multiplying the effects or rounding intermediate levels away.
    world.scale=timeScale();
    for(const p of pilots)if(p.player.hull>0)world.scale=Math.min(world.scale,p.timeScale());
    world.fraction+=Math.round(world.scale*100);
    if(world.fraction>=100){
      world.fraction-=100;
      world.elapsed=++world.ticks*STEP;
      updateEncounter(dt);
    }
    if (done || !alive) return;
    advanceShots(dt);
    if (done || !alive) return;
    for (let i = enemies.length - 1; i >= 0; i--) if (enemies[i].dead) enemies.splice(i, 1);
    if (!enemies.length && (finalEncounter ? finalBossDefeated : (survivalActive || world.elapsed >= duration) && bosses >= bossCount)) beginRecovery();
    updatePickups(dt);
  }
  function movePlayer(dt) {
    chassis.update(simTick,weaponStates);
    if(dueling){
      player.suppressed=elapsed<player.stunnedUntil;
      // Leave steering, ability durations and the round clock responsive.
      // Both pilots experience the same slowdown of opposing fire.
      const slowdown=1-opponent.timeScale();
      if(slowdown)for(const w of weaponStates){
        if(w.nextTick>simTick-1)w.nextTick+=slowdown;
      }
      if(!player.suppressed&&elapsed<player.slowUntil)
        for(const w of weaponStates)if(w.nextTick>=simTick)w.nextTick+=player.afterSlow;
    }
    const flightSpeed=speed*chassis.speedScale();
    member.speed = flightSpeed;
    if (autoEnabled) {
      if (!member.goal) aiPlan = null;
      if (!aiPlan || simTick % autopilotDecisionTicks(aiLevel,testAutopilot) === 1) {
        const contacts=decoys.length?decoys:enemies;
        const incoming=opponent?opponent.threats():bullets;
        const scale=dueling?timeScale():world.scale;
        const threats=scale===1?incoming:incoming.map(b=>b.friendly?b:{...b,vx:b.vx*scale,vy:b.vy*scale});
        const hazards = visibleHazards();
        if (member.abilityMode === 'auto') {
          const plan=chassis.plan({enemies:contacts,threats,hazards,weapons:weaponStates});
          if(plan)activateAbility(plan);
        }
        const visible = contacts.filter(e=>!e.dead&&e.x+e.r>=0&&e.x-e.r<=W&&e.y+e.r>=0&&e.y-e.r<=H);
        const shots = threats.filter(b=>!b.dead&&!b.friendly&&b.y>=0&&b.y<=H&&b.x>=0&&b.x<=W);
        const anchor = member.policy === 'independent' ? fleet[0].start ?? {x:W/2} : support?.leader;
        const orders = tacticalOrders(fleet, member, simTick, visible, shots, support ? escortStation(support.side,anchor) : null);
        aiPlan = planAutopilot({
          level:aiLevel,testAutopilot,player,stats,speed:flightSpeed,width:W,height:H,tick:simTick,previous:aiPlan,
          missileHitRadius:chassis.radius(dueling?ARENA_HIT_RADIUS:12),
          ...orders, enemies:visible, hazards, pickups:pickups.filter(p=>p.life>0&&p.y>=0&&p.y<=H),
        });
        // Keep a cleared, locked beam lane as a movement barrier. Without this
        // clamp a fast ship could resume target alignment and cross back into
        // the beam between the planner's observations.
        for(const hazard of hazards){
          if(hazard.kind||!['locked','firing'].includes(hazard.phase)||player.y<hazard.y-25)continue;
          const left=hazard.x-beamClearance(hazard),right=hazard.x+beamClearance(hazard);
          const safeX=player.x<=left&&aiPlan.x>left?left:player.x>=right&&aiPlan.x<right?right:null;
          if(safeX!==null){aiPlan={...aiPlan,x:safeX,path:[{x:safeX,y:aiPlan.y}],decision:'保持轴炮安全航道'};}
        }
        if (duelConfig?.steer) aiPlan=duelConfig.steer(aiPlan,elapsed);
        member.goal = aiPlan;
        aiDecision = aiPlan.decision;
      }
      target = { x: clamp(aiPlan.x, 32, W - 32), y: clamp(aiPlan.y, 55, H - 45) };
    }
    if (!autoEnabled && fleet.length > 1) {
      const {moveX,moveY} = controls;
      member.goal = moveX || moveY ? {x:player.x+moveX*flightSpeed, y:player.y+moveY*flightSpeed} : target;
    }
    if(!chassis.moveDash()){
      const {x,y}=player;
      moveNormally(dt,flightSpeed);
      // A short move to the target or against a wall uses only actual travel.
      const movingTime=Math.min(dt,Math.hypot(player.x-x,player.y-y)/flightSpeed);
      if(!power.drive(movingTime)){
        player.x=x;
        player.y=y;
        moveNormally(dt,Math.min(speed,power.baseSpeed)*chassis.speedScale());
      }
    }
    chassis.updatePanels();
    wing.update(player,elapsed,{enemies:decoys.length?decoys:enemies,sortie:chassis.sortie()});
    power.shields(dt,elapsed);
    player.energy = Math.min(maxEnergy, player.energy + Math.max(0, stats.regen || 0) * dt*chassis.regenScale());
  }
  function moveNormally(dt,speed) {
    const dx = controls.moveX, dy = controls.moveY;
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
  }
  function updateEncounter(dt) {
    const {elapsed}=world;
    if(!family&&supplyRun&&!supplySpawned&&elapsed>=7)spawnCourier();
    if(!survivalActive){
      const flagship=enemies.some(e=>e.major&&!e.dead);
      if(elapsed>=spawnAt){spawnWave();spawnAt=elapsed+waveInterval*formationGap*(flagship?2:1);}
      if(!family&&!flagship)spawnSurfaceDefenders();
    }
    if (bossesSpawned === 0 && elapsed >= (finalEncounter?8:16)) spawnBoss();
    if (bossCount === 2 && bossesSpawned === 1 && elapsed >= 39 && !enemies.some(e => e.boss && !e.dead)) spawnBoss();
    if(encounter.occupation&&!finalEncounter&&bossesSpawned>bosses)fireOccupationRow(world.ticks,difficulty,bullet);
    for (const e of enemies) {
      if (e.dead) continue;
      e.age += dt;
      advanceSuppression(e,elapsed,dt);
      const model=getEnemyModel(e.modelId);
      const chargeTime=e.modelId==='lance'?.6:0;
      if(!e.suppressed&&chargeTime&&e.age>=e.shotAt-chargeTime&&e.age<e.shotAt) {
        if(e.aimAngle==null)e.aimAngle=aimEnemy(e,e.boss?1.3:.8);
        e.charge=clamp(1-(e.shotAt-e.age)/chargeTime,0,1);
      }
      if(e.family){
        const shots=e.shots;
        updateWild(e,{mark:targetFor(e),danger,difficulty,attackScale,bullet,burn:burnSplit});
        if(done||!alive)return;
        if(e.dead){patrolDeparted++;continue;}
        if(e.shots>shots){
          const beam=e.attackPhase==='splitBeam';
          if(!beam)emit({type:'enemy-fire',x:e.x,y:e.y,attackType:'kinetic'});
          sound({type:'weapon',attackType:beam?'beam':'kinetic',hostile:true});
        }
        // Only the advertised pounce inflicts contact damage. The retreat
        // and exposed recovery pass safely through the flight plane.
        if(e.family==='beasts'&&e.attackPhase!=='pounce')continue;
      }
      else if (e.surface) updateSurfaceEnemy(e);
      else if(e.boss){updateBoss(e);if(done||!alive)return;}
      else if(e.auxiliary){
        if(e.modelId==='warhead')trails.sample(e,simTick);
        moveAuxiliary(e,{player:decoy()||player,enemies,enemyScale,danger,difficulty,enemyBullet,aimEnemy,bullet});
      }
      else if (e.flight) updatePatrol(e);
      else {
        e.y += e.speed * dt;
        e.x = clamp(e.baseX + Math.sin(e.age * model.frequency + e.phase) * (e.special ? model.weave*1.2 : model.weave),26,W-26);
        if (e.age >= e.shotAt && e.y > 10 && e.y < H - 180) firePatrol(e);
        if (e.y > H + 65) e.dead = true;
      }
      advanceEnemyMissiles(e);
      for(const p of pilots){
        if(e.dead||e.surface||p.player.hull<=0||p.immune({source:'collision'})||
          simTick*STEP<(e.escortContacts?.[p.id]||0)||Math.hypot(e.x-p.player.x,e.y-p.player.y)>=e.r+15)continue;
        (e.escortContacts??={})[p.id]=simTick*STEP+(e.family?1.5:.6);
        p.receive({x:p.player.x,y:p.player.y,type:'kinetic',source:'collision',damage:(e.boss?23:13)*enemyScale});
        if(!e.boss){
          if(e.supply)destroyEnemy(e,'collision');
          else{e.dead=true;if(e.family)emit({type:'enemy-destroyed',x:e.x,y:e.y,boss:false,family:e.family});}
        }
      }
      if (!e.dead && !e.surface && !chassis.immune({source:'collision'}) && simTick*STEP >= e.contactAt && Math.hypot(e.x - player.x, e.y - player.y) < e.r + 15) {
        e.contactAt = simTick*STEP + (e.family?1.5:.6);
        damagePlayer({ x: player.x, y: player.y, type: 'kinetic', source:'collision', damage: (e.boss ? 23 : 13) * enemyScale });
        if (done || !alive) return;
        if (!e.boss) { if(e.supply)destroyEnemy(e,'collision');else{e.dead = true; sound({ type: 'explosion', boss: false, modelId: e.modelId, cause: 'collision' }); emit(e.family?{type:'enemy-destroyed',x:e.x,y:e.y,boss:false,family:e.family}:{type:'collision',x:e.x,y:e.y});} }
      }
    }
  }
  function fieldEffect(b){
    if(b.friendly)return opponent?opponent.fieldEffect(b):0;
    let strength=pulses.effectAt(b);
    for(const p of pilots)if(p.player.hull>0)strength=Math.max(strength,p.effectAt(b));
    return strength;
  }
  function advanceShots(dt) {
    chassis.impact(enemies,damageEnemy);
    updateSustainedWeapons();
    for(const p of pilots)if(p.player.hull>0)p.sustain();
    defendOpposition();
    const targets=combatTargets();
    const guidedTargets=decoys.length?[...decoys,...targets]:targets;
    const outgoingScale=opponent?.timeScale()??1;
    for (const b of bullets) {
      if (b.dead) continue;
      const slow=fieldEffect(b);
      if(slow===1){
        b.dead=true;
        if(opponent)opponent.cleared();else telemetry.recordClear();
        continue;
      }
      const scale=b.friendly?outgoingScale:world.scale;
      const step=dt*(1-slow)*scale,from={x:b.x,y:b.y,distance:b.rippleDistance};
      if (b.type === 'missile') {
        trails.sample(b,simTick);
        if(scale<1&&b.guidanceTick>=simTick)b.guidanceTick+=1-scale;
        if (b.friendly) {
          if(decoys.length&&!b.ballistic&&!b.loiterTime){
            const lure=decoys.find(d=>aheadOfMissile(b,d));
            if(lure)b.targetId=lure.id;
          }
          updateMissileGuidance(b, guidedTargets, bullets, W, H, simTick, step);
        } else {
          const mark=pilots[b.escortTarget]?.player;
          guideHostileMissile(b, decoy()||(mark?.hull>0?mark:player), simTick, step);
        }
      }
      moveShot(b,step);
      if (b.dead||b.life<=1e-9||b.y< -100||b.y>H+100||b.x< -80||b.x>W+80) { b.dead=true; continue; }
      if (b.friendly) {
        if(opponent?.screen(b,from)){b.dead=true;continue;}
        if(b.clusterCount){
          const close=guidedTargets.find(e=>!e.dead&&e.y>=0&&aheadOfMissile(b,e)&&Math.hypot(b.x-e.x,b.y-e.y)<b.splitRange+(e.coreRadius??e.r));
          if(close){
            b.dead=true;
            // The fuse senses proximity. The fan follows the carrier's nose
            // and cannot acquire the pilot again on the frame of release.
            for(const fragment of clusterFragments(b)){
              if(bullet(fragment))telemetry.recordProjectile(b.weaponId);
            }
          }
          continue;
        }
        if(opponent?.strikeCarrier(b)){b.dead=true;continue;}
        resolveProjectile(b,from,targets,damageEnemy,blast);
        opponent?.graze(b,from,true);
      } else {
        const distance = Math.hypot(b.x - player.x, b.y - player.y);
        if (screenShot(b,from)||strikeCarrier(b))continue;
        if(pilots.some(p=>p.player.hull>0&&p.catchShot(b,from)))continue;
        if (distance < b.r + chassis.radius(b.barrage?5:12)) { b.dead = true; reportCover(b); damagePlayer(b); if (done || !alive) return; }
        else chassis.graze(b,from);
      }
    }
    cleanupShots();
  }

  function strikeCarrier(shot){
    if(!carriers.count)return false;
    const carrier=bullets.find(b=>b.clusterCount&&!b.dead&&Math.hypot(shot.x-b.x,shot.y-b.y)<shot.r+10);
    if(!carrier)return false;
    carrier.hp-=shot.damage;
    if(carrier.hp<=0)carrier.dead=true;
    return true;
  }
  function clearControls() {
    controls = { moveX: 0, moveY: 0 };
    target = null;
  }
  /** Digital movement axes (-1/0/1), or a logical world-space destination. */
  function setControls({ moveX = 0, moveY = 0, target: point = null } = {}) {
    if (!alive || done) return;
    const x = Number.isFinite(moveX) ? Math.sign(moveX) : 0;
    const y = Number.isFinite(moveY) ? Math.sign(moveY) : 0;
    const destination = point && Number.isFinite(point.x) && Number.isFinite(point.y)
      ? { x: clamp(point.x, 32, W - 32), y: clamp(point.y, 55, H - 45) } : null;
    if (x || y || destination) manualTakeover();
    controls = { moveX: x, moveY: y };
    target = destination;
  }
  /** A renderer receives values, not references or simulation callbacks. */
  function frame() {
    return {
      alive, done, paused, elapsed, worldElapsed:dueling?elapsed:world.elapsed, simTick, autopilot: autoEnabled, aiLevel, escorts:pilots.map(p=>p.view()),
      ...tacticalReadout(), manualEscortPolicy, weaponEnergy:power.weaponEnergy(),
      fields:pulses.fields(),ability:chassis.status(weaponStates),player: { ...player,barrageRadius:chassis.radius(5),hitRadius:chassis.radius(dueling?ARENA_HIT_RADIUS:12) }, drones:wing.snapshot(), maxShield, maxEnergy,
      environment: { ...environment, palette: { ...environment.palette }, clouds: environment.clouds.map(cloud => ({ ...cloud })) },
      enemies: enemies.map(enemy => ({ ...enemy,
        ...(enemy.modelId==='warhead'?{trail:trails.copy(enemy)}:{}),
        ...(enemy.special||enemy.boss?{equipment:fittings.get(enemy)?.inspect()}:{}),...(enemy.escortContacts?{escortContacts:{...enemy.escortContacts}}:{}),...(enemy.parts?{parts:enemy.parts.map(p=>({...p}))}:{}),...(enemy.flight?{flight:{...enemy.flight}}:{}),...(enemy.retreat?{retreat:{...enemy.retreat}}:{}) })), bullets: bullets.map(projectile => ({ ...projectile,
        ...(projectile.type==='missile'?{trail:trails.copy(projectile)}:{}),
        ...(projectile.hitIds?{hitIds:[...projectile.hitIds]}:{}),
        ...(projectile.rippleHitIds ? { rippleHitIds: [...projectile.rippleHitIds] } : {}) })),
      pickups: pickups.map(pickup => ({ ...pickup })), hazards: visibleHazards(),
      weapons: (chassis.beam?[...weaponStates,chassis.beam]:weaponStates).map(weapon => ({ id: weapon.id,
        offset:weapon.offset,charge:guns.charge(weapon.id,simTick),
        behavior: weapon.behavior, mode: weapon.mode, activeUntil: weapon.activeUntil, width: weapon.width, damage: weapon.damage, energyCost: energyDue(weapon) })),
      aiPlan: aiPlan ? { ...aiPlan, target: aiPlan.target ? { ...aiPlan.target } : null, path: (aiPlan.path || []).map(point => ({ ...point })) } : null,
    };
  }
  function status() { return { alive, done, paused, simTick, autopilot: autoEnabled, speedMultiplier }; }
  function step(ticks = 1) {
    if (!Number.isSafeInteger(ticks) || ticks < 0) throw new RangeError('ticks must be a non-negative integer');
    let advanced = 0;
    while (advanced < ticks && alive && !done && !paused) { tick(STEP); advanced++; }
    return advanced;
  }

  // Keep both views of the opposing hull detached from its authoritative state.
  // Projectiles belong to their firing ship until they hit the other pilot.
  const duel = dueling ? {
    connect(other) { opponent=other; },
    sync() { enemies[0]=opponent.target(); decoys=opponent.decoys(); },
    decoys:()=>projector?.mirrored(ARENA_HIT_RADIUS)??[],
    target:()=>({ id:1, modelId:'rival', r:chassis.radius(ARENA_HIT_RADIUS), hullType:chassis.type, x:player.x, y:H-player.y, hp:player.hull, maxHp:maxHull,
      dead:player.hull<=0, shield:player.shield, maxShield, hitAt:player.hitAt, armorReduction:player.armorReduction,
      shieldKineticReduction:player.shieldKineticReduction,armorBeamReduction:player.armorBeamReduction,
      shieldReduction:player.shieldReduction, antiAirReduction:player.antiAirReduction,
      antiAir:stats.antiAir,interceptDps:stats.interceptDps,interceptRange:stats.interceptRange }),
    threats:(withTrails=false)=>bullets.filter(b=>!b.dead).map(b=>({...b, friendly:false, y:H-b.y, vy:-b.vy,
      ...(withTrails&&b.type==='missile'?{trail:trails.copy(b,H)}:{}),
      ...(b.hitIds?{hitIds:[...b.hitIds]}:{}),
      ...(b.rippleHitIds?{rippleHitIds:[...b.rippleHitIds]}:{})})),
    ability:()=>chassis.status(weaponStates),timeScale,graze:chassis.graze,
    screen:(b,from)=>screenShot({...b,y:H-b.y},{x:from.x,y:H-from.y}),
    strikeCarrier:b=>strikeCarrier({...b,y:H-b.y}),
    defendMissiles,
    receive:b=>damagePlayer({...b,y:H-b.y}),
    fields:pulses.fields,fieldEffect:b=>pulses.effectAt({x:b.x,y:H-b.y}),
    clearShots:(x,y,r)=>removeShots(x,y,r,true),cleared:()=>telemetry.recordClear(),
    suppress(duration,afterSlow){
      if(chassis.immune())return;
      player.suppressed=true;
      player.stunnedUntil=Math.max(player.stunnedUntil||0,elapsed+duration);
      applyAfterSlow(player,elapsed,afterSlow);
      salvo.cancel();guns.cancel();
      for(const w of weaponStates)w.activeUntil=0;
      if(chassis.beam)chassis.beam.activeUntil=-1;
    },
    move() { simTick++;elapsed=simTick*STEP;movePlayer(STEP); },
    fire, advance:()=>advanceShots(STEP), finish,
    hull:()=>player.hull, drones:()=>wing.snapshot(),
  } : null;
  // An escort gets the exact same pilot implementation, but no independent
  // encounter director, projectile integrator, loot/salvage logic or timer.
  if(support)return {
    id:support.ship.id,player,fire,projector,timeScale,receive:damagePlayer,immune:chassis.immune,radius:chassis.radius,effectAt:pulses.effectAt,
    setTestAutopilot,
    activate(){
      const mark = aiPlan?.target;
      return activateAbility(mark ? {x:mark.x-player.x, y:mark.y-player.y} : {x:0,y:-1});
    },
    move(tick){simTick=tick;elapsed=tick*STEP;movePlayer(STEP);},
    sustain(){chassis.impact(enemies,damageEnemy);updateSustainedWeapons();},
    defendMissiles,
    catchShot(b,from){
      if(screenShot(b,from))return true;
      if(Math.hypot(b.x-player.x,b.y-player.y)>=b.r+chassis.radius(b.barrage?5:12)){
        chassis.graze(b,from);
        return false;
      }
      b.dead=true;reportCover(b);damagePlayer(b);return true;
    },
    view(){
      const disabled=player.hull<=0;
      const blocked = disabled ? '僚舰无法行动' : support.abilityBlock();
      return {ship:{...support.ship},player:{...player},disabled,hull:Math.max(0,player.hull),maxHull,maxEnergy,maxShield,
        abilityMode:member.abilityMode,canSetAbilityMode:!disabled && !support.abilityBlock(true),
        ...tacticalReadout(),
        ability:chassis.status(weaponStates,blocked),drones:disabled?[]:wing.snapshot(),fields:disabled?[]:pulses.fields(),
        weapons:(chassis.beam?[...weaponStates,chassis.beam]:weaponStates).map(w=>({
          id:w.id,mode:w.mode,shots:w.shots,behavior:w.behavior,activeUntil:w.activeUntil,width:w.width,offset:w.offset,
          charge:guns.charge(w.id,simTick),
        }))};
    },
  };
  pilots.push(...lineup.map(({ship,hull,stats,side},i)=>createFlight({
    stats,hull,encounter,autopilot:true,testAutopilot,onEvent,
  },null,{ship,side,leader:player,world,telemetry,enemies,bullets,projectileCounts,projectileLimits,carriers,droneGuidance,damageEnemy,destroyEnemy,
    index:i+1, fleet, abilityBlock})));
  notice('start', { sceneName: dueling?'星港竞技场':environment.name, autopilot: autoEnabled, aiLevel });
  return {
    ...(duel?{duel}:{}), step, setControls, snapshot, frame, status, manualFire, activateAbility:()=>activateAbility(), updateLoadout,
    activateEscortAbility:index=>escortCommand(index), setEscortAbilityMode, setManualEscortPolicy,
    setAutopilot, setTestAutopilot, setSpeed, setPowerPriority,
    pause: () => setPaused(true), resume: () => setPaused(false),
    destroy() { alive = false; clearControls(); },
  };
}
