import { makeItemInstance } from './item-instances.js';
import { configurationDimensions } from './ship-config.js';
import { computeStats } from './ship-stats.js';

// Bay coordinates use the player's [type, x, y, quarter turns] convention.
// Each ship's strengths come from its actual equipment and neighbours.
const roster = [
  {
    id:'kestrel', name:'山雀', level:1, style:'轻型快炮', fee:20, prize:70,
    description:'两门物质炮平行射击，只有一层装甲，没有护盾。',
    ship:{ configuration:'freight', color:'teal', hull:0 },
    layout:[
      ['cannon',1,1], ['cannon',6,1], ['armor',2,0],
      ['battery',3,1], ['reactor',2,2], ['thruster',4,3],
    ],
  },
  {
    id:'bulwark', name:'磐石', level:2, style:'重甲散射', fee:40, prize:130,
    description:'双炮共用散射挂件，装甲板同时充当稳定炮架。',
    ship:{ configuration:'balanced', color:'blue', hull:1 },
    layout:[
      ['cannon_green',2,1], ['kinetic_spread_green',3,1], ['cannon_green',4,1],
      ['armor_green',2,0], ['armor_green',2,4], ['battery_green',5,2],
      ['reactor_green',5,4], ['thruster',1,5],
    ],
  },
  {
    id:'pincer', name:'双钳', level:3, style:'制导齐射', fee:65, prize:210,
    description:'两座发射架由扫描仪引导，每轮齐射六枚导弹。',
    ship:{ configuration:'balanced', color:'red', hull:2 },
    layout:[
      ['missile_green',1,1], ['missile_salvo_green',3,1], ['missile_green',4,1],
      ['scanner',2,0], ['scanner',4,0], ['ai_basic',6,1],
      ['battery_green',3,3], ['reactor_green',1,3,3], ['reactor_green',5,3,1],
      ['shield_green',6,4], ['armor_green',4,6], ['thruster_green',2,5],
    ],
  },
  {
    id:'hive', name:'蜂巢', level:4, style:'僚机编队', fee:100, prize:340,
    description:'三架僚机分散发射光束，近防炮与扫描仪联动。',
    ship:{ configuration:'combat', color:'amber', hull:3 },
    layout:[
      ['drone_blue',0,1], ['drone_blue',5,1], ['drone_blue',2,3],
      ['scanner',1,0], ['scanner',5,0], ['scanner',3,2], ['pointdefense_blue',3,0],
      ['ai_tactical',7,2], ['armor_blue',2,8],
      ['shield_blue',0,5], ['shield_blue',6,5], ['reactor_blue',2,6],
      ['reactor_blue',4,6,3], ['battery_blue',3,5], ['thruster_blue',5,3],
    ],
  },
  {
    id:'prism', name:'棱镜', level:5, style:'扩波光束', fee:150, prize:510,
    description:'一门光束炮展开宽幅波纹，另一门保持直射。双盾由反应堆增幅。',
    ship:{ configuration:'balanced', color:'violet', hull:4 },
    layout:[
      ['beam_purple',2,1], ['beam_ripple_purple',1,1], ['beam_purple',5,1],
      ['battery_purple',3,2], ['prism',2,0], ['prism',5,0], ['ai_tactical',6,1],
      ['reactor_purple',2,4,2], ['reactor_purple',4,4,1],
      ['shield_purple',0,4], ['shield_purple',6,4],
      ['armor_purple',2,6], ['booster_blue',7,1],
    ],
  },
  {
    id:'sovereign', name:'执政官', level:6, style:'混合火力', fee:220, prize:800,
    description:'重型动能炮与光束炮交替压制，制导导弹齐射，三系防御齐备。',
    ship:{ configuration:'combat', color:'ivory', hull:5 },
    layout:[
      ['railgun_orange',1,1], ['armor_orange',1,0], ['beam_purple',6,1],
      ['missile_purple',3,1], ['missile_salvo_purple',2,1], ['scanner',4,0],
      ['pointdefense_orange',4,3], ['ai_advanced',2,3], ['battery_orange',6,4],
      ['reactor_orange',1,5], ['reactor_orange',4,4], ['reactor_orange',3,5],
      ['shield_orange',2,7], ['shield_orange',4,7], ['thruster_purple',6,6],
    ],
  },
];

export const ARENA_OPPONENTS = Object.freeze(roster.map(({ ship, layout, ...entry }) => Object.freeze(entry)));

/** Build a fresh challenger without consuming campaign resources or IDs. */
export function createArenaRival(id) {
  const entry = roster.find(opponent => opponent.id === id);
  if (!entry) return null;
  const { configuration, color, hull } = entry.ship;
  const { main } = configurationDimensions(configuration);
  const ship = {
    name:entry.name, configuration, color, gridWidth:main.width, gridHeight:main.height,
    upgrades:{ hull, grid:0, scanner:0 },
  };
  const items = entry.layout.map(([type, x, y, rotation = 0], index) =>
    makeItemInstance(type, { id:`arena-${id}-${index}`, x, y, rotation }));
  return { ship, items, hull:computeStats({ ship, items }).maxHull };
}
