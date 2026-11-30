/** Seeded, bidirectional sandbox sector. No column or story-progression ordering. */
import { SECTOR_COUNT, getSectorInfo } from './campaign.js';
export const WORLD_VERSION = 2;
export const SECTOR_MAP_VERSION = 1;
export const SPECIALTY_GOODS = ['ore_titanium','superconducting_coil','nav_chip','antimatter_catalyst','helium3','quantum_processor'];
const REGION_NAMES = ['苍蓝帷幕','铁锈星带','回声星簇','静默边疆'];
const STATION_IDS = ['n0','n4','n10'];
const BASE_POSITIONS = [[49,48],[30,49],[53,26],[62,65],[20,26],[35,12],[73,16],[88,34],[84,73],[61,87],[29,79],[12,64],[11,44],[44,67],[83,52]];
const NAMES = ['星环中继站','旧日泊位','碎光巡逻域','低语回廊','烛光铸造港','尘封矿带','赤潮前哨','遗落锚地','裂隙航道','星尘回声','浮冰科研站','漂流者墓场','远岸暗礁','暮色航标','折光跃迁门'];
function hash(value) { let h=2166136261;for(const c of String(value)){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}return h>>>0; }
function rng(seed) { let a=hash(seed);return()=>{a+=0x6d2b79f5;let t=a;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;}; }
const clamp = n => Math.max(8,Math.min(92,n));
const regionIndex = n => Math.floor(((Math.atan2(n.y-50,n.x-50)+Math.PI*2)%(Math.PI*2))/(Math.PI/2));

function positions(seed,sector) {
  const random=rng(`${seed}:${sector}:positions`),angle=random()*Math.PI*2,sin=Math.sin(angle),cos=Math.cos(angle);
  return BASE_POSITIONS.map(([x,y])=>{
    const dx=x-50,dy=y-50;
    return{x:+clamp(50+dx*cos-dy*sin+(random()-.5)*2).toFixed(2),y:+clamp(50+dx*sin+dy*cos+(random()-.5)*2).toFixed(2)};
  });
}
function routes(seed,sector) {
  const random=rng(`${seed}:${sector}:routes`),edges=[],seen=new Set();
  const add=(a,b)=>{const key=[a,b].sort((x,y)=>x-y).join(':');if(!seen.has(key)){seen.add(key);edges.push([`n${Math.min(a,b)}`,`n${Math.max(a,b)}`]);}};
  [[0,1],[0,2],[0,3],[1,4]].forEach(([a,b])=>add(a,b));
  const rim=[4,5,6,7,14,8,9,10,11,12];
  rim.forEach((id,i)=>add(id,rim[(i+1)%rim.length]));
  [[2,5],[3,8],[3,13],[10,13],[1,12]].forEach(([a,b])=>add(a,b));
  [[0,13],[1,11],[2,6],[3,9],[3,14],[1,13],[2,14],[6,14],[4,12],[9,13],[1,5],[7,8]].forEach(([a,b])=>{if(random()<.52)add(a,b);});
  return edges;
}

/** Upgrade old linear charts once, retaining IDs, existing routes and all progress. */
export function ensureWorldMetadata(map, seed = 0, sector = 1) {
  if(!map || !Array.isArray(map.nodes))return map;
  const migrating=!Number.isInteger(map.worldVersion)||map.worldVersion<WORLD_VERSION;
  if(migrating) {
    const layout=positions(seed,sector),ids=new Set(map.nodes.filter(Boolean).map(n=>n.id));
    for(const node of map.nodes)if(node&&/^n(?:[0-9]|1[0-4])$/.test(node.id))Object.assign(node,layout[Number(node.id.slice(1))]);
    if(!Array.isArray(map.edges))map.edges=[];
    const existing=new Set(map.edges.filter(Array.isArray).map(e=>[...e].sort().join(':')));
    for(const edge of routes(seed,sector))if(edge.every(id=>ids.has(id))&&!existing.has([...edge].sort().join(':')))map.edges.push(edge);
  }
  const random=rng(`${seed}:${sector}:specialties`);
  const pools=[['ore_titanium','superconducting_coil'],['helium3','nav_chip'],['antimatter_catalyst','quantum_processor']];
  // A seeded rotation varies the economy while keeping each port's supply distinct.
  const shift=Math.floor(random()*pools.length);
  for(const node of map.nodes) {
    if(!node || typeof node!=='object')continue;
    const r=regionIndex(node),central=Math.hypot(node.x-50,node.y-50)<24;
    if(migrating||typeof node.regionId!=='string')node.regionId=central?'inner':`region-${r}`;
    if(migrating||typeof node.region!=='string')node.region=central?'环星商路':REGION_NAMES[r];
    if(node.type==='station') {
      const stationIndex=STATION_IDS.indexOf(node.id);
      const valid=Array.isArray(node.specialties)&&node.specialties.length>0&&node.specialties.every(id=>SPECIALTY_GOODS.includes(id));
      if(!valid)node.specialties=[...pools[((stationIndex<0?hash(node.id):stationIndex)+shift)%pools.length]];
    }else if(!Array.isArray(node.specialties))node.specialties=[];
    if(typeof node.lastActivityDay!=='number')node.lastActivityDay=0;
  }
  map.worldVersion=WORLD_VERSION;
  if(typeof map.name!=='string')map.name=getSectorInfo(sector).name;
  if(!Array.isArray(map.regions))map.regions=[{id:'inner',name:'环星商路',x:50,y:49},...REGION_NAMES.map((name,i)=>({id:`region-${i}`,name,x:[76,25,24,76][i],y:[81,81,18,18][i]}))];
  return ensureSectorGates(map,sector);
}

/** Add return gates once, retaining all old destinations and exploration records. */
export function ensureSectorGates(map,sector) {
  if(map.sectorVersion===SECTOR_MAP_VERSION)return map;
  const gate=map.nodes.find(node=>node?.id==='n14');
  if(!gate||gate.type!=='gate')return map;
  gate.targetSector=sector===SECTOR_COUNT?sector-1:sector+1;
  gate.name=sector===SECTOR_COUNT?'外向跃迁门':'内向跃迁门';
  if(sector>1&&sector<SECTOR_COUNT&&!map.nodes.some(node=>node?.id==='n15')) {
    map.nodes.push({id:'n15',name:'外向跃迁门',type:'gate',targetSector:sector-1,x:+clamp(100-gate.x).toFixed(2),y:+clamp(100-gate.y).toFixed(2),danger:0,visited:false,cleared:false,lastActivityDay:0,regionId:'inner',region:'返程航道',specialties:[]});
    map.edges.push(['n1','n15'],['n12','n15']);
  }
  map.sectorVersion=SECTOR_MAP_VERSION;
  return map;
}

export function generateWorld(seed = Date.now(), sector = 1) {
  const random=rng(`${seed}:${sector}:world`),layout=positions(seed,sector);
  const types=['station','salvage','combat','anomaly','station',...Array.from({length:5},()=>['combat','salvage','anomaly'][Math.floor(random()*3)]),'station',...Array.from({length:3},()=>['combat','salvage','anomaly'][Math.floor(random()*3)]),'gate'];
  const hotAngle=random()*Math.PI*2,hotspot={x:50+Math.cos(hotAngle)*32,y:50+Math.sin(hotAngle)*32};
  const nodes=layout.map(({x:nx,y:ny},i)=>{
    const type=types[i],safe=['station','salvage','gate'].includes(type);
    const risk=safe?0:(i===2||i===3)?1:Math.min(3,1+(Math.hypot(nx-hotspot.x,ny-hotspot.y)<29?1:0)+(random()<.38?1:0));
    return{id:`n${i}`,name:NAMES[i],type,x:+nx.toFixed(2),y:+ny.toFixed(2),danger:risk,visited:i===0,cleared:false,lastActivityDay:0};
  });
  // Short cross-links turn the outer circuit into several returnable trade loops.
  return ensureWorldMetadata({nodes,edges:routes(seed,sector),currentId:'n0',hotspot,worldVersion:WORLD_VERSION},seed,sector);
}
