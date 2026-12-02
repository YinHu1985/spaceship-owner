/** Campaign commands and deterministic navigation/reward progression. */
import { CATALOG } from './catalog.js';
import { configurationDimensions } from './ship-config.js';
import { normalizeShipIdentity } from './ship-identity.js';
import { generateWorld } from './world.js';
import { getCelestialBody } from './celestial-data.js';
import { createCampaign, getSectorInfo, getGateAccess, getLocationInfo } from './campaign.js';
import { SHOP_CATALOG_VERSION, initializeNpcCommerce } from './commerce.js';
import { advanceNpcTravel } from './npcs.js';
import { hash, rng } from './random.js';
import { computeStats } from './ship-stats.js';
import { createOwnedItem, canAllocateItems } from './item-instances.js';
import { autoArrangeCargo } from './inventory.js';
import { log, good, bad, queueLoot, hasPendingLoot } from './state-events.js';
import { createEncounterPlan } from './encounter-plan.js';
import { getOccupationInfo, isLocationServiceAvailable } from './campaign-pressure.js';
import { clearVisitAccess, occupationEncounter, grantVisitAccess, retreatFromOccupation, rescueToSafePort, campaignTravelNotice } from './campaign-operations.js';
import { rollLoot } from './loot-rules.js';

const clamp = (v,min,max) => Math.max(min,Math.min(max,v));
const finite = (v,fallback=0) => Number.isFinite(v) ? v : fallback;
const knownType = type => typeof type==='string'&&Object.hasOwn(CATALOG,type);

export function generateMap(seed=Date.now(),sector=1,source) {return generateWorld(seed,sector,source);}

export function createGame(seed=Math.floor(Date.now()%1000000000),config,shipOptions={}) {
  const campaign=createCampaign(config);
  const identity=normalizeShipIdentity(shipOptions),dimensions=configurationDimensions(identity.configuration);
  const state={version:1,cargo:{width:dimensions.cargo.width,height:dimensions.cargo.height,version:1},pendingLoot:[],seed:hash(seed),nextId:1,credits:1240,scrap:18,fuel:12,maxFuel:12,hull:120,items:[],ship:{...identity,gridWidth:dimensions.main.width,gridHeight:dimensions.main.height,upgrades:{hull:0,grid:0,scanner:0}},map:generateMap(hash(seed),1,campaign),day:1,sector:1,encounter:null,log:[],shops:{},victories:0,aiModuleGrant:true,siegebeamGrant:true,weaponBindings:{q:null,e:null,r:null,t:null},shopCatalogVersion:SHOP_CATALOG_VERSION};
  state.campaign=campaign;state.sectorMaps={1:state.map};
  // Freight starters use a compact factory layout; later configuration changes
  // still retain the player's exact positions and refuse an overflowing bay.
  const compact=identity.configuration==='freight';
  for(const args of [['beam',1,0],['cannon',compact?0:5,compact?1:0],['battery',2,1],['reactor',2,3],['shield',4,3],['thruster',compact?4:3,compact?1:5],['armor'],['missile'],['ai_basic',6,4]]) state.items.push(createOwnedItem(state,...args));
  const gift=createOwnedItem(state,'siegebeam',6,0);state.items.push(gift);state.weaponBindings.q=gift.id;
  autoArrangeCargo(state);
  initializeNpcCommerce(state);
  log(state,`欢迎登舰，船长。整理模块，然后从${state.map.nodes.find(node=>node.id===state.map.currentId).name}启航。`);
  return state;
}
/** Derive battlefield conditions from the same star shown on the navigation map. */
export function encounterSceneContext(state,node) {return {stellarType:getCelestialBody(state,node).id,nodeType:node.type,lootProfile:node.lootProfile||null};}
export function moveTo(state,nodeId) {
  if(hasPendingLoot(state))return bad('请先将待收取物品装入货仓，或丢弃后再出发。');
  if(state.encounter) return bad('需要先处理当前遭遇。');
  const target=state.map.nodes.find(n=>n.id===nodeId);
  if(!target) return bad('未知的星区坐标。');
  if(nodeId===state.map.currentId) return bad('已经抵达这个星系。');
  if(!state.map.edges.some(([a,b])=>(a===nodeId&&b===state.map.currentId)||(b===nodeId&&a===state.map.currentId))) return bad('只能沿航线前往相邻星系。');
  const random=rng(`${state.seed}:${state.sector}:${state.day}:${nodeId}`),firstVisit=!target.visited;
  const sectorInfo=getLocationInfo(state,target);
  const occupied=getOccupationInfo(state,target,state.sector,{steps:state.npcs.steps+1}).occupied;
  const retreat={sector:state.sector,nodeId:state.map.currentId};
  const activityReady=firstVisit||state.day+1-(target.lastActivityDay||0)>=3;
  let salvage=null;
  if(!occupied&&target.type==='salvage'&&activityReady){
    const credits=Math.round((70+Math.floor(random()*80))*sectorInfo.rewardScale),scrap=Math.round((5+Math.floor(random()*7))*Math.sqrt(sectorInfo.rewardScale));
    const type=random()<.65?rollLoot(random,{source:'salvage',difficulty:sectorInfo.difficulty,profile:target.lootProfile}):null;
    if(type&&!canAllocateItems(state,1))return bad('无法创建回收物品实例，请重新载入存档。');
    salvage={credits,scrap,type};
  }
  // Resolve the exact salvage roll and ID budget before travel advances the world.
  clearVisitAccess(state);
  state.map.currentId=nodeId; state.day++; target.visited=true;advanceNpcTravel(state);
  const income={credits:0,scrap:0,fuel:0};
  let message=`抵达${target.name}。`;
  if(state.fuel>0) state.fuel--; else { state.day++; message+='应急帆航耗费了额外一天。'; }
  if(!occupied&&target.type==='station') {income.fuel+=Math.max(0,state.maxFuel-state.fuel);state.fuel=state.maxFuel; message+='港口已补满燃料，可以交易和整备。';}
  if(salvage) {
    const {credits,scrap,type}=salvage;
    state.credits+=credits; state.scrap+=scrap;income.credits+=credits;income.scrap+=scrap;
    message+=`回收 ${credits} 信用点、${scrap} 合金。`;
    if(type) {queueLoot(state,createOwnedItem(state,type));message+=`找到${CATALOG[type].name}，请选择装入货仓或丢弃。`;}
    target.cleared=true;target.lastActivityDay=state.day;
  }
  let ambush=false;
  if(!occupied&&target.type==='anomaly'&&activityReady) {
    target.lastActivityDay=state.day;
    ambush=random()<.35;
    if(ambush)message+='信标是海盗布下的诱饵，遭遇伏击！';
    else {const scrap=Math.round((9+Math.floor(random()*8))*Math.sqrt(sectorInfo.rewardScale));state.scrap+=scrap;income.scrap+=scrap;income.fuel+=Math.min(3,state.maxFuel-state.fuel);state.fuel=Math.min(state.maxFuel,state.fuel+3);target.cleared=true;message+=`解析远古信号，获得 ${scrap} 合金与 ${income.fuel} 格燃料。`;}
  }
  const finalEncounter=target.finalBoss===true&&!state.campaign.finalBossDefeated;
  if(occupied&&!finalEncounter){
    state.encounter=occupationEncounter(state,target,encounterSceneContext(state,target),retreat);
    message+='该地已被失控 AI 接管，10 级无人守军封锁了停泊与回收设施。';
  }else if(finalEncounter||ambush||(target.type==='combat'&&!target.finalBoss&&(!target.cleared||activityReady))) {
    const danger=finalEncounter?5:Math.max(1,Math.min(5,target.danger));
    state.encounter={danger,bossCount:finalEncounter?1:danger>=3?2:1,sector:state.sector,difficulty:sectorInfo.difficulty,enemyScale:sectorInfo.enemyScale,rewardScale:sectorInfo.rewardScale,seed:hash(`${state.seed}:${state.sector}:${state.day}:${nodeId}`),nodeId,escapeAttempted:false,sceneContext:encounterSceneContext(state,target),...(finalEncounter?{finalBoss:true,majorBoss:true}:{})};
    state.encounter.battleType=createEncounterPlan(state.encounter).battleType;
    state.encounter.phase='preparation';
    target.lastActivityDay=state.day;
    message+=finalEncounter?'失控 AI 的控制中枢仍在运行。守门旗舰「归零者」已锁定本舰，摧毁它将解除全境封锁。':'侦测到敌对舰队，可以迎战或尝试逃离。';
  }
  if(target.type==='gate') {const access=getGateAccess(state,target);message+=access.open?`星门通往第 ${target.targetSector} 星区 · ${getSectorInfo(target.targetSector,state).name}。`:access.reason;}
  if(target.finalBoss&&state.campaign.finalBossDefeated)message+='封锁中枢已经沉寂，开放的航道仍可自由通行。';
  if(['salvage','anomaly','combat'].includes(target.type)&&!target.finalBoss&&!activityReady&&!state.encounter)message+=`区域仍在恢复，约 ${Math.max(0,3-(state.day-target.lastActivityDay))} 天后可能出现新物资或巡逻。`;
  initializeNpcCommerce(state);
  log(state,message);
  return good(message,{encounter:state.encounter,loot:[...(state.pendingLoot||[])],income,campaignNotice:campaignTravelNotice(state)});
}
export function escapeEncounter(state) {
  if(!state.encounter) return bad('当前没有敌对遭遇。');
  if(state.encounter.escapeAttempted) return bad('脱离失败，敌舰已锁定航道，必须迎战。');
  const chance=computeStats(state).escapeChance;
  const success=rng(`${state.encounter.seed}:escape`)()<chance;
  if(success) {const retreated=retreatFromOccupation(state,state.encounter);state.encounter=null;initializeNpcCommerce(state);const message=retreated?'成功甩开占领军，已撤回上一处航行地点，未获得战利品。':'成功甩开追兵，未获得战利品。';log(state,message);return good(message,{escaped:true,retreated});}
  state.encounter.escapeAttempted=true; const message='脱离失败，敌舰截断了航道。准备战斗！';log(state,message);
  return {ok:false,message,escaped:false};
}
export function completeBattle(state,result) {
  if(!state.encounter) return bad('没有待结算的战斗。');
  const encounter=state.encounter,stats=computeStats(state),node=state.map.nodes.find(n=>n.id===encounter.nodeId);
  let reward=null;
  if(result.victory&&!result.escaped){
    const campaignCompleted=!!encounter.finalBoss&&node?.finalBoss===true&&!state.campaign.finalBossDefeated;
    const random=rng(`${encounter.seed}:loot`),type=rollLoot(random,{source:'battle',difficulty:encounter.difficulty,danger:encounter.danger,profile:node?.lootProfile});
    const recoveredTypes=(Array.isArray(result.recoveredDrops)?result.recoveredDrops:[]).slice(0,12).filter(type=>knownType(type)&&!CATALOG[type].untradeable&&CATALOG[type].rarity!=='red');
    if(!canAllocateItems(state,1+recoveredTypes.length+(campaignCompleted?1:0)))return bad('无法创建战利品实例，请重新载入存档。');
    reward={campaignCompleted,type,recoveredTypes};
  }
  // Preserve the encounter and all rewards if any physical item cannot be allocated.
  state.encounter=null;
  if(result.escaped) {retreatFromOccupation(state,encounter);state.hull=clamp(finite(result.hull,state.hull),1,stats.maxHull);initializeNpcCommerce(state);return good('已撤离战斗，没有获得战利品。',{credits:0,scrap:0,loot:[]});}
  if(result.victory) {
    state.hull=clamp(finite(result.hull,state.hull)+stats.repair,1,stats.maxHull);
    const rewardScale=encounter.occupation?6.4:getLocationInfo(state,node).rewardScale;
    const {campaignCompleted,type,recoveredTypes}=reward;
    let credits=Math.round((110+encounter.danger*55+clamp(Math.floor(finite(result.kills)),0,200)*3)*rewardScale);
    let scrap=Math.round((6+encounter.danger*3+clamp(Math.floor(finite(result.bosses)),0,2)*4)*Math.sqrt(rewardScale));
    if(campaignCompleted){credits+=Math.round(1200*rewardScale);scrap+=Math.round(30*Math.sqrt(rewardScale));state.campaign.finalBossDefeated=true;state.campaign.completedDay=state.day;clearVisitAccess(state);}
    if(encounter.occupation)grantVisitAccess(state);
    state.credits+=credits;state.scrap+=scrap;state.victories++;
    if(node){node.cleared=true;node.lastActivityDay=state.day;}
    const item=queueLoot(state,createOwnedItem(state,type));
    const recovered=recoveredTypes.map(type=>queueLoot(state,createOwnedItem(state,type)));
    const finalReward=campaignCompleted?queueLoot(state,createOwnedItem(state,'beam_red')):null;
    const fuel=encounter.occupation&&['station','gate'].includes(node?.type)?Math.max(0,state.maxFuel-state.fuel):0;
    state.fuel+=fuel;initializeNpcCommerce(state);
    const message=`战斗胜利！获得 ${credits} 信用点、${scrap} 合金与${CATALOG[item.type].name}。${recovered.length?`另回收 ${recovered.length} 件特殊敌机掉落物。`:''}${encounter.occupation?'本次停靠已突破封锁，可安全停泊；离开后占领军会重新接管。':''}${campaignCompleted?'封锁中枢已被摧毁，回收到快子光矛。全境沦陷已解除，各港口恢复自由通航，你可以继续探索与交易。':''}`;
    log(state,message);return good(message,{credits,scrap,loot:[item,...recovered,...(finalReward?[finalReward]:[])],recoveredLoot:recovered,income:{credits,scrap,fuel},...(campaignCompleted?{campaignCompleted:true,finalReward}:{})});
  }
  const lost=Math.min(state.credits,Math.floor(state.credits*.12)+40);state.credits-=lost;
  const refueled=Math.max(0,state.maxFuel-state.fuel);
  state.hull=Math.ceil(stats.maxHull*.55);state.fuel=state.maxFuel;
  const recovery=rescueToSafePort(state);state.day++;initializeNpcCommerce(state);
  const message=`救援队将本舰拖回${recovery.name}${recovery.emergency?'外围的应急避难锚地（港口仍被封锁，无法交易）':''}，救援费用 ${lost} 信用点。模块全部保留，舰体修复至 55%，燃料已补满。`;
  log(state,message);return good(message,{defeat:true,credits:-lost,scrap:0,loot:[],income:{fuel:refueled}});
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
  const retreat={sector:state.sector,nodeId:state.map.currentId};clearVisitAccess(state);
  state.sectorMaps[previousSector]=state.map;
  state.sector=targetSector;state.map=destination;state.sectorMaps[targetSector]=destination;
  state.map.currentId=arrival.id;arrival.visited=true;state.day++;advanceNpcTravel(state);
  state.encounter=occupationEncounter(state,arrival,encounterSceneContext(state,arrival),retreat);
  const refueled=state.encounter?0:Math.max(0,state.maxFuel-state.fuel);state.fuel+=refueled;initializeNpcCommerce(state);
  const message=`跃迁完成，进入第 ${state.sector} 星区 · ${getSectorInfo(state.sector,state).name}。${state.encounter?'出口星门已沦陷，10 级无人守军正在拦截本舰。':''}`;log(state,message);return good(message,{sector:state.sector,arrivalId:arrival.id,encounter:state.encounter,income:{fuel:refueled},campaignNotice:campaignTravelNotice(state)});
}
