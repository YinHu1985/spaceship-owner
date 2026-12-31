/** Seeded, bidirectional sandbox sector. No column or story-progression ordering. */
import { getCampaignConfig, getCampaignRules, getChartShape, getSectorInfo, getSectorSize } from './campaign.js';
import { getSectorLinks, sectorGateTargets, sectorMapId, sectorTopology } from './world-links.js';
import { hash, rng } from './random.js';
import { generateChartLayout } from './chart-layout.js';
import { constellationNames } from './system-names.js';
import { STATION_TYPES, LOOT_PROFILES } from './location-profiles.js';
import { chartDistances, findRoute } from './routes.js';
import { initTerritory } from './factions.js';
import { configureTroops } from './troops.js';
import { placeGateTargets } from './fixed-targets.js';
export const WORLD_VERSION = 2;
export const SECTOR_MAP_VERSION = 1;
export { COMMODITY_TYPES as SPECIALTY_GOODS } from './commodity-data.js';
const REGION_NAMES = ['苍蓝帷幕','铁锈星带','回声星簇','静默边疆'];
const BASE_POSITIONS = [[49,48],[30,49],[53,26],[62,65],[20,26],[35,12],[73,16],[88,34],[84,73],[61,87],[29,79],[12,64],[11,44],[44,67],[83,52]];
const LEGACY_NAMES = ['星环中继站','旧日泊位','碎光巡逻域','低语回廊','烛光铸造港','尘封矿带','赤潮前哨','遗落锚地','裂隙航道','星尘回声','浮冰科研站','漂流者墓场','远岸暗礁','暮色航标','折光跃迁门'];
const LEGACY_PORTS = ['铸造港','补给港','科研港','贸易港'];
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
  if(map.mapId===undefined)map.mapId=sectorMapId(sector);
  const migrating=!Number.isInteger(map.worldVersion)||map.worldVersion<WORLD_VERSION;
  if(migrating) {
    const layout=positions(seed,sector),ids=new Set(map.nodes.filter(Boolean).map(n=>n.id));
    for(const node of map.nodes)if(node&&/^n(?:[0-9]|1[0-4])$/.test(node.id))Object.assign(node,layout[Number(node.id.slice(1))]);
    if(!Array.isArray(map.edges))map.edges=[];
    const existing=new Set(map.edges.filter(Array.isArray).map(e=>[...e].sort().join(':')));
    for(const edge of routes(seed,sector))if(edge.every(id=>ids.has(id))&&!existing.has([...edge].sort().join(':')))map.edges.push(edge);
  }
  const stationTypes=Object.keys(STATION_TYPES),lootProfiles=Object.keys(LOOT_PROFILES);
  // The middle of an annulus is empty. Settled systems cluster around its port.
  const center=map.chartShape==='ring'?map.nodes.find(node=>node.id==='n0'):null;
  const stationOrder=orderedStations(map),shift=hash(`${seed}:station-industries`)%stationTypes.length+(sector-1)*stationOrder.length;
  for(const node of map.nodes) {
    if(!node || typeof node!=='object')continue;
    const r=regionIndex(node),central=Math.hypot(node.x-(center?.x??50),node.y-(center?.y??50))<24;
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
  upgradeSystemNames(map,seed,sector,config);
  assignInvestigationSites(map,seed,sector);
  for (const node of map.nodes) initTerritory(node,config,sector);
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
function populateActivities(map,seed,sector,config) {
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
  if (config.ruleset === 'open') populateOpenTroops(map,seed,sector);
  return map;
}

// Only new open charts get local patrols and visitors. Never regenerate a
// visited location's inhabitants on load, liberation or a change of owner.
function populateOpenTroops(map,seed,sector) {
  placeGateTargets(map,seed,sector);
  for (const node of map.nodes) {
    if (node.finalBoss || node.troops || node.id === map.originId || node.type === 'gate' ||
        (!map.expanded && ['n1','n2','n3','n13'].includes(node.id))) continue;
    const guards = [];
    if (node.controllerId) {
      if (node.type === 'station' || node.patrolMode !== 'none') {
        guards.push({id:'local', factionId:'controller', priority:10, respawn:node.patrolMode==='once'?null:5});
      }
    } else {
      if (node.patrolMode !== 'none') {
        const roll=hash(`${seed}:${sector}:${node.id}:wildlife`)%6;
        const species = roll<2 ? {template:'beasts',factionId:'beasts',respawn:[5,8],enemy:{base:[1,3]}} :
          roll===2 ? {template:'crystal',factionId:'crystals',respawn:[10,14],enemy:{base:1,weights:{danger:1},max:5}} :
          {template:'pirates',factionId:'pirates',respawn:[8,12],enemy:{base:1,weights:{danger:0.5,weeks:1/24},max:6}};
        guards.push({id:'raiders',template:species.template,factionId:species.factionId,priority:10,
          respawn:node.patrolMode==='once'?null:species.respawn,difficultyRule:{enemy:species.enemy}});
      }
      const roll = hash(`${seed}:${sector}:${node.id}:visitors`);
      if (roll % 4 === 0) {
        const template = ['scout','caravan','expedition'][roll % 3];
        guards.push({id:'visitors', template, factionId:template==='caravan'?'guild':'federation',
          initialChance:0.25, respawn:[10,18],
          ...(template==='expedition'?{difficultyRule:{enemy:{base:1,weights:{power:0.75},max:8}}}:{})});
      }
    }
    if (guards.length && !configureTroops(node,guards,{seed,sector})) throw new Error('星区驻军配置无效。');
  }
}

/** Nearby ports offer consecutive links in the production chain, independent of node IDs. */
function orderedStations(map) {
  const origin=map.originId||'n0',distances=new Map([[origin,0]]),queue=[origin],neighbors=new Map();
  for(const [a,b]of map.edges||[]){if(!neighbors.has(a))neighbors.set(a,[]);if(!neighbors.has(b))neighbors.set(b,[]);neighbors.get(a).push(b);neighbors.get(b).push(a);}
  for(let i=0;i<queue.length;i++)for(const next of neighbors.get(queue[i])||[])if(!distances.has(next)){distances.set(next,distances.get(queue[i])+1);queue.push(next);}
  return map.nodes.filter(node=>node?.type==='station').sort((a,b)=>(distances.get(a.id)??Infinity)-(distances.get(b.id)??Infinity)||a.id.localeCompare(b.id)).map(node=>node.id);
}

function gateName(config,sector,target) {
  if(sectorTopology(config)==='ring')return `通往第 ${target} 星区的星门`;
  return target<sector?'外向跃迁门':'内向跃迁门';
}

// Old saves store names on nodes. Match only generated labels, never a
// custom name, campaign objective or a direction on a gate.
function upgradeSystemNames(map,seed,sector,config) {
  if (config.ruleset==='open' && config.mode==='sectors') return;
  const compact=config.sectorSize===15;
  let nameFor;
  for (const node of map.nodes) {
    if (node.finalBoss || node.type==='gate' || typeof node.name!=='string') continue;
    const i=Number(node.id.slice(1));
    if (i===0 && sector===1) continue;
    if (compact || i===0) {
      if (node.name!==LEGACY_NAMES[i]) continue;
    } else if (node.type==='station') {
      const ordinal=Number(node.name.slice(-2));
      if (!(ordinal>0 && ordinal<Math.ceil(config.sectorSize/12)) ||
          node.name!==`${LEGACY_PORTS[ordinal%4]} ${String(ordinal).padStart(2,'0')}`) continue;
    } else if (node.name!==`${LEGACY_NAMES[1+i%13]} ${String(i).padStart(2,'0')}`) continue;
    nameFor??=constellationNames(seed,sector,config);
    node.name=nameFor(i);
  }
}

/** Add return gates once, retaining all old destinations and exploration records. */
export function ensureSectorGates(map,sector,source) {
  if(map.sectorVersion===SECTOR_MAP_VERSION)return map;
  const config=getCampaignConfig(source);
  const {previous,next}=sectorGateTargets(config,sector);
  if(!previous&&!next){map.sectorVersion=SECTOR_MAP_VERSION;return map;}
  const gate=map.nodes.find(node=>node?.id==='n14');
  if(!gate||gate.type!=='gate')return map;
  gate.targetSector=next??previous;
  gate.name=gateName(config,sector,gate.targetSector);
  if(previous&&next&&!map.nodes.some(node=>node?.id==='n15')) {
    map.nodes.push({id:'n15',name:gateName(config,sector,previous),type:'gate',targetSector:previous,x:+clamp(100-gate.x).toFixed(2),y:+clamp(100-gate.y).toFixed(2),danger:0,visited:false,cleared:false,lastActivityDay:0,regionId:'inner',region:'返程航道',specialties:[]});
    map.edges.push(['n1','n15'],['n12','n15']);
  }
  map.sectorVersion=SECTOR_MAP_VERSION;
  return map;
}

export function generateWorld(seed = Date.now(), sector = 1, source) {
  const config=getCampaignConfig(source),size=getSectorSize(sector,config);
  const map=size===15 ? generateCompactWorld(seed,sector,config) : generateExpandedWorld(seed,sector,config,size);
  // Name the finished chart, including any extra return gate. A facility or
  // its destination is independent of the name of the system housing it.
  const nameAt=constellationNames(seed,sector,config);
  for(const node of map.nodes) {
    if(node.finalBoss)continue;
    node.name=sector===1&&node.id===map.originId?'星环中继站':nameAt(Number(node.id.slice(1)));
  }
  return populateActivities(map,seed,sector,config);
}

function generateCompactWorld(seed,sector,config) {
  const random=rng(`${seed}:${sector}:world`),layout=positions(seed,sector);
  const types=['station','salvage','combat','anomaly','station',...Array.from({length:5},()=>['combat','salvage','anomaly'][Math.floor(random()*3)]),'station',...Array.from({length:3},()=>['combat','salvage','anomaly'][Math.floor(random()*3)]),'gate'];
  const hotAngle=random()*Math.PI*2,hotspot={x:50+Math.cos(hotAngle)*32,y:50+Math.sin(hotAngle)*32};
  const nodes=layout.map(({x:nx,y:ny},i)=>{
    const type=types[i],safe=['station','salvage','gate'].includes(type);
    const risk=safe?0:(i===2||i===3)?1:Math.min(3,1+(Math.hypot(nx-hotspot.x,ny-hotspot.y)<29?1:0)+(random()<.38?1:0));
    return{id:`n${i}`,type,x:+nx.toFixed(2),y:+ny.toFixed(2),danger:risk,visited:i===0,cleared:false,lastActivityDay:0};
  });
  // Short cross-links turn the outer circuit into several returnable trade loops.
  const map=ensureWorldMetadata({nodes,edges:routes(seed,sector),chartShape:'disk',currentId:'n0',hotspot,worldVersion:WORLD_VERSION},seed,sector,config);
  if(config.ruleset==='open')assignMarketLevels(nodes,orderedStations(map)[1]);
  return map;
}

/** Compact maps retain the original extra return gate; expanded sizes include every node. */
export function expectedSectorNodeCount(sector,source) {
  const config=getCampaignConfig(source),size=getSectorSize(sector,config);
  return size+(size===15&&getSectorLinks(config,sector).length===2?1:0);
}

function ensureCampaignObjectives(map,sector,config) {
  map.originId=typeof map.originId==='string'?map.originId:'n0';
  const origin=map.nodes.find(node=>node?.id===map.originId)||map.nodes[0];
  if(!origin)return map;
  const rules=getCampaignRules(config);
  // Difficulty follows actual chart distance, not node ID or shortest-path shortcuts.
  if(rules.difficulty==='distance') {
    const furthest=Math.max(1,...map.nodes.map(node=>Math.hypot(node.x-origin.x,node.y-origin.y)));
    for(const node of map.nodes)node.difficulty=Math.min(10,1+Math.floor(Math.hypot(node.x-origin.x,node.y-origin.y)/furthest*10));
  }else {
    const difficulty=getSectorInfo(sector,config).difficulty;
    for(const node of map.nodes)node.difficulty=difficulty;
  }
  if(map.finalBossVersion!==1) {
    if(rules.objective==='core'&&sector===config.sectorCount) {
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

// The ship enters later sectors at the outward gate, not at the home port.
// Pick gates by actual travel cost so a winding chain of short edges cannot
// consume most of the grace period. Preserve all local routes and trade loops.
function expandedGates(layout,edges,stations,farthest,sector,config) {
  const gates=new Map();
  const {previous,next}=sectorGateTargets(config,sector);
  if(!previous&&!next)return gates;
  const chart={nodes:layout.map((point,i)=>({...point,id:`n${i}`,i})),edges};
  const choices=chart.nodes.filter(n=>!stations.includes(n.i)&&n.i!==farthest);
  const home=chartDistances(chart,'n0');
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const best=cost=>choices.reduce((a,b)=>cost(b)<cost(a)?b:a);
  // 4 / 5 / 6 hops on 30 / 50 / 80 node charts, independently of a player's
  // custom occupation schedule. A port is close to each entry gate.
  const hops=Math.round(Math.sqrt(layout.length)*.7);
  let entry=chart.nodes[0];
  if(previous) {
    const final=getCampaignRules(config).objective==='core'&&sector===config.sectorCount;
    const boss=final?chartDistances(chart,`n${farthest}`):null;
    entry=best(node=>final
      ? Math.abs(boss.get(node.id)-hops)*10+home.get(node.id)
      : Math.abs(home.get(node.id)-2)*100-distance(node,chart.nodes[0]));
    gates.set(entry.i,previous);
  }
  if(next) {
    const arrival=chartDistances(chart,entry.id);
    const exit=best(node=>{
      if(node===entry)return Infinity;
      const fromEntry=arrival.get(node.id),fromHome=home.get(node.id);
      const excess=Math.max(0,fromEntry-hops,fromHome-hops);
      return excess*1000+Math.abs(fromEntry-hops)*100-distance(node,entry);
    });
    gates.set(exit.i,next);
  }
  return gates;
}

// A single hostile waypoint should not cut a gate off from home or the
// other gate. Only vertices on one known path can be such a bottleneck.
function connectDetours(nodes,edges,layout) {
  const anchors=nodes.filter(n=>n.id==='n0'||n.type==='gate');
  const arm=new Map(nodes.map((n,i)=>[n.id,layout[i].arm]));
  for (const [i,start] of anchors.entries()) for (const goal of anchors.slice(i+1)) {
    const path=findRoute({nodes,edges},goal.id,start.id);
    for (let j=1;j<path.length-1;j++) {
      const without={nodes,edges:edges.filter(edge=>!edge.includes(path[j]))};
      if (findRoute(without,goal.id,start.id)) continue;
      const a=path[j-1],b=path[j+1];
      let bypass=[a,b];
      // If the blocked star is a bridgehead, reconnect the pieces along
      // their own arm instead of drawing a second bridge across the gap.
      if(arm.get(a)!=null&&arm.get(b)!=null&&arm.get(a)!==arm.get(b)) {
        const from=chartDistances(without,a),to=chartDistances(without,b);
        let shortest=Infinity;
        for(const p of nodes)if(from.has(p.id))for(const q of nodes) {
          if(!to.has(q.id)||arm.get(p.id)!==arm.get(q.id))continue;
          const d=Math.hypot(p.x-q.x,p.y-q.y);
          if(d<shortest){shortest=d;bypass=[p.id,q.id];}
        }
      }
      edges.push(bypass);
    }
  }
}

// Sector number has no economic meaning in open play. Every sector contains
// both starter suppliers and at least one high-end market, in different places.
function assignMarketLevels(nodes,nearby) {
  const ports=nodes.filter(node=>node.type==='station');
  const others=ports.filter(node=>node.id!=='n0'&&node.id!==nearby)
    .sort((a,b)=>a.marketSeed-b.marketSeed);
  for(const port of ports) {
    if(port.id==='n0')port.marketLevel=1;
    else if(port.id===nearby)port.marketLevel=2;
    else port.marketLevel=others.length===1?10:4+Math.round(6*others.indexOf(port)/(others.length-1));
  }
}

function generateExpandedWorld(seed,sector,config,size) {
  const random=rng(`${seed}:${sector}:${config.mode}:${size}:expanded-world`);
  const chartShape=getChartShape(sector,config);
  const {layout,edges}=generateChartLayout(seed,sector,config.mode,size,chartShape);
  const origin=layout[0];
  const farthest=getCampaignRules(config).objective==='core'
    ? layout.map((p,i)=>({i,d:Math.hypot(p.x-origin.x,p.y-origin.y)})).sort((a,b)=>b.d-a.d||a.i-b.i)[0].i
    : null;
  // Even the small charts have a local supplier in every industry.
  const minPorts=config.smallSectorSize?Object.keys(STATION_TYPES).length:3;
  const stations=[0],stationCount=Math.max(minPorts,Math.ceil(size/12));
  // A second safe port near home keeps the initial trade loop within low difficulty.
  // An adjacent arm may look close but require a long trip through the hub.
  const steps=chartDistances({nodes:layout.map((_,i)=>({id:'n'+i})),edges},'n0');
  const winding=chartShape==='ring'||chartShape.startsWith('spiral');
  // On dense charts, adding a long direct link cuts across several systems.
  const nearbyLimit=config.mode==='single'?4:(winding||size>80)?1:Infinity;
  const close=layout.map((p,i)=>({i,d:Math.hypot(p.x-origin.x,p.y-origin.y)}))
    .filter(p=>p.i!==0&&p.i!==farthest&&steps.get('n'+p.i)<=nearbyLimit)
    .sort((a,b)=>Math.abs(a.d-22)-Math.abs(b.d-22)||a.i-b.i)[0];
  if(close)stations.push(close.i);
  while(stations.length<stationCount) {
    let best=-1,score=-1;
    for(let i=1;i<layout.length;i++)if(i!==farthest&&!stations.includes(i)) {
      const d=Math.min(...stations.map(j=>Math.hypot(layout[i].x-layout[j].x,layout[i].y-layout[j].y)));
      if(d>score){best=i;score=d;}
    }
    stations.push(best);
  }
  if(config.ruleset==='open'&&close&&!edges.some(e=>e.includes('n0')&&e.includes('n'+close.i)))
    edges.push(['n0','n'+close.i]);
  const gates=expandedGates(layout,edges,stations,farthest,sector,config);
  const nodes=layout.map(({x,y},i)=>{
    const type=stations.includes(i)?'station':gates.has(i)?'gate':i===farthest?'combat':['combat','salvage','anomaly'][Math.floor(random()*3)];
    const targetSector=gates.get(i),safe=['station','salvage','gate'].includes(type);
    return {id:`n${i}`,type,x,y,danger:safe?0:1+Math.floor(random()*3),visited:i===0,cleared:false,lastActivityDay:0,...(targetSector?{targetSector}:{})};
  });
  if(config.ruleset==='open')connectDetours(nodes,edges,layout);
  const map=ensureWorldMetadata({nodes,edges,chartShape,currentId:'n0',originId:'n0',worldVersion:WORLD_VERSION,sectorVersion:SECTOR_MAP_VERSION,expanded:true},seed,sector,config);
  if(config.ruleset==='open')assignMarketLevels(nodes,'n'+close.i);
  return map;
}
