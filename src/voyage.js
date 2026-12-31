/** Campaign commands and deterministic navigation/reward progression. */
import { getCurrentInstance, detachInstance, seedEntrances } from './instances.js';
import { rememberInvestigationSignals } from './intel.js';
import { CATALOG } from './catalog.js';
import { EQUIPMENT_VERSION } from './equipment-migration.js';
import { hullDimensions } from './ship-config.js';
import { newFleet } from './fleet-rules.js';
import { settleEscorts } from './fleet.js';
import { HULL_TYPES } from './hull-types.js';
import { starterCargo, starterLayout } from './starter-layout.js';
import { normalizeShipIdentity } from './ship-identity.js';
import { generateWorld } from './world.js';
import { getArrivalInfo, beginArrival, getPatrolInfo } from './contacts.js';
import { defeatTroop } from './troops.js';
import { failHunt } from './contracts.js';
import { CAMPAIGN_STARTS, createCampaign, getSectorInfo, getGateAccess, getLocationInfo } from './campaign.js';
import { SHOP_CATALOG_VERSION, initializeNpcCommerce } from './commerce.js';
import { currentLocation, sectorLocation, setCurrentLocation } from './world-links.js';
import { hash, rng } from './random.js';
import { computeStats } from './ship-stats.js';
import { createOwnedItem, canAllocateItems } from './item-instances.js';
import { autoArrangeCargo } from './inventory.js';
import { log, good, bad, queueLoot, hasPendingLoot, operationLogGain } from './state-events.js';
import { isLocationServiceAvailable } from './campaign-pressure.js';
import { advanceWorldTime, clearVisitAccess, repelOccupation, retreatFromOccupation, rescueToSafePort, campaignTravelNotice } from './campaign-operations.js';
import { isLootType, rollLoot, rollLootAffixes } from './loot-rules.js';

const clamp = (v,min,max) => Math.max(min,Math.min(max,v));
const finite = (v,fallback=0) => Number.isFinite(v) ? v : fallback;

export function generateMap(seed=Date.now(),sector=1,source) {return generateWorld(seed,sector,source);}

export function createGame(seed=Math.floor(Date.now()%1000000000),config,shipOptions={}) {
  const campaign=createCampaign(config);
  const {credits}=CAMPAIGN_STARTS[campaign.config.start??'standard'];
  // Keep the legacy scrap key so existing balances carry over as spendable operation logs.
  const identity=normalizeShipIdentity(shipOptions),dimensions=hullDimensions(identity.hullType);
  const state={version:1,cargo:{width:dimensions.cargo.width,height:dimensions.cargo.height,version:1},pendingLoot:[],seed:hash(seed),nextId:1,credits,scrap:0,fuel:0,maxFuel:12,hull:120,items:[],ship:{...identity,gridWidth:dimensions.main.width,gridHeight:dimensions.main.height,upgrades:{hull:0,grid:0,scanner:0,ability:0}},map:generateMap(hash(seed),1,campaign),day:1,sector:1,encounter:null,log:[],shops:{},victories:0,aiModuleGrant:true,weaponBindings:{q:null,e:null,r:null,t:null},shopCatalogVersion:SHOP_CATALOG_VERSION};
  state.ship.id='ship-1';
  state.equipmentVersion=EQUIPMENT_VERSION;
  state.docked=true;
  state.fleet=newFleet(identity.hullType);
  state.storedMaterials=[];
  state.campaign=campaign;state.sectorMaps={1:state.map};
  for(const args of starterLayout(identity.hullType))state.items.push(createOwnedItem(state,...args));
  for(const type of starterCargo(identity.hullType))state.items.push(createOwnedItem(state,type));
  autoArrangeCargo(state);
  seedEntrances(state);
  rememberInvestigationSignals(state);
  initializeNpcCommerce(state);
  log(state,`欢迎登舰，船长。整理模块，然后从${state.map.nodes.find(node=>node.id===state.map.currentId).name}启航。`);
  return state;
}
export { encounterSceneContext } from './encounter-state.js';
export function moveTo(state,nodeId) {
  if(hasPendingLoot(state))return bad('请先整理暂存区的待收取物品再出发。');
  if(state.encounter) return bad('需要先处理当前遭遇。');
  if(getCurrentInstance(state)?.closed)return bad('临时入口已关闭，请使用撤离信标。');
  const target=state.map.nodes.find(n=>n.id===nodeId);
  if(!target) return bad('未知的星区坐标。');
  if(nodeId===state.map.currentId) return bad('已经抵达这个星系。');
  if(!state.map.edges.some(([a,b])=>(a===nodeId&&b===state.map.currentId)||(b===nodeId&&a===state.map.currentId))) return bad('只能沿航线前往相邻星系。');
  const retreat=currentLocation(state);
  if(!setCurrentLocation(state,{mapId:retreat.mapId,nodeId}))return bad('当前星图位置无效。');
  clearVisitAccess(state);
  state.docked=false;
  target.visited=true;
  advanceWorldTime(state);
  const forecast=getArrivalInfo(state,target);
  const {occupied,protectedPassage}=forecast.occupation;
  state.encounter=beginArrival(state,target,retreat,forecast);
  let message=`抵达${target.name}。`;
  if(protectedPassage)message+='占领军正在重整，本次停靠可安全通行。';
  else if(state.encounter?.occupation)message+=`该地已被失控 AI 接管，${state.encounter.difficulty} 级无人守军封锁了停泊与回收设施。`;
  else if(state.encounter?.finalBoss)message+='失控 AI 的控制中枢仍在运行。守门旗舰「归零者」已锁定本舰，摧毁它将解除全境封锁。';
  else if(state.encounter)message+='侦测到敌对舰队，可以迎战或尝试逃离。';
  else if(!occupied&&target.type==='station')message+=target.closedServices?.length?'港口可停靠，部分服务暂停。':'港口开放，可以交易和整备。';
  const patrol=getPatrolInfo(state,target);
  if(target.type==='gate') {const access=getGateAccess(state,target);message+=access.open?`星门通往第 ${target.targetSector} 星区 · ${getSectorInfo(target.targetSector,state).name}。`:access.reason;}
  if(target.finalBoss&&state.campaign.finalBossDefeated)message+='封锁中枢已经沉寂，开放的航道仍可自由通行。';
  if(patrol.remainingDays&&!state.encounter)message+=`区域仍在恢复，约 ${patrol.remainingDays} 周后可能出现新巡逻。`;
  initializeNpcCommerce(state);
  log(state,message);
  return good(message,{encounter:state.encounter,loot:[],income:{credits:0,scrap:0},campaignNotice:campaignTravelNotice(state)});
}
export function escapeEncounter(state,flight) {
  if(!state.encounter) return bad('当前没有敌对遭遇。');
  if(state.encounter.escapeAttempted) return bad('脱离失败，敌舰已锁定航道，必须迎战。');
  const chance=computeStats(state).escapeChance;
  const success=rng(`${state.encounter.seed}:escape`)()<chance;
  if(success) {
    const retreated=retreatFromOccupation(state,state.encounter);
    const escorts=settleEscorts(state,{escaped:true,escorts:flight?.escorts});
    if(Number.isFinite(flight?.hull))state.hull=clamp(flight.hull,1,computeStats(state).maxHull);
    state.encounter=null;
    initializeNpcCommerce(state);
    const message=retreated?'成功甩开占领军，已撤回上一处航行地点，未获得战利品。':'成功甩开追兵，未获得战利品。';log(state,message);return good(message,{escaped:true,retreated,escorts});
  }
  state.encounter.escapeAttempted=true; const message='脱离失败，敌舰截断了航道。准备战斗！';log(state,message);
  return {ok:false,message,escaped:false};
}
export function rescueFee(state) {
  return Math.min(state.credits,Math.floor(state.credits*.12)+40);
}
export function completeBattle(state,result) {
  if(!state.encounter) return bad('没有待结算的战斗。');
  const encounter=state.encounter,stats=computeStats(state),node=state.map.nodes.find(n=>n.id===encounter.nodeId);
  let reward=null;
  if(result.victory&&!result.escaped){
    const campaignCompleted=!!encounter.finalBoss&&node?.finalBoss===true&&!state.campaign.finalBossDefeated;
    const random=rng(`${encounter.seed}:loot`),type=rollLoot(random,{source:'battle',difficulty:encounter.rewardDifficulty??encounter.difficulty,danger:encounter.danger,profile:node?.lootProfile});
    const recoveredTypes=(Array.isArray(result.recoveredDrops)?result.recoveredDrops:[]).slice(0,12).filter(isLootType);
    const hullParts={};
    for(const key of Object.keys(HULL_TYPES)){
      const count=result.hullParts?.[key];
      if(Number.isSafeInteger(count)&&count>0&&count<=1000)hullParts[key]=count;
    }
    const required=1+recoveredTypes.length+Object.keys(hullParts).length+(campaignCompleted?1:0);
    if(!canAllocateItems(state,required)||(state.pendingLoot?.length??0)+required>5000)return bad('无法创建战利品实例，请重新载入存档。');
    if (encounter.troopId && !defeatTroop(state,node,encounter.troopId))
      return bad('无法确认当前交战部队，请重新载入存档。');
    reward={campaignCompleted,type,recoveredTypes,hullParts};
  }
  // Preserve the encounter and all rewards if any physical item cannot be allocated.
  const escorts=settleEscorts(state,result);
  state.encounter=null;
  if(result.escaped) {retreatFromOccupation(state,encounter);state.hull=clamp(finite(result.hull,state.hull),1,stats.maxHull);initializeNpcCommerce(state);return good('已撤离战斗，没有获得战利品。',{credits:0,scrap:0,loot:[],escorts});}
  if(result.victory) {
    state.hull=clamp(finite(result.hull,state.hull)+stats.repair,1,stats.maxHull);
    const rewardScale=encounter.rewardScale??getLocationInfo(state,node).rewardScale;
    const {campaignCompleted,type,recoveredTypes,hullParts}=reward;
    let credits=Math.round((110+encounter.danger*55+clamp(Math.floor(finite(result.kills)),0,200)*3)*rewardScale);
    let scrap=Math.round((6+encounter.danger*3+clamp(Math.floor(finite(result.bosses)),0,2)*4)*Math.sqrt(rewardScale));
    if(campaignCompleted){credits+=Math.round(1200*rewardScale);scrap+=Math.round(30*Math.sqrt(rewardScale));state.campaign.finalBossDefeated=true;state.campaign.completedDay=state.day;clearVisitAccess(state);}
    const pause=encounter.occupation?repelOccupation(state):0;
    scrap=operationLogGain(state,scrap);
    state.credits+=credits;state.scrap+=scrap;state.victories++;
    if(campaignCompleted){node.cleared=true;node.lastActivityDay=state.day;}
    const recover = (model, source, index) => {
      const random = rng(`${encounter.seed}:roll:${source}:${index}:${model}`);
      const affixes = rollLootAffixes(model, random, {source, difficulty:encounter.rewardDifficulty??encounter.difficulty, danger:encounter.danger});
      return queueLoot(state, createOwnedItem(state, model, null, null, 0, {affixes}));
    };
    const item = recover(type, 'battle', 0);
    const recovered = recoveredTypes.map((model, index) => recover(model, 'courier', index));
    const finalReward=campaignCompleted?queueLoot(state,createOwnedItem(state,'beam_red')):null;
    const parts=Object.entries(hullParts).map(([key,quantity])=>
      queueLoot(state,createOwnedItem(state,'hull_part_'+key,null,null,0,{quantity})));
    // A second interception starts only after the first victory is settled.
    // Its briefing and all pending loot survive a save between battles.
    if (encounter.source==='patrol' && node.troops?.length>1) {
      state.encounter=beginArrival(state,node);
      if(state.encounter && encounter.routeDestination)state.encounter.routeDestination=encounter.routeDestination;
    }
    initializeNpcCommerce(state);
    const message=`战斗胜利！获得 ${credits} 信用点、${scrap} 运行日志与${CATALOG[item.type].name}。${recovered.length?`另回收 ${recovered.length} 件战场掉落物。`:''}${pause?`已击退占领军。入侵额外暂停 ${pause} 周，期间可安全穿过已沦陷地点。`:''}${campaignCompleted?'封锁中枢已被摧毁，回收到快子光矛。全境沦陷已解除，各港口恢复自由通航，你可以继续探索与交易。':''}${state.encounter?'还有敌军拦截，战利品已暂存。':''}`;
    log(state,message);return good(message,{credits,scrap,hullParts,escorts,loot:[item,...recovered,...(finalReward?[finalReward]:[]),...parts],recoveredLoot:recovered,income:{credits,scrap},...(campaignCompleted?{campaignCompleted:true,finalReward}:{})});
  }
  const lost=rescueFee(state);state.credits-=lost;
  state.hull=Math.ceil(stats.maxHull*.55);
  const huntFailure=failHunt(state,encounter)?.failure;
  // Check safe ports at the end of the rescue week, including a newly fallen port.
  advanceWorldTime(state);
  detachInstance(state);
  const recovery=rescueToSafePort(state);initializeNpcCommerce(state);
  state.docked=!recovery.emergency;
  const message=`救援队将本舰拖回${recovery.name}${recovery.emergency?'外围的应急避难锚地（港口仍被封锁，无法交易）':''}，耗时 1 周，救援费用 ${lost} 信用点。模块全部保留，舰体修复至 55%。`;
  log(state,message);return good(message,{escorts,defeat:true,credits:-lost,scrap:0,loot:[],
    ...(huntFailure?{huntFailure}:{}),campaignNotice:campaignTravelNotice(state)});
}
export function newSector(state) {
  if(hasPendingLoot(state))return bad('请先处理待收取物品，再使用星门。');
  if(state.encounter)return bad('请先完成遭遇。');
  const gate=state.map.nodes.find(n=>n.id===state.map.currentId);
  if(gate?.type!=='gate')return bad('先前往连接目标星区的跃迁门。');
  if(!isLocationServiceAvailable(state))return bad('当前星门仍被占领军封锁，请先从相邻地点重新接近并突破守军。');
  const access=getGateAccess(state,gate);if(!access.open)return bad(access.reason);
  const previousSector=state.sector,targetSector=access.targetSector;
  const visited=Object.hasOwn(state.sectorMaps,targetSector);
  const destination=visited?state.sectorMaps[targetSector]:generateMap(state.seed,targetSector,state);
  const arrival=destination.nodes.find(n=>n.type==='gate'&&n.targetSector===previousSector);
  if(!arrival)return bad('目标星区缺少返程星门，无法跃迁。');
  if(!visited)for(const node of destination.nodes)node.visited=false;
  const retreat=currentLocation(state);
  state.sectorMaps[previousSector]=state.map;
  state.sectorMaps[targetSector]=destination;
  if(!setCurrentLocation(state,sectorLocation(targetSector,arrival.id)))return bad('目标星图位置无效。');
  clearVisitAccess(state);
  state.docked=false;
  arrival.visited=true;
  advanceWorldTime(state);
  if(!visited)seedEntrances(state);
  const forecast=getArrivalInfo(state,arrival);
  state.encounter=beginArrival(state,arrival,retreat,forecast);
  initializeNpcCommerce(state);
  const message=`跃迁完成，进入第 ${state.sector} 星区 · ${getSectorInfo(state.sector,state).name}。${state.encounter?.occupation?`出口星门已沦陷，${state.encounter.difficulty} 级无人守军正在拦截本舰。`:state.encounter?'出口星门有敌军拦截。':forecast.occupation.protectedPassage?'占领军正在重整，本次可安全通行。':''}`;log(state,message);return good(message,{sector:state.sector,arrivalId:arrival.id,encounter:state.encounter,campaignNotice:campaignTravelNotice(state)});
}
