/** Hull traits govern flight. Equipment layouts live in ship-config.js. */
const hull = (key, name, abilityName, cooldown, description) =>
  Object.freeze({ key, name, abilityName, cooldown, description });

export const HULL_TYPES = Object.freeze({
  spinal: hull('spinal', '主炮舰', '轴向粒子炮', 45, '向前持续照射 3 秒，开火期间移速降低。'),
  assault: hull('assault', '突击舰', '过载冲撞', 8, '可储备 2 次突进。装甲和动力提高冲撞伤害。'),
  interceptor: hull('interceptor', '截击舰', '精密机动', 0, '移速提高 25%，受弹半径缩小 30%。可切换低速。'),
  guardian: hull('guardian', '护卫舰', '定向防御', 12, '两面护盾环绕舰体，可集中至前方防守 4 秒。'),
  carrier: hull('carrier', '舰载机母舰', '集中出击', 15, '自带舰载机，可率领已装配的僚机出击 6 秒。'),
  arsenal: hull('arsenal', '武库舰', '全弹发射', 16, '为常规武器储备额外弹药，启动后快速齐射。'),
  phase: hull('phase', '相位舰', '相位转移', 12, '进入相位 1.5 秒，期间免疫伤害，无法开火。'),
  energy: hull('energy', '能源舰', '反应堆过载', 20, '6 秒内供能翻倍、射速加快，随后 4 秒供能减半。'),
});

export function normalizeHullType(key) {
  return typeof key === 'string' && Object.hasOwn(HULL_TYPES,key) ? key : 'spinal';
}
