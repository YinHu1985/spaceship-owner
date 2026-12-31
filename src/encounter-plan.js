import { ENEMY_MODELS, WILD_MODELS, getEnemyModel } from './enemy-types.js';
import { getFixedTarget } from './fixed-targets.js';
import { rng } from './random.js';

/** Encounter roles are independent of regional numerical difficulty. */
export const BATTLE_TYPES = Object.freeze({
  balanced: Object.freeze({ label: '均衡战', summary: '巡逻机与指挥舰混合编队。' }),
  swarm: Object.freeze({ label: '扫荡战', summary: '密集轻型机群，弹幕密度高。' }),
  fortified: Object.freeze({ label: '防御特化战', summary: '护航机群较少，指挥舰强化单一防护。' }),
});

const BOSS_MODELS = ['prism', 'bastion', 'hive', 'lance', 'arsenal', 'scythe'];
const DEFENSE_TYPES = ['beam', 'kinetic', 'missile'];
const validType = type => Object.hasOwn(BATTLE_TYPES, type);
const encounterSeed = encounter => (Number(encounter.seed) || 1597334677) >>> 0;

/** Preview and combat consume the same detached plan. No combat RNG is advanced. */
export function getEncounterPlan(encounter = {}) {
  if (encounter.finalBoss === true) {
    return { battleType: 'balanced', label: '最终决战', summary: '航道防卫中枢：蓄力主炮与复合防护。',
      bosses: [{ modelId: 'warden', defenseType: ENEMY_MODELS.warden.defenseType }] };
  }
  const mark=getFixedTarget(encounter);
  if (mark && !encounter.occupation) {
    const family=getEnemyModel(mark.models[0]).family;
    return {battleType:'balanced',label:'首领战',summary:mark.summary,
      ...(family?{family}:{}),
      bosses:mark.models.map((modelId,i)=>({modelId,defenseType:getEnemyModel(modelId).defenseType,
        ...(i===mark.models.length-1?{name:mark.name}:{})}))};
  }
  if (!encounter.occupation && ['beasts','crystal'].includes(encounter.template)) {
    const family = encounter.template, beasts = family === 'beasts';
    const modelId = beasts ? 'leviathan' : 'geode';
    const summary = beasts
      ? '掠影鳐交错扑击。橙色虚线锁定后横向躲避，巨兽扑空后短暂暴露弱点。'
      : '游离晶簇发射扇形晶刺。紫色虚线标记两路折射光束，远离交点后反击。';
    return {battleType:'balanced',family,label:beasts?'兽群围猎':'晶核折射',summary,
      bosses:Array.from({length:Number(encounter.bossCount)>=2?2:1},()=>({modelId,defenseType:WILD_MODELS[modelId].defenseType}))};
  }
  const battleType = validType(encounter.battleType) ? encounter.battleType : 'balanced';
  const seed = encounterSeed(encounter), featureSeed = (seed ^ 0x5bd1e995) >>> 0;
  const danger = Math.max(1, Math.min(5, Number(encounter.danger) || 1));
  const bossCount = Number(encounter.bossCount) >= 2 ? 2 : 1;
  const majorBoss = encounter.majorBoss === undefined ? danger >= 3 && (featureSeed >>> 8) % 100 < 35 : Boolean(encounter.majorBoss);
  const random = rng(`${seed}:encounter-bosses:${battleType}`);
  // A siege hull's visible shield generators retain their meaning. Other
  // specialist fleets choose one defense direction and matching hulls.
  const specialization = battleType === 'fortified'
    ? majorBoss ? 'beam' : DEFENSE_TYPES[Math.floor(random() * DEFENSE_TYPES.length)] : null;
  const available = BOSS_MODELS.filter(modelId => !specialization || ENEMY_MODELS[modelId].defenseType === specialization);
  // Both a blockade and a commissioned hunt require a kill, never a timeout.
  const survival = !encounter.occupation && encounter.troopId!=='hunt' && !specialization && !majorBoss && (encounter.survivalBoss ??
    (encounter.majorBoss === undefined && danger >= 2 && rng(`${seed}:survival`)() < .22));
  const bosses = [];
  for (let index = 0; index < bossCount; index++) {
    const modelId = survival && index === bossCount-1 ? 'orrery' : majorBoss && index === 0 ? 'siege' : available.splice(Math.floor(random() * available.length), 1)[0];
    bosses.push({ modelId, defenseType: ENEMY_MODELS[modelId].defenseType });
  }
  return { battleType, ...BATTLE_TYPES[battleType], bosses };
}

/** Called once when a new encounter is created; save the resulting battleType. */
export function createEncounterPlan(encounter = {}) {
  if (validType(encounter.battleType) || encounter.finalBoss === true) return getEncounterPlan(encounter);
  const roll = rng(`${encounterSeed(encounter)}:encounter-role`)();
  const battleType = roll < .45 ? 'balanced' : roll < .75 ? 'swarm' : 'fortified';
  return getEncounterPlan({ ...encounter, battleType });
}
