import { ENEMY_RANKS, getEnemyModel } from './enemy-types.js';

/** Shared, static hull geometry for both the battle canvas and recognition cards. */
const poly = (points, fill='body', stroke='edge', width=1) => ({kind:'poly',points:points.split(' ').map(p=>p.split(',').map(Number)),fill,stroke,width});
const line = (points, stroke='edge', width=.8) => ({...poly(points,null,stroke,width),open:true});
const rect = (x,y,w,h,fill='body',stroke='edge',width=1) => poly(`${x},${y} ${x+w},${y} ${x+w},${y+h} ${x},${y+h}`,fill,stroke,width);
const ellipse = (x,y,rx,ry,fill=null,stroke='edge',width=1) => ({kind:'ellipse',x,y,rx,ry,fill,stroke,width});
const mirror = shape => ({...shape,points:shape.points.map(([x,y])=>[-x,y])});
const pair = shape => [shape,mirror(shape)];
const P = poly, L = line, R = rect, E = ellipse;

const HULLS = {
  dart: {extent:34,engines:[[-5,-15,3],[5,-15,3]],parts:[
    P('0,26 -6,8 -21,-14 -8,-10 -5,-19 5,-19 8,-10 21,-14 6,8','dark'),
    P('0,25 -5,5 -16,-9 -6,-6 0,-17 6,-6 16,-9 5,5'),
    ...pair(P('-17,-10 -10,-7 -4,6 -8,2','body','edge',.6)),
    P('0,-12 -3,-5 -2,8 0,14 2,8 3,-5','edge',null),
    P('0,-10 -2,-4 0,2 2,-4','glass','metal',.5),
    L('-5,6 0,22 5,6','dark',1),R(-1,18,2,7,'metal',null),
  ]},
  skimmer: {extent:34,engines:[[-13,-9,3],[13,-9,3]],parts:[
    P('-26,-10 -19,-16 -13,-10 -9,-1 -5,-10 5,-10 9,-1 13,-10 19,-16 26,-10 22,7 13,17 6,8 0,23 -6,8 -13,17 -22,7','dark'),
    ...pair(P('-25,-9 -19,-11 -16,1 -8,7 -12,14 -20,4')),
    ...pair(P('-23,-7 -20,1 -14,9 -12,8 -17,-1 -18,-11','edge',null)),
    P('0,-9 -5,-3 -4,12 0,23 4,12 5,-3'),
    P('-2,-3 2,-3 2,7 0,11 -2,7','glass','metal',.5),
    ...pair(R(-17,7,3,10,'metal','dark',.6)),
    L('-4,12 0,16 4,12','dark',1),
  ]},
  lancer: {extent:35,engines:[[0,-21,5]],parts:[
    P('-7,-21 7,-21 9,-7 16,3 12,13 6,8 4,28 -4,28 -6,8 -12,13 -16,3 -9,-7','dark'),
    P('-6,-19 6,-19 7,-5 5,11 -5,11 -7,-5'),
    ...pair(P('-7,-7 -14,4 -11,10 -6,3','body','edge',.7)),
    R(-4,-8,8,34,'edge','dark',.7),R(-1.5,-3,3,30,'glass',null),
    R(-5,20,10,5,'body','edge',.8),R(-5,-16,10,6,'dark','edge',.7),
    L('-6,-3 -10,2 -8,5','edge',.7),L('6,-3 10,2 8,5','edge',.7),
  ]},
  gunship: {extent:34,engines:[[-7,-17,3],[7,-17,3]],parts:[
    P('-17,-15 -10,-18 -5,-11 5,-11 10,-18 17,-15 21,-1 17,10 12,18 7,7 -7,7 -12,18 -17,10 -21,-1','dark'),
    ...pair(P('-19,-8 -15,-15 -10,-13 -8,6 -12,10 -18,7')),
    ...pair(R(-17,2,6,22,'body','edge',.7)),
    ...pair(R(-15,12,2,13,'metal','dark',.6)),
    P('-8,-10 8,-10 7,12 0,18 -7,12'),
    P('-4,-8 4,-8 3,2 -3,2','glass','edge',.7),
    L('-5,6 5,6','dark',2),R(-4,9,8,3,'edge',null),
    ...pair(L('-17,-10 -12,-10 -11,-4','edge',.6)),
  ]},
  bomber: {extent:35,engines:[[-14,-18,4],[14,-18,4]],parts:[
    P('-22,-6 -19,-21 -10,-21 -5,-9 5,-9 10,-21 19,-21 22,-6 27,5 21,11 19,19 9,19 6,9 -6,9 -9,19 -19,19 -21,11 -27,5','dark'),
    ...pair(P('-19,-18 -11,-18 -8,-5 -9,17 -19,17 -21,-4')),
    ...pair(P('-18,-15 -13,-15 -12,11 -18,11','edge',null)),
    ...pair(R(-18,-11,5,6,'dark',null)),...pair(R(-18,-2,5,6,'dark',null)),
    ...pair(P('-20,-3 -26,5 -20,7','body','edge',.7)),
    P('-7,-7 7,-7 8,7 0,15 -8,7'),
    P('-4,-4 4,-4 3,3 -3,3','glass','metal',.6),
    ...pair(R(-17,14,4,7,'metal','dark',.7)),
  ]},
  suppressor: {extent:36,engines:[[-14,-12,3],[14,-12,3]],parts:[
    P('-28,6 -25,-3 -15,-15 -5,-7 0,-15 5,-7 15,-15 25,-3 28,6 17,11 12,5 0,20 -12,5 -17,11','dark'),
    P('-26,4 -22,-2 -15,-11 -5,-3 0,-10 5,-3 15,-11 22,-2 26,4 16,8 10,2 0,17 -10,2 -16,8'),
    ...pair(P('-24,3 -14,-7 -7,-2 -14,5','edge',null)),
    P('-4,-4 4,-4 6,5 0,15 -6,5','body','dark',.8),
    P('-2,-3 2,-3 2,4 -2,4','glass','metal',.5),
    R(-2,11,4,11,'metal','dark',.6),...pair(P('-21,5 -18,4 -14,15 -17,16','metal','dark',.6)),
    L('-9,1 -17,3 -21,0','dark',.8),L('9,1 17,3 21,0','dark',.8),
  ]},
  courier: {extent:42,engines:[[-23,-23,4],[23,-23,4],[0,-22,3]],parts:[
    P('-32,-23 -15,-23 -10,-14 10,-14 15,-23 32,-23 35,17 28,25 16,25 10,14 -10,14 -16,25 -28,25 -35,17','dark','edge',1.1),
    R(-27,-8,54,15,'body','edge',.8),
    ...pair(R(-31,-20,16,40,'body','edge',1)),
    ...pair(R(-28,-16,10,13,'dark','metal',.7)),
    ...pair(R(-28,2,10,13,'dark','metal',.7)),
    ...pair(L('-30,-8 -16,-8','edge',1.4)),...pair(L('-30,9 -16,9','edge',1.4)),
    ...pair(R(-25,20,4,6,'metal','dark',.6)),
    P('-9,-21 9,-21 12,-12 10,17 0,27 -10,17 -12,-12'),
    P('-5,-17 5,-17 6,-9 -6,-9','glass','metal',.6),
    P('0,-3 -7,1 -7,10 0,14 7,10 7,1','glass','engine',1),
    L('-7,1 0,5 7,1','engine',1),L('0,5 0,14','engine',1),
    ...pair(L('-11,-9 -14,-5 -14,11 -10,16','edge',.8)),
  ]},
  turret: {extent:36,engines:[],parts:[
    E(2,4,27,25,'#00000055',null),
    P('-14,-24 14,-24 24,-14 24,14 14,24 -14,24 -24,14 -24,-14','dark','metal',1.2),
    P('-12,-20 12,-20 20,-12 20,12 12,20 -12,20 -20,12 -20,-12','body','edge',1),
    ...pair(R(-21,-8,7,16,'dark','metal',.7)),
    ...pair(L('-14,-17 -17,-14','metal',2)),...pair(L('-14,17 -17,14','metal',2)),
    R(-8,-21,16,6,'dark','metal',.7),R(-8,15,16,6,'dark','metal',.7),
    E(0,0,15,15,'dark','metal',1.2),E(0,0,11,11,'body','edge',.8),
  ],turret:[
    R(-4,4,8,24,'dark','edge',.8),R(-2,9,4,20,'metal','dark',.6),
    R(-5,22,10,6,'body','edge',.7),R(-3,27,6,3,'glass','metal',.6),
    P('-10,-10 7,-12 13,-5 11,7 5,12 -9,9 -13,2','body','edge',1),
    P('-8,-7 5,-9 9,-4 7,4 -6,5 -10,0','edge','dark',.7),
    R(-6,-5,7,6,'dark','metal',.6),R(6,-4,4,6,'glass','metal',.6),
    L('-7,8 3,10','dark',1.4),
  ]},
  crawler: {extent:40,engines:[],parts:[
    E(3,4,34,23,'#00000055',null),
    P('-27,-20 24,-20 30,-14 30,-9 24,-5 -27,-5 -32,-10 -32,-15','dark','metal',1),
    P('-27,5 24,5 30,10 30,15 24,20 -27,20 -32,15 -32,10','dark','metal',1),
    ...[-24,-16,-8,0,8,16,24].flatMap(x=>[L(`${x},-18 ${x},-7`,'metal',1),L(`${x},7 ${x},18`,'metal',1)]),
    P('-26,-11 20,-11 28,-5 28,5 20,11 -26,11 -30,5 -30,-5','body','edge',1.1),
    P('-24,-7 -14,-7 -14,7 -24,7 -27,3 -27,-3','dark','metal',.8),
    L('-23,-5 -16,-5','edge',1),L('-23,-1 -16,-1','edge',1),L('-23,3 -16,3','edge',1),
    P('19,-8 25,-4 25,4 19,8 15,6 15,-6','edge','dark',.7),
    R(23,-3,4,6,'glass','metal',.5),E(0,0,12,12,'dark','metal',1),
  ],turret:[
    P('-10,-10 10,-10 13,-5 10,10 -10,10 -13,-5','body','edge',1),
    R(-13,-9,9,23,'body','edge',.9),R(4,-9,9,23,'body','edge',.9),
    R(-11,-6,5,13,'dark','metal',.6),R(6,-6,5,13,'dark','metal',.6),
    R(-11,9,5,7,'glass','metal',.7),R(6,9,5,7,'glass','metal',.7),
    R(-3,-6,6,13,'edge','dark',.7),E(0,-2,2,3,'glass',null),
    L('-12,-10 -5,-10','metal',1.6),L('5,-10 12,-10','metal',1.6),
  ]},
  prism: {extent:87,engines:[[-29,-33,7],[29,-33,7]],parts:[
    P('0,-52 18,-29 43,-39 68,-7 57,16 31,12 19,38 0,61 -19,38 -31,12 -57,16 -68,-7 -43,-39 -18,-29','dark','edge',1.5),
    ...pair(P('-63,-7 -43,-32 -21,-23 -29,6 -53,10','body','edge',1.1)),
    ...pair(P('-58,-7 -43,-27 -37,-17 -45,5 -53,6','edge',null)),
    ...pair(P('-35,-20 -24,-20 -29,3 -39,4','dark','edge',.8)),
    ...pair(L('-61,-6 -51,-7 -43,-23','metal',1)),
    P('0,-47 -15,-26 -20,9 -12,34 0,55 12,34 20,9 15,-26'),
    P('0,-31 -10,-16 -10,8 0,31 10,8 10,-16','edge','dark',1),
    P('0,-21 -6,-10 -6,7 0,18 6,7 6,-10','glass','metal',1),
    E(-28,-8,8,11,'dark','metal',1),E(28,-8,8,11,'dark','metal',1),
    ...pair(L('-31,-15 -26,-15 -24,-9 -27,-2 -31,-2','edge',1.3)),
    ...pair(P('-13,25 -6,38 -8,45 -18,29','dark','edge',.8)),
    L('-4,41 0,50 4,41','metal',1),
  ]},
  bastion: {extent:87,engines:[[-36,-46,7],[0,-47,7],[36,-46,7]],parts:[
    P('-48,-49 48,-49 58,-38 58,38 46,52 22,52 15,61 -15,61 -22,52 -46,52 -58,38 -58,-38','dark','edge',1.6),
    ...pair(P('-52,-34 -43,-43 -24,-43 -20,-24 -22,34 -32,44 -48,37')),
    ...pair(P('-49,-31 -29,-32 -27,-14 -49,-10','body','edge',1.2)),
    ...pair(P('-49,-5 -26,-8 -25,12 -48,18','body','edge',1.2)),
    ...pair(P('-48,23 -26,17 -27,33 -35,39 -47,34','edge',null)),
    P('-19,-43 19,-43 24,-22 20,33 11,51 -11,51 -20,33 -24,-22'),
    R(-12,-27,24,17,'dark','edge',1),P('-8,-23 8,-23 8,-14 -8,-14','glass','metal',.7),
    R(-12,-4,24,14,'edge','dark',1),R(-8,12,16,48,'body','edge',1),R(-3,20,6,43,'metal','dark',.8),
    ...pair(R(-41,12,12,49,'dark','edge',1)),...pair(R(-38,20,6,44,'metal','edge',.8)),
    ...pair(L('-50,-26 -32,-27','edge',1.2)),...pair(L('-50,1 -30,-3','edge',1.2)),
    R(-16,-39,32,5,'edge',null),
  ]},
  hive: {extent:87,engines:[[-24,-45,6],[24,-45,6]],parts:[
    P('0,-61 53,-31 58,28 29,55 -29,55 -58,28 -53,-31','dark','edge',1.6),
    P('0,-54 45,-27 49,24 24,46 -24,46 -49,24 -45,-27','body','edge',1.1),
    P('0,-32 28,-16 28,17 0,34 -28,17 -28,-16','glass','edge',1.3),
    P('0,-24 21,-12 21,12 0,25 -21,12 -21,-12','dark','metal',1),
    E(0,0,12,12,'glass','edge',1.2),P('0,-7 6,-3 6,3 0,7 -6,3 -6,-3','metal',null),
    P('-13,-53 0,-59 13,-53 13,-34 0,-39 -13,-34'),
    ...pair(P('-49,-28 -32,-20 -34,-4 -53,-4 -54,-19')),
    ...pair(P('-54,8 -34,6 -30,22 -41,36 -53,25')),
    ...pair(P('-33,43 -19,29 -6,36 -6,53 -22,56')),
    R(-6,36,12,18,'edge','dark',.8),
    ...pair(R(-48,-22,9,6,'dark','edge',.5)),...pair(R(-48,-11,9,6,'dark','edge',.5)),
    ...pair(P('-47,14 -40,12 -35,19 -40,25 -47,22','dark','edge',.6)),
    ...pair(P('-25,39 -18,36 -12,40 -13,48 -22,49','dark','edge',.6)),
    R(-8,-50,16,6,'dark','edge',.7),
    ...pair(P('-57,-3 -64,1 -57,6','metal','edge',.6)),
  ]},
  lance: {extent:87,engines:[[-12,-57,6],[12,-57,6]],parts:[
    P('-13,-61 13,-61 22,-43 18,-17 34,9 29,30 18,19 12,53 6,73 -6,73 -12,53 -18,19 -29,30 -34,9 -18,-17 -22,-43','dark','edge',1.5),
    ...pair(P('-17,-49 -12,-57 -8,-45 -10,35 -16,15 -24,18 -29,8 -16,-13')),
    ...pair(P('-15,-36 -11,-41 -12,-1 -17,-4','edge',null)),
    ...pair(P('-14,-11 -27,9 -23,21 -16,13','body','edge',1)),
    R(-8,-45,16,94,'edge','dark',1),R(-4,-38,8,105,'glass','metal',1),
    R(-12,-29,24,7,'body','edge',1),R(-12,-5,24,7,'body','edge',1),R(-11,19,22,7,'body','edge',1),
    P('-8,48 -4,69 -4,73 -9,56','body','edge',1),P('8,48 4,69 4,73 9,56','body','edge',1),
    P('-6,-51 0,-58 6,-51 6,-42 -6,-42','glass','metal',.8),
    ...pair(L('-19,2 -23,9 -19,12','edge',1)),
  ]},
  arsenal: {extent:87,engines:[[-41,-48,8],[41,-48,8]],parts:[
    P('-51,-52 -27,-52 -18,-32 18,-32 27,-52 51,-52 64,-24 57,42 43,60 26,49 20,12 -20,12 -26,49 -43,60 -57,42 -64,-24','dark','edge',1.6),
    R(-35,-26,70,24,'body','edge',1.2),R(-30,-18,60,8,'edge',null),
    P('-14,-31 14,-31 17,-18 12,3 0,16 -12,3 -17,-18','body','edge',1.2),
    P('-6,-26 6,-26 7,-11 0,-3 -7,-11','glass','metal',.8),
    ...pair(P('-49,-47 -31,-47 -24,-30 -27,40 -42,53 -51,35 -58,-23')),
    ...pair(P('-47,-38 -34,-38 -29,-24 -32,30 -43,39 -49,28 -52,-23','edge','dark',.8)),
    ...pair(R(-47,-27,13,12,'dark','metal',.8)),...pair(R(-47,-9,13,12,'dark','metal',.8)),...pair(R(-47,9,13,12,'dark','metal',.8)),
    ...pair(L('-43,-24 -43,-18 -38,-18 -38,-24','body',1.4)),
    ...pair(L('-43,-6 -43,0 -38,0 -38,-6','body',1.4)),
    ...pair(L('-43,12 -43,18 -38,18 -38,12','body',1.4)),
    ...pair(P('-47,33 -34,34 -40,46','dark','edge',.8)),
    ...pair(R(-24,-13,5,17,'metal','dark',.8)),
  ]},
  scythe: {extent:91,engines:[[-21,-36,6],[21,-36,6]],parts:[
    P('-70,34 -62,-10 -43,-43 -20,-47 -7,-29 7,-29 20,-47 43,-43 62,-10 70,34 51,15 43,-7 25,-17 17,4 0,23 -17,4 -25,-17 -43,-7 -51,15','dark','edge',1.5),
    ...pair(P('-64,23 -57,-9 -40,-36 -24,-40 -18,-28 -27,-23 -46,-12 -55,12')),
    ...pair(P('-58,8 -51,-11 -36,-29 -27,-33 -30,-25 -45,-15 -53,9','edge',null)),
    ...pair(P('-43,-29 -30,-33 -25,-25 -37,-18','body','edge',.8)),
    P('-10,-27 10,-27 18,-6 12,12 0,26 -12,12 -18,-6'),
    P('-6,-21 6,-21 8,-7 0,4 -8,-7','glass','metal',.9),
    P('-6,6 6,6 5,16 0,21 -5,16','edge',null),
    ...pair(P('-60,10 -55,8 -48,27 -53,29','metal','dark',1)),
    ...pair(P('-42,-9 -37,-11 -30,7 -35,9','metal','dark',1)),
    ...pair(L('-31,-39 -21,-29','metal',1)),
  ]},
  siege: {extent:116,engines:[[-68,-53,8],[-23,-67,7],[23,-67,7],[68,-53,8]],parts:[
    P('-24,-72 24,-72 38,-43 64,-60 89,-49 101,-18 94,37 74,57 48,41 31,17 20,65 10,91 -10,91 -20,65 -31,17 -48,41 -74,57 -94,37 -101,-18 -89,-49 -64,-60 -38,-43','dark','edge',1.8),
    ...pair(P('-94,-18 -83,-44 -65,-51 -43,-35 -35,-11 -49,28 -73,48 -86,31')),
    ...pair(P('-85,-18 -77,-35 -65,-40 -51,-29 -44,-10 -57,21 -72,35 -79,24','glass','metal',1)),
    ...pair(L('-76,-30 -50,-16','edge',2)),...pair(L('-81,-18 -49,-5','edge',2)),
    ...pair(L('-80,-5 -54,6','edge',2)),...pair(L('-79,8 -61,17','edge',2)),
    ...pair(P('-38,-33 -27,-58 -18,-61 -12,-34 -18,20 -28,28 -35,5','body','edge',1.1)),
    P('-18,-66 18,-66 27,-40 22,34 14,70 -14,70 -22,34 -27,-40'),
    R(-12,-49,24,111,'edge','dark',1.2),R(-6,-40,12,118,'glass','metal',1),
    R(-19,-37,38,10,'body','edge',1.2),R(-19,-10,38,10,'body','edge',1.2),R(-17,17,34,10,'body','edge',1.2),
    P('-12,49 -7,81 -10,89 -18,64','body','edge',1.2),P('12,49 7,81 10,89 18,64','body','edge',1.2),
    E(0,-20,10,13,'dark','metal',1.3),E(0,-20,5,7,'glass','edge',1),
    ...pair(R(-75,37,7,19,'metal','dark',1)),
    ...pair(P('-28,-63 -24,-69 -15,-64 -18,-53','edge',null)),
  ]},
  warden: {extent:139,engines:[[-91,-58,5],[-43,-97,5],[43,-97,5],[91,-58,5]],parts:[
    P('-34,-102 34,-102 52,-66 86,-84 119,-47 114,13 83,57 50,47 23,106 -23,106 -50,47 -83,57 -114,13 -119,-47 -86,-84 -52,-66','dark','edge',2),
    ...pair(P('-117,-45 -86,-76 -64,-60 -72,-29 -59,13 -83,47 -104,6','body','edge',1.5)),
    ...pair(P('-104,-44 -87,-61 -78,-53 -87,-23 -76,10 -84,27 -94,2','glass','metal',1)),
    ...pair(R(-103,-25,18,9,'edge','dark',1)),...pair(R(-96,-5,17,8,'edge','dark',1)),
    ...pair(P('-54,-69 -43,-96 -23,-98 -17,-68 -30,-49','body','edge',1.4)),
    E(0,-7,58,62,'body','edge',2),E(0,-7,46,49,'dark','metal',1.2),
    ...pair(P('-42,-41 -20,-55 -14,-38 -29,-22 -42,-23','edge','dark',1)),
    ...pair(P('-44,0 -31,3 -19,23 -27,38 -44,19','body','edge',1)),
    E(0,-8,24,26,'glass','edge',2),E(0,-8,15,17,'body','metal',1.5),E(0,-8,7,9,'glass','edge',1),
    P('-17,30 17,30 22,60 12,101 -12,101 -22,60','body','edge',1.5),
    R(-7,36,14,66,'edge','dark',1.1),R(-3,41,6,65,'glass','metal',.8),
    ...pair(P('-48,35 -59,52 -56,73 -46,80 -37,51','body','edge',1.2)),
    ...pair(R(-56,60,8,23,'metal','dark',1)),
    L('-26,-72 26,-72','metal',2),L('-17,23 17,23','metal',2),
    ...pair(L('-78,-54 -94,-39','edge',1.4)),...pair(L('-76,28 -93,10','edge',1.4)),
  ]},
};

const DEFENSE_COLORS = {beam:'#7cf5ee',kinetic:'#ffcb7b',missile:'#ff857b'};
const DEFENSE_PARTS = {
  beam:[P('-5,-5 5,-5 5,1 0,6 -5,1',null,'marker',1.3),L('-2,0 0,2 3,-2','marker',1)],
  kinetic:[P('-6,-3 0,-6 6,-3 0,0',null,'marker',1.2),L('-6,0 0,3 6,0','marker',1.2),L('-6,3 0,6 6,3','marker',1.2)],
  missile:[E(0,0,4,4,null,'marker',1.2),L('-7,0 -2,0','marker',1.2),L('2,0 7,0','marker',1.2),L('0,-7 0,-2','marker',1.2),L('0,2 0,7','marker',1.2)],
};
const COLORS = ENEMY_RANKS.map(rank=>({...rank,metal:'#b5c4cc',glass:'#091a24',engine:'#d4eff0'}));
const escape = value => String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const rankIndex = rank => Number.isInteger(rank)&&rank>=0&&rank<ENEMY_RANKS.length?rank:0;
function pathCanvas(ctx,shape) {
  ctx.beginPath();
  if(shape.kind==='ellipse')ctx.ellipse(shape.x,shape.y,shape.rx,shape.ry,0,0,Math.PI*2);
  else {for(let i=0;i<shape.points.length;i++){const p=shape.points[i];if(i===0)ctx.moveTo(p[0],p[1]);else ctx.lineTo(p[0],p[1]);}if(!shape.open)ctx.closePath();}
}
function paintCanvas(ctx,parts,colors) {
  for(const shape of parts){
    pathCanvas(ctx,shape);
    if(shape.fill){ctx.fillStyle=colors[shape.fill]||shape.fill;ctx.fill();}
    if(shape.stroke){ctx.strokeStyle=colors[shape.stroke]||shape.stroke;ctx.lineWidth=shape.width;ctx.stroke();}
  }
}
function shapeSvg(shape,colors) {
  const style=`fill="${shape.fill?colors[shape.fill]||shape.fill:'none'}" stroke="${shape.stroke?colors[shape.stroke]||shape.stroke:'none'}" stroke-width="${shape.width}" stroke-linejoin="round" stroke-linecap="round"`;
  return shape.kind==='ellipse'?`<ellipse cx="${shape.x}" cy="${shape.y}" rx="${shape.rx}" ry="${shape.ry}" ${style}/>`:`<${shape.open?'polyline':'polygon'} points="${shape.points.map(p=>p.join(',')).join(' ')}" ${style}/>`;
}
function defenseMarkCanvas(ctx,type,boss,shieldActive,major=false) {
  if(!DEFENSE_PARTS[type])return;
  const x=major?94:boss?64:25,y=major?-64:boss?-48:-23;
  ctx.save();ctx.translate(x,y);
  ctx.fillStyle='#061019';ctx.strokeStyle=DEFENSE_COLORS[type];ctx.lineWidth=.8;
  ctx.beginPath();ctx.arc(0,0,9,0,Math.PI*2);ctx.fill();ctx.stroke();
  if(type==='beam'&&!shieldActive)ctx.globalAlpha*=.45;
  paintCanvas(ctx,DEFENSE_PARTS[type],{marker:DEFENSE_COLORS[type]});ctx.restore();
}

/** Local origin, nose down. No RNG, images, gradients, filters, or per-frame geometry. */
export function drawEnemyHull(ctx,e,{elapsed=0,quality=true}={}) {
  const model=getEnemyModel(e.modelId),hull=HULLS[model.id],colors=COLORS[rankIndex(e.rank)];
  const defense=e.defenseType??(e.special?e.type:model.defenseType);
  ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
  const hullScale = e.special && !model.boss ? 1.12 : 1;
  if (hullScale !== 1) ctx.scale(hullScale, hullScale);
  const flame=quality?1+Math.sin(elapsed*23)*.12:1;
  for(const [x,y,size]of hull.engines){
    ctx.beginPath();ctx.moveTo(x-size,y);ctx.lineTo(x,y-size*2.5*flame);ctx.lineTo(x+size,y);ctx.closePath();ctx.fillStyle=colors.color;ctx.fill();
    if(quality){ctx.beginPath();ctx.moveTo(x-size*.45,y);ctx.lineTo(x,y-size*1.65*flame);ctx.lineTo(x+size*.45,y);ctx.closePath();ctx.fillStyle=colors.engine;ctx.fill();}
  }
  // Aiming is simulation data. The warning remains visible at low quality.
  if((model.id==='lancer'||model.id==='lance')&&e.charge>0){
    const charge=Math.min(1,e.charge),nose=model.boss?73:28,length=model.boss?230:140;
    // The hull banks with the flight tangent, while the aim is in world space.
    // Start at the rotating muzzle, then cancel the bank before drawing its ray.
    ctx.save();
    const muzzle = (e.r || nose) * .65 / hullScale;
    ctx.translate(0, muzzle);
    ctx.rotate(-(e.aimAngle || 0) - (model.boss ? 0 : e.heading || 0));
    ctx.globalAlpha *= .25 + charge * .65;
    ctx.strokeStyle='#f5e4c0';ctx.lineWidth=1+charge;
    ctx.setLineDash([3,7]);ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(0,length);ctx.stroke();ctx.setLineDash([]);
    ctx.fillStyle='#fff4d9';ctx.beginPath();ctx.arc(0,nose-muzzle,2+charge*(model.boss?4:2),0,Math.PI*2);ctx.fill();ctx.restore();
  }
  paintCanvas(ctx,hull.parts,colors);
  if(hull.turret){
    ctx.save();ctx.rotate(-(e.turretAngle??e.aimAngle??0));
    if(e.charge>0){
      const charge=Math.min(1,e.charge),nose=model.id==='turret'?30:17;
      ctx.save();ctx.globalAlpha*=.3+charge*.45;ctx.strokeStyle='#f5cba0';ctx.lineWidth=1;
      ctx.setLineDash([3,7]);ctx.beginPath();ctx.moveTo(0,nose);ctx.lineTo(0,nose+90);ctx.stroke();ctx.setLineDash([]);
      ctx.fillStyle='#ffe9bb';ctx.beginPath();ctx.arc(0,nose,2+charge*2,0,Math.PI*2);ctx.fill();ctx.restore();
    }
    paintCanvas(ctx,hull.turret,colors);ctx.restore();
  }
  if(model.major){
    const cooling=e.attackPhase==='cooling',charge=Math.max(0,Math.min(1,e.charge||0));
    if(cooling||charge>0){ctx.strokeStyle=cooling?'#96f4ca':'#ffd89b';ctx.fillStyle=cooling?'#96f4ca55':'#ffd89b44';ctx.lineWidth=1.5;ctx.beginPath();ctx.ellipse(0,cooling?-20:76,cooling?11:4+charge*4,cooling?14:7,0,0,Math.PI*2);ctx.fill();ctx.stroke();}
  }
  if(model.final&&e.combatPhase===2){ctx.strokeStyle='#ffb192';ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(0,-8,27,29,0,0,Math.PI*2);ctx.stroke();}
  if(defense==='beam'&&e.shield>0){ctx.strokeStyle='#7cf5ee55';ctx.lineWidth=1;ctx.beginPath();ctx.ellipse(0,0,model.major?106:model.boss?77:29,model.major?103:model.boss?76:31,0,0,Math.PI*2);ctx.stroke();}
  defenseMarkCanvas(ctx,defense,model.boss,e.shield>0,model.major);
  ctx.restore();
}

/** Recognition cards use exactly the same hull geometry and paint as combat. */
export function enemyArt(modelId,rank=0,{defenseType=null,shieldActive=true,turretAngle=0}={}) {
  const model=getEnemyModel(modelId),hull=HULLS[model.id],colors=COLORS[rankIndex(rank)],defense=defenseType??model.defenseType;
  const engine=hull.engines.map(([x,y,size])=>`<path d="M${x-size} ${y}L${x} ${y-size*2.5}L${x+size} ${y}Z" fill="${colors.color}"/><path d="M${x-size*.45} ${y}L${x} ${y-size*1.65}L${x+size*.45} ${y}Z" fill="${colors.engine}"/>`).join('');
  const shield=defense==='beam'&&shieldActive?`<ellipse cx="0" cy="0" rx="${model.major?106:model.boss?77:29}" ry="${model.major?103:model.boss?76:31}" fill="none" stroke="#7cf5ee55" stroke-width="1"/>`:'';
  const marker=DEFENSE_PARTS[defense]?`<g transform="translate(${model.major?94:model.boss?64:25} ${model.major?-64:model.boss?-48:-23})"><circle r="9" fill="#061019" stroke="${DEFENSE_COLORS[defense]}" stroke-width=".8"/><g opacity="${defense==='beam'&&!shieldActive?0.45:1}">${DEFENSE_PARTS[defense].map(p=>shapeSvg(p,{marker:DEFENSE_COLORS[defense]})).join('')}</g></g>`:'';
  const extent=hull.extent;
  const turret=hull.turret?`<g data-enemy-turret="" transform="rotate(${Number.isFinite(turretAngle)?-turretAngle*180/Math.PI:0})">${hull.turret.map(p=>shapeSvg(p,colors)).join('')}</g>`:'';
  return `<svg class="enemy-hull-art" viewBox="${-extent} ${-extent} ${extent*2} ${extent*2}" role="img" aria-label="${escape(model.name)} · ${escape(colors.name)}涂装" data-enemy-model="${model.id}" data-enemy-rank="${rankIndex(rank)}">${engine}${hull.parts.map(p=>shapeSvg(p,colors)).join('')}${turret}${shield}${marker}</svg>`;
}

export function defenseBadgeArt(type) {
  const parts=DEFENSE_PARTS[type];if(!parts)return '';
  const label={beam:'护盾特化',kinetic:'装甲特化',missile:'防空特化'}[type];
  return `<svg class="enemy-defense-badge" viewBox="-10 -10 20 20" role="img" aria-label="${label}"><circle r="9" fill="#061019" stroke="${DEFENSE_COLORS[type]}" stroke-width=".8"/>${parts.map(p=>shapeSvg(p,{marker:DEFENSE_COLORS[type]})).join('')}</svg>`;
}
