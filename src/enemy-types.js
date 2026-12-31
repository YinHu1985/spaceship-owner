import { getSectorInfo, getDifficultyInfo } from './campaign.js';

// Shared silhouette, identity and combat role for each escort commander.
export const ENEMY_HULL_TYPES = Object.freeze({
  lance:'spinal', scythe:'assault', prism:'guardian', hive:'carrier', arsenal:'arsenal', bastion:'energy',
});

/** Hulls describe a combat role; strength paint is deliberately independent. */
export const ENEMY_MODELS = Object.freeze(Object.fromEntries([
  {id:'dart',name:'截击机',role:'高速单发',description:'窄三角机翼，单发瞄准实弹。可参与直线飞越、俯冲突袭或重机护航；飞越编队不射击，俯冲编队打一轮便转向撤离。',attackType:'kinetic',boss:false,defenseType:null,hull:.9,speed:1.18,weave:20,frequency:1.1,interval:2.55,damage:.6,pattern:'single'},
  {id:'skimmer',name:'游击机',role:'横向游击',description:'后掠翼与分离机身，沿侧翼快速掠袭或弧线串列穿越战场。射出低威力光束，难度上升后改为多束扇形压制。',attackType:'beam',boss:false,defenseType:null,hull:1,speed:1,weave:48,frequency:1.4,interval:2.7,damage:.34,pattern:'beam-fan'},
  {id:'lancer',name:'长矛炮艇',role:'慢速重炮',description:'狭长轴向炮管，短暂蓄力后发射高伤害光束。驻留编队在战场上方射击数轮后撤退，不会无限停留。',attackType:'beam',boss:false,defenseType:null,hull:1.15,speed:.82,weave:12,frequency:.9,interval:3.6,damage:1.6,pattern:'heavy'},
  {id:'gunship',name:'双联炮艇',role:'双炮齐射',description:'宽肩并列炮座，同时射出多枚实弹，高难度下增加炮位。',attackType:'kinetic',boss:false,defenseType:null,hull:1.1,speed:.92,weave:18,frequency:1,interval:3.15,damage:.45,pattern:'twin'},
  {id:'bomber',name:'导弹轰炸机',role:'双舱导弹',description:'两侧发射舱逐枚射出追踪导弹，高难度下每轮弹数更多。',attackType:'missile',boss:false,defenseType:null,hull:1.1,speed:.8,weave:20,frequency:.8,interval:3.7,damage:.8,pattern:'missile-pair'},
  {id:'suppressor',name:'压制机',role:'扇形压制',description:'三叉炮口和展开翼面，密集的低威力实弹呈扇形覆盖航道，高难度下扇面更宽。',attackType:'kinetic',boss:false,defenseType:null,hull:1,speed:.9,weave:27,frequency:1.1,interval:3.8,damage:.25,pattern:'fan'},
  {id:'courier',name:'武装运输机',role:'装备运输',description:'两侧方形集装舱和中央货箱标识。击毁后掉落装备或货物，拾取后在战斗胜利时送入战利品整理窗口。',attackType:'kinetic',boss:false,supply:true,defenseType:null,hull:1.6,speed:.9,weave:35,frequency:.8,interval:4.5,damage:.55,pattern:'supply'},
  {id:'turret',name:'固定防卫炮台',role:'定点重炮',description:'八角固定底座与旋转炮管，驻守平台或陆地，短暂瞄准后发射重型实弹。仅在有地表的航道出现；舰船可以从其上空飞越。',attackType:'kinetic',boss:false,surface:true,defenseType:null,hull:1.7,speed:0,weave:0,frequency:0,interval:3.8,damage:1.5,pattern:'heavy'},
  {id:'crawler',name:'履带导弹车',role:'地面机动',description:'横置双履带底盘与双舱发射架，在平台或陆地内横向移动，向空中投射导弹。随地表向后掠过，不会离开地面追击舰船。',attackType:'missile',boss:false,surface:true,defenseType:null,hull:1.4,speed:0,weave:0,frequency:0,interval:4.3,damage:.9,pattern:'missile-pair'},
  {id:'tender',name:'维修支援艇',role:'战地抢修',description:'沿编队后方通过，周期性修复附近受损的巡逻机。',attackType:'beam',support:true,boss:false,defenseType:null},
  {id:'aegis',name:'屏障护航艇',role:'区域防护',description:'为附近的巡逻机补充临时护盾，并拦截来袭导弹。',attackType:'missile',support:true,boss:false,defenseType:null},
  {id:'rock',name:'漂流岩块',role:'航道障碍',description:'缓慢漂移，阻挡我方火力。可以击碎或绕过。',attackType:'kinetic',object:true,boss:false,defenseType:null},
  {id:'tank',name:'失控能源罐',role:'连锁爆破',description:'被击穿后释放冲击波，清除附近敌弹并损伤敌机。',attackType:'beam',object:true,boss:false,defenseType:null},
  {id:'warhead',name:'分裂弹头',role:'可拦截',description:'武库母舰发射的重型弹头。接近时分裂成扇形弹幕，可提前击毁或用防空拦截。',attackType:'missile',object:true,boss:false,defenseType:null},
  {id:'orrery',name:'星轨阵列舰',role:'限时生存',description:'展开后在 25 秒内自行耗尽。依次释放旋臂、带移动缺口的星门和双星交织弹幕。机心亮点为判定区。攻击最多缩短四分之一时间。',attackType:'beam',boss:true,major:true,survival:true,defenseType:'kinetic',pattern:'orrery'},
  {id:'prism',name:'棱镜巡航舰',role:'旋转光幕',description:'两座护盾发生器绕核心旋转，制造留有缺口的光幕。每击破一座，护盾和光幕都会削弱。',attackType:'beam',boss:true,defenseType:'beam',pattern:'prism'},
  {id:'bastion',name:'堡垒重炮舰',role:'重炮齐射',description:'正面三块装甲板抵挡来袭火力，反应堆周期过载加快齐射。打穿一处即可攻击核心，逐块拆除可进一步降低装甲减伤。',attackType:'kinetic',boss:true,defenseType:'kinetic',pattern:'bastion'},
  {id:'hive',name:'蜂巢指挥舰',role:'舰载机群',description:'四座机库放出携带光束炮的截击机。拆掉机库可减少增援并削弱防空。',attackType:'missile',boss:true,defenseType:'missile',pattern:'hive'},
  {id:'lance',name:'轴炮巡洋舰',role:'轴向重击',description:'两轮重光束后锁定航道并持续照射。击破输能器能打断照射，全部拆除后只剩单发。',attackType:'beam',boss:true,defenseType:'beam',pattern:'lance'},
  {id:'arsenal',name:'武库母舰',role:'交替舷射',description:'两舷发射可击毁的分裂弹头。拆除导弹舱可压制发射并削弱防空。',attackType:'missile',boss:true,defenseType:'missile',pattern:'arsenal'},
  {id:'scythe',name:'镰翼突击舰',role:'斜向突进',description:'预警后斜向冲刺，急停后暴露核心。击破推进器可缩短冲刺，全部拆除后停止突进。',attackType:'kinetic',boss:true,defenseType:'kinetic',pattern:'scythe'},
  {id:'siege',name:'攻城主炮舰',role:'蓄力主炮',description:'大型散热翼围绕轴向炮管。主炮依次蓄力、锁定航道、持续照射；击破输能器可打断主炮，散热器受损会延长冷却。',attackType:'beam',boss:true,major:true,defenseType:'beam',pattern:'siege'},
  {id:'warden',name:'归零者',role:'航道防卫中枢',description:'空间站交替释放实弹和光束，绿色标记预告缺口，久战后威力提升。主炮先追踪再锁定航道，击破输能器可中断照射。半血后缺口收窄，照射结束时两翼补射。建议三舰出战。',attackType:'beam',boss:true,major:true,final:true,defenseType:'beam',pattern:'warden'},
].map(model=>[model.id,Object.freeze(model)])));

export const ENEMY_RANKS = Object.freeze([
  {index:0,name:'常规',color:'#d3dde1',body:'#7f939f',edge:'#d6e2e5',dark:'#354955'},
  {index:1,name:'改进',color:'#9ddd9d',body:'#628b6a',edge:'#b1dcb4',dark:'#2c4b39'},
  {index:2,name:'强化',color:'#87bcec',body:'#507b9f',edge:'#a9d4ef',dark:'#263e5a'},
  {index:3,name:'精锐',color:'#c5a1ef',body:'#8364a3',edge:'#ddc0f2',dark:'#493557'},
  {index:4,name:'王牌',color:'#efb56f',body:'#a77a49',edge:'#f5d1a1',dark:'#5d3f29'},
  {index:5,name:'禁卫',color:'#ef8e8c',body:'#aa5b62',edge:'#f2b2b2',dark:'#5d303a'},
].map(rank=>Object.freeze(rank)));

/** This paint tier reads only the encounter's numerical strength, never its role. */
export function getEnemyRank(sector=1,danger=1,difficulty) {
  const localDanger=Math.max(1,Math.min(5,Number(danger)||1));
  const strength=(Number.isInteger(difficulty)&&difficulty>=1&&difficulty<=10?getDifficultyInfo(difficulty):getSectorInfo(sector)).enemyScale*(1+(localDanger-1)*.08);
  const thresholds=[1,1.45,2.05,2.65,3.25,3.88];
  let index=0;for(let i=1;i<thresholds.length;i++)if(strength>=thresholds[i])index=i;
  return ENEMY_RANKS[index];
}

// These creatures have animated anatomy rather than an equipment bay or
// a pre-rendered hull. Keep them out of the mechanical hull/texture catalog.
export const WILD_MODELS = Object.freeze(Object.fromEntries([
  {id:'skate',family:'beasts',name:'掠影鳐',role:'侧翼扑击',description:'成群游入，收拢鳍翼后沿橙色虚线扑向锁定位置。横向离开扑击线，避免迎头撞击。',attackType:'kinetic',boss:false,defenseType:null},
  {id:'leviathan',family:'beasts',name:'潮脊巨兽',role:'蓄力冲撞',description:'背甲抵挡实弹。冲撞前鳍根亮起，虚线锁定后不再追踪。避开冲撞，再趁甲壳舒张时集中火力。',attackType:'kinetic',boss:true,defenseType:'kinetic'},
  {id:'shard',family:'crystal',name:'游离晶簇',role:'扇形晶刺',description:'外层晶片旋转，亮起金色尖端后沿预告方向射出晶刺。向扇形间隙移动。',attackType:'kinetic',boss:false,defenseType:null},
  {id:'geode',family:'crystal',name:'虹裂晶核',role:'双路折射',description:'核心由护盾保护。紫色虚线会在折射点分叉，随后两路同时照射。避开交点，趁核心黯淡时攻击。',attackType:'beam',boss:true,defenseType:'beam'},
].map(model => [model.id,Object.freeze(model)])));

export function getEnemyModel(id) {return ENEMY_MODELS[id] || WILD_MODELS[id] || ENEMY_MODELS.dart;}
