import { rng } from './random.js';

// Chinese names for the 88 constellations. The letters are in-game system
// identifiers, independent of a star's class, inhabitants and facilities.
const CONSTELLATIONS = `
  仙女 唧筒 天燕 宝瓶 天鹰 天坛 白羊 御夫 牧夫 雕具 鹿豹
  巨蟹 猎犬 大犬 小犬 摩羯 船底 仙后 半人马 仙王 鲸鱼 蝘蜓
  圆规 天鸽 后发 南冕 北冕 乌鸦 巨爵 南十字 天鹅 海豚 剑鱼
  天龙 小马 波江 天炉 双子 天鹤 武仙 时钟 长蛇 水蛇 印第安
  蝎虎 狮子 小狮 天兔 天秤 豺狼 天猫 天琴 山案 显微镜 麒麟
  苍蝇 矩尺 南极 蛇夫 猎户 孔雀 飞马 英仙 凤凰 绘架 双鱼
  南鱼 船尾 罗盘 网罟 天箭 人马 天蝎 玉夫 盾牌 巨蛇 六分仪
  金牛 望远镜 三角 南三角 杜鹃 大熊 小熊 船帆 室女 飞鱼 狐狸
`.trim().split(/\s+/);

/** Every chart uses the same seeded catalogue, so jumping ahead or loading
 * a different sector first cannot allocate the same designation twice. */
export function constellationNames(seed,sector,config) {
  const random=rng(`${seed}:constellations`);
  const stars=CONSTELLATIONS.map(name=>({name,first:Math.floor(random()*4)}));
  for(let i=stars.length-1;i>0;i--){
    const j=Math.floor(random()*(i+1));
    [stars[i],stars[j]]=[stars[j],stars[i]];
  }
  // A compact chart may have an extra return gate in slot 15. Reserve it
  // even on a terminal chart so naming never depends on gate placement.
  const mainSlots=Math.max(16,config.sectorSize);
  const offset=sector===1?0:mainSlots+(sector-2)*(config.smallSectorSize??mainSlots);
  const letters='ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  return index=>{
    const slot=offset+index, cycle=Math.floor(slot/stars.length);
    const {name,first}=stars[slot%stars.length];
    // The largest custom campaign exceeds 88 × 26 ordinary designations.
    const prefix=letters[Math.floor(cycle/letters.length)-1]??'';
    const suffix=prefix+letters[(first+cycle)%letters.length];
    return name+'座'+suffix;
  };
}
