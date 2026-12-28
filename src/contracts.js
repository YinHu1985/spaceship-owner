/** Local port contracts. An offer is identified by its origin, board cycle and kind.
 * Values and routes are derived from the chart, never trusted from an imported save. */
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
import { getPatrolInfo } from './investigation.js';

const cycleAt = state => Math.floor(state.npcs.steps / NPC_REFRESH_STEPS);
const maxTaken = NPC_REFRESH_STEPS * 3;
const crew = ['许冬', '孟遥', '路易斯', '安雅', '高岚', '阿米尔', '池澄', '尤里'];
const offerId = ({ sector, originId, cycle, kind }) => [sector, originId, cycle, kind].join(':');
const chartFor = (state, sector) => sector === state.sector ? state.map : state.sectorMaps[sector];

function makeOffers(state, sector, originId, cycle) {
  const map = chartFor(state, sector);
  const origin = map?.nodes.find(n => n.id === originId);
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
    offers.push({ ...record, id: offerId(record), origin, ...details });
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
    add('escort', { destination: drop, site, passenger: choose(crew, 'crew'), hops: via(site),
      credits: fare(175 + 65 * via(site) + (getPatrolInfo(state,site).eligible ? 85 : 0)) });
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
  const difficulty = Math.max(...targets.map(node => getLocationInfo(state, node).difficulty));
  const placement = offer.kind === 'freight' ? loadPosition(state, offer.type) : null;
  return { ...offer, difficulty, stocked, placement, full:offer.kind === 'freight' && !placement };
}

export function getContractBoard(state) {
  const cycle = cycleAt(state);
  const board = state.contracts;
  const taken = board?.cycle === cycle ? board.taken : [];
  const available = taken.length < maxTaken && isLocationServiceAvailable(state) && !state.pendingLoot?.length;
  const offers = available ? makeOffers(state, state.sector, state.map.currentId, cycle)
    .filter(offer => !taken.includes(offer.id))
    .map(offer => previewOffer(state, offer)) : [];
  return { offers, refreshIn: NPC_REFRESH_STEPS - state.npcs.steps % NPC_REFRESH_STEPS };
}

function resolveOffer(state, record) {
  return makeOffers(state, record.sector, record.originId, record.cycle).find(offer => offer.kind === record.kind);
}

export function getActiveContract(state) {
  const record = state.contracts?.active;
  if (!record) return null;
  const offer = resolveOffer(state, record);
  if (!offer) return null;
  const cargo = offer.kind === 'purchase' ? eligibleCargo(state, offer.type) :
    getCargoItems(state).find(item => item.id === record.parcelId);
  const surveying = offer.kind === 'escort' && !record.surveyed;
  const sourcing = offer.kind === 'purchase' && !cargo;
  const target = surveying ? offer.site : sourcing ? offer.source : offer.destination;
  const present = state.sector === record.sector && state.map.currentId === target.id;
  const accessible = present && isLocationServiceAvailable(state) && !state.pendingLoot?.length;
  return { ...offer, target, present, sourcing, surveying, cargoId: cargo?.id,
    canSurvey: accessible && surveying,
    canDeliver: accessible && !surveying && !sourcing && (offer.kind === 'escort' || !!cargo) };
}

export function acceptContract(state, id) {
  if (state.contracts?.active) return bad('已有一份进行中的委托。');
  const offer = getContractBoard(state).offers.find(entry => entry.id === id);
  if (!offer) return bad('这份委托已下架，请查看本港的新委托。');
  const { sector, originId, kind, cycle } = offer;
  const active = { sector, originId, kind, cycle };
  const taken = state.contracts?.cycle === cycle ? state.contracts.taken : [];
  if (kind === 'freight') {
    if (offer.full) return bad('货仓放不下这批封存货物，请先整理货仓。');
    if (!canAllocateItems(state) || state.items.length >= 5000) return bad('无法分配货物编号。');
    const position = offer.placement;
    const parcel = createOwnedItem(state, offer.type, null, null, position.rotation, { protected:true, untradeable:true });
    Object.assign(parcel, { cargoX:position.cargoX, cargoY:position.cargoY, shipment:true });
    active.parcelId = parcel.id;
    state.items.push(parcel);
  }
  state.contracts = { cycle, taken: [...taken, id], active };
  const message = kind === 'freight' ? '封存的' + CATALOG[offer.type].name + '已装船，送往' + offer.destination.name + '。' :
    kind === 'escort' ? '勘测员' + offer.passenger + '已登舰，首站前往' + offer.site.name + '。' :
    offer.origin.name + '急购一件' + CATALOG[offer.type].name + '，可从' + offer.source.name + '采购。';
  log(state, message);
  return good(message);
}

export function surveySite(state, id) {
  const job = getActiveContract(state);
  if (!job?.canSurvey || job.id !== id) return bad('请先抵达勘测点，并处理当地遭遇。');
  state.contracts.active.surveyed = true;
  const message = job.passenger + '已采集完数据，请护送至' + job.destination.name + '。';
  log(state, message);
  return good(message);
}

export function deliverContract(state, id) {
  const job = getActiveContract(state);
  if (!job?.canDeliver || job.id !== id) return bad('尚未满足这份委托的交付条件。');
  if (state.credits + job.credits > 1e12) return bad('信用点余额已达上限。');
  if (job.cargoId) state.items = state.items.filter(item => item.id !== job.cargoId);
  state.credits += job.credits;
  state.contracts.active = null;
  const message = job.kind === 'escort' ? job.passenger + '和勘测记录已安全抵达' + job.destination.name + '。' :
    job.destination.name + '已签收' + CATALOG[job.type].name + '。';
  log(state, message + '结清 ' + job.credits + ' 信用点。');
  return good(message, { income: { credits:job.credits }, contractPaid:true });
}

export function cancelContract(state, id) {
  const active = state.contracts?.active;
  if (!active || offerId(active) !== id || state.encounter || state.pendingLoot?.length) return bad('当前无法撤销这份委托。');
  if (active.parcelId) state.items = state.items.filter(item => item.id !== active.parcelId);
  state.contracts.active = null;
  const message = active.kind === 'freight' ? '委托已撤销，封存货物已交还。' : '委托已撤销。';
  log(state, message);
  return good(message);
}

/** Missing records are valid for voyages started before ports had job boards. */
export function validContractState(state) {
  const board = state.contracts;
  const parcels = state.items.filter(item => item.shipment !== undefined);
  if (state.pendingLoot.some(item => item.shipment !== undefined)) return false;
  if (board === undefined) return !parcels.length;
  if (!board || !Number.isSafeInteger(board.cycle) || board.cycle < 0 || board.cycle > cycleAt(state) ||
    !Array.isArray(board.taken) || !board.taken.length || board.taken.length > maxTaken ||
    new Set(board.taken).size !== board.taken.length) return false;
  for (const id of board.taken) {
    if (typeof id !== 'string' || !/^[1-9]\d?:n\d+:\d+:(purchase|freight|escort)$/.test(id)) return false;
    const [sector, originId, cycle] = id.split(':');
    if (cycle !== String(board.cycle) ||
        !getStationProfile(chartFor(state, Number(sector))?.nodes.find(n => n.id === originId))) return false;
  }
  const active = board.active;
  if (active === null) return !parcels.length;
  if (!active || active.cycle !== board.cycle || !Number.isInteger(active.sector) ||
      !board.taken.includes(offerId(active))) return false;
  const offer = resolveOffer(state, active);
  if (!offer || (active.surveyed !== undefined && (offer.kind !== 'escort' || active.surveyed !== true))) return false;
  if (offer.kind !== 'freight') return !parcels.length && active.parcelId === undefined;
  const parcel = parcels[0];
  return parcels.length === 1 && parcel.shipment === true && parcel.protected && parcel.untradeable &&
    parcel.id === active.parcelId && parcel.type === offer.type && parcel.x === null && parcel.y === null;
}
