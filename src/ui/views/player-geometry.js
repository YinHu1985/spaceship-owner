import { ENEMY_HULL_TYPES } from '../../enemy-types.js';
import { HULLS, P, L, R, E, shell, wings, trim } from './fleet-geometry.js';

// Commander chassis are authored once in fleet-geometry. These two have no enemy
// counterpart yet. All use the same nose-down coordinates and material names.
const independent = {
  interceptor: {
    engines:[[-16,-44,5],[0,-37,8],[16,-44,5]],
    parts:[
      // A narrow arrowhead, swept blades and twin ventral fins.
      shell('0,78 -11,42 -19,24 -50,-7 -66,-48 -40,-36 -26,-24 -21,-55 -8,-42 0,-47 8,-42 21,-55 26,-24 40,-36 66,-48 50,-7 19,24 11,42'),
      ...wings('14,24 48,-8 63,-44 41,-33 27,-21 9,-20','body'),
      ...wings('15,22 48,-8 63,-44 52,-30 40,-8 19,4','edge'),
      ...wings('17,3 40,-8 52,-30 28,-19','dark'),
      ...wings('28,-19 40,-8 53,-30 41,-28','hardware'),
      ...trim('39,-3 46,-10 52,-23','white',2.3),
      ...trim('60,-40 53,-37','flare',3),
      ...wings('9,-8 22,-52 11,-43 6,-27','edge','ink',2),
      ...wings('10,-24 20,-47 19,-27','dark'),
      shell('0,77 -10,39 -17,18 -11,-21 -7,-38 7,-38 11,-21 17,18 10,39','body'),
      P('0,73 -9,38 -15,17 -10,-14 -5,-32 0,-20','edge'),
      P('0,73 -5,49 0,38 4,48','white'),
      P('0,42 -8,22 -7,5 0,-8 7,5 8,22','glass','ink',2),
      P('0,38 -6,21 -4,11 0,1 5,15 5,24','plasma'),
      P('0,37 -5,21 -2,18 2,25','mint'),
      L('-3,21 0,30','white',2),
      ...trim('10,20 8,6 4,0','white',1.7),
      P('-6,-9 0,-15 6,-9 5,-34 -5,-34','hardware','ink',1.5),
      ...[-18,-24,-30].map(y=>L(`-4,${y} 4,${y}`,'metal',2.3)),
    ],
  },
  phase: {
    engines:[[-49,-39,5],[0,-52,6],[49,-39,5]],
    parts:[
      // Two large open arches, linked to a suspended crystal across a dark gap.
      ...wings('7,-6 26,-14 52,-8 52,8 25,13 7,6','hardware','ink',2),
      ...trim('15,3 24,6 45,4','mint',3),
      ...trim('19,-3 26,-7 45,-4','plasma',2),
      ...wings('9,59 36,51 61,27 69,-2 58,-36 24,-60 34,-33 44,-12 41,12 28,33','dark','ink',3),
      ...wings('11,57 35,48 59,26 67,-2 56,-35 27,-56 49,-19 49,10 32,36','body'),
      ...wings('11,57 35,48 59,26 67,-2 60,-14 52,19 36,37','edge'),
      ...wings('28,-53 49,-19 61,-9 53,-31','edge'),
      ...wings('10,59 28,33 40,24 29,46','metal','ink',1.5),
      ...trim('18,52 29,44 36,31','white',2.3),
      ...trim('24,-40 33,-21 33,11 25,24','plasma',2.2),
      ...trim('30,-26 34,-15 34,7','mint',2),
      shell('0,67 -12,23 -23,3 -13,-27 0,-56 13,-27 23,3 12,23','body'),
      P('0,61 -10,21 -20,3 -10,-25 0,-51','edge'),
      P('0,51 -14,4 0,-41 14,4','glass','ink',1.6),
      P('0,34 -10,4 0,-27 10,4','plasma','mint',1.7),
      P('0,32 -8,4 0,-10 5,9','mint'),
      P('0,25 -5,5 0,-7 4,8','white'),
      ...trim('7,-29 15,-7','white',1.8),
    ],
  },
};

// Scale to the pilot's footprint. The two hull-specific pods are
// anchored in bare sockets, not on top of destructible commander modules.
const sockets = {
  spinal:     { scale:.54, x:50, y:4, pod:1 },
  assault:    { scale:.45, x:54, y:-8, pod:1 },
  guardian:   { scale:.56, x:30, y:-6, pod:.7 },
  carrier:    { scale:.50, x:51, y:0, pod:1.2 },
  energy:     { scale:.48, x:54, y:-4, pod:1.1 },
  arsenal:    { scale:.49, x:51, y:0, pod:1.2 },
  interceptor:{ scale:.55, x:29, y:-6, pod:.72 },
  phase:      { scale:.53, x:53, y:-2, pod:.69 },
};

const pods = {
  compact:[
    shell('-12,-9 -6,-19 9,-15 13,-6 11,13 2,19 -9,9','body'),
    P('-9,9 -11,-9 -6,-18 -2,-13 -2,11 2,18','edge'),
    P('7,-14 12,-5 10,12 5,15','dark'),
    L('-10,-7 -6,-16 -1,-15','white',2.5),
  ],
  rectangular:[
    shell('-15,-20 10,-20 16,-12 16,16 11,21 -11,21 -15,13','body'),
    P('-13,-18 9,-18 12,-14 -8,-14 -8,18 -13,12','edge'),
    P('11,-17 15,-12 15,15 10,19 6,19','dark'),
    ...[-13,13].map(y=>R(-14,y-2,29,4,'hardware','ink',1.2)),
    L('-11,-17 0,-17','white',2.5),
    L('2,18 9,18','flare',2.5),
  ],
  swept:[
    shell('-10,-17 3,-23 14,-10 11,23 5,38 -2,15 -11,5','body'),
    P('-9,-16 2,-21 -5,-11 -3,13 -9,4','edge'),
    P('10,-12 13,-9 10,23 5,34 5,16','dark'),
    P('0,13 5,35 7,17 4,8','metal'),
    L('0,11 4,27','white',2.2),
    L('10,9 9,18','flare',2.2),
  ],
};

const vents = [R(-6,-10,12,19,'glass','ink'), ...[-6,0,6].map(y=>R(-4,y-1,8,2.5,'metal'))];
const podInserts = {
  spinal:[P('-2,-10 7,-11 2,-2 7,-2 -5,11 -2,3 -7,3','flare','ink',1.6),L('0,-8 -3,0','white',2)],
  assault:[P('-6,-19 0,-28 5,-19 5,6 0,11 -5,6','glass','ink',1.7),R(-3,-20,6,19,'plasma'),L('0,-19 0,-7','mint',2)],
  guardian:[P('0,-12 8,-5 6,5 0,12 -6,5 -8,-5','glass','ink',1.4),P('0,-8 5,-4 3,4 0,9 -4,2 -5,-4','mint')],
  energy:vents,
  interceptor:vents,
  phase:[E(0,0,8,11,'glass','ink',1.5),E(0,0,4,7,'plasma','mint',2)],
  carrier:[
    R(-8,-19,16,35,'glass','ink',1.6),
    ...[-7,7].map(x=>L(`${x},-16 ${x},13`,'flare',2.8)),
    ...[-12,-3,6].map(y=>L(`-4,${y} 0,${y+4} 4,${y}`,'white',2)),
  ],
  arsenal:[
    R(-8,-15,17,30,'glass','ink',1.5),
    ...[-10,0,10].flatMap(y=>[-4,5].map(x=>E(x,y,3.6,3.6,'bronze','flare',1.6))),
  ],
};

// Project once, so the flight loop never rebuilds a hull. Keep SVG coordinates
// compact even with fractional pod offsets on small interceptor wings.
const round=n=>Math.round(n*1000)/1000;
function transform(shape, sx, sy, dx=0, dy=0) {
  const copy={...shape,width:round(shape.width*Math.abs(sx))};
  if(shape.kind==='ellipse'){
    return {...copy,x:round(dx+sx*shape.x),y:round(dy+sy*shape.y),rx:round(shape.rx*Math.abs(sx)),ry:round(shape.ry*Math.abs(sy))};
  }
  copy.points=shape.points.map(([x,y])=>[round(dx+sx*x),round(dy+sy*y)]);
  return copy;
}

const shared = Object.fromEntries(Object.entries(ENEMY_HULL_TYPES).map(([model,type])=>[type,HULLS[model]]));
const cache = new Map();
export function playerGeometry(type) {
  if(cache.has(type))return cache.get(type);
  const podShape=type==='assault'||type==='interceptor'?'swept':
    ['carrier','arsenal','energy'].includes(type)?'rectangular':'compact';
  const hull=shared[type]??independent[type];
  const {scale,x,y,pod}=sockets[type];
  const parts=hull.parts.map(shape=>transform(shape,scale,-scale));
  const engines=hull.engines.map(([x,y,size])=>[round(x*scale),round(-y*scale),round(size*scale)]);
  const mounted=[...pods[podShape],...podInserts[type]];
  for(const sign of [-1,1]){
    for(const shape of mounted){
      parts.push(transform(shape,sign*scale*pod,-scale*pod,sign*x*scale,-y*scale));
    }
  }
  const model={parts,engines,simple:parts.filter(p=>!p.open||p.width>1.25)};
  cache.set(type,model);
  return model;
}
