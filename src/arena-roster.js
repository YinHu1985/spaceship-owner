import { enemyModule } from './enemy-loadouts.js';
import { enemyHullDimensions, hullDimensions } from './ship-config.js';
import { computeStats } from './ship-stats.js';
import { ABILITY_COSTS } from './hull-abilities.js';

// Bay coordinates use the player's [type, x, y, quarter turns] convention.
// Each ship's strengths come from its actual equipment and neighbours.
const roster = [
  {
    id:'kestrel', name:'山雀', level:1, style:'轻型快炮', fee:20, prize:70,
    description:'物质炮负责远射，袖珍机炮贴近补枪。只有一片舷侧装甲。',
    ship:{ hullType:'interceptor', color:'teal', hull:0, quality:0 },
    layout:[
      ['cannon',1,3], ['mini_cannon',6,3], ['armor_tile',3,1],
      ['battery',3,2], ['reactor',2,3], ['thruster',4,4],
    ],
  },
  {
    id:'bulwark', name:'磐石', level:2, style:'重甲散射', fee:40, prize:130,
    description:'破片炮由钢板支撑，贴近后扇形齐射。反射式装甲能减轻光束伤害。',
    ship:{ hullType:'assault', color:'blue', hull:1, quality:.2 },
    layout:[
      ['flak',2,1], ['armor',0,0], ['armor_mirror',5,0], ['battery',3,1],
      ['reactor',3,3], ['thruster',0,3],
    ],
  },
  {
    id:'pincer', name:'双钳', level:3, style:'制导齐射', fee:65, prize:210,
    description:'扫描仪引导五枚蜂群导弹与一枚高爆导弹。磁场盾偏重实弹防护。',
    ship:{ hullType:'arsenal', color:'red', hull:2, quality:.37 },
    layout:[
      ['swarm',0,2], ['missile',5,2], ['scanner',0,1], ['scanner',5,1], ['ai_basic',7,1],
      ['battery',3,4], ['reactor',1,4,3], ['reactor',5,4],
      ['shield_magnetic',6,6], ['armor',7,3,1], ['thruster',0,6],
    ],
  },
  {
    id:'hive', name:'蜂巢', level:4, style:'僚机编队', fee:100, prize:340,
    description:'两架狙击僚机和一架随航僚机分散发射光束。扫描仪同时支援近防与机群。',
    ship:{ hullType:'carrier', color:'amber', hull:3, grid:5, quality:.58 },
    layout:[
      ['drone_sniper',0,1], ['drone_sniper',7,1], ['drone',2,3],
      ['scanner',1,1], ['scanner',5,1], ['scanner',3,2], ['pointdefense',3,0],
      ['ai_tactical',1,3], ['armor',2,8], ['drone_autonomy',3,3],
      ['shield',0,5], ['shield',6,5], ['reactor',2,6],
      ['reactor',4,6,3], ['battery',3,5], ['thruster',5,3],
    ],
  },
  {
    id:'prism', name:'棱镜', level:5, style:'扩波光束', fee:150, prize:510,
    description:'狭束波动覆盖航线，聚焦直射与脉冲光束追击偏离的目标。双盾有反应堆增幅。',
    ship:{ hullType:'guardian', color:'violet', hull:4, quality:.8 },
    layout:[
      ['beam',2,1], ['wave_lance',3,0], ['beam_uv',5,1],
      ['battery',3,3], ['prism',2,0], ['prism',5,0], ['ai_tactical',6,1],
      ['reactor',2,4], ['reactor',4,4,3],
      ['shield',0,4], ['shield',6,4],
      ['armor_ceramic',2,6], ['booster',4,6,1],
    ],
  },
  {
    id:'sovereign', name:'执政官', level:6, style:'混合火力', fee:220, prize:800,
    description:'重型动能炮与 X 射线交替压制，重型反舰鱼雷直逼舰首。看到双警戒纹时尽早横移。',
    ship:{ hullType:'energy', color:'ivory', hull:5, grid:5, quality:1 },
    layout:[
      ['railgun',1,1], ['armor',1,0], ['beam_x',6,1],
      ['torpedo',3,1], ['scanner',4,0], ['pointdefense',4,3,1], ['ai_advanced',2,3,3],
      ['battery',6,5], ['reactor',0,5], ['reactor',4,5], ['reactor',2,5],
      ['shield',2,7], ['shield',4,7], ['booster',7,0],
    ],
  },
];

// Fixed orange gear in fully expanded player bays, one benchmark per hull.
const testRoster = [
  {
    hullType:'spinal', color:'ivory', name:'逐光', style:'光束扫射',
    description:'摆动炮架带动 X 射线炮和紫外脉冲炮扫射，伽马射线炮紧盯中轴。',
    layout:[
      ['beam_x',3,0], ['beam_gamma',4,0,3], ['beam_uv',1,1], ['swing_mount',2,1],
      ['battery',4,3], ['reactor_fusion',5,1], ['thruster',6,4], ['shield',0,4],
      ['reactor',2,3], ['armor_mirror',2,5], ['pointdefense_short',0,2], ['ai_tactical',3,5],
    ],
  },
  {
    hullType:'assault', color:'red', name:'破城', style:'重甲冲锋',
    description:'中子致密装甲配合冲压助推器突进，霰弹和破片在近距离封锁退路。',
    layout:[
      ['shotgun',0,0], ['flak',2,0], ['howitzer',5,0], ['armor_dense',3,1,1],
      ['armor_mirror',7,0], ['booster_ram',0,2,2], ['battery',5,2], ['reactor_fusion',4,4],
      ['thruster',2,5], ['shield_magnetic',6,3,3], ['ai_tactical',0,2], ['pointdefense_short',3,4,1],
      ['reactor_cell',0,5,1],
    ],
  },
  {
    hullType:'interceptor', color:'teal', name:'飞燕', style:'高速截击',
    description:'双推进器支援高速横移，摆动炮架带动磁轨炮和高爆榴弹炮扫射。',
    layout:[
      ['magnetic',3,0], ['howitzer',4,1], ['beam_uv',2,1], ['swing_mount',3,3,1],
      ['armor_titan',1,3], ['thruster',5,3], ['thruster',3,4], ['shield_phase',0,5],
      ['battery',1,5], ['reactor_fusion',4,5], ['ai_tactical',6,5,1], ['pointdefense_short',3,6],
      ['reactor_cell',7,6], ['armor',0,8],
    ],
  },
  {
    hullType:'guardian', color:'blue', name:'穹顶', style:'双盾近防',
    description:'偏转盾与磁场盾保护船体，激光近防阵列拦截导弹，狙击僚机从侧翼施压。',
    layout:[
      ['drone_sniper',2,0], ['drone_autonomy',3,0], ['beam_x',4,0], ['beam_uv',5,0],
      ['shield',0,2], ['shield_magnetic',6,1], ['pointdefense_burst',5,3], ['scanner',7,3,1],
      ['battery',3,4], ['reactor_fusion',0,4], ['reactor',5,5], ['thruster',2,6], ['ai_tactical',3,2],
    ],
  },
  {
    hullType:'carrier', color:'amber', name:'云巢', style:'混编机群',
    description:'双翼机和随航机分散射击，轰炸机在自主作战控制器支援下出击。',
    layout:[
      ['drone_pair',0,0,1], ['drone',2,0], ['drone_bomber',3,0], ['scanner',2,2],
      ['drone_autonomy',5,0], ['shield_magnetic',6,0], ['armor_titan',0,2], ['pointdefense_short',4,2],
      ['battery',5,2], ['reactor_fusion',4,4], ['thruster',2,4], ['ai_tactical',7,2],
    ],
  },
  {
    hullType:'arsenal', color:'red', name:'雷雨', style:'饱和齐射',
    description:'两组蜂群导弹掩护高爆弹与重型鱼雷，留意双警戒纹的鱼雷。',
    layout:[
      ['swarm',0,0,1], ['torpedo',5,0,1], ['missile',2,2], ['swarm',0,2,3],
      ['scanner',4,2], ['scanner',1,4], ['armor_titan',6,2], ['battery',4,3],
      ['reactor_fusion',5,4], ['thruster',0,5], ['shield_magnetic',3,4], ['ai_tactical',2,5],
      ['reactor_cell',0,7,1], ['pointdefense_short',7,6],
    ],
  },
  {
    hullType:'phase', color:'violet', name:'残影', style:'相位重炮',
    description:'相位投影吸引火力，伺服炮架让榴弹炮和磁轨炮在侧翼保持瞄准。',
    layout:[
      ['magnetic',2,0], ['howitzer',3,0], ['dual_heavy',0,1,1], ['armor_ceramic',5,1],
      ['shield_phase',7,2], ['battery',1,3], ['reactor_fusion',2,4], ['thruster',5,4],
      ['pointdefense',0,4,2], ['ai_tactical',2,7,1], ['reactor_cell',5,3,1], ['armor_mirror',0,6,1],
      ['servo_mount',3,2,1],
    ],
  },
  {
    hullType:'energy', color:'amber', name:'耀斑', style:'过载爆发',
    description:'聚变和氦三反应堆支撑质量加速巨炮与两门光束炮，过载时射速更高。',
    layout:[
      ['railgun',0,0], ['beam_twin',2,0], ['beam_uv',3,0,1], ['battery',4,1],
      ['reactor_fusion',2,2], ['reactor_helium',6,0,1], ['thruster',0,3], ['shield_magnetic',6,2],
      ['armor_mirror',5,3], ['pointdefense',1,4,1], ['ai_tactical',4,4],
    ],
  },
].map(({hullType,color,...entry})=>({
  ...entry, id:'test-'+hullType, testOnly:true, level:6, fee:0, prize:0,
  ship:{hullType,color,hull:5,grid:3,quality:1},
}));

// Only the selected rival needs a full combat loadout.
const card=({ship,layout,...entry})=>Object.freeze({...entry,hullType:ship.hullType,color:ship.color});
export const ARENA_OPPONENTS = Object.freeze(roster.map(card));
const withTestOpponents=Object.freeze([...ARENA_OPPONENTS,...testRoster.map(card)]);
export function getArenaOpponents(testMode=false) {
  return testMode===true?withTestOpponents:ARENA_OPPONENTS;
}

/** Training is per preset, independent of the arena rank or the player's AI. */
export function createArenaRival(id,{abilityLevel}={}) {
  const entry = roster.find(opponent => opponent.id === id) ?? testRoster.find(opponent => opponent.id === id);
  if (!entry) return null;
  const { color, hull, hullType, grid=3 } = entry.ship;
  const ability=abilityLevel??entry.ship.ability??0;
  if(!Number.isInteger(ability)||ability<0||ability>ABILITY_COSTS.length)return null;
  const { main } = entry.testOnly ? hullDimensions(hullType,grid) : enemyHullDimensions(hullType,grid);
  const ship = {
    name:entry.name, hullType, color, enemyBay:!entry.testOnly, gridWidth:main.width, gridHeight:main.height,
    upgrades:{ hull, grid, scanner:0, ability },
  };
  const items = entry.layout.map(([type, x, y, rotation = 0], index) =>
    enemyModule(type, { id:`arena-${id}-${index}`, x, y, rotation },entry.ship.quality));
  return { ship, items, hull:computeStats({ ship, items }).maxHull };
}
