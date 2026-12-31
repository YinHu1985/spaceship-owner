/** Pure difficulty rules. Each unit supplies its own rule, factors and spawn seed. */
import { rng } from './random.js';

const validLevel = value => Number.isInteger(value) && value >= 1 && value <= 10;

export function getDifficultyInfo(level = 1, rewardLevel = level) {
  const difficulty = validLevel(level) ? level : 1;
  const reward = validLevel(rewardLevel) ? rewardLevel : difficulty;
  return {
    difficulty,
    enemyScale: Math.round((1 + (difficulty - 1) * .32) * 100) / 100,
    rewardScale: Math.round((1 + (reward - 1) * .6) * 100) / 100,
  };
}

/**
 * Base is a fixed value or an inclusive roll. Only named factors contribute,
 * so e.g. {base:[1,3]} never scales and {base:2,weights:{weeks:1/12},max:6}
 * ignores equipment. Callers supply numeric inputs at spawn (power, story,
 * milestones, danger, instance depth, etc.), never arbitrary save expressions.
 */
export function resolveDifficulty({base = 0, weights = {}, min = 1, max = 10}, inputs = {}, seed) {
  if (!validLevel(min) || !validLevel(max) || min > max) throw new RangeError('无效的难度上下限。');
  let value = base;
  if (Array.isArray(base)) {
    const [low, high] = base;
    if (base.length !== 2 || !validLevel(low) || !validLevel(high) || low > high)
      throw new RangeError('无效的随机难度范围。');
    value = low + Math.floor(rng(`${seed}:level`)() * (high - low + 1));
  }
  if (!Number.isFinite(value)) throw new TypeError('无效的基础难度。');
  for (const [key, weight] of Object.entries(weights)) {
    if (!Object.hasOwn(inputs, key) || !Number.isFinite(inputs[key]) || !Number.isFinite(weight))
      throw new TypeError(`无效的难度因子 ${key}。`);
    value += weight * inputs[key];
  }
  value = Math.max(min, Math.min(max, value));
  // Seeded units cross fractional thresholds individually. An unseeded
  // schedule (the invasion front) always rounds to the nearest level.
  if (seed === undefined || Number.isInteger(value)) return Math.round(value);
  const floor = Math.floor(value);
  return floor + Number(rng(`${seed}:fraction`)() < value - floor);
}

/** Rewards follow the enemy unless the template explicitly prices them separately. */
export function getBattleDifficulty({enemy, reward}, inputs, seed) {
  const difficulty = resolveDifficulty(enemy, inputs, seed);
  const rewardDifficulty = reward
    ? resolveDifficulty(reward, {...inputs, enemy: difficulty}, seed === undefined ? undefined : `${seed}:reward`)
    : difficulty;
  return {...getDifficultyInfo(difficulty, rewardDifficulty), rewardDifficulty};
}

export const OCCUPATION_DIFFICULTY = 10;
const occupation = {base: 5, weights: {invasion: OCCUPATION_DIFFICULTY - 5}};

export function getOccupationDifficulty(wave, maxWaves) {
  return resolveDifficulty(occupation, {invasion: Math.max(0, wave - 1) / Math.max(1, maxWaves - 1)});
}
