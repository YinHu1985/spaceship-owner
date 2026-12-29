/** Trade goods are independent of the equipment quality/price ladder.
 * Quotes are percentages of base value, always in player buy / player sell order. */
const single = [[0,0]], pair = [[0,0],[1,0]], column = [[0,0],[0,1]];
const bar = [[0,0],[1,0],[2,0]], square = [[0,0],[1,0],[0,1],[1,1]], corner = [[0,0],[1,0],[0,1]];

for (const shape of [single, pair, column, bar, square, corner]) {
  shape.forEach(Object.freeze);
  Object.freeze(shape);
}

function good(category, name, rarity, price, shape, description, mining, industrial, energy, research, supply) {
  const quotes = { mining, industrial, energy, research };
  for (const rates of Object.values(quotes)) Object.freeze(rates);
  return Object.freeze({category, name, rarity, price, shape, description, quotes:Object.freeze(quotes), supply:Object.freeze(supply)});
}

export const COMMODITIES = Object.freeze({
  // 报价依次为采掘、机电、能源、科研。最后一对是产地货物商 1 级和 10 级的每批供应件数。
  ore_iron_nickel: good('mineral','铁镍矿','blue',1200,square,'舰体铸造用的大宗金属矿石。',
    [34,20], [128,85], [90,53], [94,47], [7,5]),
  ore_titanium: good('mineral','钛晶矿','purple',4500,corner,'造船厂用来生产舰壳板材的高纯度矿物。',
    [40,25], [130,84], [100,65], [90,50], [6,7]),
  rare_earth: good('mineral','稀土精矿','purple',12000,bar,'分离磁性材料和激光晶体所需的混合精矿。',
    [43,27], [128,83], [105,67], [135,88], [2,3]),
  platinum_ingot: good('mineral','铂族金属锭','orange',36000,bar,'耐高温触点与催化元件的贵金属原料。',
    [55,35], [142,90], [114,73], [102,61], [1,2]),

  precision_bearing: good('industrial','精密轴承','blue',1600,pair,'高速泵和离心机的标准替换件。',
    [123,84], [46,28], [130,80], [95,55], [10,7]),
  superconducting_coil: good('industrial','超导线圈','purple',6000,pair,'精密能源设备所需的超导工业组件。',
    [110,68], [45,30], [135,81], [100,60], [7,10]),
  superconducting_magnet: good('industrial','超导磁体','purple',16000,square,'用于聚变反应堆和粒子加速器的强磁场组件。',
    [92,55], [50,32], [128,85], [140,89], [3,6]),
  nano_assembler: good('industrial','纳米组装机','orange',48000,corner,'在真空环境中组装微型元件的精密设备。',
    [98,58], [60,40], [142,89], [118,73], [1,3]),

  heavy_water: good('energy','重水','blue',1400,bar,'同位素提取和反应堆慢化用的重水。',
    [100,68], [97,54], [36,22], [130,83], [6,4]),
  deuterium: good('energy','高纯度氘','purple',9000,pair,'分离提纯的聚变燃料和实验原料。',
    [125,86], [100,60], [48,30], [135,82], [6,7]),
  helium3: good('energy','超流体氦三','orange',24000,square,'深空聚变工业所需的低温原料。',
    [100,55], [130,88], [40,25], [120,80], [6,9]),
  antimatter_catalyst: good('energy','反物质催化剂','orange',30000,column,'用于反物质反应的稀有稳定材料。',
    [90,50], [110,70], [60,40], [150,90], [1,3]),

  photonic_memory: good('computing','光子存储器','blue',2000,single,'用于记录勘探数据的可更换光存储模组。',
    [138,88], [105,62], [92,45], [42,24], [12,8]),
  nav_chip: good('computing','导航芯片','purple',7500,single,'储存高精度星际导航数据的运算芯片。',
    [140,85], [110,70], [95,55], [50,35], [5,8]),
  neural_processor: good('computing','神经网络处理器','purple',18000,pair,'用于自动控制和传感器融合的并行处理器。',
    [124,82], [115,74], [140,90], [50,31], [2,5]),
  quantum_processor: good('computing','量子处理器','orange',40000,pair,'用于大型量子计算系统的核心组件。',
    [150,90], [120,75], [115,65], [60,45], [1,3]),
});

export const COMMODITY_TYPES = Object.freeze(Object.keys(COMMODITIES));
