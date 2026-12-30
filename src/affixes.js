/** Each saved roll is a fraction of a design limit, not a new tier. */
import { CATALOG } from './catalog.js';
import { NEIGHBOR_AFFIXES } from './neighbor-affixes.js';

const profile = (label,limit,field) => ({label,limit,field,mode:'scale'});
const plus = (label,limit,field,unit='') => ({label,limit,field,unit,mode:'add'});
const points = (label,limit,field) => plus(label,limit,field,'pct');
const saving = (label,field) => ({label,limit:.30,field,unit:'pct',mode:'saving'});
export const AFFIXES = {
  ...NEIGHBOR_AFFIXES,
  driveSaving:saving('推进节能','driveEnergyPerSecond'), shieldSaving:saving('运行节能','shieldEnergyPerSecond'),
  rechargeSaving:saving('回盾节能','shieldEnergyPerPoint'), interceptSaving:saving('拦截节能','interceptEnergyCost'),
  power:profile('威力',.35,'damage'), rate:profile('射速',.25,'rate'),
  efficiency:profile('耗电',-.22,'energyCost'), velocity:profile('弹速',.30,'projectileSpeed'),
  range:profile('射程',.20,'range'), pierce:points('忽略固定减伤',.30,'pierce'),
  retention:points('贯穿伤害保留',.15,'pierceRetention'), width:profile('弹体宽度',.25,'width'),
  burst:profile('连发间隔',-.30,'burstInterval'), preheat:profile('预热时间',-.30,'chargeTime'),
  blast:profile('爆炸半径',.25,'splashRadius'), splash:points('溅射比例',.15,'splashFactor'),
  trigger:profile('感应距离',.20,'triggerRadius'), arming:profile('引信盲区',-.30,'armingDistance'),
  stay:profile('驻留时间',.40,'mineDuration'), seek:profile('索敌半径',.25,'seekRadius'),
  missileHp:profile('弹体耐久',.40,'missileHp'), interceptPower:profile('拦截威力',.35,'interceptPower'),
  turn:profile('导弹转速',.30,'turnRate'), fragment:profile('破片弹速',.30,'fragmentSpeed'),
  maneuver:profile('僚机机动',.25,'droneSpeed'),
  charge:profile('充能速度',.25,'rate'), radius:profile('作用半径',.2,'radius'),
  duration:profile('持续时间',.25,'duration'), slow:points('减速强度',.1,'slow'),
  afterSlow:points('余波压制射速',.25,'afterSlow'),
  // Systems use a small additive secondary benefit even on hulls with no native value.
  capacity:profile('容量',.40,'capacity'), guard:plus('主减伤',3,'guard'),
  crossGuard:plus('交叉减伤',2,'crossGuard'), output:plus('回能',.65,'regen','/秒'),
  supply:points('光束增伤',.08,'beamSupply'), shieldRate:plus('回盾',1.8,'shieldRegen','/秒'),
  storage:plus('储能',15,'energy'), loop:points('相邻储能回能增幅',.18,'loop'),
  delay:plus('快速回盾',.45,'shieldDelayCut'), reach:plus('拦截半径',36,'interceptRange'),
  mount:points('实弹增伤',.08,'mount'), impact:points('碰撞减伤',.08,'collisionReduction'),
  thrust:profile('推进性能',.32,'speed'), driveTap:plus('邻接动力',.35,'driveTap'),
  escape:points('逃离概率',.05,'escapeBonus'), repair:plus('战后修复',8,'repair'),
  aim:points('火控增伤',.04,'aiDamageBonus'),
  focus:points('聚焦增伤',.05,'focus'), lens:profile('束宽损失',-.50,'narrow'),
  focusSpeed:points('邻接弹速',.10,'focusSpeed'), scanDamage:points('扫描增伤',.04,'scanDamage'),
  scanSpeed:points('扫描弹速',.05,'scanSpeed'),scanAA:points('近防射速增幅',.08,'scanAA'),
  // Auxiliary multipliers are applied to the weapon only if a compatible mount is connected.
  chargePower:profile('蓄能威力',.12,'damageMultiplier'), chargeSaving:profile('蓄能耗电',-.12,'energyMultiplier'),
  swingSpeed:points('弹速',.18,'velocityBonus'), swingSaving:points('节能',.08,'saving'),
  swingRate:points('射速',.10,'rateBonus'), bank:profile('侧飞距离',-.30,'sideDistance'),
  sideTurn:points('侧射转速',.2,'turnBonus'),sideSaving:profile('额外耗电',-.6,'extraCost'),
  sync:points('联动幅度',.05,'linkBoost'),linkCost:points('触发节能',.06,'saving'),
  linkSaving:points('联动节能',.1,'linkSaving'),flight:points('离舰移速',.25,'flightBonus'),
  search:profile('索敌距离',.20,'droneSeekRadius'),autonomousSaving:profile('额外耗电',-.40,'extraCost'),
  mountRange:points('挂载射程',.15,'rangeBonus'),mountPierce:points('挂载忽略固定减伤',.10,'pierceBonus'),
  linkDamage:points('联动威力',.06,'linkDamage'),
};

export function affixRule(def,key) {
  const {family,weapon}=def;
  if (key==='width'&&weapon?.rippleMaxWidth) return profile('波动末宽',.20,'rippleMaxWidth');
  if (key==='stay'&&weapon?.loiterTime) return profile('盘旋时间',.40,'loiterTime');
  if (key==='crossGuard') return family==='armor'?plus('装甲减光束',2,'armorBeamReduction'):plus('护盾减实弹',2,'shieldKineticReduction');
  if (key==='output'&&family==='reactor') return profile('回能',.32,'regen');
  if (key==='guard'||key==='capacity') {
    const [field,subject,guard]=def.stats.armor?['armor','装甲耐久','实弹减伤']:
      def.stats.shield?['shield','护盾容量','光束减伤']:def.stats.antiAir?['antiAir','近防射速','制导减伤']:['energy','储能'];
    return key==='capacity'?profile(subject,.40,field):plus(guard,3,field+'Reduction');
  }
  return AFFIXES[key];
}

// Both equipment cards and persisted workshop messages describe actual effects.
export function affixLabel(d,key,part) {
  const {label,mode,unit,limit}=affixRule(d,key);
  const value=limit*part,percent=mode==='scale'||unit==='pct';
  const amount=Number((Math.abs(value)*(percent?100:1)).toFixed(4));
  if(key==='delay')return label+'（野外回盾 +'+amount+'/秒，竞技场提前 '+amount+' 秒）';
  return label+' '+(value>=0?'+':'−')+amount+(percent?'%':unit);
}

export const affixScore = rolls => Math.round(Object.values(rolls??{}).reduce((a,b)=>a+b,0)*1e6)/1e6;
export const AFFIX_STEP=.05;
export const OVERLIMIT_VALUE=1.2;
const unitsPerPoint=Math.round(1/AFFIX_STEP);
// The catalog consumes inclusive hundredths. Rolls use integer steps throughout.
const bands={
  white:  {score:[0,0],     count:[0,0]},
  green:  {score:[25,75],   count:[1,2]},
  blue:   {score:[80,150],  count:[2,3]},
  purple: {score:[155,200], count:[2,4]},
  orange: {score:[205,250], count:[3,4]},
};
const grades=Object.keys(bands);
export const scoreRange = rarity => bands[rarity]?.score?.slice() ?? null;
export const affixCountRange = rarity => bands[rarity]?.count?.slice() ?? null;
export const qualityCap = rarity => (bands[rarity]?.score?.[1]??0)/100;
export const nextQuality = rarity => {
  const index=grades.indexOf(rarity);
  return index>0 ? grades[index+1]??null : null;
};
export const refitQuality = refit => refit.promoted ? nextQuality(refit.baseRarity) : refit.baseRarity;

// Saved items keep their original rolls, including low greens below 0.25.
// Only newly generated equipment must meet the minimum score and count.
export const qualityFor = score => grades.find(grade=>score<=bands[grade].score[1]/100);

// A saved refit pins the original quality and appraisal. Keep pre-grid rolls
// exactly as they were until that particular affix is rerolled.
export function validAffixes(def,rolls,refit) {
  if (!rolls||typeof rolls!=='object'||Array.isArray(rolls)) return false;
  const pairs=Object.entries(rolls);
  if(pairs.length>4||!pairs.every(([key,part])=>def.affixPool?.includes(key)&&
    Number.isFinite(part)&&part>0&&(key===refit?.overlimit?part===OVERLIMIT_VALUE:part<=1)))return false;
  if(refit===undefined)return affixScore(rolls)<=qualityCap('orange');
  if(!refit||typeof refit!=='object'||Array.isArray(refit)||!pairs.length)return false;
  const {baseRarity,baseScore,promoted,rollCount,overlimit}=refit;
  if(!Number.isFinite(baseScore)||baseScore<=0||baseScore>pairs.length||
    !qualityCap(baseRarity)||qualityFor(baseScore)!==baseRarity||
    !Number.isSafeInteger(rollCount)||rollCount<0||typeof promoted!=='boolean')return false;
  const cap=qualityCap(refitQuality(refit));
  if(promoted&&(!cap||pairs.length<=qualityCap(baseRarity)))return false;
  if(overlimit!==null&&(typeof overlimit!=='string'||!Object.hasOwn(rolls,overlimit)))return false;
  const beforeLimit=overlimit===null?affixScore(rolls):affixScore({...rolls,[overlimit]:1});
  return beforeLimit<=cap&&(rollCount>0||beforeLimit===baseScore);
}

/** Choose the quality budget first, then give each slot at least one step. */
export function rollAffixes(type,random,{rarity,preferred=[]}={}) {
  const pool=CATALOG[type]?.affixPool?.slice();
  if (!pool?.length) return {};
  const band=bands[rarity??grades[Math.floor(random()**2*grades.length)]];
  if (!band?.score?.[1]) return {};
  const [low,high]=band.score.map(n=>n*unitsPerPoint/100);
  let budget=low+Math.floor(random()*(high-low+1));
  const [minimum,maximum]=band.count;
  const maxCount=Math.min(maximum,pool.length);
  const count=minimum+Math.floor(random()**1.5*(maxCount-minimum+1));
  const rolls={};
  for(let slots=count;slots>0;slots--){
    const favoured=pool.filter(key=>preferred.includes(key));
    const options=favoured.length&&random()<.6?favoured:pool;
    const key=options[Math.floor(random()*options.length)];
    pool.splice(pool.indexOf(key),1);
    const lo=Math.max(1,budget-unitsPerPoint*(slots-1)), hi=Math.min(unitsPerPoint,budget-slots+1);
    const points=lo+Math.floor(random()*(hi-lo+1));
    rolls[key]=points/unitsPerPoint;
    budget-=points;
  }
  return rolls;
}

const precise=value=>Math.round(value*1e6)/1e6;
export function applyAffixes(def,stats,weapon,modifier,rolls) {
  for(const [key,part] of Object.entries(rolls)){
    const {limit,field,mode}=affixRule(def,key);
    const value=part*limit;
    // A pulse device can both fire a weapon and provide a passive neighbor bonus.
    const target=NEIGHBOR_AFFIXES[key]?stats:weapon||modifier||stats;
    // Only the portion beyond a perfect roll may bypass the shared pierce cap.
    if(part>1&&(field==='pierce'||field==='pierceBonus'))target.pierceOverflow=precise(value-limit);
    if(field==='damage') stats[weapon.attackType]*=1+value;
    else if(field==='rate') weapon.interval/=1+value;
    else if(field==='extraCost') modifier.energyMultiplier=1+(modifier.energyMultiplier-1)*(1+value);
    else if(mode==='saving') target[field]=precise(target[field]*(1-value));
    else target[field]=precise(mode==='scale'?target[field]*(1+value):(target[field]||0)+value);
  }
}
