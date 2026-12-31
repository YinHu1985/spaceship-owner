/** Port contracts. An offer is identified by its origin, board cycle and kind.
 * Values and routes are derived from the chart, never trusted from an imported save. */
import { worldSteps } from './world-clock.js';
import { getSectorLinks, resolveLocation, sectorLocation, sectorMapId } from './world-links.js';
import { CATALOG } from './catalog.js';
import { hash } from './random.js';
import { getLocationInfo } from './campaign.js';
import { isLocationServiceAvailable } from './campaign-pressure.js';
import { getCommodityPrice, getStationProfile, stationDemandGoods } from './location-profiles.js';
import { NPC_REFRESH_STEPS } from './npcs.js';
import { canAllocateItems, createOwnedItem } from './item-instances.js';
import { getCargoItems, getCargoSize, findCargoPlacement } from './cargo.js';
import { bad, good, log } from './state-events.js';
import { chartDistances } from './routes.js';
import { getPatrolInfo } from './troops.js';
import { changeFactionStanding, FACTIONS } from './factions.js';
import { createInstance, closeInstance } from './instances.js';
import { getGateTarget } from './fixed-targets.js';
import { getReputation, changeReputation, assignmentLevel, assignmentPay, reputationTerms } from './reputation.js';

const cycleAt = state => Math.floor(worldSteps(state) / NPC_REFRESH_STEPS);
// Deadline weeks are inclusive. An express shipment still leaves time to
// detour, dock or recover from defeat. Other regular contracts stay open.
export const CONTRACT_TERMS = Object.freeze({
  freight:  {bonus:3, penalty:5, weeks:hops => Math.max(8,2*hops+4)},
  escort:   {bonus:3, penalty:3},
  purchase: {bonus:2, penalty:2},
  mission:  {bonus:6, penalty:8, weeks:() => 18},
  hunt:     {bonus:6, penalty:6, weeks:() => 18},
  bounty:   {bonus:8, penalty:0},
  liaison:  {bonus:4, penalty:4},
});
const crew = ['许冬', '孟遥', '路易斯', '安雅', '高岚', '阿米尔', '池澄', '尤里'];
const offerId = ({ sector, originId, cycle, kind, attempt }) =>
  [sector, originId, cycle, kind, ...(kind==='bounty'?[attempt]:[])].join(':');
const isExpedition = kind => kind==='mission' || kind==='hunt';
const closedEntry = kind => kind==='hunt' ? '清剿入口已关闭' : '勘测入口已关闭';
const isHunt = kind => kind==='hunt' || kind==='bounty';
const issuerFaction = node => node.ownerId==='federation'?'federation':'guild';

// An unsigned rank means an older, already accepted order. Rebuild its
// original route and fee, even if the captain has since gained a reputation.
function makeOffers(state, sector, originId, cycle, rank) {
  const issuer = resolveLocation(state, sectorLocation(sector, originId));
  if (!issuer) return [];
  const {map, node:origin} = issuer;
  const profile = getStationProfile(origin);
  if (!profile) return [];
  const seed = [state.seed, sector, originId, cycle].join(':');
  const choose = (list, key) => list[hash(seed + key) % list.length];
  const rotation = hash(seed+':grade')%5;
  const level = kind => assignmentLevel(rank,kind,rotation);
  // Low grades use the nearest candidates. Later jobs sample a more distant
  // band, while keeping enough routes available on a compact chart.
  function band(list,kind,width) {
    const start=rank?Math.floor(Math.max(0,list.length-width)*Math.max(0,level(kind)-2)/8):0;
    return list.slice(start,start+width);
  }
  const distances = chartDistances(map, originId);
  const ports = map.nodes.filter(n => n.id !== originId && getStationProfile(n) && distances.has(n.id))
    .sort((a, b) => distances.get(a.id) - distances.get(b.id));
  if (!ports.length) return [];
  const offers = [];
  function add(kind, details) {
    const record = { sector, originId, cycle, kind };
    const factionId = issuerFaction(origin);
    const title = kind === 'mission' ? '虫洞遗迹勘测' : kind === 'liaison' ? '转交商路情报' :
      kind === 'hunt' ? '清剿虫洞巢穴' :
      kind === 'escort' ? '护送勘测员' + details.passenger :
      (kind === 'freight' ? '运送' : '采购') + CATALOG[details.type].name;
    const terms = CONTRACT_TERMS[kind];
    const job={ ...record, id: offerId(record), origin, title, factionId, destinationSector:sector,
      successBonus:terms.bonus, failurePenalty:terms.penalty, ...details };
    if(rank) {
      const difficulty=level(kind);
      Object.assign(job,{rank,difficulty},reputationTerms(kind,difficulty,rank));
    }
    offers.push(job);
  }

  // Low-capital routes favour nearby ports. The posted fee is independent of cargo value.
  const destination = choose(band(ports,'freight',2), 'freight');
  const hops = distances.get(destination.id);
  const type = choose(profile.specialties, 'crate');
  const { rewardScale } = getLocationInfo({ ...state, sector }, origin);
  const fare = (amount,kind) => rank ? assignmentPay(amount,level(kind)) : 5 * Math.round(amount * rewardScale / 5);
  add('freight', { destination, hops, type,
    credits: fare(95 + 52 * hops + 16 * CATALOG[type].shape.length,'freight') });

  // Pair each survey stop with a drop-off. Keep the detour affordable on large charts.
  const drop = ports.find(port => port !== destination) || destination;
  const remaining = chartDistances(map, drop.id);
  const via = n => distances.get(n.id) + remaining.get(n.id);
  const sites = map.nodes.filter(n => ['salvage', 'anomaly', 'combat'].includes(n.type) &&
    !n.finalBoss && (!rank||!n.troops?.some(unit=>unit.id==='warden')) && distances.has(n.id)).sort((a, b) => via(a) - via(b));
  if (sites.length) {
    const site = choose(band(sites,'escort',3), 'survey');
    const base = 175 + 65 * via(site);
    const quotes = [fare(base,'escort'),fare(base+85,'escort')];
    add('escort', { destination: drop, site, passenger: choose(crew, 'crew'), hops: via(site),
      quotes, credits: quotes[Number(getPatrolInfo(state,site).eligible)] });
  }

  // Only request imports with a real local source. Even a non-specialist importer
  // pays less than its own shop charges, so accepting cannot create a local flip.
  const demand = stationDemandGoods(origin);
  const goods = ports.flatMap(source => getStationProfile(source).specialties
    .filter(key => !profile.specialties.includes(key)).map(type => ({ type, source })));
  const preferred = goods.filter(item => demand.includes(item.type));
  if (goods.length) {
    const imports=preferred.length ? preferred : goods;
    const order = choose(rank?band(imports,'purchase',3):imports, 'purchase');
    const sourcePrice = getCommodityPrice(order.source, order.type);
    const bid = getCommodityPrice(origin, order.type, 'sell');
    const ask = getCommodityPrice(origin, order.type);
    // On small maps the main supplier can be across a gate. Even a substitute
    // import should cover the proposed trip's purchase and beat the local bid.
    const margin=rank ? .08+.02*level('purchase') : .1;
    const credits = Math.min(ask - 1, Math.round(Math.max(sourcePrice, bid) * (1+margin)));
    if (credits > Math.max(sourcePrice, bid)) {
      add('purchase', { ...order, destination: origin, hops: 2 * distances.get(order.source.id),
        sourcePrice, credits });
    }
  }
  if (rank || state.campaign.config.ruleset === 'open') {
    add('mission',{ destination:origin, credits:fare(860,'mission'), hops:0 });
    if(rank)add('hunt',{destination:origin,credits:fare(1120,'hunt'),hops:0,targetName:'巢穴守军'});
    // Once the next chart has been explored its capital can post a relay.
    const next = getSectorLinks(state.campaign.config,sector).at(-1);
    const relay = next && resolveLocation(state,sectorLocation(next,'n0'));
    if (relay?.node.visited && getStationProfile(relay.node)) {
      add('liaison',{destination:relay.node,destinationSector:next,credits:fare(540,'liaison'),hops:0});
    }
  }
  return offers;
}

function loadPosition(state, type) {
  return findCargoPlacement(getCargoItems(state), getCargoSize(state), { type, rotation: 0 });
}

function eligibleCargo(state, type) {
  return getCargoItems(state).find(item => item.type === type && !item.untradeable && !item.protected);
}

/** A gate posts one permanent, one-time reward. The posting is tied to the
 * target, never to the current week or the captain's rank. A cancelled claim
 * receives a fresh attempt number; its old buttons cannot claim it again. */
function gateOffer(state,sector,origin,attempt) {
  const map=state.sectorMaps[sector];
  const site=getGateTarget(map,origin);
  if(!site)return null;
  const target=site.troops.find(unit=>unit.id==='warden');
  const difficulty=target.difficultyRule.enemy.base;
  const record={sector,originId:origin.id,cycle:0,kind:'bounty',attempt};
  const terms=CONTRACT_TERMS.bounty;
  return {...record,id:offerId(record),origin,destination:origin,destinationSector:sector,site,
    targetName:target.name,title:'剿灭'+target.name,factionId:issuerFaction(origin),
    fixed:true,defeated:target.defeats>0,difficulty,deadline:null,
    hops:chartDistances(map,origin.id).get(site.id)*2,credits:assignmentPay(1650,difficulty),
    successBonus:terms.bonus,failurePenalty:terms.penalty,...reputationTerms('bounty',difficulty)};
}

export function getGateBounty(state,gate) {
  if(!gate?.wardenId || state.map.instanceId || !state.map.nodes.includes(gate))return null;
  const prefix=`${state.sector}:${gate.id}:0:bounty:`;
  let attempt=0;
  for(const entry of state.contracts?.history??[]) {
    if(!entry.id.startsWith(prefix))continue;
    if(entry.status==='completed')return null;
    attempt++;
  }
  const posting=gateOffer(state,state.sector,gate,attempt);
  // An empty lair can only be used to settle a claim signed before the kill.
  if(posting?.defeated&&!state.contracts?.active.some(job=>job.id===posting.id))return null;
  return posting;
}

function previewOffer(state, offer) {
  const stocked = offer.kind === 'purchase' && !!eligibleCargo(state, offer.type);
  const placement = offer.kind === 'freight' ? loadPosition(state, offer.type) : null;
  return { ...offer, deadline:deadlineFor(offer,state.day), stocked, placement,
    full:offer.kind === 'freight' && !placement };
}

const deadlineFor = (offer,day) => {
  const terms = CONTRACT_TERMS[offer.kind];
  return terms.weeks ? day + terms.weeks(offer.hops) : null;
};

export function getContractBoard(state) {
  const cycle = cycleAt(state);
  const taken = new Set(state.contracts?.cycle === cycle ? state.contracts.taken : []);
  const available = !state.map.instanceId && isLocationServiceAvailable(state,'contracts') && !state.pendingLoot?.length;
  const gate=state.map.nodes.find(node=>node.id===state.map.currentId && node.type==='gate');
  if(gate) {
    const bounty=available && getGateBounty(state,gate);
    const claimed=bounty && state.contracts?.active.some(job=>job.id===bounty.id);
    return {offers:bounty&&!claimed?[bounty]:[],refreshIn:null};
  }
  const offers = available ? makeOffers(state, state.sector, state.map.currentId, cycle, getReputation(state).level)
    .filter(offer => {
      if (taken.has(offer.id)) return false;
      if (!isExpedition(offer.kind) || offer.originId==='n0' && !cycle) return true;
      // Both expeditions can coexist, but at least one is always available.
      const rotation=hash([state.seed,offer.sector,offer.originId,cycle,'rift'].join(':'))%3;
      return rotation===0 || offer.kind===(rotation===1?'hunt':'mission');
    }).map(offer => previewOffer(state, offer)) : [];
  return { offers, refreshIn: NPC_REFRESH_STEPS - worldSteps(state) % NPC_REFRESH_STEPS };
}

function resolveOffer(state, record) {
  const {sector,originId,cycle,kind,rank,attempt}=record;
  if(kind==='bounty') {
    const origin=resolveLocation(state,sectorLocation(sector,originId))?.node;
    return origin?gateOffer(state,sector,origin,attempt):null;
  }
  const offer=makeOffers(state,sector,originId,cycle,rank).find(offer => offer.kind===kind);
  if(offer && !rank) {
    const difficulty=getLocationInfo({...state,sector},offer.origin).difficulty;
    Object.assign(offer,{difficulty},reputationTerms(kind,difficulty,difficulty));
  }
  return offer;
}

function parcelFor(state,record) {
  return getCargoItems(state).find(item => item.id === record.parcelId && item.shipment && item.protected && item.untradeable);
}

function expiryReason(state,record,day) {
  if (record.deadline !== null && day > record.deadline) return '超过交付期限';
  if (isExpedition(record.kind) && !record.surveyed) {
    const site=state.instances?.records?.[record.instanceId];
    if(!site || site.closed || (site.expiresDay!==null && day>=site.expiresDay)) return closedEntry(record.kind);
  }
  return null;
}

// Contract settlement runs after the encounter clears. Copy only the fields
// that standing changes can write, leaving the live encounter untouched.
function copyForStandingChanges(state) {
  const factions=state.campaign.factions;
  return {...state,encounter:null,campaign:{...state.campaign,
    factions:{...factions,standing:{...factions.standing}}}};
}

// Arrival happens after weekly settlement. Project only the fields a patrol
// consults, without consuming a parcel, writing history or closing a chart.
export function projectContractStandings(state,day) {
  if(day<=state.day || !state.contracts?.active?.length) return state;
  let projected=state;
  for(const record of state.contracts.active) {
    if(!expiryReason(state,record,day))continue;
    if(projected===state)projected=copyForStandingChanges(state);
    changeFactionStanding(projected,record.factionId,-CONTRACT_TERMS[record.kind].penalty);
  }
  return projected;
}

function invalidReason(state,record,offer) {
  const expired=expiryReason(state,record,state.day);
  if (expired) return expired;
  if (!offer || record.destinationId !== offer.destination.id || record.destinationSector !== offer.destinationSector ||
    record.siteId && !record.surveyed && record.siteId !== offer.site?.id) return '任务目标已失效';
  if (record.kind === 'freight' && parcelFor(state,record)?.type !== offer.type) return '封存货物丢失';
  if (isExpedition(record.kind) && !record.surveyed) {
    const instance = state.instances?.records?.[record.instanceId];
    if (instance.contractId !== record.id ||
        !instance.map.nodes.some(node => node.id === 'n5')) return closedEntry(record.kind);
  }
  return null;
}

// Projection is read-only. An overdue record cannot be delivered even if the
// host has not yet applied the weekly expiry command.
function projectJob(state,record) {
  const offer = resolveOffer(state,record);
  if (!offer) return null;
  const cargo = offer.kind === 'purchase' ? eligibleCargo(state,offer.type) :
    offer.kind === 'freight' ? parcelFor(state,record) : null;
  const mission = offer.kind === 'mission';
  const expedition=isExpedition(offer.kind);
  const surveying = (offer.kind === 'escort' || mission) && !record.surveyed;
  const sourcing = offer.kind === 'purchase' && !cargo;
  const site = expedition ? state.instances?.records?.[record.instanceId]?.map.nodes.find(n=>n.id==='n5') : offer.site;
  const guard = offer.kind==='hunt' ? site?.troops?.find(unit=>unit.id==='hunt') : null;
  const defeated = guard ? guard.defeats>0 : offer.defeated;
  const hunting = isHunt(offer.kind) && !defeated;
  const needsEntry = expedition && (surveying||hunting) && state.map.mapId !== record.instanceId;
  const target = needsEntry ? offer.origin : surveying||hunting ? site : sourcing ? offer.source : offer.destination;
  if (!target) return null;
  const sector = surveying || sourcing ? record.sector : record.destinationSector;
  const targetMapId = expedition && (surveying||hunting) && !needsEntry ? record.instanceId : sectorMapId(sector);
  const present = state.map.mapId === targetMapId && state.map.currentId === target.id;
  const accessible = present && !invalidReason(state,record,offer) &&
    isLocationServiceAvailable(state,'contracts') && !state.pendingLoot?.length;
  return { ...offer, ...record, site, target, targetMapId, sector, originSector:record.sector, present,
    needsEntry, sourcing, surveying, hunting, ...(isHunt(offer.kind)?{defeated,targetName:guard?.name??offer.targetName}:{}), cargoId:cargo?.id,
    canSurvey:accessible && surveying && !needsEntry,
    canDeliver:accessible && !surveying && !hunting && !sourcing && (offer.kind !== 'freight' || !!cargo) };
}

export function getActiveContracts(state) {
  return (state.contracts?.active ?? []).map(record=>projectJob(state,record)).filter(Boolean);
}

export function getActiveContract(state,id) {
  if (id !== undefined) {
    const record = state.contracts?.active.find(job => job.id === id);
    return record ? projectJob(state,record) : null;
  }
  const jobs = getActiveContracts(state);
  return jobs.find(job=>job.canSurvey || job.canDeliver) ?? jobs.find(job=>job.present) ??
    jobs.find(job=>job.targetMapId===state.map.mapId) ?? jobs[0] ?? null;
}

function newRecord(job,day) {
  const { id, sector, originId, kind, cycle, credits, factionId, title, destinationSector } = job;
  return {id,sector,originId,kind,cycle,credits,factionId,title,destinationSector,
    ...(job.rank?{rank:job.rank,difficulty:job.difficulty}:{}),
    ...(kind==='bounty'?{attempt:job.attempt,difficulty:job.difficulty}:{}),
    destinationId:job.destination.id, ...(job.site ? {siteId:job.site.id} : {}),
    acceptedDay:day,deadline:deadlineFor(job,day)};
}

export function acceptContract(state,id) {
  const offer = getContractBoard(state).offers.find(job => job.id === id);
  if (!offer) return bad('这份委托已下架，请查看本港的新委托。');
  const active = newRecord(offer,state.day);
  const {kind,sector,originId} = offer;
  const cycle=cycleAt(state);
  if(kind==='bounty') {
    const target=offer.site.troops.find(t=>t.id==='warden');
    if(target.defeats)return bad('目标已被击破，悬赏已撤下。');
    target.alwaysVisible=true;
  }
  if (kind === 'freight') {
    if (offer.full) return bad('货仓放不下这批封存货物，请先整理货仓。');
    if (!canAllocateItems(state) || state.items.length >= 5000) return bad('无法分配货物编号。');
    const parcel = createOwnedItem(state,offer.type,null,null,offer.placement.rotation,{protected:true,untradeable:true});
    Object.assign(parcel,{cargoX:offer.placement.cargoX,cargoY:offer.placement.cargoY,shipment:true});
    active.parcelId = parcel.id;
    state.items.push(parcel);
  }
  if (isExpedition(kind)) {
    const result = createInstance(state,{kind:'mission',contractId:id,entry:sectorLocation(sector,originId),
      name:(kind==='hunt'?'清剿巢穴':'勘探基地')+' · 第 '+state.day+' 周',
      difficulty:offer.difficulty,hunt:kind==='hunt',
      duration:active.deadline-state.day+1});
    if (!result.ok) return result;
    active.instanceId = result.instance.id;
  }
  const board = state.contracts ??= {version:2,cycle,taken:[],active:[],history:[]};
  if (board.cycle !== cycle) { board.cycle = cycle; board.taken = []; }
  board.taken.push(id);
  board.active.push(active);
  const message = '已接取「' + offer.title + '」' + (active.deadline ? '，第 ' + active.deadline + ' 周结束前交付。' : '，无期限。');
  log(state,message);
  return good(message,{contractId:id});
}

export function surveySite(state,id) {
  const job = getActiveContract(state,id);
  if (!job?.canSurvey || job.id !== id) return bad('请先抵达勘测点，并处理当地遭遇。');
  state.contracts.active.find(record=>record.id===id).surveyed = true;
  const message = job.kind === 'mission' ? '遗迹数据已保存，返回委托港即可交付。' : job.passenger + '已采集完数据，请护送至目的港。';
  log(state,message);
  return good(message,{contractId:id});
}

function applyContractStanding(state,record,failed) {
  const {kind,factionId} = record;
  const terms = CONTRACT_TERMS[kind];
  const change = changeFactionStanding(state,factionId,failed ? -terms.penalty : terms.bonus);
  const difficulty=record.difficulty??resolveOffer(state,record)?.difficulty??1;
  const personal=reputationTerms(kind,difficulty,record.rank??difficulty);
  const reputationDelta=changeReputation(state,failed?-personal.reputationPenalty:personal.reputationBonus);
  return {delta:change.delta??0,difficulty,reputationDelta};
}

function settle(state,record,reason = '') {
  const {id,kind,title,factionId,parcelId,instanceId} = record;
  if(kind==='bounty') {
    const node=resolveLocation(state,sectorLocation(record.sector,record.siteId))?.node;
    const target=node?.troops?.find(t=>t.id==='warden');
    if(target)delete target.alwaysVisible;
  }
  if (parcelId) state.items = state.items.filter(item=>item.id!==parcelId || !item.shipment);
  if (instanceId) closeInstance(state,instanceId);
  const {delta,difficulty,reputationDelta}=applyContractStanding(state,record,!!reason);
  const credits = reason ? 0 : record.credits;
  state.credits += credits;
  const entry = {id,title,factionId,day:state.day,credits,reason,delta,difficulty,reputationDelta,status:reason?'failed':'completed'};
  const board = state.contracts;
  board.history.unshift(entry);
  board.active = board.active.filter(job=>job.id!==id);
  const changes=[[FACTIONS[factionId].name+'声望',delta],['个人声望',reputationDelta]]
    .filter(([,value])=>value).map(([label,value])=>label+' '+(value>0?'+':'')+value);
  const message = '「' + title + '」' + (reason ? '失败，' + reason : '已交付，获得 ' + credits + ' 信用点') +
    '。' + (changes.length?changes.join('，')+'。':'');
  log(state,message);
  return good(message,reason ? {failure:entry} : {income:{credits},contractPaid:true});
}

export function deliverContract(state,id) {
  const job = getActiveContract(state,id);
  if (!job?.canDeliver || job.id !== id) return bad('尚未满足这份委托的交付条件。');
  if (state.credits + job.credits > 1e12) return bad('信用点余额已达上限。');
  if (job.kind === 'purchase') state.items = state.items.filter(item => item.id !== job.cargoId);
  return settle(state,job);
}

export function cancelContract(state,id) {
  const record = state.contracts?.active.find(job=>job.id===id);
  if (!record || state.encounter || state.pendingLoot?.length) return bad('当前无法撤销这份委托。');
  return settle(state,record,'主动放弃');
}

// Only losing the designated fight ends a temporary hunt. An escape, a
// different encounter or a permanent gate bounty leaves the contract intact.
function huntTarget(state,encounter) {
  if(encounter?.troopId!=='hunt'||!state.map.instanceId)return null;
  return state.contracts?.active.find(record=>record.kind==='hunt'&&record.instanceId===state.map.instanceId);
}

export function previewHuntFailure(state) {
  const job=huntTarget(state,state.encounter);
  if(!job)return null;
  return {title:job.title,factionId:job.factionId,...applyContractStanding(copyForStandingChanges(state),job,true)};
}

export function failHunt(state,encounter) {
  if(state.encounter)return null;
  const job=huntTarget(state,encounter);
  return job?settle(state,job,'清剿目标战败'):null;
}

/** Called on the world turn boundary and when a mission instance is removed.
 * Each settlement removes its active record before another check can fire. */
export function checkContractFailures(state) {
  const failures=[];
  if (state.encounter) return failures;
  for (const record of state.contracts?.active ?? []) {
    const reason = invalidReason(state,record,resolveOffer(state,record));
    if (reason) failures.push(settle(state,record,reason).failure);
  }
  return failures;
}

const idPattern = /^[1-9]\d?:n\d+:\d+:(purchase|freight|escort|mission|liaison|hunt|bounty:(?:0|[1-9]\d*))$/;
const validDay = (day,state) => Number.isSafeInteger(day) && day >= 1 && day <= state.day;
const validLevel = n => Number.isInteger(n)&&n>=1&&n<=10;
const list = value => Array.isArray(value) && value.length === Object.keys(value).length;

function migrateBoard(state,board) {
  if (board.version !== undefined) return board.version === 2;
  const old = board.active;
  if (old === null) board.active = [];
  else {
    if (!old || old.cycle !== board.cycle || !board.taken.includes(offerId(old)) ||
        !['purchase','escort','freight'].includes(old.kind)) return false;
    const offer = resolveOffer(state,old);
    if (!offer) return false;
    const active = newRecord(offer,Math.max(1,old.cycle*NPC_REFRESH_STEPS+1));
    // Orders accepted before deadlines existed retain their original terms.
    Object.assign(active,{legacy:true,deadline:null});
    if (old.surveyed !== undefined) active.surveyed = old.surveyed;
    if (old.parcelId !== undefined) active.parcelId = old.parcelId;
    board.active = [active];
  }
  board.version = 2;
  board.history = [];
  return true;
}

function validHistory(entry,state) {
  return entry && typeof entry.id === 'string' && idPattern.test(entry.id) &&
    (entry.difficulty===undefined && entry.reputationDelta===undefined ||
      validLevel(entry.difficulty) && Number.isInteger(entry.reputationDelta) && Math.abs(entry.reputationDelta)<=100 &&
      (entry.status==='completed'?entry.reputationDelta>=0:entry.reputationDelta<=0)) &&
    typeof entry.title === 'string' && entry.title.length <= 120 && validDay(entry.day,state) &&
    ['guild','federation'].includes(entry.factionId) && Number.isInteger(entry.delta) && Math.abs(entry.delta)<=100 &&
    typeof entry.reason === 'string' && entry.reason.length<=100 &&
    (entry.status === 'failed' && entry.credits === 0 && entry.reason && entry.delta <= 0 ||
      entry.status === 'completed' && !entry.reason && Number.isSafeInteger(entry.credits) && entry.credits > 0 && entry.delta >= 0);
}

export function validContractState(state) {
  const board = state.contracts;
  // A quest reveals this one troop, not its system or other troops. The
  // marker and the signed order must survive a save as one unit.
  const marked=new Set();
  for(const [sector,map] of Object.entries(state.sectorMaps)) {
    for(const node of map.nodes) {
      if(node.troops?.some(t=>t.id==='warden' && t.alwaysVisible))marked.add(sector+':'+node.id);
    }
  }
  const parcels = new Map(state.items.filter(item => item.shipment !== undefined).map(item=>[item.id,item]));
  if (state.pendingLoot.some(item => item.shipment !== undefined)) return false;
  if (board === undefined) return !parcels.size&&!marked.size;
  if (!board || !Number.isSafeInteger(board.cycle) || board.cycle < 0 || board.cycle > cycleAt(state) ||
      !list(board.taken) || !board.taken.length || new Set(board.taken).size !== board.taken.length) return false;
  for (const id of board.taken) {
    if (typeof id !== 'string' || !idPattern.test(id)) return false;
    const [sector,originId,cycle,kind] = id.split(':');
    const issuer=resolveLocation(state,sectorLocation(Number(sector),originId));
    if (!issuer) return false;
    if(kind==='bounty') {
      if(cycle!=='0'||!getGateTarget(issuer.map,issuer.node))return false;
    } else if(cycle!==String(board.cycle)||!getStationProfile(issuer.node))return false;
  }
  if (!migrateBoard(state,board) || !list(board.active) || !list(board.history)) return false;
  const ids = new Set(),attempts=new Map();
  for (const entry of [...board.history].reverse()) {
    if (!validHistory(entry,state) || ids.has(entry.id)) return false;
    const cycle = Number(entry.id.split(':')[2]);
    if (cycle > board.cycle || cycle === board.cycle && !board.taken.includes(entry.id)) return false;
    if(entry.id.includes(':bounty:')) {
      const [sector,gate,,,attempt]=entry.id.split(':');
      const key=sector+':'+gate;
      if(cycle!==0||Number(attempt)!==(attempts.get(key)??0))return false;
      const target=resolveLocation(state,sectorLocation(Number(sector),gate));
      const posting=target&&gateOffer(state,Number(sector),target.node,Number(attempt));
      if(!posting || entry.difficulty!==posting.difficulty || entry.status==='completed'&&
          (!posting.defeated || entry.credits!==posting.credits))return false;
      attempts.set(key,entry.status==='completed'?-1:Number(attempt)+1);
    }
    ids.add(entry.id);
  }
  for (const record of board.active) {
    if (!record || !Number.isSafeInteger(record.cycle) || record.cycle < 0 || record.cycle > board.cycle ||
        !Number.isInteger(record.sector) || !validDay(record.acceptedDay,state) ||
        record.id !== offerId(record) || !idPattern.test(record.id) || ids.has(record.id) ||
        record.cycle === board.cycle && !board.taken.includes(record.id)) return false;
    ids.add(record.id);
    const fixed=record.kind==='bounty';
    if(fixed) {
      if(record.cycle!==0||record.attempt!==(attempts.get(record.sector+':'+record.originId)??0)||
          record.rank!==undefined||!validLevel(record.difficulty)||!marked.delete(record.sector+':'+record.siteId))return false;
    } else if(record.attempt!==undefined || (record.rank===undefined ?
        record.difficulty!==undefined || record.kind==='hunt' : !validLevel(record.rank)||!validLevel(record.difficulty)))return false;
    const offer = resolveOffer(state,record);
    // A patrol can be posted or withdrawn after signing. Validate the original
    // escort fee against both legitimate quotes without repricing it.
    if (!offer || record.difficulty!==undefined && record.difficulty!==offer.difficulty ||
        record.title !== offer.title || record.factionId !== offer.factionId ||
        record.destinationId !== offer.destination.id || record.destinationSector !== offer.destinationSector ||
        record.siteId !== offer.site?.id || !(offer.quotes ?? [offer.credits]).includes(record.credits)) return false;
    if (record.legacy !== undefined && (record.legacy !== true || record.rank || !['purchase','freight','escort'].includes(record.kind))) return false;
    if (!record.legacy && !fixed && cycleAt({...state,day:record.acceptedDay}) !== record.cycle) return false;
    if (record.deadline !== (record.legacy ? null : deadlineFor(offer,record.acceptedDay))) return false;
    if (record.surveyed !== undefined && (!['escort','mission'].includes(record.kind) || record.surveyed !== true)) return false;
    if (isExpedition(record.kind)) {
      const instance = state.instances?.records?.[record.instanceId];
      if (!/^instance:[1-9]\d*$/.test(record.instanceId) || !instance && !record.surveyed ||
          instance && (instance.kind !== 'mission' || instance.contractId !== record.id ||
            !!instance.hunt !== (record.kind==='hunt') || instance.difficulty!==record.difficulty ||
            instance.entry.mapId !== sectorMapId(record.sector) || instance.entry.nodeId !== record.originId)) return false;
    } else if (record.instanceId !== undefined) return false;
    if (record.kind !== 'freight') {
      if (record.parcelId !== undefined) return false;
      continue;
    }
    const parcel = parcels.get(record.parcelId);
    if (parcel?.shipment !== true || !parcel.protected || !parcel.untradeable || parcel.type !== offer.type ||
        parcel.x !== null || parcel.y !== null) return false;
    parcels.delete(record.parcelId);
  }
  return !parcels.size && !marked.size;
}
