/** Hull traits govern flight. Equipment layouts live in ship-config.js. */
const hull = (key, name, abilityName, cooldown, description) =>
  Object.freeze({ key, name, abilityName, cooldown, description });

export const HULL_TYPES = Object.freeze({
  spinal: hull('spinal', '主炮舰', '轴向粒子炮', 45, '向前持续照射 3 秒，开火期间移速降低。'),
  assault: hull('assault', '突击舰', '过载冲撞', 8, '突进后自动返回，往返无敌并消除撞到的敌弹。可储备 2 次。'),
  interceptor: hull('interceptor', '截击舰', '子弹时间', 18, '移速提高 25%，受弹半径缩小 30%。减慢敌方火力 3 秒，擦弹加快冷却。'),
  guardian: hull('guardian', '护卫舰', '绝对防御', 20, '两面护盾持续环绕舰体。启动后无敌 4 秒，可自由移动和射击。'),
  carrier: hull('carrier', '舰载机母舰', '集中出击', 15, '自带舰载机，可率领已装配的僚机出击 6 秒。'),
  arsenal: hull('arsenal', '武库舰', '全弹发射', 16, '为常规武器储备额外弹药，启动后快速齐射。'),
  phase: hull('phase', '相位舰', '相位投影', 12, '原地留下投影，吸引火力并以半威力独立射击 4 秒。可储备 2 次。'),
  energy: hull('energy', '能源舰', '反应堆过载', 20, '反应堆常驻增产 25%。开启后供能翻倍，常规武器与僚机射击间隔缩短 40%，持续 6 秒。'),
});

export function normalizeHullType(key) {
  return typeof key === 'string' && Object.hasOwn(HULL_TYPES,key) ? key : 'spinal';
}
