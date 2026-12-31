/** Deterministic stellar classification; independent of SVG/Canvas rendering. */
import { hash } from './random.js';

export const CELESTIAL_TYPES=Object.freeze([
  {id:'red-dwarf',name:'红矮星',color:'#d18b7b',light:'#ffcfba',edge:'#776159',weight:15,radius:20},
  {id:'orange-dwarf',name:'橙矮星',color:'#dfb78d',light:'#ffe4c6',edge:'#8d8071',weight:14,radius:23},
  {id:'yellow-star',name:'黄主序星',color:'#ded2a4',light:'#fff4cd',edge:'#929080',weight:17,radius:25},
  {id:'blue-giant',name:'蓝巨星',color:'#9dbfdf',light:'#dfefff',edge:'#728698',weight:10,radius:30},
  {id:'red-giant',name:'红巨星',color:'#d0a084',light:'#ffdac2',edge:'#897565',weight:8,radius:31},
  {id:'white-dwarf',name:'白矮星',color:'#dce5ed',light:'#ffffff',edge:'#8898a5',weight:7,radius:14},
  {id:'binary',name:'双星系统',color:'#d6d2c2',light:'#fffdf3',edge:'#8f8d81',weight:8,radius:21},
  {id:'neutron-star',name:'中子星',color:'#bdd6dc',light:'#f5fdff',edge:'#75949d',weight:6,radius:12},
  {id:'pulsar',name:'脉冲星',color:'#c8d4e4',light:'#ffffff',edge:'#77899f',weight:5,radius:12},
  {id:'black-hole',name:'黑洞',color:'#c8baa4',light:'#eee6d6',edge:'#827768',weight:6,radius:20},
  {id:'supernova',name:'超新星遗迹',color:'#aebfc6',light:'#f4f8f7',edge:'#75898f',weight:4,radius:27},
].map(type=>Object.freeze(type)));

const totalWeight=CELESTIAL_TYPES.reduce((sum,type)=>sum+type.weight,0);

/** No new save fields: a saved star retains its portrait when reloaded or inspected elsewhere. */
export function getCelestialBody(state={},node={}) {
  const seed=hash(`${state.seed??0}:${node.instanceId??state.sector??1}:${node.id??'n0'}:stellar-body`);
  let roll=seed%totalWeight,type=CELESTIAL_TYPES.at(-1);
  for(const candidate of CELESTIAL_TYPES){roll-=candidate.weight;if(roll<0){type=candidate;break;}}
  return {...type,type:type.id,variant:(seed>>>8)%7,rotation:((seed>>>16)%71)-35};
}

