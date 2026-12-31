/** The driven ship lives in the active campaign slots. Each parked ship owns
 * only its installed modules, hull damage, upgrades and key assignments.
 * Loose goods travel with the player and are never copied into the reserves. */
import { HULL_TYPES } from './hull-types.js';
import { SHIP_NAME_POOL, SHIP_COLORS } from './ship-identity.js';
import { hullDimensions } from './ship-config.js';
import { starterLayout } from './starter-layout.js';
import { computeStats } from './ship-stats.js';
import { getCargoItems } from './cargo.js';
import { countHullParts, spendHullParts } from './special-storage.js';
import { createOwnedItem, canAllocateItems } from './item-instances.js';
import { hasPendingLoot, good, bad, log } from './state-events.js';
import { isDocked } from './location-access.js';
import { isLocationServiceAvailable } from './campaign-pressure.js';
import { MAX_ESCORTS, partSources } from './fleet-rules.js';
import { getBattleFormation } from './fleet-formation.js';
import { rememberInvestigationSignals } from './intel.js';
import { rng } from './random.js';
export { MAX_ESCORTS } from './fleet-rules.js';

export function dockRestriction(state, action, service='yard') {
  if(state.encounter)return '遭遇期间无法'+action+'，请先完成战斗或逃离。';
  if(!isDocked(state))
    return '请先停靠空间站，再'+action+'。';
  if(hasPendingLoot(state))return '请先处理待收取物品，再'+action+'。';
  if(!isLocationServiceAvailable(state,service))return service==='repair'?'本港暂停维修服务。':'本港暂停船坞服务。';
  return '';
}

function activeRecord(state) {
  const {ship,hull,items,weaponBindings}=state;
  return {ship,hull,items:items.filter(i=>i.x!==null),weaponBindings};
}
function reserve(state,id) {
  return state.fleet.ships.find(s=>s.ship.id===id);
}
function roster(state) {
  return state.fleet.wingIds.map(id=>reserve(state,id)).filter(Boolean);
}
export function getFleet(state) {
  return [activeRecord(state),...state.fleet.ships].map((s,i)=>({
    ...s,stats:computeStats(s),flagship:i===0,deployed:state.fleet.wingIds.includes(s.ship.id),
  }));
}
export function getBattleEscorts(state) {
  return roster(state).map(s=>({ship:{...s.ship,upgrades:{...s.ship.upgrades}},hull:s.hull,stats:computeStats(s)}));
}

export function getShipOffer(state,key) {
  if(typeof key!=='string'||!Object.hasOwn(HULL_TYPES,key))return {ok:false,reason:'未知舰型。'};
  const credits=3800,parts=3,ownedParts=countHullParts(state,key),name=HULL_TYPES[key].name;
  const moduleCount=starterLayout(key).length;
  const reason=dockRestriction(state,'购买舰船')||
    (ownedParts<parts?`${name}回收零件不足，还差 ${parts-ownedParts} 个。`:
    state.credits<credits?'信用点不足。':
    !canAllocateItems(state,moduleCount)||!Number.isSafeInteger(state.fleet.nextId+1)?'无法分配舰船或装备编号。':'');
  return {key,name,credits,parts,ownedParts,moduleCount,sources:partSources(key),ok:!reason,reason};
}

export function buyShip(state,key) {
  const offer=getShipOffer(state,key);
  if(!offer.ok)return bad(offer.reason);
  if(!spendHullParts(state,key,offer.parts))return bad('舰船零件不足，请重新确认。');
  const fleet=state.fleet, serial=fleet.nextId,random=rng(`${state.seed}:fleet:${serial}`);
  const used=new Set([state.ship.name,...fleet.ships.map(s=>s.ship.name)]);
  const available=SHIP_NAME_POOL.filter(name=>!used.has(name));
  const name=available[Math.floor(random()*available.length)]||'远征-'+serial;
  const colors=Object.keys(SHIP_COLORS).filter(c=>c!==state.ship.color);
  const color=colors[Math.floor(random()*colors.length)];
  const {main}=hullDimensions(key);
  const ship={id:'ship-'+serial,hullType:key,name,color,
    gridWidth:main.width,gridHeight:main.height,upgrades:{hull:0,grid:0,scanner:0,ability:0}};
  const items=starterLayout(key).map(args=>createOwnedItem(state,...args));
  fleet.ships.push({ship,hull:120,items,weaponBindings:{q:null,e:null,r:null,t:null}});
  fleet.nextId++;
  state.credits-=offer.credits;
  const message=`${name}号（${offer.name}）已加入舰队，配备标准舰装。`;
  log(state,message);
  return good(message,{shipId:ship.id});
}

export function getFlagshipInfo(state,id) {
  const target=reserve(state,id);
  if(!target)return {ok:false,reason:id===state.ship.id?'当前旗舰':'未找到这艘舰船。'};
  const reason=dockRestriction(state,'更换旗舰');
  return {ok:!reason,reason};
}

export function pilotShip(state,id) {
  const info=getFlagshipInfo(state,id);
  if(!info.ok)return bad(info.reason);
  const {ships,wingIds}=state.fleet;
  const index=ships.findIndex(entry=>entry.ship.id===id);
  const target=ships[index],cargo=getCargoItems(state);
  const slot=wingIds.indexOf(id);
  rememberInvestigationSignals(state);
  if(slot!==-1)wingIds[slot]=state.ship.id;
  ships[index]=activeRecord(state);
  state.ship=target.ship;state.hull=target.hull;
  state.items=[...target.items,...cargo];
  rememberInvestigationSignals(state);
  state.weaponBindings=target.weaponBindings;
  for(const key of Object.keys(state.weaponBindings)){
    if(!state.items.some(i=>i.id===state.weaponBindings[key]))state.weaponBindings[key]=null;
  }
  const message=`已驾驶${state.ship.name}号，${slot<0?'原旗舰转入待命。':'原旗舰加入护航。'}`;
  log(state,message);
  return good(message,{shipId:id});
}

export function getEscortInfo(state,id) {
  const {wingIds}=state.fleet;
  const deployed=wingIds.includes(id);
  const reason=dockRestriction(state,'调整编队')||
    (!reserve(state,id)?'只能选择待命舰船。':
      !deployed&&wingIds.length>=MAX_ESCORTS?`护航位已满，最多编入 ${MAX_ESCORTS} 艘僚舰。`:'');
  return {ok:!reason,reason,deployed};
}

export function toggleEscort(state,id) {
  const info=getEscortInfo(state,id);
  if(!info.ok)return bad(info.reason);
  const ids=state.fleet.wingIds;
  if(info.deployed)ids.splice(ids.indexOf(id),1);
  else ids.push(id);
  const message=reserve(state,id).ship.name+'号已'+(info.deployed?'撤出编队。':'加入护航。');
  log(state,message);
  return good(message,{deployed:!info.deployed});
}

/** A placement may enlist a reserve, never remove or displace a deployed ship. */
export function deployEscortAt(state,id,cell) {
  if(state.fleet.wingIds.includes(id))return bad('该舰已在编队中。');
  if(!Number.isInteger(cell)||cell<0||cell>=9||getBattleFormation(state).some(o=>o.cell===cell))
    return bad('请选择空的阵位。');
  const result=toggleEscort(state,id);
  if(!result.ok)return result;
  const orders=state.fleet.orders??={};
  orders[id]={tactic:'free',abilityMode:'auto',...orders[id],cell};
  return result;
}

// Round each ship's bill before summing, just as for separate repairs.
function repairQuote(state,targets) {
  const ships=targets.map(target=>{
    const maxHull=computeStats(target).maxHull;
    return {ship:target.ship,hull:target.hull,maxHull,cost:Math.ceil(Math.max(0,maxHull-target.hull)*1.3)};
  });
  const cost=ships.reduce((sum,entry)=>sum+entry.cost,0);
  const count=ships.filter(entry=>entry.cost>0).length;
  const blocked=dockRestriction(state,'维修舰船','repair');
  const reason=blocked||(!count?'舰体状态完好，无需维修。':cost>state.credits?'信用点不足。':'');
  return {ships,count,cost,blocked,reason,ok:!reason};
}

export function getFleetRepairInfo(state) {
  return repairQuote(state,[state,...state.fleet.ships]);
}

function applyRepairs(state,targets) {
  const {ok,reason,ships,cost,count}=repairQuote(state,targets);
  if(!ok)return bad(reason);
  state.credits-=cost;
  ships.forEach((entry,index)=>{if(entry.cost)targets[index].hull=entry.maxHull;});
  const subject=targets.length===1?ships[0].ship.name+'号':`舰队 ${count} 艘舰船`;
  const message=`${subject}维修完成，支付 ${cost} 信用点。`;
  log(state,message);
  return good(message,{cost,count});
}

export function repairShip(state,id) {
  const target=id===state.ship.id?state:reserve(state,id);
  return target?applyRepairs(state,[target]):bad('未找到这艘舰船。');
}

export function repairAllShips(state) {
  return applyRepairs(state,[state,...state.fleet.ships]);
}

// Apply damage only after the parent encounter has committed its settlement.
// Lost escorts are towed home with their installed equipment still on board.
export function settleEscorts(state,result) {
  if(!Array.isArray(result.escorts))return [];
  const notes=[];
  for(const entry of roster(state)){
    const end=result.escorts.find(e=>e?.shipId===entry.ship.id);
    if(!Number.isFinite(end?.hull))continue;
    const stats=computeStats(entry);
    const lost=end.hull<=0;
    entry.hull=lost?1:Math.max(1,Math.min(stats.maxHull,Math.round(end.hull)+(result.victory&&!result.escaped?stats.repair:0)));
    if(lost)state.fleet.wingIds=state.fleet.wingIds.filter(id=>id!==entry.ship.id);
    notes.push({name:entry.ship.name,lost,hull:entry.hull,maxHull:stats.maxHull});
  }
  return notes;
}
