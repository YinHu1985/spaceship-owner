import { worldSteps, restoreWorldClock } from './world-clock.js';
import { importSingleShip, normalizeUpgrades, validateFleet } from './fleet-save.js';
import { migrateEquipment } from './equipment-migration.js';
import { HULL_TYPES } from './hull-types.js';
/** Platform-independent save validation and normalization, performed in place. */
import { CATALOG, COMMODITY_TYPES } from './catalog.js';
import { isWeaponDefinition } from './weapon-profiles.js';
import { shipBaySize, FLEET_CARGO, MAX_CARGO_ROWS } from './ship-config.js';
import { SHIP_COLORS } from './ship-identity.js';
import { getCargoItems, getCargoSize, packCargoPartial, validCargoLayout } from './cargo.js';
import { validNpcState } from './npcs.js';
import { validContractState } from './contracts.js';
import { REPUTATION_RULES, validReputation } from './reputation.js';
import { validateGateTargets } from './fixed-targets.js';
import { normalizeNpcStocks } from './commerce.js';
import { normalizeItemInstance } from './equipment.js';
import { ensureWorldMetadata, SECTOR_MAP_VERSION, expectedSectorNodeCount } from './world.js';
import { contactIdentity, encounterSceneContext, getLocalEncounterInfo } from './encounter-state.js';
import { initFactions, validateFactions, validateTerritory } from './factions.js';
import { validateInstances } from './instances.js';
import { validateIntel, rememberInvestigationSignals } from './intel.js';
import { getChartRules } from './chart-rules.js';
import { validateTroops } from './troops.js';
import { getArrivalInfo } from './contacts.js';
import { SECTOR_COUNT, createCampaign, getCampaignConfig, getCampaignRules, getChartShape, getSectorCount, getSectorSize, getLocationInfo, getDifficultyInfo, normalizeCampaignConfig } from './campaign.js';
import { getSectorLinks, resolveLocation, restoreLocation, sectorGateTargets, sectorLocation, sectorMapId } from './world-links.js';
import { canPlace } from './ship-layout.js';
import { computeStats } from './ship-stats.js';
import { createOwnedItem } from './item-instances.js';
import { WEAPON_SHORTCUTS } from './weapon-bindings.js';
import { log, queueLoot } from './state-events.js';
import { BATTLE_TYPES, createEncounterPlan } from './encounter-plan.js';
import { STATION_TYPES, LOOT_PROFILES } from './location-profiles.js';
import { getOccupationInfo, getCampaignPressureInfo, REPULSE_STEPS } from './campaign-pressure.js';
import { canVisit } from './location-access.js';
import { isSpecialType } from './material-stacks.js';

const clamp = (value,min,max) => Math.max(min,Math.min(max,value));
const finite = (value,fallback=0) => Number.isFinite(value) ? value : fallback;
const knownType = type => typeof type==='string'&&Object.hasOwn(CATALOG,type)&&(!CATALOG[type].legacy||type==='siegebeam');
const safeId = id => typeof id==='string'&&/^[A-Za-z0-9:._-]{1,150}$/.test(id);

function validSectorMap(map,sector,seed,day,source) {
  const config=getCampaignConfig(source),count=getSectorCount(source);
  const legacy=map?.sectorVersion===undefined;
  const expectedCount=expectedSectorNodeCount(sector,source);
  if(!map||!Array.isArray(map.nodes)||!Array.isArray(map.edges)||map.edges.length>Math.max(256,expectedCount*8))return false;
  if(map.originId!==undefined&&map.originId!=='n0')return false;
  if(map.chartShape!==undefined&&map.chartShape!==getChartShape(sector,config))return false;
  // Version-1 charts without return gates were always fifteen-node default maps.
  if(legacy?(config.mode!=='sectors'||getSectorSize(sector,config)!==15||map.nodes.length!==15):map.sectorVersion!==SECTOR_MAP_VERSION||map.nodes.length!==expectedCount)return false;
  if(!map.nodes.every(n=>n&&/^n(?:0|[1-9][0-9]{0,2})$/.test(n.id)&&typeof n.name==='string'&&n.name.length<=80&&['station','combat','salvage','anomaly','gate'].includes(n.type)&&Number.isFinite(n.x)&&n.x>=5&&n.x<=95&&Number.isFinite(n.y)&&n.y>=5&&n.y<=95&&Number.isInteger(n.danger)&&n.danger>=0&&n.danger<=5))return false;
  if(map.nodes.some(n=>n.stationType!==undefined&&!Object.hasOwn(STATION_TYPES,n.stationType)||n.lootProfile!==undefined&&!Object.hasOwn(LOOT_PROFILES,n.lootProfile)))return false;
  const nodeIds=new Set(map.nodes.map(n=>n.id));
  if(nodeIds.size!==map.nodes.length||!nodeIds.has(map.currentId)||!map.nodes.some(n=>n.type==='station'))return false;
  for(let i=0;i<map.nodes.length;i++)if(!nodeIds.has(`n${i}`))return false;
  if(!map.edges.every(e=>Array.isArray(e)&&e.length===2&&e[0]!==e[1]&&e.every(id=>nodeIds.has(id))))return false;
  const reachable=new Set([map.currentId]);let previousSize=0;
  while(previousSize!==reachable.size){previousSize=reachable.size;for(const [a,b]of map.edges){if(reachable.has(a))reachable.add(b);if(reachable.has(b))reachable.add(a);}}
  if(reachable.size!==map.nodes.length)return false;
  if(legacy&&(map.nodes.filter(n=>n.type==='gate').length!==1||map.nodes.find(n=>n.id==='n14')?.type!=='gate'))return false;
  ensureWorldMetadata(map,seed,sector,source);
  if(map.instanceId!==undefined||map.mapId!==sectorMapId(sector))return false;
  const targets=getSectorLinks(config,sector);
  const gates=map.nodes.filter(n=>n.type==='gate');
  if(gates.length!==targets.length||!targets.every(target=>gates.filter(gate=>gate.targetSector===target).length===1))return false;
  const finales=map.nodes.filter(node=>node.finalBoss===true);
  const needsCore=getCampaignRules(config).objective==='core'&&sector===count;
  const {fullExploration,fogOfWar}=getChartRules(config);
  if(finales.length!==(needsCore?1:0)||finales.some(node=>node.type!=='combat'))return false;
  for(const node of map.nodes){
    if(node.instanceId!==undefined||!validateTerritory(node)||!validateTroops(node,day))return false;
    if(node.investigationDiscovered!==undefined &&
      (node.investigationDiscovered!==true||!fogOfWar||fullExploration||node.investigationMode!=='once'))return false;
    if(node.marketLevel!==undefined && (node.type!=='station'||!Number.isInteger(node.marketLevel)||node.marketLevel<1||node.marketLevel>10))return false;
    if(node.patrolMode!==undefined||node.investigationMode!==undefined){
      const modes=['none','once','repeat'];
      if(node.finalBoss||['station','gate'].includes(node.type)||!modes.includes(node.patrolMode)||!modes.includes(node.investigationMode))return false;
    }
    if(node.lastActivityDay===undefined)node.lastActivityDay=node.visited&&node.cleared?day:0;
    if(!Number.isSafeInteger(node.lastActivityDay)||node.lastActivityDay<0||node.lastActivityDay>day)return false;
    if(node.lastInvestigationDay!==undefined&&(!Number.isSafeInteger(node.lastInvestigationDay)||node.lastInvestigationDay<0||node.lastInvestigationDay>day))return false;
    if(node.visited!==undefined&&typeof node.visited!=='boolean'||node.cleared!==undefined&&typeof node.cleared!=='boolean')return false;
    if(node.finalBoss!==undefined&&typeof node.finalBoss!=='boolean')return false;
    if(node.difficulty!==undefined&&(!Number.isInteger(node.difficulty)||node.difficulty<1||node.difficulty>10))return false;
    if(node.type==='station'&&(!Array.isArray(node.specialties)||node.specialties.length!==STATION_TYPES[node.stationType].specialties.length||node.specialties.some(type=>!COMMODITY_TYPES.includes(type))))return false;
  }
  return validateGateTargets(map,config.ruleset);
}
function validCampaign(s) {
  const legacy=s.campaign===undefined&&s.sectorMaps===undefined;
  if(legacy){
    // Old unlimited campaigns retain their surviving chart at the former core.
    s.sector=Math.min(s.sector,SECTOR_COUNT);
    s.campaign=createCampaign();s.sectorMaps={[s.sector]:s.map};
    // The surviving chart may have been constructed before it was assigned its
    // final legacy sector number. Re-evaluate its objective during migration.
    delete s.map.finalBossVersion;
    delete s.map.mapId;
  }
  if(!s.campaign||s.campaign.version!==1||!s.sectorMaps||typeof s.sectorMaps!=='object'||Array.isArray(s.sectorMaps))return false;
  initFactions(s.campaign);
  if(s.campaign.reputation===undefined)s.campaign.reputation=REPUTATION_RULES.initial;
  if(!validReputation(s.campaign.reputation))return false;
  if(!validateFactions(s))return false;
  const config=normalizeCampaignConfig(s.campaign.config);
  if(!config)return false;
  s.campaign.config=config;
  const count=getSectorCount(s);
  if(s.sector>count)return false;
  if(s.campaign.finalBossDefeated===undefined)s.campaign.finalBossDefeated=false;
  if(typeof s.campaign.finalBossDefeated!=='boolean')return false;
  if(s.campaign.finalBossDefeated&&getCampaignRules(config).objective!=='core')return false;
  if(s.campaign.completedDay!==undefined&&(!Number.isSafeInteger(s.campaign.completedDay)||s.campaign.completedDay<1||s.campaign.completedDay>s.day||!s.campaign.finalBossDefeated))return false;
  for(const key of ['storyFlags','gateRequirements'])if(!s.campaign[key]||typeof s.campaign[key]!=='object'||Array.isArray(s.campaign[key]))return false;
  const flags=Object.entries(s.campaign.storyFlags),requirements=Object.entries(s.campaign.gateRequirements);
  if(flags.length>1000||flags.some(([key,value])=>!safeId(key)||typeof value!=='boolean'))return false;
  if(requirements.length>count)return false;
  for(const [key,rule] of requirements) {
    if(!/^[1-9][0-9]?$/.test(key))return false;
    const from=Number(key);
    if(typeof rule==='string') {
      if(!sectorGateTargets(config,from).next||!safeId(rule))return false;
    }else{
      if(!rule||typeof rule!=='object'||Array.isArray(rule))return false;
      const targets=getSectorLinks(config,from).map(String),locks=Object.entries(rule);
      if(!locks.length||locks.some(([to,flag])=>!targets.includes(to)||!safeId(flag)))return false;
    }
  }
  const entries=Object.entries(s.sectorMaps);
  if(entries.length>count||!Object.hasOwn(s.sectorMaps,s.sector)||entries.some(([key])=>!/^([1-9][0-9]?)$/.test(key)||Number(key)>count))return false;
  if(s.map.instanceId===undefined&&!validSectorMap(s.map,s.sector,s.seed,s.day,s))return false;
  for(const [key,map]of entries) {
    if(map===s.map && (s.map.instanceId!==undefined||Number(key)!==s.sector))return false;
    if(map!==s.map&&!validSectorMap(map,Number(key),s.seed,s.day,s))return false;
  }
  // JSON serialization duplicates the current chart; restore its shared reference.
  if(s.map.instanceId===undefined)s.sectorMaps[s.sector]=s.map;
  return validateInstances(s)&&validateIntel(s);
}
function validInvasion(s) {
  const campaign=s.campaign;
  const mode=getCampaignRules(s).invasion;
  if(campaign.invasion===undefined){
    // Pre-front saves used id-based deadlines. Release obsolete blockades
    // without awarding a win, or grandfather an already docked safe visit.
    campaign.invasion={startedAt:mode==='immediate'?0:null,delays:{},passageUntil:0};
    const node=s.map.nodes.find(n=>n.id===s.map.currentId);
    if(!getOccupationInfo(s,node).occupied){
      if(s.encounter?.occupation===true&&s.encounter.nodeId===node.id)s.encounter=null;
      delete campaign.occupationClearance;
      delete campaign.emergencyShelter;
    }else if(s.docked&&!s.encounter&&node.type==='station'&&!campaign.emergencyShelter){
      campaign.occupationClearance={...sectorLocation(s.sector,node.id),step:worldSteps(s)};
    }
  }
  const front=campaign.invasion;
  if(!front||typeof front!=='object'||Array.isArray(front))return false;
  if(front.startedAt===undefined)front.startedAt=mode==='immediate'?0:null;
  if(mode==='immediate'&&front.startedAt!==0||mode==='off'&&front.startedAt!==null)return false;
  if(front.startedAt!==null&&(!Number.isSafeInteger(front.startedAt)||front.startedAt<0||front.startedAt>worldSteps(s)))return false;
  const {passageUntil,delays}=front;
  if(!Number.isSafeInteger(passageUntil)||passageUntil<0||passageUntil>worldSteps(s)+REPULSE_STEPS||
    !delays||typeof delays!=='object'||Array.isArray(delays))return false;
  const entries=Object.entries(delays);
  if(entries.length>90)return false;
  let total=0;
  for(const [wave,delay] of entries){
    if(!/^[1-9][0-9]?$/.test(wave)||!Number.isSafeInteger(delay)||delay<=0||delay%REPULSE_STEPS!==0)return false;
    total+=delay;
  }
  if(!entries.length)return passageUntil===0;
  if(front.startedAt===null||total>=passageUntil-front.startedAt)return false;
  // Every recorded delay must have followed a wave already reached. Keep
  // past victories valid after defeating the core shuts the clock down.
  const live=campaign.finalBossDefeated?{...s,campaign:{...campaign,finalBossDefeated:false}}:s;
  const last=getCampaignPressureInfo(live,{steps:passageUntil-REPULSE_STEPS});
  return Number(entries.at(-1)[0])===last.wave;
}

// Resolve identities from the saved location, never from the reward flags
// alone. In particular a regular AI unit cannot be turned into a blockade.
function restoreContact(s,node) {
  const en=s.encounter;
  let source, troop;
  if(en.occupation)source='occupation';
  else if(node.finalBoss)source='final';
  else if(en.investigation)source='investigation';
  else if(en.source==='story') {
    const {occupation,troops}=getArrivalInfo(s,node);
    if(occupation.occupied)return null;
    troop=troops.find(t=>t.trigger==='story'&&t.id===en.troopId&&t.hostile&&t.present);
    if(!troop)return null;
    source='story';
  }else{
    const {threat,troops}=getArrivalInfo(s,node);
    if(threat?.source!=='patrol')return null;
    troop=troops.find(t=>t.id===threat.troopId);
    source='patrol';
  }
  const expected=contactIdentity(s,source,troop);
  if(en.source===undefined) {
    // Only pre-roster encounters lack identity. They cannot name a custom unit.
    if(node.troops || ['factionId','troopId','template'].some(key=>Object.hasOwn(en,key)))return null;
    Object.assign(en,expected);
  }else if(Object.keys(expected).some(key=>en[key]!==expected[key]))return null;
  const info=source==='occupation'?getDifficultyInfo(getCampaignPressureInfo(s).difficulty):getLocalEncounterInfo(s,node,{troop});
  if(info.contactInputs) {
    if(!troop?.contactInputs||!en.contactInputs||Object.keys(en.contactInputs).length!==Object.keys(info.contactInputs).length||
      Object.keys(info.contactInputs).some(key=>info.contactInputs[key]!==en.contactInputs[key]))return null;
  }else if(en.contactInputs!==undefined)return null;
  return info;
}

function validSave(s) {
  if(!s||s.version!==1||!Number.isInteger(s.seed)||s.seed<0||s.seed>4294967295||!Number.isSafeInteger(s.nextId)||s.nextId<1||!s.ship||!s.map||!Array.isArray(s.items)||s.items.length>5000)return false;
  if(!['credits','scrap','hull','fuel','day','sector'].every(k=>Number.isFinite(s[k])&&s[k]>=0))return false;
  if(!['day','sector'].every(k=>Number.isSafeInteger(s[k])&&s[k]>=1)||s.credits>1e12||s.scrap>1e12)return false;
  if(typeof s.ship.name!=='string'||s.ship.name.length>80)return false;
  if(s.ship.hullType===undefined)s.ship.hullType='spinal';
  if(typeof s.ship.hullType!=='string'||!Object.hasOwn(HULL_TYPES,s.ship.hullType))return false;
  if(s.ship.color===undefined)s.ship.color='teal';
  if(typeof s.ship.color!=='string'||!Object.hasOwn(SHIP_COLORS,s.ship.color))return false;
  if(s.ship.gridWidth!==8||!Number.isInteger(s.ship.gridHeight)||!normalizeUpgrades(s.ship.upgrades))return false;
  const main=shipBaySize(s.ship);
  if(!main||!Number.isInteger(s.ship.upgrades.grid))return false;
  if(s.fleet===undefined&&(s.ship.expandedCells!==undefined||!importSingleShip(s,{main})))return false;
  if(s.ship.gridHeight!==main.height)return false;
  if(!validCampaign(s)||!restoreWorldClock(s)||!validNpcState(s)||!validInvasion(s))return false;
  const nodeIds=new Set(s.map.nodes.map(n=>n.id));
  const legacyCargo=s.cargo===undefined;
  if(legacyCargo)s.cargo={width:FLEET_CARGO.width,height:FLEET_CARGO.height,version:1};
  if(!s.cargo||s.cargo.width!==FLEET_CARGO.width||!Number.isInteger(s.cargo.height))return false;
  if(s.cargo.version===1 ? s.cargo.height!==FLEET_CARGO.height :
    s.cargo.version!==2||s.cargo.height<=FLEET_CARGO.height||s.cargo.height>MAX_CARGO_ROWS)return false;
  if(s.pendingLoot===undefined)s.pendingLoot=[];
  if(!Array.isArray(s.pendingLoot)||s.pendingLoot.length>5000)return false;
  if(!migrateEquipment(s,legacyCargo))return false;
  const ids=new Set();
  // Pre-storage campaigns keep manually placed stacks and legacy part balances.
  if(s.storedMaterials===undefined)s.storedMaterials=[];
  if(!Array.isArray(s.storedMaterials))return false;
  const types=new Set();
  for(const item of s.storedMaterials){
    if(!isSpecialType(item?.type)||CATALOG[item.type].hullPart||types.has(item.type)||item.shipment||
      !safeId(item.id)||ids.has(item.id)||!normalizeItemInstance(item)||item.rotation!==0||
      item.x!==null||item.y!==null||item.cargoX!==null||item.cargoY!==null)return false;
    ids.add(item.id);types.add(item.type);
  }
  for(const item of s.items) {
    if(!safeId(item.id)||ids.has(item.id)||!knownType(item.type)||!normalizeItemInstance(item)||!Number.isInteger(item.rotation)||item.rotation<0||item.rotation>3)return false;
    ids.add(item.id);
    if(item.type==='siegebeam'||item.x===null&&item.y===null)continue;
    if(!canPlace(s,item,item.x,item.y,item.rotation,item.id))return false;
  }
  for(const item of s.pendingLoot){
    if(!safeId(item.id)||ids.has(item.id)||!knownType(item.type)||!normalizeItemInstance(item)||!Number.isInteger(item.rotation)||item.rotation<0||item.rotation>3||item.x!==null||item.y!==null)return false;
    if(item.cargoX!=null||item.cargoY!=null)return false;
    item.cargoX=null;item.cargoY=null;ids.add(item.id);
  }
  // The old starter lance is now built into the spinal hull. The binding
  // validator below releases only slots that pointed to removed items.
  s.items=s.items.filter(item=>item.type!=='siegebeam');
  s.pendingLoot=s.pendingLoot.filter(item=>item.type!=='siegebeam');
  delete s.siegebeamGrant;
  if(s.weaponBindings===undefined)s.weaponBindings={q:null,e:null,r:null,t:null};
  if(!s.weaponBindings||typeof s.weaponBindings!=='object'||Array.isArray(s.weaponBindings)||Object.keys(s.weaponBindings).some(key=>!WEAPON_SHORTCUTS.includes(key)))return false;
  const bound=new Set();
  for(const key of WEAPON_SHORTCUTS){
    const id=s.weaponBindings[key]??null;if(id!==null&&!safeId(id))return false;
    if(id!==null&&(![...s.items,...s.pendingLoot].some(item=>item.id===id&&isWeaponDefinition(CATALOG[item.type]))||bound.has(id)))s.weaponBindings[key]=null;
    else {s.weaponBindings[key]=id;if(id!==null)bound.add(id);}
  }
  if(!validateFleet(s,ids,safeId))return false;
  if(!legacyCargo&&!validCargoLayout(getCargoItems(s),getCargoSize(s)))return false;
  if(s.encounter&&(!nodeIds.has(s.encounter.nodeId)||s.encounter.nodeId!==s.map.currentId||!Number.isInteger(s.encounter.danger)||s.encounter.danger<1||s.encounter.danger>5||![1,2].includes(s.encounter.bossCount)||!Number.isInteger(s.encounter.seed)))return false;
  if(s.encounter){
    if(s.encounter.routeDestination!==undefined&&!nodeIds.has(s.encounter.routeDestination))return false;
    if(s.encounter.battleType!==undefined&&!Object.hasOwn(BATTLE_TYPES,s.encounter.battleType))return false;
    if(s.encounter.phase!==undefined&&!['preparation','combat'].includes(s.encounter.phase))return false;
    if(s.encounter.sector!==undefined&&s.encounter.sector!==s.sector)return false;
    if(s.encounter.mapId!==undefined&&s.encounter.mapId!==s.map.mapId)return false;
    s.encounter.mapId=s.map.mapId;
    const target=s.map.nodes.find(node=>node.id===s.encounter.nodeId),base=getLocationInfo(s,target);
    if(s.encounter.source===undefined&&!s.encounter.occupation&&!s.encounter.investigation&&
       target.type==='anomaly'&&target.patrolMode===undefined){
      s.encounter.investigation=true;
      target.lastInvestigationDay=s.day;
    }
    const story=s.encounter.investigationChallenge;
    if(story!==undefined&&(!s.encounter.investigation||!story||typeof story.title!=='string'||!story.title.length||
      story.title.length>80||typeof story.outcome!=='string'||story.outcome.length>300))return false;
    if(s.encounter.investigation!==undefined&&(
      s.encounter.investigation!==true||s.encounter.occupation||target.type!=='anomaly'||
      (!target.investigationSite&&(target.patrolMode!==undefined||target.investigationMode!==undefined))||
      target.lastInvestigationDay!==s.day
    ))return false;
    if(s.encounter.occupation!==undefined&&typeof s.encounter.occupation!=='boolean')return false;
    if(s.encounter.occupation){
      const occupation=getOccupationInfo(s,target);
      if(target.finalBoss||!occupation.occupied||occupation.protectedPassage)return false;
      if(!restoreLocation(s.encounter.retreat))return false;
      const origin=resolveLocation(s,s.encounter.retreat);
      if(!origin||origin.map.instanceId)return false;
      const previous=origin.node;
      if(origin.sector===s.sector){if(!s.map.edges.some(([a,b])=>a===target.id&&b===previous.id||b===target.id&&a===previous.id))return false;}
      else if(previous.type!=='gate'||target.type!=='gate'||previous.targetSector!==s.sector||target.targetSector!==origin.sector)return false;
      s.encounter.baseDifficulty=base.difficulty;s.encounter.danger=3;s.encounter.bossCount=2;
    }
    const info=restoreContact(s,target);
    if(!info)return false;
    s.encounter.rewardDifficulty=info.rewardDifficulty??info.difficulty;
    s.encounter.sector=s.sector;s.encounter.difficulty=info.difficulty;s.encounter.enemyScale=info.enemyScale;s.encounter.rewardScale=info.rewardScale;
    // Upgrade older saves and ignore stale/imported environment hints.
    s.encounter.sceneContext=encounterSceneContext(s,target);
    if(target.finalBoss){
      if(s.campaign.finalBossDefeated)return false;
      s.encounter.finalBoss=true;s.encounter.majorBoss=true;s.encounter.danger=5;s.encounter.bossCount=1;
    }else if(s.encounter.finalBoss===true)return false;
    const plan=createEncounterPlan(s.encounter);
    s.encounter.battleType=plan.battleType;
    if(s.encounter.troopId==='warden'){
      s.encounter.danger=target.danger;
      s.encounter.bossCount=plan.bosses.length;
    }
    // Battle runtimes are not serialized. Reloading returns to the same contact
    // and its fixed intelligence, ready for equipment changes and a new launch.
    s.encounter.phase='preparation';
  }
  if(!Array.isArray(s.log)||!s.log.every(e=>e&&typeof e.message==='string'&&Number.isFinite(e.day)))s.log=[];
  const visit=s.campaign.visitEvents;
  if(visit!==undefined&&(!visit||!Number.isSafeInteger(visit.step)||visit.step<0||visit.step>worldSteps(s)||
    !Array.isArray(visit.completed)||visit.completed.length>32||!visit.completed.every(safeId)||
    new Set(visit.completed).size!==visit.completed.length))return false;
  const clearance=s.campaign.occupationClearance,current=s.map.nodes.find(node=>node.id===s.map.currentId);
  if(clearance!==undefined&&(!restoreLocation(clearance)||(s.encounter&&!s.encounter.investigation)||clearance.mapId!==s.map.mapId||clearance.nodeId!==current.id||clearance.step!==worldSteps(s)||!getOccupationInfo(s,current).occupied))return false;
  if(s.campaign.emergencyShelter!==undefined&&(s.campaign.emergencyShelter!==true||s.encounter||clearance||current.type!=='station'||!getOccupationInfo(s,current).occupied))return false;
  // Older saves only recorded the current node. Resume at the hub of an open port.
  if(s.docked!==undefined && typeof s.docked!=='boolean')return false;
  s.docked=s.docked!==false && canVisit(s);
  if(!s.shops||typeof s.shops!=='object'||Array.isArray(s.shops))s.shops={};
  for(const [key,items] of Object.entries(s.shops))if(!Array.isArray(items)||items.length>5000||!items.every(i=>i&&safeId(i.id)&&knownType(i.type)&&normalizeItemInstance(i)&&Number.isFinite(i.price)&&i.price>=0&&i.price<=(CATALOG[i.type].material?Math.max(1e8,(i.quantity??1)*CATALOG[i.type].price):1e8)&&Number.isInteger(i.rotation)&&i.rotation>=0&&i.rotation<=3)||new Set(items.map(i=>i.id)).size!==items.length)delete s.shops[key];
  for(const items of Object.values(s.shops))for(const item of items){if(ids.has(item.id))return false;ids.add(item.id);}
  // Imported instances must not collide with any later purchased or looted item.
  const prefix=`i-${s.seed}-`;
  for(const id of ids)if(id.startsWith(prefix)&&/^\d+$/.test(id.slice(prefix.length)))s.nextId=Math.max(s.nextId,Number(id.slice(prefix.length))+1);
  if(!Number.isSafeInteger(s.nextId))return false;
  // One-time grants remain consumed after selling or exporting the granted item.
  if(s.aiModuleGrant!==true){
    const hasGift=[...s.items,...s.pendingLoot].some(item=>CATALOG[item.type].category==='ai');
    if(!hasGift&&s.pendingLoot.length<5000){
      queueLoot(s,createOwnedItem(s,'ai_basic'));
      log(s,`舰载系统更新：获得${CATALOG.ai_basic.name}，请在收取窗口装入货仓。`);
    }
    s.aiModuleGrant=hasGift||s.pendingLoot.some(item=>CATALOG[item.type].category==='ai');
  }
  normalizeNpcStocks(s);
  if(legacyCargo){
    const cargo=getCargoItems(s),fit=packCargoPartial(cargo,getCargoSize(s)),byId=new Map(fit.placements.map(p=>[p.id,p])),overflow=new Set(fit.rejected.map(i=>i.id));
    for(const item of cargo)if(byId.has(item.id))Object.assign(item,byId.get(item.id));
    s.items=s.items.filter(item=>!overflow.has(item.id));
    for(const item of fit.rejected)queueLoot(s,item);
    if(overflow.size)log(s,`货仓更新：${overflow.size} 件旧物品等待整理，物品已保留，请选择装入或丢弃。`);
  }
  if(!validContractState(s))return false;
  s.hull=clamp(s.hull,1,computeStats(s).maxHull);s.maxFuel=12;s.fuel=clamp(s.fuel,0,12);s.victories=finite(s.victories);
  rememberInvestigationSignals(s);
  return true;
}
/** Validates JSON imports; restores optional metadata defaults in place. Never throws. */
export function validateState(state) {try{return validSave(state);}catch{return false;}}
