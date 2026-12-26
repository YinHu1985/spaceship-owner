import { ENEMY_HULL_TYPES, ENEMY_MODELS } from './enemy-types.js';
import { HULL_TYPES } from './hull-types.js';
import { rng } from './random.js';

export const MAX_ESCORTS = 2;

// The small craft use compatible components. In particular, both hulls
// without a commander model are obtainable in ordinary patrols.
export const SALVAGE_HULLS = Object.freeze({
  ...ENEMY_HULL_TYPES,
  dart:'interceptor', skimmer:'phase', lancer:'spinal', gunship:'energy',
  bomber:'arsenal', suppressor:'assault', tender:'carrier', aegis:'guardian',
  siege:'spinal', orrery:'phase', warden:'energy',
});

export function partSources(key) {
  return Object.keys(SALVAGE_HULLS).filter(id=>SALVAGE_HULLS[id]===key)
    .map(id=>ENEMY_MODELS[id].name).join('、');
}

export function newFleet(key) {
  const parts=Object.fromEntries(Object.keys(HULL_TYPES).map(type=>[type,type===key?2:0]));
  return {parts,ships:[],wingIds:[],nextId:2};
}

// A roll belongs to the destroyed hull. Never advance the formation or loot
// streams, and never farm launched fighters, missiles or timed self-destruction.
export function rollHullParts(seed,enemy,cause) {
  const type=SALVAGE_HULLS[enemy.modelId];
  if(!type||cause==='exhaustion'||(enemy.auxiliary&&enemy.modelId==='dart'))return null;
  const random=rng(`${seed}:ship-parts:${enemy.id}:${enemy.modelId}`);
  const chance=enemy.boss ? .85 : enemy.special ? .48 : enemy.auxiliary ? .35 : .09;
  if(random()>=chance)return null;
  return {type,count:enemy.boss?2+Number(random()<.3):1};
}
