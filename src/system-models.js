export const SYSTEM_POWER_COSTS=Object.freeze([
  'driveEnergyPerSecond','shieldEnergyPerSecond','shieldEnergyPerPoint','interceptEnergyCost',
]);

// A model owns its outline and trade-offs. Rolled bonuses live on physical items.
export const SYSTEM_MODELS = [
  ['battery', '化学蓄电池', '4方', 180, {energy:100,beamSupply:0.2}, 'capacity supply output neighborRegen neighborShield', '方形高容量，适合持续支援光束炮。'],
  ['battery_solid', '固态蓄电池', '3直', 205, {energy:72,beamSupply:0.08,regen:0.45}, 'capacity output supply neighborRegen neighborDrive', '狭长电池带辅助回能，光束增幅较低。'],
  ['battery_dense', '反物质储能舱', '6矩', 570, {energy:200,beamSupply:0.05}, 'capacity supply shieldRate neighborShield neighborPulse', '连续六格换取最高储能密度，邻接收益较小。'],
  ['capacitor', '电解电容器', '2直', 120, {energy:44,beamSupply:0.2}, 'capacity supply output neighborSaving neighborRegen', '可利用窄缝，两个同型的容量低于方形电池。'],
  ['capacitor_micro', '微型电容器', '1单', 85, {energy:15,beamSupply:0.06}, 'capacity output supply neighborPulse neighborDrive', '一格即可启动供电，难以维持长时间爆发。'],
  ['capacitor_field', '脉冲电容阵列', '3角', 280, {energy:51,beamSupply:0.28,shieldRegen:1.2}, 'capacity supply shieldRate neighborRate neighborShield', '同时支援回盾和光束，储量偏低。'],
  ['reactor', '核裂变反应堆', '3角', 420, {regen:4,loop:0.25}, 'output loop storage neighborStorage neighborDrive', '直连储能设备后回能稳定。'],
  ['reactor_fusion', '核聚变反应堆', '5十', 780, {regen:8.9,loop:0.08}, 'output loop storage neighborStorage neighborShield', '高基础供电，十字占地，对储能邻接不敏感。'],
  ['reactor_helium', '氦三反应堆', '4T', 640, {regen:3.9,loop:0.9}, 'output loop shieldRate neighborStorage neighborRate', '依赖相邻储能，断开后供电很弱。'],
  ['reactor_cell', '同位素电源', '2直', 315, {regen:1.9,energy:22}, 'output storage repair neighborRepair neighborPulse', '自带储能可独立工作，发电密度低。'],
  ['reactor_field', '磁约束反应堆', '4方', 600, {regen:4.7,shieldRegen:3,shieldDelayCut:0.25}, 'output shieldRate delay neighborShield neighborAA', '优先支持回盾，缺少电池增幅。'],
  ['armor', '钢质装甲板', '3横', 160, {armor:45,armorReduction:4,mount:0.15}, 'capacity guard crossGuard mount neighborRange', '适合支撑动能炮，默认不防光束。'],
  ['armor_tile', '舷侧装甲片', '1单', 78, {armor:12,armorReduction:2,collisionReduction:0.04}, 'capacity guard crossGuard impact neighborAA', '补单格，防冲撞，混装可能拉低减伤。'],
  ['armor_titan', '钛合金装甲', '3角', 215, {armor:84,armorReduction:2.5}, 'capacity guard crossGuard repair neighborArmor', '耐久高，面对密集实弹时吃亏。'],
  ['armor_ceramic', '陶瓷复合装甲', '4方', 395, {armor:62,armorReduction:5,armorBeamReduction:2}, 'capacity guard crossGuard impact neighborBlast', '对混合火力有效，占用方形位置。'],
  ['armor_mirror', '反射式装甲', '3直', 360, {armor:40,armorReduction:1,armorBeamReduction:5}, 'capacity guard crossGuard shieldRate neighborShield', '无盾也能防光束，实弹防护很低。'],
  ['armor_dense', '中子致密装甲', '5U', 740, {armor:106,armorReduction:8,armorBeamReduction:0.5,collisionReduction:0.16}, 'capacity guard crossGuard impact neighborDrive', '重装抗撞，几乎不防光束，难塞进窄舱。'],
  ['shield', '偏转护盾', '4方', 320, {shield:70,shieldReduction:5,shieldTap:0.2,shieldEnergyPerSecond:0.14,shieldEnergyPerPoint:0.12}, 'capacity guard crossGuard shieldRate neighborStorage shieldSaving rechargeSaving', '靠近反应堆提高容量，主防光束。'],
  ['shield_micro', '舷窗护盾', '2直', 185, {shield:26,shieldReduction:3,shieldDelayCut:0.35,shieldEnergyPerSecond:0.05,shieldEnergyPerPoint:0.14}, 'capacity guard crossGuard delay neighborDrive shieldSaving rechargeSaving', '紧凑且恢复早，容量小。'],
  ['shield_magnetic', '磁场偏转护盾', '3角', 380, {shield:46,shieldReduction:1,shieldKineticReduction:4,shieldEnergyPerSecond:0.11,shieldEnergyPerPoint:0.13}, 'capacity guard crossGuard shieldRate neighborAA shieldSaving rechargeSaving', '挡实弹，盾破时该防护消失。'],
  ['shield_plasma', '等离子屏障', '5T', 605, {shield:141,shieldReduction:2,shieldKineticReduction:1,shieldEnergyPerSecond:0.26,shieldEnergyPerPoint:0.16}, 'capacity guard crossGuard shieldRate neighborArmor shieldSaving rechargeSaving', '吸收大额伤害，易被高频照射消耗。'],
  ['shield_gravity', '引力偏转护盾', '4Z', 495, {shield:54,shieldReduction:3,shieldKineticReduction:2.5,shieldEnergyPerSecond:0.16,shieldEnergyPerPoint:0.1}, 'capacity guard crossGuard delay neighborTurn shieldSaving rechargeSaving', '兼顾两种攻击，折线结构不易安装。'],
  ['shield_phase', '相位护盾', '3直', 460, {shield:34,shieldReduction:4,shieldDelayCut:1.2,shieldRegen:2,shieldEnergyPerSecond:0.1,shieldEnergyPerPoint:0.18}, 'capacity guard crossGuard delay shieldRate shieldSaving rechargeSaving', '闪避后快速重建，耐不住集火。'],
  ['pointdefense', '弹幕近防炮', '3拐', 350, {antiAir:4,interceptPower:13,interceptRange:175,interceptEnergyCost:0.22,antiAirReduction:3}, 'capacity guard reach neighborShield neighborTurn interceptSaving interceptPower', '适合连续拦截轻弹，对付重弹需要多次命中。'],
  ['pointdefense_short', '末端近防炮', '2直', 250, {antiAir:2.5,interceptPower:22,interceptRange:110,interceptEnergyCost:0.18,antiAirReduction:5}, 'capacity guard reach neighborArmor neighborBlast interceptSaving interceptPower', '单发威力高，耗电低，能减轻漏弹伤害。射程短，补射机会少。'],
  ['pointdefense_far', '远端拦截阵列', '4直', 510, {antiAir:1.65,interceptPower:28,interceptRange:300,interceptEnergyCost:0.48,antiAirReduction:1}, 'capacity guard reach neighborRange neighborTurn interceptSaving interceptPower', '远距离重击母弹，能为其他近防炮争取补射机会。射速慢，难以应付蜂群。'],
  ['pointdefense_burst', '激光近防阵列', '4方', 610, {antiAir:9,interceptPower:7,interceptRange:192,interceptEnergyCost:0.14,antiAirReduction:1.5}, 'capacity guard reach neighborVelocity neighborFlight interceptSaving interceptPower', '射速快，擅长清理蜂群。单发威力低，对厚重弹体需要持续射击。'],
  ['thruster', '化学推进器', '4方', 240, {speed:1.8,driveTap:0.5,collisionReduction:0.11,driveEnergyPerSecond:0.36}, 'thrust driveTap impact neighborVelocity neighborDrive driveSaving', '靠近反应堆超频，适合冲撞。'],
  ['thruster_ion', '离子推进器', '2直', 210, {speed:0.85,regen:0.45,driveEnergyPerSecond:0.14}, 'thrust output escape neighborRegen neighborFlight driveSaving', '副供电，直接推力较弱。'],
  ['thruster_cruise', '巡航推进器', '3角', 365, {speed:1.25,escapeBonus:0.12,driveEnergyPerSecond:0.2}, 'thrust escape output neighborTurn neighborRange driveSaving', '改善撤离，战场移速增幅有限。'],
  ['booster', '化学助推器', '3直', 390, {speed:2.1,driveTap:0.25,driveEnergyPerSecond:0.48}, 'thrust driveTap escape neighborVelocity neighborBlast driveSaving', '偏重直线舱段提速，无额外防撞。'],
  ['booster_micro', '姿态喷口', '1单', 110, {speed:0.36,escapeBonus:0.016,driveEnergyPerSecond:0.1}, 'thrust escape impact neighborTurn neighborFlight driveSaving', '补空位，每格推力较低。'],
  ['booster_ram', '装甲冲压助推器', '5T', 685, {speed:2.45,collisionReduction:0.28,armor:28,armorReduction:2,driveEnergyPerSecond:0.6}, 'thrust impact capacity neighborArmor neighborAA driveSaving', '抗冲撞兼加固舰体，附带薄甲会稀释重甲。'],
  ['repairbot', '舰体维修机器人', '2横', 280, {repair:15}, 'repair storage escape neighborArmor neighborShield', '战后自动修复，两格即可延长航程。'],
  ['repairbot_hangar', '整备工坊', '4方', 520, {repair:24,energy:35,regen:0.45}, 'repair output storage neighborArmor neighborFlight', '兼顾供电，维修效率低于两台机器人。'],
  ['ai_basic', '反应式导航计算机', '1单', 180, {aiLevel:2,aiDamageBonus:0.04}, 'aim escape storage neighborDrive neighborAA neighborSystemSaving', '低占格辅助闪避，预测能力有限。'],
  ['ai_tactical', '弹道预测计算机', '2直', 420, {aiLevel:3,aiDamageBonus:0.03,escapeBonus:0.05}, 'aim escape output neighborTurn neighborFlight neighborSystemSaving', '远程规避优先，火控加成较低。'],
  ['ai_advanced', '火控解算计算机', '3角', 760, {aiLevel:2,aiDamageBonus:0.14}, 'aim storage escape neighborRate neighborRange neighborSystemSaving', '提升全舰武器威力，自动驾驶预测较弱。'],
];

export const FITTINGS = [
  ['beam_charge','脉冲蓄能器','2直',365, {damageMultiplier:2.4,intervalMultiplier:3,energyMultiplier:2.7,chargeTime:.3},
    'chargePower preheat chargeSaving mountRange mountPierce','预热后集中释放能量，大幅提高单发伤害。射击间隔变长，每轮耗能增加，适合击穿高额固定减伤。'],
  ['swing_mount','摆动炮架','2直',280, {swingAngle:24*Math.PI/180},
    'swingSpeed swingSaving swingRate mountRange mountPierce','炮口左右往复扫射，扩大侧翼覆盖，正前方的目标更容易漏过。'],
  ['missile_side','侧向发射导轨','2直',320, {energyMultiplier:1.1,sideDistance:90},
    'bank sideTurn sideSaving mountRange swingSpeed','导弹先向外侧飞，再转向包抄。每轮耗能增加，近距离目标较难命中。'],
  ['linked_fire','联动火控器','3角',540, {linkBoost:.15},
    'sync linkCost linkSaving linkDamage swingSpeed','连接至少两门武器。开火使同组其他自动炮的剩余冷却缩短，每门炮每轮只能受益一次。'],
  ['drone_autonomy','自主作战控制器','2直',440, {autonomous:true,energyMultiplier:1.6,droneSeekRadius:500},
    'flight search autonomousSaving swingSpeed mountPierce','僚机可离舰索敌，无目标时返航。每轮耗能增加，仍可手动控制开火。'],
];

export const SUPPORT = [
  ['prism','聚焦棱镜','1单',290,{focus:.15,narrow:.2},'focus lens focusSpeed neighborBeamRange neighborBeamSaving','增强相邻直射光束炮的伤害，同时收窄光束。对波动炮无效。'],
  ['scanner','多谱段扫描仪','2横',345,{scanner:1,scanDamage:.08,scanSpeed:.10,scanAA:.15},'scanDamage scanSpeed scanAA neighborTurn neighborFlight neighborSystemSaving','增强导弹与机舱威力和弹速，提升近防射速，扫描有助于撤离。'],
];
