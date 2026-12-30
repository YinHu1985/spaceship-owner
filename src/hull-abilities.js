import { HULL_TYPES } from './hull-types.js';

// Each entry pays for the next level of one ship's AI, using the shared log balance.
export const ABILITY_COSTS = Object.freeze([20,40,80,140,220]);
const percent = value => Math.round(value*100)+'%';
const seconds = value => value+' 秒';

// All combat timings are seconds. Keep the increments in integer tenths or
// percentage points so UI quotes and simulation thresholds use the same values.
const training = {
  spinal: {
    values: n => ({cooldown:45-3*n,duration:3.45,beamDamage:30+6*n,beamWidth:n>=3?84:64,moveScale:n===5?1:.65}),
    rows: [['每段伤害','beamDamage'],['冷却','cooldown',seconds]],
    milestones: ['光束宽度从 64 增至 84。','蓄力和照射期间可全速移动。'],
    describe: p => `向前照射 3 秒，每段基础伤害 ${p.beamDamage}，光束宽度 ${p.beamWidth}。${p.moveScale===1?'开火时可全速移动。':'开火时移速降低 35%。'}`,
  },
  assault: {
    values: n => ({cooldown:(80-2*n)/10,duration:.7,impactScale:(100+10*n)/100,recoveryScale:n>=3?1:.5,maxCharges:n===5?3:2}),
    rows: [['冲撞伤害','impactScale',percent],['单次充能','cooldown',seconds]],
    milestones: ['冲撞返回后不再减速。','储备上限从 2 次增至 3 次。'],
    describe: p => `冲撞造成 ${percent(p.impactScale)} 伤害，往返无敌并消除撞到的敌弹。可储备 ${p.maxCharges} 次。${p.recoveryScale===1?'返回后不减速。':''}`,
  },
  interceptor: {
    values: n => ({duration:n===5?3.5:3,slowScale:(30-n)/100,damageScale:(100+4*n)/100,grazeEnergy:n>=3?1:0}),
    rows: [['敌方行动速度','slowScale',percent],['期间武器伤害','damageScale',percent]],
    milestones: ['每次擦弹恢复 1 点能量，每秒最多 3 点。','子弹时间从 3 秒延长至 3.5 秒。'],
    describe: p => `子弹时间持续 ${seconds(p.duration)}，敌方速度降至 ${percent(p.slowScale)}，本舰武器伤害升至 ${percent(p.damageScale)}。擦弹缩短冷却${p.grazeEnergy?'并回能':''}。`,
  },
  guardian: {
    values: n => ({duration:(40+2*n)/10,panelScale:(100+10*n)/100,panelRepair:n>=3?4:5,restorePanels:n===5}),
    rows: [['无敌时间','duration',seconds],['环绕护盾耐久','panelScale',percent]],
    milestones: ['环绕护盾重建时间从 5 秒缩短至 4 秒。','启动时立即重建并补满两面环绕护盾。'],
    describe: p => `环绕护盾耐久为原来的 ${percent(p.panelScale)}，破碎 ${seconds(p.panelRepair)} 后恢复。启动后无敌 ${seconds(p.duration)}${p.restorePanels?'，并立即补满两面环绕护盾':''}。`,
  },
  carrier: {
    values: n => ({duration:(60+4*n)/10,delayScale:(60-n)/100,droneHp:24+4*n,repairSeconds:n>=3?3:4,extraScout:n===5}),
    rows: [['出击时间','duration',seconds],['出击射击间隔','delayScale',percent],['舰载机耐久','droneHp']],
    milestones: ['舰载机重建时间从 4 秒缩短至 3 秒。','额外配备一架舰载截击机。'],
    describe: p => `自带 ${p.extraScout?2:1} 架截击机。集中出击 ${seconds(p.duration)}，射击间隔缩短至 ${percent(p.delayScale)}。舰载机耐久 ${p.droneHp}，击落后 ${seconds(p.repairSeconds)} 重建。`,
  },
  arsenal: {
    values: n => ({duration:(10+n)/10,reserveDamageScale:(100+5*n)/100,loadSeconds:(80-6*n)/10,reserveCostScale:n>=3?.75:1,reserveMax:n===5?3:2,initialReserve:n===5?2:1}),
    rows: [['储备弹药伤害','reserveDamageScale',percent],['每轮装填','loadSeconds',seconds],['齐射时间','duration',seconds]],
    milestones: ['储备弹药耗能降低 25%。','每门武器最多储备 3 轮，开战时已有 2 轮。'],
    describe: p => `每门常规武器开战储备 ${p.initialReserve} 轮，最多 ${p.reserveMax} 轮，每轮装填 ${seconds(p.loadSeconds)}。齐射持续 ${seconds(p.duration)}，储备弹伤害为常规射击的 ${percent(p.reserveDamageScale)}，耗能为其 ${percent(p.reserveCostScale)}。`,
  },
  phase: {
    values: n => ({duration:(40+2*n)/10,projectionScale:(50+4*n)/100,cooldown:n>=3?11:12,maxCharges:n===5?3:2}),
    rows: [['投影伤害','projectionScale',percent],['投影时间','duration',seconds]],
    milestones: ['单次充能从 12 秒缩短至 11 秒。','储备上限从 2 次增至 3 次。'],
    describe: p => `投影留在原地吸引火力，以 ${percent(p.projectionScale)} 威力独立射击 ${seconds(p.duration)}。每 ${seconds(p.cooldown)}充能一次，可储备 ${p.maxCharges} 次。`,
  },
  energy: {
    values: n => ({duration:(60+4*n)/10,regenScale:(20+n)/10,delayScale:(60-n)/100,restoreEnergy:n>=3?.1:0,passiveScale:n===5?1.35:1.25}),
    rows: [['过载时间','duration',seconds],['过载供能','regenScale',percent],['过载射击间隔','delayScale',percent]],
    milestones: ['启动时立即恢复储能上限的 10%。','反应堆常驻增产从 25% 提高至 35%。'],
    describe: p => `反应堆常驻增产 ${percent(p.passiveScale-1)}。过载 ${seconds(p.duration)}，供能升至 ${percent(p.regenScale)}，常规武器和僚机的射击间隔缩短至 ${percent(p.delayScale)}。${p.restoreEnergy?'启动时恢复 10% 储能。':''}`,
  },
};

export function abilityProfile(type, level=0) {
  if (!Object.hasOwn(training,type)) return {level:0,cooldown:0,duration:0,maxCharges:1,description:''};
  const n = Number.isInteger(level) ? Math.max(0,Math.min(ABILITY_COSTS.length,level)) : 0;
  const def = training[type], hull = HULL_TYPES[type];
  const profile = {level:n,cooldown:hull.cooldown,maxCharges:1,...def.values(n)};
  profile.description = n ? def.describe(profile) : hull.description;
  return profile;
}

export function abilityUpgradeRows(type, level=0) {
  const current=abilityProfile(type,level);
  const next=current.level<ABILITY_COSTS.length ? abilityProfile(type,current.level+1) : null;
  return training[type].rows.map(([label,key,format=String])=>({
    label, current:format(current[key]), next:next?format(next[key]):null,
  }));
}

export function abilityMilestones(type) {
  return training[type].milestones.map((description,i)=>({level:i===0?3:5,description}));
}
