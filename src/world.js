/** Seeded, bidirectional sandbox sector. No column or story-progression ordering. */
import { getCampaignConfig, getSectorCount, getSectorInfo } from './campaign.js';
import { hash, rng } from './random.js';
import { STATION_TYPES, LOOT_PROFILES } from './location-profiles.js';
import { chartDistances } from './routes.js';
export const WORLD_VERSION = 2;
export const SECTOR_MAP_VERSION = 1;
export { COMMODITY_TYPES as SPECIALTY_GOODS } from './commodity-data.js';
const REGION_NAMES = ['苍蓝帷幕','铁锈星带','回声星簇','静默边疆'];
const BASE_POSITIONS = [[49,48],[30,49],[53,26],[62,65],[20,26],[35,12],[73,16],[88,34],[84,73],[61,87],[29,79],[12,64],[11,44],[44,67],[83,52]];
const NAMES = ['星环中继站','旧日泊位','碎光巡逻域','低语回廊','烛光铸造港','尘封矿带','赤潮前哨','遗落锚地','裂隙航道','星尘回声','浮冰科研站','漂流者墓场','远岸暗礁','暮色航标','折光跃迁门'];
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
export function ensureWorldMetadata(map, seed = 0, sector = 1, source) {
  const config=getCampaignConfig(source);
  if(!map || !Array.isArray(map.nodes))return map;
  const migrating=!Number.isInteger(map.worldVersion)||map.worldVersion<WORLD_VERSION;
  if(migrating) {
    const layout=positions(seed,sector),ids=new Set(map.nodes.filter(Boolean).map(n=>n.id));
    for(const node of map.nodes)if(node&&/^n(?:[0-9]|1[0-4])$/.test(node.id))Object.assign(node,layout[Number(node.id.slice(1))]);
    if(!Array.isArray(map.edges))map.edges=[];
    const existing=new Set(map.edges.filter(Array.isArray).map(e=>[...e].sort().join(':')));
    for(const edge of routes(seed,sector))if(edge.every(id=>ids.has(id))&&!existing.has([...edge].sort().join(':')))map.edges.push(edge);
  }
  const stationTypes=Object.keys(STATION_TYPES),lootProfiles=Object.keys(LOOT_PROFILES);
  const stationOrder=orderedStations(map),shift=hash(`${seed}:station-industries`)%stationTypes.length+(sector-1)*stationOrder.length;
  for(const node of map.nodes) {
    if(!node || typeof node!=='object')continue;
    const r=regionIndex(node),central=Math.hypot(node.x-50,node.y-50)<24;
    if(migrating||typeof node.regionId!=='string')node.regionId=central?'inner':`region-${r}`;
    if(migrating||typeof node.region!=='string')node.region=central?'环星商路':REGION_NAMES[r];
    if(node.type==='station') {
      if(!Object.hasOwn(STATION_TYPES,node.stationType))node.stationType=stationTypes[(stationOrder.indexOf(node.id)+shift)%stationTypes.length];
      node.specialties=[...STATION_TYPES[node.stationType].specialties];
      node.marketSeed=hash(`${seed}:${sector}:${node.id}:market`);
    }else if(!Array.isArray(node.specialties))node.specialties=[];
    if(['salvage','combat','anomaly'].includes(node.type)&&!Object.hasOwn(LOOT_PROFILES,node.lootProfile))node.lootProfile=lootProfiles[hash(`${seed}:${sector}:${node.id}:recovery-profile`)%lootProfiles.length];
    if(typeof node.lastActivityDay!=='number')node.lastActivityDay=0;
  }
  map.worldVersion=WORLD_VERSION;
  if(typeof map.name!=='string')map.name=getSectorInfo(sector,config).name;
  if(!Array.isArray(map.regions))map.regions=[{id:'inner',name:'环星商路',x:50,y:49},...REGION_NAMES.map((name,i)=>({id:`region-${i}`,name,x:[76,25,24,76][i],y:[81,81,18,18][i]}))];
  ensureSectorGates(map,sector,config);
  ensureCampaignObjectives(map,sector,config);
  assignInvestigationSites(map,seed,sector);
  return map;
}

// Rebuild the original survey distribution for charts without activity data.
// A saved patrol or survey never rerolls on load or on return to the sector.
function assignInvestigationSites(map,seed,sector) {
  const kinds=new Set(), extras=[];
  for(const node of map.nodes) {
    if(node.investigationMode!==undefined) {
      node.investigationSite=node.investigationMode!=='none';
      continue;
    }
    if(!['salvage','anomaly'].includes(node.type))continue;
    if(node.lastInvestigationDay===undefined)node.lastInvestigationDay=0;
    node.investigationSite=true;
    if(kinds.has(node.type))extras.push({node,rank:hash(`${seed}:${sector}:${node.id}:survey-site`)});
    kinds.add(node.type);
  }
  extras.sort((a,b)=>a.rank-b.rank);
  for(const {node} of extras.slice(0,Math.ceil(extras.length/3)))node.investigationSite=false;
}

/** Apply only to newly generated charts. Keep the compact starter loop intact.
 * Patrols and searches have independent schedules, even on the same star. */
function populateActivities(map,seed,sector) {
  const patrols=[],quiet=[];
  for(const node of map.nodes) {
    if(node.finalBoss||!['salvage','anomaly','combat'].includes(node.type))continue;
    if(!map.expanded&&['n1','n2','n3','n13'].includes(node.id)){
      assign(node,node.type==='combat'?'repeat':'none',node.investigationSite?'repeat':'none');
      continue;
    }
    const random=rng(`${seed}:${sector}:${node.id}:activities`);
    const hostile=node.type==='combat'||(node.type==='anomaly'&&random()<.3);
    (hostile?patrols:quiet).push({node,rank:random()});
  }
  // Distribute the combinations rather than letting a small chart roll only
  // repeat patrols or only empty sites. Wrecks are normally safe to salvage.
  const byRank=(a,b)=>a.rank-b.rank;
  patrols.sort(byRank);quiet.sort(byRank);
  while(patrols.length<2&&quiet.length)patrols.push(quiet.pop());
  const guarded=[['once','repeat'],['repeat','once'],['once','none'],['repeat','none'],
    ['once','once'],['repeat','repeat'],['repeat','none'],['repeat','none']];
  function assign(node,patrolMode,investigationMode) {
    node.patrolMode=patrolMode;
    node.investigationMode=investigationMode;
    node.investigationSite=investigationMode!=='none';
    node.lastInvestigationDay=0;
  }
  patrols.forEach(({node},i)=>assign(node,...guarded[i%guarded.length]));
  quiet.forEach(({node},i)=>assign(node,'none',node.investigationSite?(i%3===0?'once':'repeat'):'none'));
  return map;
}

/** Nearby ports offer consecutive links in the production chain, independent of node IDs. */
function orderedStations(map) {
  const origin=map.originId||'n0',distances=new Map([[origin,0]]),queue=[origin],neighbors=new Map();
  for(const [a,b]of map.edges||[]){if(!neighbors.has(a))neighbors.set(a,[]);if(!neighbors.has(b))neighbors.set(b,[]);neighbors.get(a).push(b);neighbors.get(b).push(a);}
  for(let i=0;i<queue.length;i++)for(const next of neighbors.get(queue[i])||[])if(!distances.has(next)){distances.set(next,distances.get(queue[i])+1);queue.push(next);}
  return map.nodes.filter(node=>node?.type==='station').sort((a,b)=>(distances.get(a.id)??Infinity)-(distances.get(b.id)??Infinity)||a.id.localeCompare(b.id)).map(node=>node.id);
}

/** Add return gates once, retaining all old destinations and exploration records. */
export function ensureSectorGates(map,sector,source) {
  const count=getSectorCount(source);
  if(count===1){map.sectorVersion=SECTOR_MAP_VERSION;return map;}
  if(map.sectorVersion===SECTOR_MAP_VERSION)return map;
  const gate=map.nodes.find(node=>node?.id==='n14');
  if(!gate||gate.type!=='gate')return map;
  gate.targetSector=sector===count?sector-1:sector+1;
  gate.name=sector===count?'外向跃迁门':'内向跃迁门';
  if(sector>1&&sector<count&&!map.nodes.some(node=>node?.id==='n15')) {
    map.nodes.push({id:'n15',name:'外向跃迁门',type:'gate',targetSector:sector-1,x:+clamp(100-gate.x).toFixed(2),y:+clamp(100-gate.y).toFixed(2),danger:0,visited:false,cleared:false,lastActivityDay:0,regionId:'inner',region:'返程航道',specialties:[]});
    map.edges.push(['n1','n15'],['n12','n15']);
  }
  map.sectorVersion=SECTOR_MAP_VERSION;
  return map;
}

export function generateWorld(seed = Date.now(), sector = 1, source) {
  const config=getCampaignConfig(source);
  if(config.mode==='single'||config.sectorSize!==15)return generateExpandedWorld(seed,sector,config);
  const random=rng(`${seed}:${sector}:world`),layout=positions(seed,sector);
  const types=['station','salvage','combat','anomaly','station',...Array.from({length:5},()=>['combat','salvage','anomaly'][Math.floor(random()*3)]),'station',...Array.from({length:3},()=>['combat','salvage','anomaly'][Math.floor(random()*3)]),'gate'];
  const hotAngle=random()*Math.PI*2,hotspot={x:50+Math.cos(hotAngle)*32,y:50+Math.sin(hotAngle)*32};
  const nodes=layout.map(({x:nx,y:ny},i)=>{
    const type=types[i],safe=['station','salvage','gate'].includes(type);
    const risk=safe?0:(i===2||i===3)?1:Math.min(3,1+(Math.hypot(nx-hotspot.x,ny-hotspot.y)<29?1:0)+(random()<.38?1:0));
    return{id:`n${i}`,name:NAMES[i],type,x:+nx.toFixed(2),y:+ny.toFixed(2),danger:risk,visited:i===0,cleared:false,lastActivityDay:0};
  });
  // Short cross-links turn the outer circuit into several returnable trade loops.
  const map=ensureWorldMetadata({nodes,edges:routes(seed,sector),currentId:'n0',hotspot,worldVersion:WORLD_VERSION},seed,sector,config);
  return populateActivities(map,seed,sector);
}

/** Compact maps retain the original extra return gate; expanded sizes include every node. */
export function expectedSectorNodeCount(sector,source) {
  const config=getCampaignConfig(source);
  return config.sectorSize+(config.mode==='sectors'&&config.sectorSize===15&&sector>1&&sector<config.sectorCount?1:0);
}

function ensureCampaignObjectives(map,sector,config) {
  map.originId=typeof map.originId==='string'?map.originId:'n0';
  const origin=map.nodes.find(node=>node?.id===map.originId)||map.nodes[0];
  if(!origin)return map;
  // Difficulty follows actual chart distance, not node ID or shortest-path shortcuts.
  if(config.mode==='single') {
    const furthest=Math.max(1,...map.nodes.map(node=>Math.hypot(node.x-origin.x,node.y-origin.y)));
    for(const node of map.nodes)node.difficulty=Math.min(10,1+Math.floor(Math.hypot(node.x-origin.x,node.y-origin.y)/furthest*10));
  }else {
    const difficulty=getSectorInfo(sector,config).difficulty;
    for(const node of map.nodes)node.difficulty=difficulty;
  }
  if(map.finalBossVersion!==1) {
    if(config.mode==='single'||sector===config.sectorCount) {
      const eligible=map.nodes.filter(node=>node.id!==origin.id&&node.type!=='station'&&node.type!=='gate');
      const target=eligible.sort((a,b)=>Math.hypot(b.x-origin.x,b.y-origin.y)-Math.hypot(a.x-origin.x,a.y-origin.y)||a.id.localeCompare(b.id))[0];
      if(target){
        target.type='combat';target.finalBoss=true;target.name='静默中枢';target.danger=5;target.difficulty=10;target.specialties=[];
        delete target.patrolMode;delete target.investigationMode;delete target.investigationSite;
      }
    }
    map.finalBossVersion=1;
  }
  return map;
}

/** Broad, softly lobed clouds leave open corners without creating narrow travel corridors. */
function singleSectorSampler(random) {
  const phase=random()*Math.PI*2,secondaryPhase=random()*Math.PI*2,bend=(random()-.5)*12;
  return()=>{
    const angle=random()*Math.PI*2;
    const edge=.88+.08*Math.sin(angle*3+phase)+.04*Math.sin(angle*5+secondaryPhase);
    const radius=Math.sqrt(random())*edge,u=Math.cos(angle)*radius,v=Math.sin(angle)*radius;
    // The mild bend gives each seed an asymmetric cloud while preserving its broad interior.
    return{x:50+42*u,y:50+35*v+bend*Math.sin(u*Math.PI)*(1-v*v)};
  };
}

/** Best-candidate sampling spaces systems throughout the selected chart silhouette. */
function expandedPositions(seed,sector,config) {
  const random=rng(`${seed}:${sector}:${config.mode}:${config.sectorSize}:expanded-positions`);
  const layout=[config.mode==='single'?{x:8,y:50}:{x:49,y:48}];
  const sample=config.mode==='single'?singleSectorSampler(random):()=>({x:8+random()*84,y:8+random()*84});
  for(let i=1;i<config.sectorSize;i++) {
    let best=null,bestDistance=-1;
    for(let attempt=0;attempt<50;attempt++) {
      const candidate=sample();
      const distance=Math.min(...layout.map(point=>Math.hypot(point.x-candidate.x,point.y-candidate.y)));
      if(distance>bestDistance){best=candidate;bestDistance=distance;}
    }
    layout.push({x:+best.x.toFixed(2),y:+best.y.toFixed(2)});
  }
  return layout;
}
function expandedRoutes(layout) {
  const edges=[],seen=new Set(),visited=new Set([0]);
  const distance=(a,b)=>Math.hypot(layout[a].x-layout[b].x,layout[a].y-layout[b].y);
  const add=(a,b)=>{const lo=Math.min(a,b),hi=Math.max(a,b),key=`${lo}:${hi}`;if(a!==b&&!seen.has(key)){seen.add(key);edges.push([`n${lo}`,`n${hi}`]);}};
  // First form a short spanning tree, then add local return loops at every system.
  while(visited.size<layout.length) {
    let best=null;
    for(const a of visited)for(let b=0;b<layout.length;b++)if(!visited.has(b)) {
      const d=distance(a,b);if(!best||d<best.d)best={a,b,d};
    }
    add(best.a,best.b);visited.add(best.b);
  }
  for(let a=0;a<layout.length;a++) {
    const nearest=layout.map((_,b)=>({b,d:distance(a,b)})).filter(e=>e.b!==a).sort((x,y)=>x.d-y.d||x.b-y.b);
    nearest.slice(0,2).forEach(({b})=>add(a,b));
  }
  return edges;
}

// The ship enters later sectors at the outward gate, not at the home port.
// Pick gates by actual travel cost so a winding chain of short edges cannot
// consume most of the grace period. Preserve all local routes and trade loops.
function expandedGates(layout,edges,stations,farthest,sector,config) {
  const gates=new Map();
  if(config.mode==='single')return gates;
  const chart={nodes:layout.map((point,i)=>({...point,id:`n${i}`,i})),edges};
  const choices=chart.nodes.filter(n=>!stations.includes(n.i)&&n.i!==farthest);
  const home=chartDistances(chart,'n0');
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const best=cost=>choices.reduce((a,b)=>cost(b)<cost(a)?b:a);
  // 4 / 5 / 6 hops on 30 / 50 / 80 node charts, independently of a player's
  // custom occupation schedule. A port is close to each entry gate.
  const hops=Math.round(Math.sqrt(layout.length)*.7);
  let entry=chart.nodes[0];
  if(sector>1) {
    const final=sector===config.sectorCount;
    const boss=final?chartDistances(chart,`n${farthest}`):null;
    entry=best(node=>final
      ? Math.abs(boss.get(node.id)-hops)*10+home.get(node.id)
      : Math.abs(home.get(node.id)-2)*100-distance(node,chart.nodes[0]));
    gates.set(entry.i,sector-1);
  }
  if(sector<config.sectorCount) {
    const arrival=chartDistances(chart,entry.id);
    const exit=best(node=>{
      if(node===entry)return Infinity;
      const fromEntry=arrival.get(node.id),fromHome=home.get(node.id);
      const excess=Math.max(0,fromEntry-hops,fromHome-hops);
      return excess*1000+Math.abs(fromEntry-hops)*100-distance(node,entry);
    });
    gates.set(exit.i,sector+1);
  }
  return gates;
}

function generateExpandedWorld(seed,sector,config) {
  const random=rng(`${seed}:${sector}:${config.mode}:${config.sectorSize}:expanded-world`),layout=expandedPositions(seed,sector,config),origin=layout[0];
  const farthest=layout.map((p,i)=>({i,d:Math.hypot(p.x-origin.x,p.y-origin.y)})).sort((a,b)=>b.d-a.d||a.i-b.i)[0].i;
  const stations=[0],stationCount=Math.max(3,Math.ceil(config.sectorSize/12));
  // A second safe port near home keeps the initial trade loop within low difficulty.
  const close=layout.map((p,i)=>({i,d:Math.hypot(p.x-origin.x,p.y-origin.y)})).filter(p=>p.i!==0&&p.i!==farthest).sort((a,b)=>Math.abs(a.d-22)-Math.abs(b.d-22)||a.i-b.i)[0];
  if(close)stations.push(close.i);
  while(stations.length<stationCount) {
    let best=-1,score=-1;
    for(let i=1;i<layout.length;i++)if(i!==farthest&&!stations.includes(i)) {
      const d=Math.min(...stations.map(j=>Math.hypot(layout[i].x-layout[j].x,layout[i].y-layout[j].y)));
      if(d>score){best=i;score=d;}
    }
    stations.push(best);
  }
  const edges=expandedRoutes(layout);
  const gates=expandedGates(layout,edges,stations,farthest,sector,config);
  const nodes=layout.map(({x,y},i)=>{
    const type=stations.includes(i)?'station':gates.has(i)?'gate':i===farthest?'combat':['combat','salvage','anomaly'][Math.floor(random()*3)];
    const targetSector=gates.get(i),safe=['station','salvage','gate'].includes(type);
    const name=i===0?'星环中继站':type==='station'?`${['铸造港','补给港','科研港','贸易港'][stations.indexOf(i)%4]} ${String(stations.indexOf(i)).padStart(2,'0')}`:type==='gate'?(targetSector<sector?'外向跃迁门':'内向跃迁门'):`${NAMES[1+i%13]} ${String(i).padStart(2,'0')}`;
    return {id:`n${i}`,name,type,x,y,danger:safe?0:1+Math.floor(random()*3),visited:i===0,cleared:false,lastActivityDay:0,...(targetSector?{targetSector}:{})};
  });
  const map=ensureWorldMetadata({nodes,edges,currentId:'n0',originId:'n0',worldVersion:WORLD_VERSION,sectorVersion:SECTOR_MAP_VERSION,expanded:true},seed,sector,config);
  return populateActivities(map,seed,sector);
}
