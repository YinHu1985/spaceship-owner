/** Platform-independent ship identity, paint choices and name normalization. */
import { SHIP_CONFIGURATIONS } from './ship-config.js';

export const SHIP_COLORS = Object.freeze({
  teal: Object.freeze({ name:'青绿', paint:'#518d88', light:'#97c8bb', dark:'#294d50' }),
  blue: Object.freeze({ name:'钴蓝', paint:'#507eae', light:'#aac9e3', dark:'#293f62' }),
  red: Object.freeze({ name:'朱红', paint:'#a65b58', light:'#e4b2a2', dark:'#592d37' }),
  amber: Object.freeze({ name:'琥珀', paint:'#b88c45', light:'#edcf94', dark:'#624b2c' }),
  violet: Object.freeze({ name:'紫罗兰', paint:'#8670aa', light:'#cfc1e4', dark:'#473b64' }),
  ivory: Object.freeze({ name:'象牙白', paint:'#b9c4bf', light:'#edf0d9', dark:'#5b6f76' }),
});
export const SHIP_NAME_POOL = Object.freeze(['游隼','雨燕','苍鹭','信天翁','北辰','参宿','天狼','织女','开拓者','远行者','探路者','寻星者','自由港','晨星','曙光','引航员','天际线','海燕','猎鹰','白鹭','星槎','巡游者','向日葵','长风']);
export const DEFAULT_SHIP_IDENTITY = Object.freeze({ configuration:'balanced', color:'teal', name:'游隼' });

export function normalizeShipIdentity(input={}) {
  const value=input&&typeof input==='object'?input:{};
  const text=typeof value.name==='string'?value.name.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'').trim().replace(/号$/u,'').trim():'';
  return {
    configuration:Object.hasOwn(SHIP_CONFIGURATIONS,value.configuration)?value.configuration:'balanced',
    color:Object.hasOwn(SHIP_COLORS,value.color)?value.color:'teal',
    name:Array.from(text).slice(0,16).join('')||'游隼',
  };
}
export function randomShipName(random=Math.random,previous='') {
  const pool=SHIP_NAME_POOL.filter(name=>name!==previous),roll=Number(random());
  return pool[Math.max(0,Math.min(pool.length-1,Math.floor((Number.isFinite(roll)?roll:0)*pool.length)))];
}

