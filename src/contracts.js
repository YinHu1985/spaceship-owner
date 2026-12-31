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

const cycleAt = state => Math.floor(worldSteps(state) / NPC_REFRESH_STEPS);
// Deadline weeks are inclusive. An express shipment still leaves time to
// detour, dock or recover from defeat. Other regular contracts stay open.
export const CONTRACT_TERMS = Object.freeze({
  freight:  {bonus:3, penalty:5, weeks:hops => Math.max(8,2*hops+4)},
  escort:   {bonus:3, penalty:3},
  purchase: {bonus:2, penalty:2},
  mission:  {bonus:6, penalty:8, weeks:() => 18},
  liaison:  {bonus:4, penalty:4},
});
const crew = ['许冬', '孟遥', '路易斯', '安雅', '高岚', '阿米尔', '池澄', '尤里'];
const offerId = ({ sector, originId, cycle, kind }) => [sector, originId, cycle, kind].join(':');

function makeOffers(state, sector, originId, cycle) {
  const issuer = resolveLocation(state, sectorLocation(sector, originId));
  if (!issuer) return [];
  const {map, node:origin} = issuer;
  const profile = getStationProfile(origin);
  if (!profile) return [];
  const seed = [state.seed, sector, originId, cycle].join(':');
  const choose = (list, key) => list[hash(seed + key) % list.length];
  const distances = chartDistances(map, originId);
  const ports = map.nodes.filter(n => n.id !== originId && getStationProfile(n) && distances.has(n.id))
    .sort((a, b) => distances.get(a.id) - distances.get(b.id));
  if (!ports.length) return [];
  const offers = [];
  function add(kind, details) {
    const record = { sector, originId, cycle, kind };
    const factionId = origin.ownerId === 'federation' ? 'federation' : 'guild';
    const title = kind === 'mission' ? '虫洞遗迹勘测' : kind === 'liaison' ? '转交商路情报' :
      kind === 'escort' ? '护送勘测员' + details.passenger :
      (kind === 'freight' ? '运送' : '采购') + CATALOG[details.type].name;
    const terms = CONTRACT_TERMS[kind];
    offers.push({ ...record, id: offerId(record), origin, title, factionId, destinationSector:sector,
      successBonus:terms.bonus, failurePenalty:terms.penalty, ...details });
  }

  // Low-capital routes favour nearby ports. The posted fee is independent of cargo value.
  const destination = choose(ports.slice(0, 2), 'freight');
  const hops = distances.get(destination.id);
  const type = choose(profile.specialties, 'crate');
  const { rewardScale } = getLocationInfo({ ...state, sector }, origin);
  const fare = amount => 5 * Math.round(amount * rewardScale / 5);
  add('freight', { destination, hops, type,
    credits: fare(95 + 52 * hops + 16 * CATALOG[type].shape.length) });

  // Pair each survey stop with a drop-off. Keep the detour affordable on large charts.
  const drop = ports.find(port => port !== destination) || destination;
  const remaining = chartDistances(map, drop.id);
  const via = n => distances.get(n.id) + remaining.get(n.id);
  const sites = map.nodes.filter(n => ['salvage', 'anomaly', 'combat'].includes(n.type) &&
    !n.finalBoss && distances.has(n.id)).sort((a, b) => via(a) - via(b));
  if (sites.length) {
    const site = choose(sites.slice(0, 3), 'survey');
    const base = 175 + 65 * via(site);
    const quotes = [fare(base),fare(base+85)];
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
    const order = choose(preferred.length ? preferred : goods, 'purchase');
    const sourcePrice = getCommodityPrice(order.source, order.type);
    const bid = getCommodityPrice(origin, order.type, 'sell');
    const ask = getCommodityPrice(origin, order.type);
    // On small maps the main supplier can be across a gate. Even a substitute
    // import should cover the proposed trip's purchase and beat the local bid.
    const credits = Math.min(ask - 1, Math.round(Math.max(sourcePrice, bid) * 1.1));
    if (credits > Math.max(sourcePrice, bid)) {
      add('purchase', { ...order, destination: origin, hops: 2 * distances.get(order.source.id),
        sourcePrice, credits });
    }
  }
  if (state.campaign.config.ruleset === 'open') {
    add('mission',{ destination:origin, credits:fare(860), hops:0 });
    // Once the next chart has been explored its capital can post a relay.
    const next = getSectorLinks(state.campaign.config,sector).at(-1);
    const relay = next && resolveLocation(state,sectorLocation(next,'n0'));
    if (relay?.node.visited && getStationProfile(relay.node)) {
      add('liaison',{destination:relay.node,destinationSector:next,credits:fare(540),hops:0});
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

/** The issuer quotes the chart's base difficulty. Occupation is a separate navigation risk. */
function previewOffer(state, offer) {
  const stocked = offer.kind === 'purchase' && !!eligibleCargo(state, offer.type);
  const targets = [offer.destination, offer.source, offer.site].filter(Boolean);
  const difficulty = Math.max(...targets.map(node => getLocationInfo(
    node === offer.destination ? {...state,sector:offer.destinationSector} : state,node).difficulty));
  const placement = offer.kind === 'freight' ? loadPosition(state, offer.type) : null;
  return { ...offer, deadline:deadlineFor(offer,state.day), difficulty, stocked, placement,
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
  const offers = available ? makeOffers(state, state.sector, state.map.currentId, cycle)
    .filter(offer => {
      if (taken.has(offer.id)) return false;
      // The open-world board varies by port and cycle. Preserve the established
      // AI opening and always keep the first expedition available at home.
      if (state.campaign.config.ruleset !== 'open' || offer.originId === 'n0' && !cycle) return true;
      return hash(state.seed + ':' + offer.id) % 5 !== 0;
    }).map(offer => previewOffer(state, offer)) : [];
  return { offers, refreshIn: NPC_REFRESH_STEPS - worldSteps(state) % NPC_REFRESH_STEPS };
}

function resolveOffer(state, record) {
  return makeOffers(state, record.sector, record.originId, record.cycle).find(offer => offer.kind === record.kind);
}

function parcelFor(state,record) {
  return getCargoItems(state).find(item => item.id === record.parcelId && item.shipment && item.protected && item.untradeable);
}

function expiryReason(state,record,day) {
  if (record.deadline !== null && day > record.deadline) return '超过交付期限';
  if (record.kind==='mission' && !record.surveyed) {
    const site=state.instances?.records?.[record.instanceId];
    if(!site || site.closed || (site.expiresDay!==null && day>=site.expiresDay)) return '勘测入口已关闭';
  }
  return null;
}

// Arrival happens after weekly settlement. Project only the fields a patrol
// consults, without consuming a parcel, writing history or closing a chart.
export function projectContractStandings(state,day) {
  if(day<=state.day || !state.contracts?.active?.length) return state;
  let projected=state;
  for(const record of state.contracts.active) {
    if(!expiryReason(state,record,day))continue;
    if(projected===state) {
      const factions=state.campaign.factions;
      projected={...state,encounter:null,campaign:{...state.campaign,
        factions:{...factions,standing:{...factions.standing}}}};
    }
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
  if (record.kind === 'mission' && !record.surveyed) {
    const instance = state.instances?.records?.[record.instanceId];
    if (instance.contractId !== record.id ||
        !instance.map.nodes.some(node => node.id === 'n5')) return '勘测入口已关闭';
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
  const surveying = (offer.kind === 'escort' || mission) && !record.surveyed;
  const sourcing = offer.kind === 'purchase' && !cargo;
  const site = mission ? state.instances?.records?.[record.instanceId]?.map.nodes.find(n=>n.id==='n5') : offer.site;
  const needsEntry = mission && surveying && state.map.mapId !== record.instanceId;
  const target = needsEntry ? offer.origin : surveying ? site : sourcing ? offer.source : offer.destination;
  if (!target) return null;
  const sector = surveying || sourcing ? record.sector : record.destinationSector;
  const targetMapId = mission && surveying && !needsEntry ? record.instanceId : sectorMapId(sector);
  const present = state.map.mapId === targetMapId && state.map.currentId === target.id;
  const accessible = present && !invalidReason(state,record,offer) &&
    isLocationServiceAvailable(state,'contracts') && !state.pendingLoot?.length;
  return { ...offer, ...record, site, target, targetMapId, sector, originSector:record.sector, present,
    needsEntry, sourcing, surveying, cargoId:cargo?.id,
    canSurvey:accessible && surveying && !needsEntry,
    canDeliver:accessible && !surveying && !sourcing && (offer.kind !== 'freight' || !!cargo) };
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
    destinationId:job.destination.id, ...(job.site ? {siteId:job.site.id} : {}),
    acceptedDay:day,deadline:deadlineFor(job,day)};
}

export function acceptContract(state,id) {
  const offer = getContractBoard(state).offers.find(job => job.id === id);
  if (!offer) return bad('这份委托已下架，请查看本港的新委托。');
  const active = newRecord(offer,state.day);
  const {kind,cycle,sector,originId} = offer;
  if (kind === 'freight') {
    if (offer.full) return bad('货仓放不下这批封存货物，请先整理货仓。');
    if (!canAllocateItems(state) || state.items.length >= 5000) return bad('无法分配货物编号。');
    const parcel = createOwnedItem(state,offer.type,null,null,offer.placement.rotation,{protected:true,untradeable:true});
    Object.assign(parcel,{cargoX:offer.placement.cargoX,cargoY:offer.placement.cargoY,shipment:true});
    active.parcelId = parcel.id;
    state.items.push(parcel);
  }
  if (kind === 'mission') {
    const result = createInstance(state,{kind:'mission',contractId:id,entry:sectorLocation(sector,originId),
      name:'勘探基地 · 第 '+state.day+' 周',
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

function settle(state,record,reason = '') {
  const {id,kind,title,factionId,parcelId,instanceId} = record;
  const terms = CONTRACT_TERMS[kind];
  if (parcelId) state.items = state.items.filter(item=>item.id!==parcelId || !item.shipment);
  if (instanceId) closeInstance(state,instanceId);
  const change = changeFactionStanding(state,factionId,reason ? -terms.penalty : terms.bonus);
  const delta = change.delta ?? 0;
  const credits = reason ? 0 : record.credits;
  state.credits += credits;
  const entry = {id,title,factionId,day:state.day,credits,reason,delta,status:reason?'failed':'completed'};
  const board = state.contracts;
  board.history.unshift(entry);
  board.active = board.active.filter(job=>job.id!==id);
  const message = '「' + title + '」' + (reason ? '失败，' + reason : '已交付，获得 ' + credits + ' 信用点') +
    '。' + FACTIONS[factionId].name + '声望 ' + (delta>0?'+':'') + delta + '。';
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

const idPattern = /^[1-9]\d?:n\d+:\d+:(purchase|freight|escort|mission|liaison)$/;
const validDay = (day,state) => Number.isSafeInteger(day) && day >= 1 && day <= state.day;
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
    typeof entry.title === 'string' && entry.title.length <= 120 && validDay(entry.day,state) &&
    ['guild','federation'].includes(entry.factionId) && Number.isInteger(entry.delta) && Math.abs(entry.delta)<=100 &&
    typeof entry.reason === 'string' && entry.reason.length<=100 &&
    (entry.status === 'failed' && entry.credits === 0 && entry.reason && entry.delta <= 0 ||
      entry.status === 'completed' && !entry.reason && Number.isSafeInteger(entry.credits) && entry.credits > 0 && entry.delta >= 0);
}

export function validContractState(state) {
  const board = state.contracts;
  const parcels = new Map(state.items.filter(item => item.shipment !== undefined).map(item=>[item.id,item]));
  if (state.pendingLoot.some(item => item.shipment !== undefined)) return false;
  if (board === undefined) return !parcels.size;
  if (!board || !Number.isSafeInteger(board.cycle) || board.cycle < 0 || board.cycle > cycleAt(state) ||
      !list(board.taken) || !board.taken.length || new Set(board.taken).size !== board.taken.length) return false;
  for (const id of board.taken) {
    if (typeof id !== 'string' || !idPattern.test(id)) return false;
    const [sector,originId,cycle] = id.split(':');
    if (cycle !== String(board.cycle) ||
        !getStationProfile(resolveLocation(state,sectorLocation(Number(sector),originId))?.node)) return false;
  }
  if (!migrateBoard(state,board) || !list(board.active) || !list(board.history)) return false;
  const ids = new Set();
  for (const entry of board.history) {
    if (!validHistory(entry,state) || ids.has(entry.id)) return false;
    const cycle = Number(entry.id.split(':')[2]);
    if (cycle > board.cycle || cycle === board.cycle && !board.taken.includes(entry.id)) return false;
    ids.add(entry.id);
  }
  for (const record of board.active) {
    if (!record || !Number.isSafeInteger(record.cycle) || record.cycle < 0 || record.cycle > board.cycle ||
        !Number.isInteger(record.sector) || !validDay(record.acceptedDay,state) ||
        record.id !== offerId(record) || !idPattern.test(record.id) || ids.has(record.id) ||
        record.cycle === board.cycle && !board.taken.includes(record.id)) return false;
    ids.add(record.id);
    const offer = resolveOffer(state,record);
    // A patrol can be posted or withdrawn after signing. Validate the original
    // escort fee against both legitimate quotes without repricing it.
    if (!offer || record.title !== offer.title || record.factionId !== offer.factionId ||
        record.destinationId !== offer.destination.id || record.destinationSector !== offer.destinationSector ||
        record.siteId !== offer.site?.id || !(offer.quotes ?? [offer.credits]).includes(record.credits)) return false;
    if (record.legacy !== undefined && (record.legacy !== true || ['mission','liaison'].includes(record.kind))) return false;
    if (!record.legacy && cycleAt({...state,day:record.acceptedDay}) !== record.cycle) return false;
    if (record.deadline !== (record.legacy ? null : deadlineFor(offer,record.acceptedDay))) return false;
    if (record.surveyed !== undefined && (!['escort','mission'].includes(record.kind) || record.surveyed !== true)) return false;
    if (record.kind === 'mission') {
      const instance = state.instances?.records?.[record.instanceId];
      if (!/^instance:[1-9]\d*$/.test(record.instanceId) || !instance && !record.surveyed ||
          instance && (instance.kind !== 'mission' || instance.contractId !== record.id ||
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
  return !parcels.size;
}
