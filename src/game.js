/** Pure game systems. Rendering and combat simulation live in separate modules. */
import { CATALOG, RARITIES, COMMODITY_TYPES } from './catalog.js';
import { SHIP_CONFIGURATIONS, configurationDimensions } from './ship-config.js';
import { SHIP_COLORS, normalizeShipIdentity } from './player-art.js';
export { SHIP_CONFIGURATIONS } from './ship-config.js';
import { PLAYER_CARGO, SHOP_CARGO, NPC_CARGO, cargoShape, canFitCargo, findCargoPlacement, packCargo, packCargoPartial, validCargoLayout } from './cargo.js';
import { getCommercialNpcs, getNpc } from './npcs.js';
import { resolveItem, normalizeItemInstance, defaultItemMode, isItemModeAllowed } from './equipment.js';
import { generateWorld, ensureWorldMetadata, SECTOR_MAP_VERSION, expectedSectorNodeCount } from './world.js';
import { SECTOR_COUNT, createCampaign, getSectorInfo, getGateAccess, getCampaignConfig, getSectorCount, getLocationInfo, normalizeCampaignConfig } from './campaign.js';
export { SECTOR_COUNT, SECTORS, getSectorInfo, getGateAccess, getCampaignConfig, getSectorCount, getLocationInfo, normalizeCampaignConfig } from './campaign.js';
export { CATALOG, RARITIES, NUMERIC_FAMILIES, COMMODITY_TYPES } from './catalog.js';
export { resolveItem, defaultItemMode } from './equipment.js';

export const SAVE_KEY = 'starhold-save-v1';
const clamp = (v,min,max) => Math.max(min,Math.min(max,v));
const finite = (v,fallback=0) => Number.isFinite(v) ? v : fallback;
const knownType = type => typeof type==='string'&&Object.hasOwn(CATALOG,type);
const safeId = id => typeof id==='string'&&/^[A-Za-z0-9:._-]{1,150}$/.test(id);
const good = (message,extra={}) => ({ ok:true,message,...extra });
const bad = message => ({ ok:false,message });
function hash(value) { let h=2166136261; for (const c of String(value)) { h^=c.charCodeAt(0); h=Math.imul(h,16777619); } return h>>>0; }
function rng(seed) { let a=hash(seed); return () => { a+=0x6D2B79F5; let t=a; t=Math.imul(t^(t>>>15),t|1); t^=t+Math.imul(t^(t>>>7),t|61); return ((t^(t>>>14))>>>0)/4294967296; }; }
function log(state,message) { state.log.unshift({day:state.day,message}); state.log=state.log.slice(0,30); }
function instance(state,type,x=null,y=null,rotation=0,source={}) { return {
  ...(source.untradeable||CATALOG[type].untradeable?{untradeable:true}:{}),...(source.protected||CATALOG[type].protected?{protected:true}:{}),id:`i-${state.seed}-${state.nextId++}`,type,x,y,cargoX:null,cargoY:null,rotation,upgradeLevel:source.upgradeLevel||0,statBonuses:{...(source.statBonuses||{})},mode:source.mode===undefined?defaultItemMode(type):source.mode}; }
export const getShape=cargoShape;
export function isCellAvailable(state,x,y) {
  const {gridWidth:w,gridHeight:h}=state.ship;
  return Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&y>=0&&x<w&&y<h&&!((x===0||x===w-1)&&(y===0||y===h-1));
}
export function canPlace(state,item,x,y,rotation=item?.rotation??0,ignoreId=item?.id) {
  const type=typeof item==='string'?item:item?.type;
  if(!knownType(type)||CATALOG[type].cargoOnly||!Number.isInteger(x)||!Number.isInteger(y)||!Number.isInteger(rotation)) return false;
  const cells=getShape(type,rotation).map(([dx,dy])=>[x+dx,y+dy]);
  if(cells.some(([cx,cy])=>!isCellAvailable(state,cx,cy))) return false;
  const occupied=new Set();
  for(const other of state.items) if(other.id!==ignoreId&&other.x!==null&&other.y!==null) {
    for(const [dx,dy] of getShape(other.type,other.rotation)) occupied.add(`${other.x+dx},${other.y+dy}`);
  }
  return cells.every(([cx,cy])=>!occupied.has(`${cx},${cy}`));
}
export function placeItem(state,id,x,y,rotation=0) {
  if(state.encounter) return bad('遭遇期间无法改装，请先完成战斗或逃离。');
  const item=state.items.find(i=>i.id===id);
  if(!item) return bad('没有找到这件模块。');
  if(CATALOG[item.type].cargoOnly)return bad('贸易商品只能放在货仓，不能装入舰载格仓。');
  if(!canPlace(state,item,x,y,rotation)) return bad('这里放不下：模块不能重叠或超出舰载舱。');
  item.x=x; item.y=y; item.rotation=((rotation%4)+4)%4;item.cargoX=null;item.cargoY=null;
  log(state,`已安装${CATALOG[item.type].name}`);
  return good(`${CATALOG[item.type].name}已接入舰船系统。`);
}
export function getCargoSize(state) {const fallback=configurationDimensions(state.ship.configuration||'balanced',state.ship.upgrades.grid||0)?.cargo||PLAYER_CARGO;return {width:state.cargo?.width??fallback.width,height:state.cargo?.height??fallback.height};}
export function getShopCargoSize(state,npcId='standard') {return {...(resolveTrader(state,npcId)?.kind==='standard'?SHOP_CARGO:NPC_CARGO)};}
export function getCargoItems(state) {return state.items.filter(item=>item.x===null&&item.y===null);}
export function canPlaceCargo(state,item,x,y,rotation=item?.rotation??0,ignoreId=item?.id) {return canFitCargo(getCargoItems(state),getCargoSize(state),item,x,y,rotation,ignoreId);}
export function placeCargoItem(state,id,x,y,rotation=0) {
  if(state.encounter)return bad('遭遇期间无法调整货仓或卸载模块。');
  const item=state.items.find(i=>i.id===id);if(!item)return bad('没有找到这件物品。');
  if(!canPlaceCargo(state,item,x,y,rotation))return bad('货仓没有足够空间：物品不能重叠或超出货仓。');
  item.x=null;item.y=null;item.cargoX=x;item.cargoY=y;item.rotation=rotation;
  state.hull=Math.min(state.hull,computeStats(state).maxHull);
  return good(`${CATALOG[item.type].name}已放入货仓。`);
}
export function toCargo(state,id) {
  if(state.encounter)return bad('遭遇期间无法卸载模块。');
  const item=state.items.find(i=>i.id===id);if(!item)return bad('没有找到这件模块。');
  if(item.x===null&&item.y===null&&canPlaceCargo(state,item,item.cargoX,item.cargoY,item.rotation))return good('物品已在货仓中。');
  const position=findCargoPlacement(getCargoItems(state),getCargoSize(state),item);
  if(!position)return bad('货仓没有足够空间，请先整理或丢弃物品。');
  return placeCargoItem(state,id,position.cargoX,position.cargoY,position.rotation);
}
export function autoArrangeCargo(state) {
  if(state.encounter)return bad('遭遇期间无法整理货仓。');
  const items=getCargoItems(state),placements=packCargo(items,getCargoSize(state));
  if(!placements)return bad('没有找到可容纳所有物品的布局，请手动整理货仓。');
  const byId=new Map(placements.map(p=>[p.id,p]));for(const item of items)Object.assign(item,byId.get(item.id));
  return good('货仓整理完成。');
}
export function discardItem(state,id) {
  if(state.encounter)return bad('遭遇期间无法丢弃装备。');
  const item=state.items.find(i=>i.id===id);if(!item)return bad('没有找到这件物品。');
  if(resolveItem(item).protected)return bad('这件专属物品不可丢弃，可以卸入货仓。');
  clearWeaponBinding(state,id);state.items=state.items.filter(i=>i.id!==id);state.hull=Math.min(state.hull,computeStats(state).maxHull);
  const message=`已丢弃${CATALOG[item.type].name}。`;log(state,message);return good(message,{discarded:[id]});
}
export function collectLoot(state,id,placement) {
  if(state.encounter)return bad('请先处理当前遭遇。');
  const item=state.pendingLoot?.find(i=>i.id===id);if(!item)return bad('这件待收取物品已不存在。');
  if(state.items.length>=5000)return bad('存档物品容量已满，请先丢弃部分物品。');
  const position=placement?{cargoX:placement.x,cargoY:placement.y,rotation:placement.rotation??item.rotation}:findCargoPlacement(getCargoItems(state),getCargoSize(state),item);
  if(!position||!canPlaceCargo(state,item,position.cargoX,position.cargoY,position.rotation))return bad('货仓没有足够空间，请整理货仓或丢弃不需要的物品。');
  Object.assign(item,{x:null,y:null,cargoX:position.cargoX,cargoY:position.cargoY,rotation:position.rotation});
  state.items.push(item);state.pendingLoot=state.pendingLoot.filter(i=>i.id!==id);
  return good(`${CATALOG[item.type].name}已收入货仓。`,{item});
}
export function discardPendingLoot(state,ids) {
  if(state.encounter)return bad('请先处理当前遭遇。');
  const pending=state.pendingLoot||[],chosen=ids===undefined?pending.map(i=>i.id):ids;
  if(!Array.isArray(chosen)||new Set(chosen).size!==chosen.length||chosen.some(id=>!pending.some(i=>i.id===id)))return bad('待收取物品已变化，请重新选择。');
  if(pending.some(item=>chosen.includes(item.id)&&resolveItem(item).protected))return bad('专属物品不可丢弃，请腾出货仓空间后收取。');
  const selected=new Set(chosen);state.pendingLoot=pending.filter(i=>!selected.has(i.id));
  return good(`已丢弃 ${chosen.length} 件未装入货仓的物品。`,{discarded:chosen});
}
function queueLoot(state,item) {
  if(!state.pendingLoot)state.pendingLoot=[];
  Object.assign(item,{x:null,y:null,cargoX:null,cargoY:null});state.pendingLoot.push(item);return item;
}
function hasPendingLoot(state) {return !!state.pendingLoot?.length;}
/** Switching operating modes never moves, rotates, or replaces an instance. */
export function setItemMode(state,id,mode) {
  const item=state.items.find(i=>i.id===id);
  if(!item)return bad('没有找到这件模块。');
  if(CATALOG[item.type]?.cargoOnly)return bad('贸易商品没有运行模式。');
  if(!isItemModeAllowed(item.type,mode))return bad('这件模块不支持该运行模式。');
  if(state.encounter&&(!Number.isInteger(item.x)||!Number.isInteger(item.y)))return bad('战斗期间只能切换已经安装的模块，无法操作备用货仓。');
  item.mode=mode;
  state.hull=Math.min(state.hull,computeStats(state).maxHull);
  const label={off:'关闭',on:'开启',auto:'自动开火',manual:'手动开火'}[mode];
  return good(`${CATALOG[item.type].name}已设为${label}。`,{id,mode});
}
export const WEAPON_SHORTCUTS=Object.freeze(['q','e','r','t']);
function clearWeaponBinding(state,id) {if(state.weaponBindings)for(const key of WEAPON_SHORTCUTS)if(state.weaponBindings[key]===id)state.weaponBindings[key]=null;}
/** Bind a physical installed instance; a cargo-bound slot remains inert until reinstalled. */
export function bindWeapon(state,key,id=null) {
  if(!WEAPON_SHORTCUTS.includes(key))return bad('未知武器快捷键。');
  const item=id===null?null:state.items.find(item=>item.id===id);
  if(id!==null&&(!item||CATALOG[item.type]?.category!=='weapon'||!Number.isInteger(item.x)||!Number.isInteger(item.y)))return bad('只能绑定已安装的武器。');
  if(!state.weaponBindings)state.weaponBindings=Object.fromEntries(WEAPON_SHORTCUTS.map(key=>[key,null]));
  if(item){clearWeaponBinding(state,id);item.mode='manual';}
  state.weaponBindings[key]=id;
  return good(item?`${key.toUpperCase()} 已绑定${CATALOG[item.type].name}，切换为手动开火。`:`已清除 ${key.toUpperCase()} 快捷槽。`,{key,id});
}
function adjacent(a,b) {
  const ac=getShape(a.type,a.rotation).map(([x,y])=>[x+a.x,y+a.y]);
  const bc=getShape(b.type,b.rotation).map(([x,y])=>[x+b.x,y+b.y]);
  return ac.some(([x,y])=>bc.some(([bx,by])=>Math.abs(x-bx)+Math.abs(y-by)===1));
}
export function computeStats(state) {
  const stats={maxHull:120+(state.ship.upgrades.hull||0)*35,beam:0,kinetic:0,missile:0,energy:0,regen:0,shield:0,armor:0,antiAir:0,armorReduction:0,shieldReduction:0,antiAirReduction:0,speed:2.4,scanner:state.ship.upgrades.scanner||0,repair:0,aiLevel:1,aiDamageBonus:0,weaponCount:0,installedWeaponCount:0,autoWeaponCount:0,manualWeaponCount:0,weapons:[],fireEnergyPerSecond:0,synergies:[]};
  const installed=state.items.filter(item=>Number.isInteger(item.x)&&Number.isInteger(item.y)).map(item=>({item,def:resolveItem(item)})).filter(entry=>entry.def&&!entry.def.cargoOnly).map(entry=>({...entry,stats:{...entry.def.stats}}));
  function apply(a,b,key,amount,name,description){a.stats[key]=(a.stats[key]||0)+amount;stats.synergies.push({name,description,ids:[a.item.id,b.item.id]});}
  for(const a of installed)for(const b of installed){
    if(a===b||a.def.mode==='off'||b.def.mode==='off'||!adjacent(a.item,b.item))continue;
    const af=a.def.family,bf=b.def.family;
    if(af==='beam'&&['battery','capacitor'].includes(bf))apply(a,b,'beam',a.def.stats.beam*.2,'直连供能','本门光束炮伤害 +20%');
    if(af==='beam'&&bf==='prism')apply(a,b,'beam',a.def.stats.beam*.25,'聚焦光路','本门光束炮伤害 +25%');
    if(['cannon','railgun'].includes(af)&&bf==='armor')apply(a,b,'kinetic',a.def.stats.kinetic*.15,'稳定炮架','本门实弹伤害 +15%');
    if(['missile','drone'].includes(af)&&bf==='scanner')apply(a,b,'missile',a.def.stats.missile*.2,'制导链路','本门制导伤害 +20%');
    if(af==='reactor'&&['battery','capacitor'].includes(bf))apply(a,b,'regen',a.def.stats.regen*.25,'闭环供电','反应堆恢复 +25%');
    if(af==='shield'&&bf==='reactor')apply(a,b,'shield',a.def.stats.shield*.2,'护盾增幅','本件护盾容量 +20%，参与减伤权重');
    if(['thruster','booster'].includes(af)&&bf==='reactor')apply(a,b,'speed',.5,'引擎超频','动力 +0.5');
    if(af==='pointdefense'&&bf==='scanner')apply(a,b,'antiAir',8,'防空追踪','本件拦截处理量 +8，参与减伤权重');
  }
  const weighted={armor:0,shield:0,antiAir:0};
  for(const entry of installed){
    const active=entry.def.mode!=='off';
    if(active){
      for(const [key,value]of Object.entries(entry.stats)){
        if(key==='aiLevel'||key==='aiDamageBonus')stats[key]=Math.max(stats[key],value);
        else if(!key.endsWith('Reduction'))stats[key]=(stats[key]||0)+value;
      }
      for(const key of Object.keys(weighted))weighted[key]+=(entry.stats[key]||0)*(entry.stats[key+'Reduction']||0);
    }
    if(entry.def.category==='weapon'){
      const profile=entry.def.weapon||{},attackType=profile.attackType||(entry.def.family==='beam'?'beam':['cannon','railgun'].includes(entry.def.family)?'kinetic':'missile');
      const interval=profile.interval??{beam:.25,kinetic:.32,missile:1.15}[attackType],energyCost=profile.energyCost??{beam:1.05,kinetic:.8,missile:4}[attackType];
      stats.weapons.push({...profile,id:entry.item.id,type:entry.item.type,family:entry.def.family,mode:entry.def.mode,attackType,damage:Math.round(entry.stats[attackType]*10000)/10000,interval,energyCost});
      if(entry.def.mode==='auto'){stats.autoWeaponCount++;stats.fireEnergyPerSecond+=energyCost/interval;}
      if(entry.def.mode==='manual')stats.manualWeaponCount++;
    }
  }
  for(const weapon of stats.weapons)weapon.damage=Math.round(weapon.damage*(1+stats.aiDamageBonus)*10000)/10000;
  for(const key of ['beam','kinetic','missile'])stats[key]*=1+stats.aiDamageBonus;
  for(const key of Object.keys(weighted))stats[key+'Reduction']=stats[key]>0?weighted[key]/stats[key]:0;
  stats.maxHull+=stats.armor;stats.installedWeaponCount=stats.weapons.length;stats.weaponCount=stats.autoWeaponCount+stats.manualWeaponCount;
  stats.escapeChance=clamp(.25+stats.speed*.075+stats.scanner*.04-(state.encounter?.danger??1)*.055,.15,.92);
  for(const key of Object.keys(stats))if(typeof stats[key]==='number'&&!key.endsWith('Reduction'))stats[key]=Math.round(stats[key]*10000)/10000;
  return stats;
}
export function generateMap(seed=Date.now(),sector=1,source) {return generateWorld(seed,sector,source);}

export function createGame(seed=Math.floor(Date.now()%1000000000),config,shipOptions={}) {
  const campaign=createCampaign(config);
  const identity=normalizeShipIdentity(shipOptions),dimensions=configurationDimensions(identity.configuration);
  const state={version:1,cargo:{width:dimensions.cargo.width,height:dimensions.cargo.height,version:1},pendingLoot:[],seed:hash(seed),nextId:1,credits:1240,scrap:18,fuel:12,maxFuel:12,hull:120,items:[],ship:{...identity,gridWidth:dimensions.main.width,gridHeight:dimensions.main.height,upgrades:{hull:0,grid:0,scanner:0}},map:generateMap(seed,1,campaign),day:1,sector:1,encounter:null,log:[],shops:{},victories:0,aiModuleGrant:true,siegebeamGrant:true,weaponBindings:{q:null,e:null,r:null,t:null},shopCatalogVersion:5};
  state.campaign=campaign;state.sectorMaps={1:state.map};
  // Freight starters use a compact factory layout; later configuration changes
  // still retain the player's exact positions and refuse an overflowing bay.
  const compact=identity.configuration==='freight';
  for(const args of [['beam',1,0],['cannon',compact?0:5,compact?1:0],['battery',2,1],['reactor',2,3],['shield',4,3],['thruster',compact?4:3,compact?1:5],['armor'],['missile'],['ai_basic',6,4]]) state.items.push(instance(state,...args));
  const gift=instance(state,'siegebeam',6,0);state.items.push(gift);state.weaponBindings.q=gift.id;
  autoArrangeCargo(state);
  log(state,`欢迎登舰，船长。整理模块，然后从${state.map.nodes.find(node=>node.id===state.map.currentId).name}启航。`);
  return state;
}
function atStation(state) { return !state.encounter&&state.map.nodes.find(n=>n.id===state.map.currentId)?.type==='station'; }
export function moveTo(state,nodeId) {
  if(hasPendingLoot(state))return bad('请先将待收取物品装入货仓，或丢弃后再出发。');
  if(state.encounter) return bad('需要先处理当前遭遇。');
  const target=state.map.nodes.find(n=>n.id===nodeId);
  if(!target) return bad('未知的星区坐标。');
  if(nodeId===state.map.currentId) return bad('已经抵达这个星系。');
  if(!state.map.edges.some(([a,b])=>(a===nodeId&&b===state.map.currentId)||(b===nodeId&&a===state.map.currentId))) return bad('只能沿航线前往相邻星系。');
  const random=rng(`${state.seed}:${state.sector}:${state.day}:${nodeId}`),firstVisit=!target.visited;
  const sectorInfo=getLocationInfo(state,target);
  state.map.currentId=nodeId; state.day++; target.visited=true;
  const activityReady=firstVisit||state.day-(target.lastActivityDay||0)>=3;
  const income={credits:0,scrap:0,fuel:0};
  let message=`抵达${target.name}。`;
  if(state.fuel>0) state.fuel--; else { state.day++; message+='应急帆航耗费了额外一天。'; }
  if(target.type==='station') {income.fuel+=Math.max(0,state.maxFuel-state.fuel);state.fuel=state.maxFuel; message+='港口已补满燃料，可以交易和整备。';}
  if(target.type==='salvage'&&activityReady) {
    const credits=Math.round((70+Math.floor(random()*80))*sectorInfo.rewardScale),scrap=Math.round((5+Math.floor(random()*7))*Math.sqrt(sectorInfo.rewardScale));
    state.credits+=credits; state.scrap+=scrap;income.credits+=credits;income.scrap+=scrap;
    message+=`回收 ${credits} 信用点、${scrap} 合金。`;
    if(random()<.65) {const type=randomModule(random,'salvage');queueLoot(state,instance(state,type));message+=`找到${CATALOG[type].name}，请选择装入货仓或丢弃。`;}
    target.cleared=true;target.lastActivityDay=state.day;
  }
  let ambush=false;
  if(target.type==='anomaly'&&activityReady) {
    target.lastActivityDay=state.day;
    ambush=random()<.35;
    if(ambush)message+='信标是海盗布下的诱饵，遭遇伏击！';
    else {const scrap=Math.round((9+Math.floor(random()*8))*Math.sqrt(sectorInfo.rewardScale));state.scrap+=scrap;income.scrap+=scrap;income.fuel+=Math.min(3,state.maxFuel-state.fuel);state.fuel=Math.min(state.maxFuel,state.fuel+3);target.cleared=true;message+=`解析远古信号，获得 ${scrap} 合金与 ${income.fuel} 格燃料。`;}
  }
  const finalEncounter=target.finalBoss===true&&!state.campaign.finalBossDefeated;
  if(finalEncounter||ambush||(target.type==='combat'&&!target.finalBoss&&(!target.cleared||activityReady))) {
    const danger=finalEncounter?5:Math.max(1,Math.min(5,target.danger));
    state.encounter={danger,bossCount:finalEncounter?1:danger>=3?2:1,sector:state.sector,difficulty:sectorInfo.difficulty,enemyScale:sectorInfo.enemyScale,rewardScale:sectorInfo.rewardScale,seed:hash(`${state.seed}:${state.sector}:${state.day}:${nodeId}`),nodeId,escapeAttempted:false,...(finalEncounter?{finalBoss:true,majorBoss:true}:{})};
    target.lastActivityDay=state.day;
    message+=finalEncounter?'旧帝国的封锁中枢仍在运行。守门旗舰「归零者」已锁定本舰，可以迎战或暂时撤离。':'侦测到敌对舰队，可以迎战或尝试逃离。';
  }
  if(target.type==='gate') {const access=getGateAccess(state,target);message+=access.open?`星门通往第 ${target.targetSector} 星区 · ${getSectorInfo(target.targetSector,state).name}。`:access.reason;}
  if(target.finalBoss&&state.campaign.finalBossDefeated)message+='封锁中枢已经沉寂，开放的航道仍可自由通行。';
  if(['salvage','anomaly','combat'].includes(target.type)&&!target.finalBoss&&!activityReady&&!state.encounter)message+=`区域仍在恢复，约 ${Math.max(0,3-(state.day-target.lastActivityDay))} 天后可能出现新物资或巡逻。`;
  log(state,message);
  return good(message,{encounter:state.encounter,loot:[...(state.pendingLoot||[])],income});
}
export function escapeEncounter(state) {
  if(!state.encounter) return bad('当前没有敌对遭遇。');
  if(state.encounter.escapeAttempted) return bad('脱离失败，敌舰已锁定航道，必须迎战。');
  const chance=computeStats(state).escapeChance;
  const success=rng(`${state.encounter.seed}:escape`)()<chance;
  if(success) {state.encounter=null;const message='成功甩开追兵，未获得战利品。';log(state,message);return good(message,{escaped:true});}
  state.encounter.escapeAttempted=true; const message='脱离失败，敌舰截断了航道。准备战斗！';log(state,message);
  return {ok:false,message,escaped:false};
}
export function completeBattle(state,result) {
  if(!state.encounter) return bad('没有待结算的战斗。');
  const encounter=state.encounter,stats=computeStats(state),node=state.map.nodes.find(n=>n.id===encounter.nodeId);
  state.encounter=null;
  if(result.escaped) {state.hull=clamp(finite(result.hull,state.hull),1,stats.maxHull);return good('已撤离战斗，没有获得战利品。',{credits:0,scrap:0,loot:[]});}
  if(result.victory) {
    state.hull=clamp(finite(result.hull,state.hull)+stats.repair,1,stats.maxHull);
    const rewardScale=getLocationInfo(state,node).rewardScale;
    const campaignCompleted=!!encounter.finalBoss&&node?.finalBoss===true&&!state.campaign.finalBossDefeated;
    let credits=Math.round((110+encounter.danger*55+clamp(Math.floor(finite(result.kills)),0,200)*3)*rewardScale);
    let scrap=Math.round((6+encounter.danger*3+clamp(Math.floor(finite(result.bosses)),0,2)*4)*Math.sqrt(rewardScale));
    if(campaignCompleted){credits+=Math.round(1200*rewardScale);scrap+=Math.round(30*Math.sqrt(rewardScale));state.campaign.finalBossDefeated=true;state.campaign.completedDay=state.day;}
    state.credits+=credits;state.scrap+=scrap;state.victories++;
    if(node){node.cleared=true;node.lastActivityDay=state.day;}
    const random=rng(`${encounter.seed}:loot`);
    const item=queueLoot(state,instance(state,randomModule(random,encounter.danger>=3?'adventurer':'patrol')));
    const recovered=(Array.isArray(result.recoveredDrops)?result.recoveredDrops:[]).slice(0,12).filter(type=>knownType(type)&&!CATALOG[type].untradeable&&CATALOG[type].rarity!=='red').map(type=>queueLoot(state,instance(state,type)));
    const finalReward=campaignCompleted?queueLoot(state,instance(state,'beam_red')):null;
    const message=`战斗胜利！获得 ${credits} 信用点、${scrap} 合金与${CATALOG[item.type].name}。${recovered.length?`另回收 ${recovered.length} 件特殊敌机掉落物。`:''}${campaignCompleted?'封锁中枢已被摧毁，回收到快子光矛。各港口恢复自由通航，你可以继续探索与交易。':''}`;
    log(state,message);return good(message,{credits,scrap,loot:[item,...recovered,...(finalReward?[finalReward]:[])],recoveredLoot:recovered,income:{credits,scrap},...(campaignCompleted?{campaignCompleted:true,finalReward}:{})});
  }
  const lost=Math.min(state.credits,Math.floor(state.credits*.12)+40);state.credits-=lost;
  const refueled=Math.max(0,state.maxFuel-state.fuel);
  state.hull=Math.ceil(stats.maxHull*.55);state.fuel=state.maxFuel;
  const station=state.map.nodes.find(n=>n.type==='station');state.map.currentId=station.id;station.visited=true;state.day++;
  const message=`救援队将游隼拖回港口，救援费用 ${lost} 信用点。模块全部保留，舰体修复至 55%。`;
  log(state,message);return good(message,{defeat:true,credits:-lost,scrap:0,loot:[],income:{fuel:refueled}});
}
const RARITY_RATES={
  standard:[['white',.55],['green',.32],['blue',.13]],
  adventurer:[['white',.26],['green',.39],['blue',.25],['purple',.09],['orange',.01]],
  salvage:[['white',.70],['green',.24],['blue',.06]],
  patrol:[['white',.55],['green',.32],['blue',.12],['purple',.01]],
};
const rarityPools=Object.fromEntries(Object.keys(RARITIES).map(rarity=>[rarity,Object.keys(CATALOG).filter(type=>CATALOG[type].rarity===rarity&&!CATALOG[type].cargoOnly&&!CATALOG[type].untradeable)]));
function randomModule(random,rule) {
  const rates=RARITY_RATES[rule]||RARITY_RATES.patrol,roll=random();let cumulative=0,rarity=rates.at(-1)[0];
  for(const [candidate,chance]of rates){cumulative+=chance;if(roll<cumulative){rarity=candidate;break;}}
  const pool=rarityPools[rarity];return pool[Math.floor(random()*pool.length)];
}
function resolveTrader(state,reference='standard') {
  if(reference==='blackmarket')return getCommercialNpcs(state).filter(npc=>npc.kind==='traveler')[3]||null;
  if(['standard','traveler'].includes(reference))return getCommercialNpcs(state).find(npc=>npc.kind===reference)||null;
  return typeof reference==='string'?getNpc(state,reference):null;
}
/** Only migration recognizes removed broker identities; they are not live NPCs. */
function legacyBrokerSuccessor(state,npcId) {
  const roster=getCommercialNpcs(state),supplier=roster[0];if(!supplier)return null;
  const profile=['raven','cipher','vesper'][hash(`${state.seed}:${state.sector}:${state.map.currentId}:broker`)%3];
  const expected=supplier.id.slice(0,-supplier.profileId.length)+profile;
  return npcId===expected?roster.filter(npc=>npc.kind==='traveler')[3]||null:null;
}
function stockKey(state,npc) {return `${state.sector}:${state.map.currentId}:${state.day}:npc:${npc.id}`;}
function allowedStock(type,rule) {return knownType(type)&&!CATALOG[type].untradeable&&(CATALOG[type].cargoOnly||(CATALOG[type].rarity!=='red'&&(rule!=='standard'||RARITIES[CATALOG[type].rarity].order<=2)));}
function filterStock(stock,rule) {for(let i=stock.length-1;i>=0;i--)if(!allowedStock(stock[i].type,rule)||!normalizeItemInstance(stock[i])||stock[i].untradeable)stock.splice(i,1);return stock;}
export function getStationSpecialties(state,nodeId=state.map.currentId) {
  const node=state.map.nodes.find(n=>n.id===nodeId);
  return node?.type==='station'&&Array.isArray(node.specialties)?[...new Set(node.specialties.filter(type=>COMMODITY_TYPES.includes(type)))]:[];
}
function resolvedTradePrice(state,itemOrType,resolved,side,npc) {
  if(resolved.cargoOnly){const local=resolved.price*(getStationSpecialties(state).includes(resolved.type) ? .5 : 1);return side==='sell'?Math.floor(local*.6):Math.round(local);}
  if(side==='sell')return Math.floor(resolved.price*.6);
  if(!npc||npc.kind==='standard')return resolved.price;
  const id=typeof itemOrType==='string'?itemOrType:itemOrType.id||resolved.type;
  const random=rng(`${state.seed}:${npc.id}:${id}:quote-v4`);
  return Math.round(resolved.price*(.78+random()*.28));
}
export function getTradePrice(state,itemOrType,side='buy',npcId) {
  const resolved=resolveItem(itemOrType);if(!resolved||!['buy','sell'].includes(side)||resolved.untradeable)return 0;
  return resolvedTradePrice(state,itemOrType,resolved,side,resolveTrader(state,npcId??'standard'));
}
function stockPrice(state,npc,item) {
  return resolvedTradePrice(state,item,resolveItem(item),'buy',npc);
}
function refreshStockPrices(state,npc,items) {for(const item of items)item.price=stockPrice(state,npc,item);return items;}
function commodityOffers(state,npc) {
  const random=rng(`${state.seed}:${npc.id}:commodities-v5`),specialties=getStationSpecialties(state);
  if(npc.kind==='standard'){
    const local=specialties.length?specialties:[COMMODITY_TYPES[0]];
    const ordinary=COMMODITY_TYPES.filter(type=>!local.includes(type));
    return [local[0],local[1]||local[0],ordinary[Math.floor(random()*ordinary.length)]];
  }
  return random()<.4?[COMMODITY_TYPES[Math.floor(random()*COMMODITY_TYPES.length)]]:[];
}
function migrateShopCaches(state) {
  const oldVersion=state.shopCatalogVersion||0;
  for(const [key,items]of Object.entries(state.shops||{})){
    const legacy=/^(\d+):(n\d+):(\d+):(standard|blackmarket|traveler)$/.exec(key);
    if(legacy){
      const [,sector,nodeId,day,kind]=legacy;
      const context={...state,sector:Number(sector),day:Number(day),encounter:null,map:{...state.map,currentId:nodeId}};
      const npc=resolveTrader(context,kind);
      filterStock(items,kind==='standard'?'standard':'adventurer');
      if(npc){const canonical=stockKey(context,npc);if(!Object.hasOwn(state.shops,canonical))state.shops[canonical]=refreshStockPrices(context,npc,items);delete state.shops[key];}else delete state.shops[key];
      continue;
    }
    const canonical=/^(\d+):(n\d+):(\d+):npc:(.+)$/.exec(key);
    if(canonical){
      const [,sector,nodeId,day,npcId]=canonical;
      const context={...state,sector:Number(sector),day:Number(day),encounter:null,map:{...state.map,currentId:nodeId}};
      const npc=resolveTrader(context,npcId)||legacyBrokerSuccessor(context,npcId);
      if(npc){
        refreshStockPrices(context,npc,filterStock(items,npc.stockRule));
        const replacement=stockKey(context,npc);
        if(replacement!==key){if(!Object.hasOwn(state.shops,replacement))state.shops[replacement]=items;delete state.shops[key];}
      }else delete state.shops[key];
    }else delete state.shops[key];
  }
  if(oldVersion<5)for(const [key,items]of Object.entries(state.shops)){
    const match=/^(\d+):(n\d+):(\d+):npc:(.+)$/.exec(key);if(!match)continue;
    const [,sector,nodeId,day,npcId]=match,context={...state,sector:Number(sector),day:Number(day),encounter:null,map:{...state.map,currentId:nodeId}},npc=resolveTrader(context,npcId);if(!npc)continue;
    for(const [i,type]of commodityOffers(context,npc).entries()){
      const id=`cargo-${npc.id}-v5-${i}`;
      if(items.length<5000&&!items.some(item=>item.id===id)){const item={id,type,x:null,y:null,rotation:0,upgradeLevel:0,statBonuses:{},mode:defaultItemMode(type),price:0};item.price=stockPrice(context,npc,item);items.push(item);}
    }
  }
  state.shopCatalogVersion=5;
}
function fitShopCargo(stock,npc) {
  const size=npc.kind==='standard'?SHOP_CARGO:NPC_CARGO;
  if(validCargoLayout(stock,size))return stock;
  const {placements,rejected}=packCargoPartial(stock,size),byId=new Map(placements.map(p=>[p.id,p])),reject=new Set(rejected.map(i=>i.id));
  for(let i=stock.length-1;i>=0;i--)if(reject.has(stock[i].id))stock.splice(i,1);else Object.assign(stock[i],byId.get(stock[i].id),{x:null,y:null});
  return stock;
}
/** An NPC owns one stock per station/day. Legacy kind aliases address the same NPC. */
export function getShop(state,npcId='standard') {
  const npc=resolveTrader(state,npcId);if(!npc||!atStation(state))return [];
  if(!state.shops)state.shops={};
  if(state.shopCatalogVersion!==5)migrateShopCaches(state);
  const key=stockKey(state,npc);
  if(!Object.hasOwn(state.shops,key)) {
    const random=rng(`${state.seed}:${key}`);
    const types=npc.stockRule==='standard'?['beam','cannon','battery','reactor','armor','shield','thruster','ai_basic','ai_tactical','emp']:[];
    const count=npc.stockRule==='standard'?12:8;
    while(types.length<count)types.push(randomModule(random,npc.stockRule));
    types.push(...commodityOffers(state,npc));
    state.shops[key]=types.map((type,i)=>{const item={id:`stock-${npc.id}-${i}`,type,x:null,y:null,rotation:0,upgradeLevel:0,statBonuses:{},mode:defaultItemMode(type),price:0};item.price=stockPrice(state,npc,item);return item;});
    // Historical days cannot be revisited; keep every NPC's current stock intact.
    for(const old of Object.keys(state.shops))if(!old.startsWith(`${state.sector}:${state.map.currentId}:${state.day}:`))delete state.shops[old];
  }
  return refreshStockPrices(state,npc,fitShopCargo(filterStock(state.shops[key],npc.stockRule),npc));
}
export function quoteTrade(state,{buyIds=[],sellIds=[],npcId,kind='standard'}={}) {
  const fail=message=>({...bad(message),buyTotal:0,sellTotal:0,net:0});
  const npc=resolveTrader(state,npcId??kind);
  if(!npc||!atStation(state))return fail('这位交易对象当前不在空间站，无法交易。');
  if(hasPendingLoot(state))return fail('请先将待收取物品装入货仓，或丢弃后再交易。');
  if(!Array.isArray(buyIds)||!Array.isArray(sellIds))return fail('交易清单格式无效。');
  const shop=getShop(state,npc.id),buySet=new Set(buyIds),sellSet=new Set(sellIds);
  if(buySet.size!==buyIds.length||sellSet.size!==sellIds.length)return fail('交易中不能重复选择同一件物品。');
  const buys=shop.filter(i=>buySet.has(i.id)),sells=state.items.filter(i=>sellSet.has(i.id));
  if(buys.length!==buySet.size||sells.length!==sellSet.size)return fail('交易物品已变化，请重新选择。');
  if(sells.some(item=>resolveItem(item).untradeable))return fail('特殊物品不可出售，请从交易清单中移除。');
  const buyTotal=buys.reduce((sum,i)=>sum+i.price,0),sellTotal=sells.reduce((sum,i)=>sum+getTradePrice(state,i,'sell',npc.id),0);
  const result={ok:true,message:'',npcId:npc.id,buyTotal,sellTotal,net:buyTotal-sellTotal,discardedByShop:[]};
  const reject=message=>({...result,ok:false,message});
  if(sells.some(item=>item.x!==null||item.y!==null))return reject('已安装的装备不能交易，请先卸入货仓。');
  const cargoRemaining=getCargoItems(state).filter(i=>!sellSet.has(i.id));
  const cargoPlacements=packCargo(buys,getCargoSize(state),cargoRemaining);
  if(!cargoPlacements)return reject('我方货仓没有足够空间，无法完成交易。请整理货仓、出售或丢弃部分物品。');
  const remaining=shop.filter(i=>!buySet.has(i.id)),eligible=sells.filter(i=>allowedStock(i.type,npc.stockRule));
  let shopPlacements;
  if(npc.kind==='standard'){
    const fit=packCargoPartial(eligible,SHOP_CARGO,remaining);shopPlacements=fit.placements;
    const kept=new Set(shopPlacements.map(p=>p.id));result.discardedByShop=sells.filter(i=>!kept.has(i.id)).map(i=>i.id);
  }else{
    if(eligible.length!==sells.length)return reject('对方无法接收这类物品，可以卖给商店。');
    shopPlacements=packCargo(sells,NPC_CARGO,remaining);
    if(!shopPlacements)return reject('对方货仓没有足够空间，拒绝交易。可以减少出售数量，或将物品卖给商店。');
  }
  return {...result,cargoPlacements,shopPlacements};
}
export function transact(state,selection={}) {
  if(!atStation(state))return bad('只有停靠空间站时可以交易。');
  const {buyIds=[],sellIds=[],npcId,kind='standard'}=selection;
  if(!Array.isArray(buyIds)||!Array.isArray(sellIds))return bad('交易清单格式无效。');
  if(!buyIds.length&&!sellIds.length)return bad('先将物品放入中间的交易区。');
  const quote=quoteTrade(state,selection);if(!quote.ok)return quote;
  if(quote.net>state.credits)return bad(`信用点不足，还差 ${quote.net-state.credits}。`);
  if(state.items.length-sellIds.length+buyIds.length>5000)return bad('存档物品容量已满，请先出售部分物资。');
  const shop=getShop(state,npcId??kind),buySet=new Set(buyIds),sellSet=new Set(sellIds),trader=resolveTrader(state,npcId??kind);
  const ownedPlacement=new Map(quote.cargoPlacements.map(p=>[p.id,p])),stockPlacement=new Map(quote.shopPlacements.map(p=>[p.id,p]));
  const sold=state.items.filter(i=>sellSet.has(i.id));
  const bought=shop.filter(i=>buySet.has(i.id)).map(source=>{
    const position=ownedPlacement.get(source.id),item=instance(state,source.type,null,null,position.rotation,source);
    item.cargoX=position.cargoX;item.cargoY=position.cargoY;return item;
  });
  for(const id of sellIds)clearWeaponBinding(state,id);
  state.items=state.items.filter(i=>!sellSet.has(i.id)).concat(bought);
  for(let i=shop.length-1;i>=0;i--)if(buySet.has(shop[i].id))shop.splice(i,1);
  for(const item of sold){
    const position=stockPlacement.get(item.id);if(!position)continue;
    const offered={...item,...position,x:null,y:null,statBonuses:{...(item.statBonuses||{})}};normalizeItemInstance(offered);offered.price=stockPrice(state,trader,offered);shop.push(offered);
  }
  state.credits-=quote.net;
  const disposed=quote.discardedByShop.length;
  const message=`交易完成：买入 ${buyIds.length} 件，售出 ${sellIds.length} 件，${quote.net>=0?'支付':'获得'} ${Math.abs(quote.net)} 信用点。${disposed?`商店已回收处理 ${disposed} 件无法陈列的物品。`:''}`;
  log(state,message);return good(message,{buyTotal:quote.buyTotal,sellTotal:quote.sellTotal,net:quote.net,bought,discardedByShop:quote.discardedByShop,income:{credits:Math.max(0,-quote.net)}});
}
export function repair(state) {
  if(!atStation(state))return bad('请在空间站维修舰船。');
  const missing=Math.max(0,computeStats(state).maxHull-state.hull),cost=Math.ceil(missing*1.3);
  if(!missing)return bad('舰体状态完好，无需维修。');
  if(state.credits<cost)return bad(`维修需要 ${cost} 信用点。`);
  const refueled=Math.max(0,state.maxFuel-state.fuel);
  state.credits-=cost;state.hull=computeStats(state).maxHull;state.fuel=state.maxFuel;
  return good(`维修完成，支付 ${cost} 信用点。`,{income:{fuel:refueled}});
}
/** Preview exact surviving cells; switching never rearranges the player's loadout. */
export function getConfigurationInfo(state,key) {
  const dimensions=configurationDimensions(key,state.ship.upgrades.grid||0),definition=Object.hasOwn(SHIP_CONFIGURATIONS,key)?SHIP_CONFIGURATIONS[key]:null;
  if(!dimensions||!definition)return {key,name:'未知构型',main:null,cargo:null,current:false,ok:false,reason:'未知舰船构型。',blockedItems:[]};
  const target={...state,ship:{...state.ship,gridWidth:dimensions.main.width,gridHeight:dimensions.main.height}};
  const blockedItems=[];
  for(const item of state.items){
    const storage=item.x===null&&item.y===null?'cargo':'main';
    const fits=storage==='main'?canPlace(target,item,item.x,item.y,item.rotation,item.id):getShape(item.type,item.rotation).every(([x,y])=>Number.isInteger(item.cargoX)&&Number.isInteger(item.cargoY)&&item.cargoX+x>=0&&item.cargoY+y>=0&&item.cargoX+x<dimensions.cargo.width&&item.cargoY+y<dimensions.cargo.height);
    if(!fits)blockedItems.push({id:item.id,type:item.type,name:resolveItem(item).name,storage});
  }
  const mainCount=blockedItems.filter(i=>i.storage==='main').length,cargoCount=blockedItems.filter(i=>i.storage==='cargo').length;
  let reason='';
  if(state.encounter)reason='遭遇期间无法切换构型，请先完成战斗或逃离。';
  else if(!atStation(state))reason='请停靠空间站，在船坞切换舰船构型。';
  else if(hasPendingLoot(state))reason='请先处理待收取物品，再切换舰船构型。';
  else if(blockedItems.length)reason=`无法切换：${[mainCount?`主仓 ${mainCount} 件组件`:null,cargoCount?`货仓 ${cargoCount} 件物品`:null].filter(Boolean).join('、')}位于新构型不可用的格子中（${blockedItems.slice(0,3).map(i=>i.name).join('、')}${blockedItems.length>3?'等':''}）。请先自行移动、卸载或丢弃，再尝试切换。`;
  return {key,name:definition.name,...dimensions,current:(state.ship.configuration||'balanced')===key,ok:!reason,reason,blockedItems};
}
export function switchConfiguration(state,key) {
  const info=getConfigurationInfo(state,key);if(!info.ok)return {...bad(info.reason),blockedItems:info.blockedItems};
  if(info.current)return good(`当前已是${info.name}构型。`,{configuration:key});
  state.ship.configuration=key;state.ship.gridWidth=info.main.width;state.ship.gridHeight=info.main.height;
  state.cargo={...state.cargo,version:1,width:info.cargo.width,height:info.cargo.height};
  const message=`舰船已切换为${info.name}构型：主仓 ${info.main.usable} 格，货仓 ${info.cargo.usable} 格。`;
  log(state,message);return good(message,{configuration:key,main:info.main,cargo:info.cargo});
}
export const UPGRADES={hull:{name:'舰体结构',description:'每级最大舰体 +35',baseCredits:260,baseScrap:12,max:5},grid:{name:'舰载舱扩容',description:'每级增加一行有效舱位',baseCredits:420,baseScrap:20,max:3},scanner:{name:'导航计算机',description:'每级逃离概率 +4%',baseCredits:200,baseScrap:10,max:5}};
export function upgradeCost(state,key) { if(!Object.hasOwn(UPGRADES,key))return null;const def=UPGRADES[key];const level=state.ship.upgrades[key]||0;return {credits:def.baseCredits*(level+1),scrap:def.baseScrap*(level+1),level,max:def.max}; }
export function getUpgradeInfo(state,key) { const cost=upgradeCost(state,key);return cost?{...cost,maxed:cost.level>=cost.max,description:UPGRADES[key].description}:null; }
export function upgrade(state,key) {
  if(!atStation(state))return bad('只能在空间站升级舰船。');
  const cost=upgradeCost(state,key);if(!cost)return bad('未知升级项目。');const def=UPGRADES[key];
  if(cost.level>=def.max)return bad('这项升级已达到最高等级。');
  if(state.credits<cost.credits||state.scrap<cost.scrap)return bad(`需要 ${cost.credits} 信用点与 ${cost.scrap} 合金。`);
  state.credits-=cost.credits;state.scrap-=cost.scrap;state.ship.upgrades[key]++;
  if(key==='grid')state.ship.gridHeight=configurationDimensions(state.ship.configuration||'balanced',state.ship.upgrades.grid).main.height;
  if(key==='hull')state.hull+=35;
  const message=`${def.name}升至 ${state.ship.upgrades[key]} 级。`;log(state,message);return good(message);
}
export function newSector(state) {
  if(hasPendingLoot(state))return bad('请先处理待收取物品，再使用星门。');
  if(state.encounter)return bad('请先完成遭遇。');
  const gate=state.map.nodes.find(n=>n.id===state.map.currentId);
  if(gate?.type!=='gate')return bad('先前往连接目标星区的跃迁门。');
  const access=getGateAccess(state,gate);if(!access.open)return bad(access.reason);
  const previousSector=state.sector,targetSector=access.targetSector;
  const visited=Object.hasOwn(state.sectorMaps,targetSector);
  const destination=visited?state.sectorMaps[targetSector]:generateMap(state.seed,targetSector,state);
  const arrival=destination.nodes.find(n=>n.type==='gate'&&n.targetSector===previousSector);
  if(!arrival)return bad('目标星区缺少返程星门，无法跃迁。');
  if(!visited)for(const node of destination.nodes)node.visited=false;
  state.sectorMaps[previousSector]=state.map;
  state.sector=targetSector;state.map=destination;state.sectorMaps[targetSector]=destination;
  const refueled=Math.max(0,state.maxFuel-state.fuel);
  state.map.currentId=arrival.id;arrival.visited=true;state.fuel=state.maxFuel;state.day++;state.shops={};
  const message=`跃迁完成，进入第 ${state.sector} 星区 · ${getSectorInfo(state.sector,state).name}。`;log(state,message);return good(message,{sector:state.sector,arrivalId:arrival.id,income:{fuel:refueled}});
}
export function saveGame(state) {try{if(!globalThis.localStorage)return false;globalThis.localStorage.setItem(SAVE_KEY,JSON.stringify(state));return true;}catch{return false;}}
function validSectorMap(map,sector,seed,day,source) {
  const config=getCampaignConfig(source),count=getSectorCount(source);
  const legacy=map?.sectorVersion===undefined;
  const expectedCount=expectedSectorNodeCount(sector,source);
  if(!map||!Array.isArray(map.nodes)||!Array.isArray(map.edges)||map.edges.length>Math.max(256,expectedCount*8))return false;
  if(map.originId!==undefined&&map.originId!=='n0')return false;
  // Version-1 charts without return gates were always fifteen-node default maps.
  if(legacy?(config.mode!=='sectors'||config.sectorSize!==15||map.nodes.length!==15):map.sectorVersion!==SECTOR_MAP_VERSION||map.nodes.length!==expectedCount)return false;
  if(!map.nodes.every(n=>n&&/^n(?:0|[1-9][0-9]{0,2})$/.test(n.id)&&typeof n.name==='string'&&n.name.length<=80&&['station','combat','salvage','anomaly','gate'].includes(n.type)&&Number.isFinite(n.x)&&n.x>=5&&n.x<=95&&Number.isFinite(n.y)&&n.y>=5&&n.y<=95&&Number.isInteger(n.danger)&&n.danger>=0&&n.danger<=5))return false;
  const nodeIds=new Set(map.nodes.map(n=>n.id));
  if(nodeIds.size!==map.nodes.length||!nodeIds.has(map.currentId)||!map.nodes.some(n=>n.type==='station'))return false;
  for(let i=0;i<map.nodes.length;i++)if(!nodeIds.has(`n${i}`))return false;
  if(!map.edges.every(e=>Array.isArray(e)&&e.length===2&&e[0]!==e[1]&&e.every(id=>nodeIds.has(id))))return false;
  const reachable=new Set([map.currentId]);let previousSize=0;
  while(previousSize!==reachable.size){previousSize=reachable.size;for(const [a,b]of map.edges){if(reachable.has(a))reachable.add(b);if(reachable.has(b))reachable.add(a);}}
  if(reachable.size!==map.nodes.length)return false;
  if(legacy&&(map.nodes.filter(n=>n.type==='gate').length!==1||map.nodes.find(n=>n.id==='n14')?.type!=='gate'))return false;
  ensureWorldMetadata(map,seed,sector,source);
  const targets=config.mode==='single'?[]:[sector-1,sector+1].filter(id=>id>=1&&id<=count);
  const gates=map.nodes.filter(n=>n.type==='gate');
  if(gates.length!==targets.length||!targets.every(target=>gates.filter(gate=>gate.targetSector===target).length===1))return false;
  const finales=map.nodes.filter(node=>node.finalBoss===true);
  if(finales.length!==(sector===count?1:0)||finales.some(node=>node.type!=='combat'))return false;
  for(const node of map.nodes){
    if(node.lastActivityDay===undefined)node.lastActivityDay=node.visited&&node.cleared?day:0;
    if(!Number.isSafeInteger(node.lastActivityDay)||node.lastActivityDay<0||node.lastActivityDay>day)return false;
    if(node.visited!==undefined&&typeof node.visited!=='boolean'||node.cleared!==undefined&&typeof node.cleared!=='boolean')return false;
    if(node.finalBoss!==undefined&&typeof node.finalBoss!=='boolean')return false;
    if(node.difficulty!==undefined&&(!Number.isInteger(node.difficulty)||node.difficulty<1||node.difficulty>10))return false;
    if(node.type==='station'&&(!Array.isArray(node.specialties)||node.specialties.length<1||node.specialties.length>2||node.specialties.some(type=>!COMMODITY_TYPES.includes(type))))return false;
  }
  return true;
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
  }
  if(!s.campaign||s.campaign.version!==1||!s.sectorMaps||typeof s.sectorMaps!=='object'||Array.isArray(s.sectorMaps))return false;
  const config=normalizeCampaignConfig(s.campaign.config);
  if(!config)return false;
  s.campaign.config=config;
  const count=getSectorCount(s);
  if(s.sector>count)return false;
  if(s.campaign.finalBossDefeated===undefined)s.campaign.finalBossDefeated=false;
  if(typeof s.campaign.finalBossDefeated!=='boolean')return false;
  if(s.campaign.completedDay!==undefined&&(!Number.isSafeInteger(s.campaign.completedDay)||s.campaign.completedDay<1||s.campaign.completedDay>s.day||!s.campaign.finalBossDefeated))return false;
  for(const key of ['storyFlags','gateRequirements'])if(!s.campaign[key]||typeof s.campaign[key]!=='object'||Array.isArray(s.campaign[key]))return false;
  const flags=Object.entries(s.campaign.storyFlags),requirements=Object.entries(s.campaign.gateRequirements);
  if(flags.length>1000||flags.some(([key,value])=>!safeId(key)||typeof value!=='boolean'))return false;
  if(requirements.length>count-1||requirements.some(([key,value])=>!/^([1-9][0-9]?)$/.test(key)||Number(key)>=count||!safeId(value)))return false;
  const entries=Object.entries(s.sectorMaps);
  if(entries.length>count||!Object.hasOwn(s.sectorMaps,s.sector)||entries.some(([key])=>!/^([1-9][0-9]?)$/.test(key)||Number(key)>count))return false;
  if(!validSectorMap(s.map,s.sector,s.seed,s.day,s))return false;
  for(const [key,map]of entries)if(map!==s.map&&!validSectorMap(map,Number(key),s.seed,s.day,s))return false;
  // JSON serialization duplicates the current chart; restore its shared reference.
  s.sectorMaps[s.sector]=s.map;
  return true;
}
function validSave(s) {
  if(!s||s.version!==1||!Number.isInteger(s.seed)||s.seed<0||s.seed>4294967295||!Number.isSafeInteger(s.nextId)||s.nextId<1||!s.ship||!s.map||!Array.isArray(s.items)||s.items.length>5000)return false;
  if(!['credits','scrap','hull','fuel','day','sector'].every(k=>Number.isFinite(s[k])&&s[k]>=0))return false;
  if(!['day','sector'].every(k=>Number.isSafeInteger(s[k])&&s[k]>=1)||s.credits>1e12||s.scrap>1e12)return false;
  if(typeof s.ship.name!=='string'||s.ship.name.length>80)return false;
  if(s.ship.color===undefined)s.ship.color='teal';
  if(typeof s.ship.color!=='string'||!Object.hasOwn(SHIP_COLORS,s.ship.color))return false;
  if(s.ship.configuration===undefined)s.ship.configuration='balanced';
  if(!Object.hasOwn(SHIP_CONFIGURATIONS,s.ship.configuration)||s.ship.gridWidth!==8||!Number.isInteger(s.ship.gridHeight)||!s.ship.upgrades)return false;
  if(!Object.keys(UPGRADES).every(k=>Number.isInteger(s.ship.upgrades[k])&&s.ship.upgrades[k]>=0&&s.ship.upgrades[k]<=UPGRADES[k].max))return false;
  const dimensions=configurationDimensions(s.ship.configuration,s.ship.upgrades.grid);
  if(s.ship.gridHeight!==dimensions.main.height)return false;
  if(!validCampaign(s))return false;
  const nodeIds=new Set(s.map.nodes.map(n=>n.id));
  const legacyCargo=s.cargo===undefined;
  if(legacyCargo)s.cargo={width:dimensions.cargo.width,height:dimensions.cargo.height,version:1};
  if(!s.cargo||s.cargo.version!==1||s.cargo.width!==dimensions.cargo.width||s.cargo.height!==dimensions.cargo.height)return false;
  if(s.pendingLoot===undefined)s.pendingLoot=[];
  if(!Array.isArray(s.pendingLoot)||s.pendingLoot.length>5000)return false;
  const ids=new Set();
  for(const item of s.items) {
    if(!safeId(item.id)||ids.has(item.id)||!knownType(item.type)||!normalizeItemInstance(item)||!Number.isInteger(item.rotation)||item.rotation<0||item.rotation>3)return false;
    ids.add(item.id);
    if(item.x===null&&item.y===null)continue;
    if(!canPlace(s,item,item.x,item.y,item.rotation,item.id))return false;
  }
  for(const item of s.pendingLoot){
    if(!safeId(item.id)||ids.has(item.id)||!knownType(item.type)||!normalizeItemInstance(item)||!Number.isInteger(item.rotation)||item.rotation<0||item.rotation>3||item.x!==null||item.y!==null)return false;
    if(item.cargoX!=null||item.cargoY!=null)return false;
    item.cargoX=null;item.cargoY=null;ids.add(item.id);
  }
  if(s.weaponBindings===undefined)s.weaponBindings={q:null,e:null,r:null,t:null};
  if(!s.weaponBindings||typeof s.weaponBindings!=='object'||Array.isArray(s.weaponBindings)||Object.keys(s.weaponBindings).some(key=>!WEAPON_SHORTCUTS.includes(key)))return false;
  const bound=new Set();
  for(const key of WEAPON_SHORTCUTS){
    const id=s.weaponBindings[key]??null;if(id!==null&&!safeId(id))return false;
    if(id!==null&&(!s.items.some(item=>item.id===id&&CATALOG[item.type].category==='weapon')||bound.has(id)))s.weaponBindings[key]=null;
    else {s.weaponBindings[key]=id;if(id!==null)bound.add(id);}
  }
  if(!legacyCargo&&!validCargoLayout(getCargoItems(s),getCargoSize(s)))return false;
  if(s.encounter&&(!nodeIds.has(s.encounter.nodeId)||s.encounter.nodeId!==s.map.currentId||!['combat','anomaly'].includes(s.map.nodes.find(n=>n.id===s.encounter.nodeId).type)||!Number.isInteger(s.encounter.danger)||s.encounter.danger<1||s.encounter.danger>5||![1,2].includes(s.encounter.bossCount)||!Number.isInteger(s.encounter.seed)))return false;
  if(s.encounter){
    if(s.encounter.sector!==undefined&&s.encounter.sector!==s.sector)return false;
    const target=s.map.nodes.find(node=>node.id===s.encounter.nodeId),info=getLocationInfo(s,target);
    s.encounter.sector=s.sector;s.encounter.difficulty=info.difficulty;s.encounter.enemyScale=info.enemyScale;s.encounter.rewardScale=info.rewardScale;
    if(target.finalBoss){
      if(s.campaign.finalBossDefeated)return false;
      s.encounter.finalBoss=true;s.encounter.majorBoss=true;s.encounter.danger=5;s.encounter.bossCount=1;
    }else if(s.encounter.finalBoss===true)return false;
  }
  if(!Array.isArray(s.log)||!s.log.every(e=>typeof e.message==='string'&&Number.isFinite(e.day)))s.log=[];
  if(!s.shops||typeof s.shops!=='object'||Array.isArray(s.shops))s.shops={};
  for(const [key,items] of Object.entries(s.shops))if(!Array.isArray(items)||items.length>5000||!items.every(i=>safeId(i.id)&&knownType(i.type)&&normalizeItemInstance(i)&&Number.isFinite(i.price)&&i.price>=0&&i.price<=1e8&&Number.isInteger(i.rotation)&&i.rotation>=0&&i.rotation<=3)||new Set(items.map(i=>i.id)).size!==items.length)delete s.shops[key];
  for(const items of Object.values(s.shops))for(const item of items){if(ids.has(item.id))return false;ids.add(item.id);}
  // Imported instances must not collide with any later purchased or looted item.
  const prefix=`i-${s.seed}-`;
  for(const id of ids)if(id.startsWith(prefix)&&/^\d+$/.test(id.slice(prefix.length)))s.nextId=Math.max(s.nextId,Number(id.slice(prefix.length))+1);
  if(!Number.isSafeInteger(s.nextId))return false;
  // Keep version-1 campaigns intact. The grant and stock migration each run once,
  // including imported exports, so selling the gift never causes a new gift.
  if(s.aiModuleGrant!==true){
    if(![...s.items,...s.pendingLoot].some(item=>CATALOG[item.type].category==='ai')&&s.pendingLoot.length<5000){
      queueLoot(s,instance(s,'ai_basic'));
      log(s,`舰载系统更新：获得${CATALOG.ai_basic.name}，请在收取窗口装入货仓。`);
    }
    s.aiModuleGrant=true;
  }
  // The unique weapon is granted once, through the normal visible collection flow.
  if(s.siegebeamGrant!==true){
    const hasGift=[...s.items,...s.pendingLoot].some(item=>item.type==='siegebeam');
    if(!hasGift&&s.pendingLoot.length<5000){
      queueLoot(s,instance(s,'siegebeam'));
      log(s,'舰载系统更新：获得专属高能粒子光矛，请在收取窗口装入货仓。');
    }
    s.siegebeamGrant=hasGift||s.pendingLoot.some(item=>item.type==='siegebeam');
  }
  if((s.shopCatalogVersion||0)<2){
    for(const [key,items] of Object.entries(s.shops)){
      let kind=key.split(':').at(-1);
      const canonical=/^(\d+):(n\d+):(\d+):npc:(.+)$/.exec(key);
      if(canonical){const [,sector,nodeId,day,npcId]=canonical;kind=resolveTrader({...s,sector:Number(sector),day:Number(day),encounter:null,map:{...s.map,currentId:nodeId}},npcId)?.kind;}
      const additions=kind==='standard'?['ai_basic','ai_tactical']:[];
      for(const type of additions)if(!items.some(item=>item.type===type))items.push({id:`shop-${key}-ai-${type}`,type,x:null,y:null,rotation:0,price:CATALOG[type].price});
    }
  }
  migrateShopCaches(s);
  if(legacyCargo){
    const cargo=getCargoItems(s),fit=packCargoPartial(cargo,getCargoSize(s)),byId=new Map(fit.placements.map(p=>[p.id,p])),overflow=new Set(fit.rejected.map(i=>i.id));
    for(const item of cargo)if(byId.has(item.id))Object.assign(item,byId.get(item.id));
    s.items=s.items.filter(item=>!overflow.has(item.id));
    for(const item of fit.rejected)queueLoot(s,item);
    if(overflow.size)log(s,`货仓更新：${overflow.size} 件旧物品等待整理，物品已保留，请选择装入或丢弃。`);
  }
  for(const [key,items]of Object.entries(s.shops)){
    const match=/^(\d+):(n\d+):(\d+):npc:(.+)$/.exec(key);if(!match)continue;
    const [,sector,nodeId,day,npcId]=match,context={...s,sector:Number(sector),day:Number(day),encounter:null,map:{...s.map,currentId:nodeId}},npc=resolveTrader(context,npcId);
    if(npc)fitShopCargo(items,npc);
  }
  s.hull=clamp(s.hull,1,computeStats(s).maxHull);s.maxFuel=12;s.fuel=clamp(s.fuel,0,12);s.victories=finite(s.victories);
  return true;
}
/** Validates JSON imports; restores optional metadata defaults in place. Never throws. */
export function validateState(state) {try{return validSave(state);}catch{return false;}}
export function loadGame() {try{const data=JSON.parse(globalThis.localStorage?.getItem(SAVE_KEY)||'null');return validateState(data)?data:null;}catch{return null;}}
