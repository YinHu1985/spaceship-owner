/** Temporary charts live beside permanent sectors. Their IDs never recycle. */
import { hash, rng } from './random.js';
import { bad, good, hasPendingLoot, log } from './state-events.js';
import { isInstanceId, resolveLocation, currentLocation, sectorFromMapId, setCurrentLocation } from './world-links.js';
import { configureTroops, validateTroops } from './troops.js';
import { getOccupationInfo } from './campaign-pressure.js';
import { LOOT_PROFILES } from './location-profiles.js';
import { instanceLayout, savedInstanceLayout, instanceSite } from './instance-layouts.js';

export const INSTANCE_KINDS = Object.freeze({
  ruins: {label:'沉眠遗迹',clock:'local',reentrant:false,duration:null,refresh:null},
  wormhole: {label:'不稳定虫洞',clock:'world',reentrant:true,duration:28,refresh:8},
  mission: {label:'勘探基地',clock:'world',reentrant:true,duration:null,refresh:null},
});
export const getInstances = state => Object.values(state.instances?.records ?? {}).filter(record => !record.closed);
export const getCurrentInstance = state => state.instances?.records?.[state.map?.instanceId] ?? null;
// A scheduled reset after collapse is not an opportunity to revisit.
export const hasFutureRefresh = r => !r.closed && r.refreshDay!==null &&
  (r.expiresDay===null || r.refreshDay<r.expiresDay);
export const initInstances = state => state.instances ??= {version:1,nextId:1,records:{}};
export function closeInstance(state,id) {
  const record=state.instances?.records?.[id];
  if (!record||!isInstanceId(id)||(record.closed && state.map.instanceId===id)) return false;
  if (state.map.instanceId===id) record.closed=true;
  else delete state.instances.records[id];
  return true;
}

const days = n => Number.isSafeInteger(n) && n > 0;
const period = n => n === null || (days(n) && n <= 100000);
const label = s => typeof s === 'string' && s.trim().length > 0 && s.length <= 80;
const validDifficulty = n => Number.isInteger(n) && n>=1 && n<=10;

function generate(record,day) {
  const {id,seed,generation,kind,name}=record;
  const layout=instanceLayout(record);
  const {theme,sites,links}=layout;
  const random=rng(`${seed}:instance:${generation}`);
  const flipped=random()<.5;
  const nodes=sites.map((_,i)=>{
    const {x,y,troop,investigationSite,...details}=instanceSite(layout,i,record);
    const node={id:'n'+i,instanceId:id,...details,
      x:x+Math.floor(random()*5)-2,y:(flipped?100-y:y)+Math.floor(random()*5)-2,
      region:name,regionId:'rift',visited:i===0,cleared:false,lastActivityDay:0,lastInvestigationDay:0,
      patrolMode:'none',investigationMode:investigationSite?'once':'none',investigationSite,
      ownerId:null,controllerId:null,specialties:[]};
    if (!configureTroops(node,troop?[troop]:[],{seed,day})) throw new Error('临时星区部队配置无效。');
    return node;
  });
  const edges=links.map(([a,b])=>['n'+a,'n'+b]);
  return {mapId:id,instanceId:id,originId:'n0',currentId:'n0',name,layoutId:layout.id,theme,nodes,edges,
    regions:[],depth:kind==='ruins'?2:1,expanded:false};
}

export function createInstance(state,options={}) {
  const {kind='wormhole',entry=currentLocation(state),contractId=null}=options;
  if (!Object.hasOwn(INSTANCE_KINDS,kind)) return bad('未知的临时星区类型。');
  const {difficulty=kind==='mission'?1:undefined,hunt=false}=options;
  const invalidTarget=kind==='mission' ? !validDifficulty(difficulty) : difficulty!==undefined||hunt;
  if (typeof hunt!=='boolean'||invalidTarget)
    return bad('临时星区的委托难度或目标无效。');
  const defaults=INSTANCE_KINDS[kind];
  const {name=defaults.label,clock=defaults.clock,reentrant=defaults.reentrant,
    duration=defaults.duration,refresh=defaults.refresh}=options;
  const target=resolveLocation(state,entry);
  if (!target || target.map.instanceId || !label(name) || (contractId!==null && !label(contractId)) ||
      !['local','world'].includes(clock) || typeof reentrant!=='boolean' || !period(duration) || !period(refresh) ||
      (refresh && !reentrant)) return bad('临时星区入口或时间规则无效。');
  const pool=initInstances(state);
  if (Object.keys(pool.records).length>=128) return bad('临时星区数量已达上限。');
  const id='instance:'+pool.nextId++;
  const day=state.day;
  const record={id,version:2,seed:hash(`${state.seed}:${id}:${kind}`),kind,name,clock,reentrant,
    ...(kind==='mission'?{difficulty,hunt}:{}),
    contractId,entry:{mapId:entry.mapId,nodeId:entry.nodeId},returnTo:null,generation:0,
    createdDay:day,expiresDay:duration===null?null:day+duration,refresh,refreshDay:refresh===null?null:day+refresh,
    localWeeks:0,closed:false,entered:false};
  record.map=generate(record,day);
  pool.records[id]=record;
  return good('发现'+name+'。',{instance:record});
}

// Only a new permanent chart receives natural entrances. Looking at the map,
// loading it or re-entering it cannot recreate a consumed ruin.
export function seedEntrances(state) {
  initInstances(state);
  if (state.campaign.config.ruleset!=='open'||state.map.instanceId) return;
  const {nodes,edges,currentId}=state.map;
  const neighbors=edges.filter(e=>e.includes(currentId)).map(e=>e.find(id=>id!==currentId));
  const candidates=nodes.filter(n=>n.id!==currentId && n.type!=='gate' && n.type!=='station' &&
    !n.troops?.some(t=>t.id==='warden'));
  candidates.sort((a,b)=>Number(neighbors.includes(b.id))-Number(neighbors.includes(a.id))||a.danger-b.danger);
  for(const [i,kind] of ['wormhole','ruins'].entries()) {
    const node=candidates[i];
    if(node) createInstance(state,{kind,entry:{mapId:state.map.mapId,nodeId:node.id},
      name:['回声虫洞','暮光遗迹'][i]+' · '+state.sector});
  }
}

function refreshOutside(state,record) {
  if (record.refreshDay===null || record.refreshDay>state.day || record.closed || record.id===state.map.instanceId) return;
  const cycles=1+Math.floor((state.day-record.refreshDay)/record.refresh);
  record.generation+=cycles;
  record.refreshDay+=cycles*record.refresh;
  // Only a scheduled reset may replace the terrain of a legacy chart.
  if(record.version===1) {
    record.version=2;
    if(record.kind==='mission')Object.assign(record,{difficulty:1,hunt:false});
  }
  record.map=generate(record,record.refreshDay-record.refresh);
}

export function tickInstances(state) {
  for(const record of getInstances(state)) {
    if(record.expiresDay!==null && state.day>=record.expiresDay) {
      closeInstance(state,record.id);
      if (record.closed) log(state,record.name+'的入口已关闭，请使用撤离信标返回。');
    } else refreshOutside(state,record);
  }
}

export function enterInstance(state,id) {
  if (state.encounter||hasPendingLoot(state)||state.docked||getCurrentInstance(state)) return bad('请先出港并处理当前遭遇或战利品。');
  const record=state.instances?.records?.[id];
  if (!isInstanceId(id)||!record||record.closed||(record.expiresDay!==null&&state.day>=record.expiresDay))
    return bad('临时入口已经消失。');
  const here=currentLocation(state), {entry}=record;
  if(here.mapId!==entry.mapId||here.nodeId!==entry.nodeId) return bad('请先抵达入口位置。');
  if(!getOccupationInfo(state,resolveLocation(state,here).node).servicesAvailable) return bad('入口仍受封锁。');
  refreshOutside(state,record);
  record.returnTo=here;
  record.entered=true;
  delete state.campaign.occupationClearance;
  delete state.campaign.emergencyShelter;
  setCurrentLocation(state,{mapId:id,nodeId:record.map.originId});
  const message='已进入'+record.name+'。'+(record.clock==='local'?'主世界时间暂停。':'此地与主世界同步计时。');
  log(state,message);
  return good(message);
}

// Used by manual withdrawal and rescue. Leave the old chart before releasing
// any of its nodes. A still-live wormhole retains its explored state.
export function detachInstance(state) {
  const record=getCurrentInstance(state);
  if(!record)return false;
  const home=state.sectorMaps[state.sector];
  if(!setCurrentLocation(state,record.returnTo)||state.map.instanceId)
    setCurrentLocation(state,{mapId:home.mapId,nodeId:home.originId});
  record.returnTo=null;
  if(record.closed||!record.reentrant) closeInstance(state,record.id);
  else refreshOutside(state,record);
  return true;
}

export function leaveInstance(state) {
  const record=getCurrentInstance(state);
  if (!record || state.encounter || hasPendingLoot(state)) return bad('请先处理当前遭遇和战利品再撤离。');
  detachInstance(state);
  const home=resolveLocation(state,currentLocation(state)).node;
  const message='已从'+record.name+'返回'+home.name+'。'+(getOccupationInfo(state,home).occupied?'该地已经失守，请重新接近并突破封锁。':'');
  log(state,message);
  return good(message);
}

// Before themes, every chart used these seven sites and one optional shortcut.
const legacyTypes=['salvage','combat','salvage','anomaly','combat','salvage','anomaly'];
const legacyLinks=[[0,1],[0,2],[1,3],[2,3],[1,4],[2,6],[4,5],[5,6]];

function validGuard(node,expected,record) {
  if (!expected)return node.troops.length===0;
  const [guard]=node.troops;
  if (node.troops.length!==1 || guard.id!==expected.id || guard.name!==expected.name ||
      guard.template!==expected.template || guard.factionId!==expected.factionId || guard.respawn!==null ||
      guard.trigger!==undefined || guard.requiresFlag!==undefined || guard.initialChance!==undefined) return false;
  if (record.kind==='mission') {
    const rule=guard.difficultyRule;
    if (!rule || rule.enemy.base!==record.difficulty || Object.keys(rule.enemy).length!==1 || rule.reward!==undefined)
      return false;
  }
  return true;
}

// Validate each saved chart against its theme, not against the current world
// or the player's later progress. Visited sites and cleared guards are mutable.
function validMap(map,record,day) {
  const layout=record.version===1?null:savedInstanceLayout(record.kind,map?.layoutId);
  if (record.version===2&&!layout || record.version===1&&map?.layoutId!==undefined) return false;
  const links=layout?.links??legacyLinks;
  if (!map || map.instanceId!==record.id || map.mapId!==record.id || map.name!==record.name ||
      map.originId!=='n0' || map.theme!==layout?.theme ||
      !Array.isArray(map.nodes) || map.nodes.length!==(layout?.sites??legacyTypes).length ||
      !Array.isArray(map.edges) || map.edges.length!==links.length+(layout?0:1) || !Array.isArray(map.regions) ||
      map.regions.length || map.depth!==(record.kind==='ruins'?2:1)) return false;
  const ids=new Set(map.nodes.map(n=>n?.id));
  if (!ids.has(map.currentId))return false;
  for (const [i,node] of map.nodes.entries()) {
    const site=layout?instanceSite(layout,i,record):null;
    const survey=site?.investigationSite??!!i;
    if (!node || node.id!=='n'+i || node.instanceId!==record.id || !label(node.name) || node.type!==(site?.type??legacyTypes[i]) ||
        !Number.isFinite(node.x)||node.x<5||node.x>95||!Number.isFinite(node.y)||node.y<5||node.y>95||
        node.finalBoss || node.targetSector!==undefined || node.ownerId!==null || node.controllerId!==null ||
        !Object.hasOwn(LOOT_PROFILES,node.lootProfile) || !validDifficulty(node.difficulty) ||
        !Number.isInteger(node.danger) || node.danger<0 || node.danger>5 || typeof node.visited!=='boolean' ||
        node.investigationDiscovered!==undefined || node.investigationMode!==(survey?'once':'none') || node.investigationSite!==survey ||
        !Number.isSafeInteger(node.lastInvestigationDay) || node.lastInvestigationDay<0 || node.lastInvestigationDay>day ||
        !Array.isArray(node.troops)||!validateTroops(node,day)) return false;
    if (site && (node.name!==site.name || node.lootProfile!==site.lootProfile || node.danger!==site.danger ||
        node.difficulty!==site.difficulty || !validGuard(node,site.troop,record))) return false;
  }
  const key=(a,b)=>a<b?a+'-'+b:b+'-'+a;
  const edges = new Set();
  for(const edge of map.edges){
    if(!Array.isArray(edge)||edge.length!==2||edge[0]===edge[1]||edge.some(id=>!ids.has(id)))return false;
    edges.add(key(...edge));
  }
  return links.every(([a,b])=>edges.has(key('n'+a,'n'+b))) && (!!layout || edges.has('n3-n4') || edges.has('n3-n6'));
}

export function validateInstances(state) {
  if (state.instances===undefined) initInstances(state);
  const pool=state.instances;
  if(!pool||pool.version!==1||!days(pool.nextId)||pool.nextId>1e12||!pool.records||
    typeof pool.records!=='object'||Array.isArray(pool.records)||Object.keys(pool.records).length>128) return false;
  const active=state.map.instanceId;
  if(active!==undefined&&(!isInstanceId(active)||!Object.hasOwn(pool.records,active)))return false;
  for (const [id,r] of Object.entries(pool.records)) {
    if(!isInstanceId(id)||Number(id.slice(9))>=pool.nextId||!r||r.id!==id||![1,2].includes(r.version)||!label(r.name)||
      (r.version===2 && r.kind==='mission'
        ? !validDifficulty(r.difficulty)||typeof r.hunt!=='boolean'
        : r.difficulty!==undefined||r.hunt!==undefined)||
      !Object.hasOwn(INSTANCE_KINDS,r.kind)||r.seed!==hash(`${state.seed}:${id}:${r.kind}`)||
      !['local','world'].includes(r.clock)||typeof r.reentrant!=='boolean'||typeof r.closed!=='boolean'||
      typeof r.entered!=='boolean'||(r.contractId!==null&&!label(r.contractId))||
      !Number.isSafeInteger(r.localWeeks)||r.localWeeks<0||!Number.isSafeInteger(r.generation)||r.generation<0||
      !days(r.createdDay)||r.createdDay>state.day||!period(r.refresh)||
      (r.expiresDay!==null && (!days(r.expiresDay)||!period(r.expiresDay-r.createdDay)||
         (!r.closed&&r.expiresDay<=state.day)))||
      (r.refresh===null ? r.refreshDay!==null||r.generation!==0 :
         !r.reentrant||r.refreshDay!==r.createdDay+(r.generation+1)*r.refresh||
         r.refreshDay-r.refresh>state.day||id!==active&&r.refreshDay<=state.day)) return false;
    const sector=sectorFromMapId(r.entry?.mapId);
    if(!sector || !resolveLocation(state,r.entry) || !validMap(r.map,r,state.day))return false;
    if(id===active){
      if(!r.entered || sector!==state.sector || r.returnTo?.mapId!==r.entry.mapId||r.returnTo.nodeId!==r.entry.nodeId ||
        !validMap(state.map,r,state.day)) return false;
      r.map=state.map;
    }else if(r.closed||r.returnTo!==null||r.entered&&!r.reentrant) return false;
  }
  return true;
}
