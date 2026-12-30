// Distances are in combat units. Angles in the source table are in degrees.
// id, name, family, outline, price, damage per impact, cycle, cost per cycle,
// range, speed, trajectory, extra affixes, compatible mounts, handling.
const models = [
  ['beam','红激光炮','beam','2直',190,10,0.2,0.55,660,880,
    {pierceRetention:0.6}, 'velocity range retention','蓄摆伺联棱', '细束速射，每贯穿一艘敌舰就会减弱。适合装在舱室边角迎击小型机群。单发伤害低，难以击穿厚盾。'],
  ['beam_twin','蓝激光炮','beam','3角',300,12,0.3,1.5,780,800,
    {beamSpacing:96,width:10,pierceRetention:0.8,projectileCount:2}, 'width velocity retention','蓄摆伺联棱', '两束光平行射出，间距 96，贯穿后伤害逐次衰减。宽体敌舰容易同时中两束，小型目标可能从中间穿过。'],
  ['beam_uv','紫外脉冲炮','beam','3直',345,15,0.6,2.4,840,1060,
    {burstInterval:0.08,pierceRetention:0.5,projectileCount:3}, 'burst pierce velocity','蓄摆伺联棱', '朝同一方向快速连射三束光，短暂瞄准也能打完一轮。光束贯穿后减弱，每束单独计算减伤。'],
  ['beam_x','X 射线炮','beam','4直',440,44,0.9,2.88,980,1400,
    {width:6,pierceRetention:1}, 'width pierce velocity','蓄摆伺联棱', '细束沿直线贯穿，沿途伤害不衰减。适合穿过前排打击后方，对孤立目标的每格输出偏低。'],
  ['beam_gamma','伽马射线炮','beam','4T',540,86,1,6,560,1180,
    {chargeTime:0.35,pierceRetention:0.35}, 'preheat pierce range','联棱', '预热后沿锁定方向打出强光束，适合近距离击穿厚盾。射程短，难以追击横移目标，贯穿后威力大幅降低。'],
  ['beam_red','快子光矛','beam','5十',125000,100,2.4,13.5,1080,0,
    {pierceRetention:1,returnDelay:0.45,projectileCount:2}, '','', '红色特装。瞬时贯穿，0.45 秒后沿原线回扫一次，两次均不衰减。适合锁定首领射线。横移目标能避开回扫，单轮耗电高。'],
  ['wave_lance','狭束波动炮','beam','3直',360,30,0.75,2.1,900,820,
    {rippleMaxWidth:180}, 'range width velocity pierce','蓄联', '远窄波。远端狭长，适合纵列增援。留在后排即可开火。贴脸覆盖最窄。'],
  ['wave_arc','衍射波动炮','beam','3角',355,20,0.5,1.6,600,700,
    {rippleMaxWidth:270}, 'range width velocity pierce','蓄联', '中程波。守住从两翼汇合的航线。适合中距离横移，触及不了远端炮台。'],
  ['wave_fan','广角波动炮','beam','3直',340,12,0.25,0.95,360,620,
    {rippleMaxWidth:450}, 'range width velocity pierce','蓄联', '近宽波。高频扫过大扇面。贴近密集机群最强。散开后要主动追敌。'],
  ['mini_cannon','袖珍机炮','cannon','1单',85,5,0.25,0.28,390,660,
    {}, 'velocity range pierce','摆伺联', '直射实心弹，无爆炸。单格补火力，可带动重炮。射程短，遇装甲容易失效。'],
  ['cannon','物质炮','cannon','2直',170,13,0.32,0.8,760,640,
    {splashRadius:36}, 'velocity blast splash','摆伺联', '弹头命中起爆，直线飞行。供电压力小，爆炸只能波及贴近的小机。'],
  ['coil','线圈炮','cannon','3角',295,16,0.72,2.34,720,880,
    {burstInterval:0.09,projectileCount:3,splashRadius:18}, 'burst velocity pierce','摆伺联', '连续点射三发，每发命中时小范围爆炸。适合瞄准静止目标，敌舰横移时后两发容易落空。'],
  ['magnetic','磁轨炮','cannon','3直',355,46,0.9,2.7,980,1480,
    {pierce:0.25,width:6}, 'velocity pierce width','摆伺联', '细长的穿甲针弹能忽略部分实弹固定减伤，命中即止。适合远程破甲，耗能较低，无法溅射周围目标。'],
  ['shotgun','霰弹炮','cannon','3角',300,12,0.7,2.8,370,720,
    {spreadAngle:32,projectileCount:5}, 'velocity range pierce','摆伺联', '五枚实心弹呈窄扇形射出。贴近目标时容易集中命中，拉开距离后火力分散。'],
  ['flak','破片炮','cannon','3直',315,10,0.8,2.56,540,580,
    {spreadAngle:72,projectileCount:7,splashRadius:22}, 'velocity blast splash','摆伺联', '七枚破片呈宽扇形射出，各自引发小范围爆炸。适合截击两侧小机，攻击单个目标时容易打空。'],
  ['howitzer','高爆榴弹炮','railgun','4方',465,54,0.9,3.15,830,420,
    {splashRadius:108}, 'velocity blast splash','摆伺联', '慢速榴弹直飞，命中即爆。密集编队中一发多伤。容易被高速目标躲开。'],
  ['proximity','近炸高射炮','railgun','4T',440,30,0.5,2.25,680,780,
    {triggerRadius:34,splashRadius:64}, 'trigger blast velocity','摆伺联', '炮弹靠近敌舰时空爆，触发爆炸的敌舰承受主要伤害。能命中擦边目标，也容易被前排提前引爆。'],
  ['dual_heavy','双联重炮','railgun','4Z',560,40,0.8,5.2,580,680,
    {burstInterval:0.2,convergeDistance:420,projectileCount:2,splashRadius:38}, 'velocity pierce blast','联', '两炮交替开火，弹道在距舰 420 处交叉。交叉点火力集中，近身目标可能从两炮之间穿过。'],
  ['mine','布雷炮','railgun','4L',455,80,1.25,3.75,240,480,
    {mineDuration:3,triggerRadius:60,splashRadius:90}, 'stay trigger blast','摆伺联', '在射程末端悬停布雷，敌舰靠近时起爆，最近的目标承受主要伤害。适合封锁冲锋路线，难以威胁远处驻守的敌舰。'],
  ['shock','震荡炮','railgun','5十',680,84,1.2,6,620,540,
    {armingDistance:160,splashRadius:146}, 'blast splash arming','联', '炮弹飞出引信盲区后才会接触起爆。大范围溅射适合清扫中距离机群，无法命中贴身目标。'],
  ['railgun','质量加速巨炮','railgun','6矩',890,210,2,13.6,1020,1280,
    {chargeTime:0.65,splashRadius:52}, 'preheat pierce blast','联', '锁定方向并预热后发射一枚重弹，爆炸集中在落点。适合打击慢速首领和厚甲目标，容易在轻型敌机上浪费火力。'],
  ['missile_hunter','追猎导弹发射器','missile','2直',255,22,0.7,1.4,760,550,
    {missileClass:'light',missileHp:8,turnRate:240}, 'velocity turn range pierce','侧联扫', '小型导弹转向灵活，失去目标后重新索敌。擅长追击快艇，容易被近防逐枚拦截。'],
  ['missile','高爆导弹发射器','missile','4方',360,60,1.2,4,1050,430,
    {missileClass:'medium',missileHp:22,turnRate:140,splashRadius:75}, 'velocity turn blast splash','侧联扫', '单枚导弹追踪目标，命中时产生制导溅射。适合追击转向中的编队，一旦被拦截就损失整轮火力。'],
  ['swarm','蜂群导弹发射器','missile','4T',485,16,1.4,5.6,860,450,
    {missileClass:'light',missileHp:6,turnRate:180,burstInterval:0.07,projectileCount:5}, 'velocity turn burst pierce','侧联扫', '导弹接连发射，优先分散锁定目标。能靠数量突破近防，但每枚导弹都会单独受到固定减伤。'],
  ['cluster','集束导弹发射器','missile','4L',480,18,1.5,5.4,950,380,
    {missileClass:'heavy',missileHp:28,turnRate:110,splitRange:100,clusterCount:6,clusterAngle:48,fragmentSpeed:760,fragmentRange:220,attackType:'missile',splashRadius:16}, 'turn fragment pierce blast','侧联扫', '母弹距目标 100 时沿当前航向分出六枚实弹，散射角 48°，破片射程 220。破片绕过制导减伤，但会被装甲削弱。母弹若被拦截，就无法分裂。'],
  ['torpedo','重型反舰鱼雷管','missile','5T',685,168,2.4,8.4,1180,330,
    {missileClass:'torpedo',missileHp:66,turnRate:45,armingDistance:180,splashRadius:95}, 'velocity turn blast pierce','联扫', '鱼雷先直飞再转向追踪，直飞阶段也能撞击目标。单发威力高，厚重弹体能承受多次拦截。航速和转向慢，容易被集火或躲开。'],
  ['loiter','巡飞弹发射器','missile','3角',375,44,1.1,2.64,900,490,
    {missileClass:'medium',missileHp:16,turnRate:200,loiterTime:3,seekRadius:320}, 'stay seek turn velocity','侧联扫', '向前飞出 200 后盘旋，等待期间不消耗航程。发现附近敌人就俯冲攻击。适合提前封锁增援路线，盘旋时也会遭拦截。'],
  ['drone','随航机舱','drone','2直',220,9,0.3,0.54,630,810,
    {pierceRetention:0.6,attackType:'beam'}, 'maneuver range retention','自扫', '单机在舰侧 64 处随航，发射贯穿后逐次减弱的光束。适合补充侧翼火力，单发威力低，射线偏离舰首。'],
  ['drone_pair','双翼机舱','drone','4T',410,11,0.35,1.5,750,840,
    {pierceRetention:0.7,droneCount:2,projectileCount:2,attackType:'beam'}, 'maneuver width velocity retention','自扫', '双机分列主舰左右各 110 处，平行发射光束，贯穿后威力减弱。可兼顾两翼，窄目标很难同时中两束。'],
  ['drone_sniper','狙击机舱','drone','4直',470,46,1,2.4,1020,1550,
    {pierceRetention:1,width:4,attackType:'beam'}, 'width pierce maneuver','自扫', '单机保持后位，发射贯穿后不衰减的细光束，适合穿过前排瞄准后方。射线窄，打空后要等较久才能再次开火。'],
  ['drone_bomber','轰炸机舱','drone','4方',465,54,1.05,3.15,490,440,
    {splashRadius:84,attackType:'kinetic'}, 'maneuver blast velocity splash','自扫', '单机在舰首前 140 发射高爆弹，近距直飞起爆。前出投弹扩展射界，慢弹难追单个快艇。'],
  ['drone_fighter','截击机舱','drone','3角',350,8,0.48,1.32,420,960,
    {burstInterval:0.06,projectileCount:3,attackType:'kinetic'}, 'maneuver range pierce burst','自扫', '单机沿舰首左右各 130 巡弋，以三发短点射守住近身两翼。自主出击后会离开防线。'],
  ['drone_missile','导弹机舱','drone','5U',610,38,1.25,4.5,780,460,
    {missileClass:'medium',missileHp:13,turnRate:155,droneCount:2,projectileCount:2,attackType:'missile'}, 'maneuver velocity turn pierce','自扫', '两机从主舰左右各 150 处发射导弹，优先合击同一目标。占格较多，清理分散机群较慢。'],
  ['emp_local','近场脉冲器','emp','2直',240,0,18,0,190,0,
    {radius:190,duration:0.35}, 'charge radius duration neighborShield neighborAA','', '瞬间清除本舰周围的敌弹，消弹区随舰移动并短暂持续。适合紧急脱险，无法杀伤敌舰或掩护远处僚舰。'],
  ['emp','电磁脉冲发生器','emp','4方',600,90,60,0,0,0,
    {}, 'charge power pierce neighborStorage neighborRegen','', '全屏消弹并击毁普通敌机。首领只受标注伤害，不打断。解围兼清杂，冷却最长，对单首领作用弱。'],
  ['emp_line','定向场脉冲器','emp','3直',440,150,32,0,1080,0,
    {width:150,duration:2}, 'charge power width duration neighborVelocity','', '沿正前方直线打击，打断蓄力并短暂压制敌舰。可截断敌方主炮，需要对准目标，无法清除已射出的弹幕。'],
  ['emp_slow','迟滞场发生器','emp','3角',510,0,36,0,260,0,
    {radius:260,duration:5,slow:0.6}, 'charge radius duration slow neighborTurn','', '减速场随舰移动，场内敌弹减速，离场后恢复原速。能争取闪避时间，但敌弹会积压，场消失前需要撤出。'],
  ['emp_lock','相位脉冲发生器','emp','4Z',625,0,42,0,0,0,
    {duration:3}, 'charge duration afterSlow neighborPulse neighborSaving','', '打断场上敌机的蓄力并令其暂时停火，适合提前发动以掩护舰队。对已发射的敌弹和后来入场的敌机无效。'],
  ['emp_blast','聚束脉冲炮','emp','5十',830,260,40,0,920,0,
    {radius:135,chargeTime:0.8}, 'charge power radius preheat neighborBlast','', '锁定前方最近敌舰的当前位置，预警后对该处范围内的敌舰造成全额伤害。独立充能，适合轰击密集敌群。无法消弹，移动目标可能逃出打击区。'],
];

const mounts = {蓄:'beam_charge',摆:'swing_mount',伺:'servo_mount',侧:'missile_side',联:'linked_fire',自:'drone_autonomy',棱:'prism',扫:'scanner'};
const damageType = {beam:'beam',cannon:'kinetic',railgun:'kinetic',missile:'missile',emp:'beam'};
export const WEAPON_MODELS = models.map(([
  model,name,family,outline,price,damage,interval,energyCost,range,projectileSpeed,parameters,pool,codes,description,
]) => {
  const compatible = Array.from(codes, code=>mounts[code]);
  const weapon = {model, attackType:damageType[family], interval, energyCost, range, projectileSpeed, compatible, ...parameters};
  if (family==='drone') {
    weapon.droneCount ??= 1;
    weapon.droneSpeed = 320;
  }
  if (family==='emp') weapon.behavior = 'emp';
  if (weapon.pierceRetention) weapon.width ??= 8;
  if (weapon.splashRadius) weapon.splashFactor = .6;
  for (const angle of ['spreadAngle','clusterAngle','turnRate']) if (weapon[angle]) weapon[angle] *= Math.PI/180;
  if (weapon.spreadAngle) weapon.projectilePattern = 'spread';
  if (weapon.rippleMaxWidth) {
    weapon.projectilePattern = 'ripple';
    weapon.rippleGrowthDistance = range;
  }
  const affixPool = pool ? pool.split(' ') : [];
  if (family!=='emp' && model!=='beam_red') affixPool.unshift('power','rate','efficiency');
  if (weapon.missileHp) affixPool.push('missileHp');
  return {model,name,family,outline,price,description,weapon,affixPool,stats:{[weapon.attackType]:damage},
    category:family==='drone'?'drone':'weapon',defaultMode:family==='emp'?'manual':'auto'};
});
