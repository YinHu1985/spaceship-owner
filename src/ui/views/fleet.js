import { icon, shipArt } from '../../art.js';
import { getFleet, getShipOffer, getFlagshipInfo, getEscortInfo, MAX_ESCORTS, dockRestriction } from '../../fleet.js';
import { getBattleFormation, getManualEscortPolicy } from '../../fleet-formation.js';
import { manualPolicy, renderFleetDeployment } from './formation-editor.js';
import { HULL_TYPES } from '../../hull-types.js';
import { hullDimensions, shipBaySize } from '../../ship-config.js';
import { getCargoSize } from '../../cargo.js';
import { countHullParts } from '../../special-storage.js';
import { serviceReturn } from '../../docking-ui.js';
import { renderPageHeading } from '../../ui-headings.js';
import { button, contextHelp, esc, fmt, precise } from '../view-helpers.js';
import { renderHullPreview } from './hull-selector.js';

const family = ship => HULL_TYPES[ship.hullType].name;
const shipName = ship => esc(ship.name)+'号';
const rowRole = entry => entry.flagship ? '旗舰' : entry.deployed ? 'AI 僚舰' : '待命';
const shipId = ship => `data-ship-id="${esc(ship.id)}"`;
const miniature = ship => `<span class="fleet-mini" aria-hidden="true">${shipArt(ship)}</span>`;

function roster(state,entries,selectedId) {
  return entries.map((entry,index)=>{
    const {ship,stats,hull}=entry;
    const movable=entry.flagship||entry.deployed||getEscortInfo(state,ship.id).ok;
    const integrity=Math.max(0,Math.min(100,hull/stats.maxHull*100));
    return `<button type="button" data-action="fleet" ${shipId(ship)} aria-pressed="${ship.id===selectedId}"
      class="${movable?'movable':''}" data-hint="${shipName(ship)} · ${family(ship)} · 船体 ${fmt(hull)}/${precise(stats.maxHull)}">
      ${miniature(ship)}
      <span class="fleet-brief"><b>${shipName(ship)}</b>
        <small>${family(ship)} · <span class="${hull<stats.maxHull?'damaged':''}">${fmt(hull)}/${precise(stats.maxHull)}</span></small>
        <span class="fleet-integrity${hull<stats.maxHull?' damaged':''}" aria-hidden="true"><i style="width:${integrity}%"></i></span>
      </span>
      <em class="${entry.flagship?'command':entry.deployed?'escort':''}">${entry.deployed?'僚舰 '+index:rowRole(entry)}</em>
    </button>`;
  }).join('');
}

function shipyard(state,selected) {
  return Object.values(HULL_TYPES).map(({key,name})=>{
    const offer=getShipOffer(state,key);
    return `<button type="button" data-action="fleet-offer" data-hull-type="${key}" aria-pressed="${key===selected}">
      ${miniature({hullType:key})}
      <span class="fleet-brief"><b>${name}</b><small>零件 ${fmt(offer.ownedParts)} / ${offer.parts}</small></span>
      <em class="${offer.ok?'escort':''}">${offer.ok?'可购':offer.ownedParts<offer.parts?'缺零件':'暂不可购'}</em>
    </button>`;
  }).join('');
}

function fleetStat(name,value) {
  return `<span>${name}<strong>${value}</strong></span>`;
}

function ownedDetails(state,entry) {
  const {ship,hull,stats,flagship,deployed}=entry;
  const id=shipId(ship);
  const pilot=getFlagshipInfo(state,ship.id);
  const escort=getEscortInfo(state,ship.id);
  const damage=Math.max(0,stats.maxHull-hull), price=Math.ceil(damage*1.3);
  const blocked=dockRestriction(state,'管理舰队');
  const repairBlocked=dockRestriction(state,'维修舰船','repair')||(state.credits<price?'维修信用点不足。':'');
  const reasons=blocked||[!flagship&&pilot.reason,!flagship&&escort.reason,damage&&repairBlocked].filter(Boolean).join(' ');
  const main=shipBaySize(ship),cargo=getCargoSize(state);
  return `<header class="fleet-detail-title">
      <strong data-hint="${shipName(ship)}">${shipName(ship)}</strong><span>${rowRole(entry)}</span>
      ${damage?button('fleet-repair','维修 '+fmt(price),'credits','subtle',id+` aria-label="维修${shipName(ship)}，${fmt(price)} 信用点" ${repairBlocked?'disabled':''}`):''}
    </header>
    <div class="hull-preview">${renderHullPreview(ship,entry.items)}</div>
    <div class="fleet-support">
      <div class="fleet-conditions">
        ${fleetStat('船体',fmt(hull)+' / '+precise(stats.maxHull))}
        ${fleetStat('预期 DPS',precise(stats.totalDps))}
        ${fleetStat('护盾',precise(stats.shield))}
        ${fleetStat('装甲',precise(stats.armor))}
        ${fleetStat('拦截威力/秒',precise(stats.interceptDps))}
        ${fleetStat('推进性能',precise(stats.speed))}
      </div>
      <div class="fleet-caption">主仓 ${main.usable} 格 · 舰队货仓 ${cargo.width}×${cargo.height}</div>
      <div class="fleet-caption">结构 ${ship.upgrades.hull} · 扩容 ${main.usable-hullDimensions(ship.hullType).main.usable} 格 · 导航 ${ship.upgrades.scanner}</div>
      <div class="fleet-caption">${family(ship)}零件 <b>${fmt(countHullParts(state,ship.hullType))}</b></div>
    </div>
    <footer class="fleet-command">
      ${reasons?`<div class="fleet-warning">${esc(reasons)}</div>`:deployed?'<div class="fleet-caption">设为旗舰后，原旗舰将接替本舰的护航席位。</div>':''}
      <div class="fleet-actions">
        ${!flagship?button('fleet-pilot','设为旗舰','ship','primary',id+(pilot.ok?'':' disabled'))+
          button('fleet-escort',deployed?'撤下僚舰':'编为僚舰',deployed?'':'plus','subtle',id+(escort.ok?'':' disabled')):''}
        ${button('fleet-outfit','舱室配装','cargo',flagship?'primary':'subtle',id)}
        ${button('fleet-upgrades','舰体升级','upgrade','subtle',id)}
      </div>
    </footer>`;
}

function purchaseDetails(state,key) {
  const offer=getShipOffer(state,key);
  const {main}=hullDimensions(key),cargo=getCargoSize(state);
  return `<header class="fleet-detail-title"><strong>新舰采购</strong><span>标准舰装</span></header>
    <div class="hull-preview">${renderHullPreview({hullType:key})}</div>
    <div class="fleet-support">
      <div class="fleet-conditions">
        ${fleetStat('主格仓',main.usable+' 格')}${fleetStat('舰队货仓',cargo.width+'×'+cargo.height)}${fleetStat('初装',offer.moduleCount+' 件')}
      </div>
      ${renderShipCost(state,key,offer)}
      ${offer.sources?`<div class="fleet-caption">回收来源 · ${esc(offer.sources)}</div>`:''}
      <div class="fleet-caption">装备商和冒险者偶尔出售本型零件。</div>
    </div>
    <footer class="fleet-command">
      ${!offer.ok?`<div class="fleet-warning">${esc(offer.reason)}</div>`:''}
      <div class="fleet-actions">${button('fleet-buy','购入'+esc(offer.name),'plus','primary',`data-hull-type="${key}" ${offer.ok?'':'disabled'}`)}</div>
    </footer>`;
}

/** Same per-hull ledger for buying a ship and upgrading a ship. */
export function renderShipCost(state,key,offer) {
  const cost=(label,value,owned,glyph)=>`<span class="${owned<value?'cost-short':''}">${icon(glyph,15)}<small>${label}</small><b>${fmt(owned)} / ${fmt(value)}</b></span>`;
  return `<div class="fleet-cost"><small>持有 / 所需</small>
    ${cost('信用点',offer.credits,state.credits,'credits')}
    ${cost(HULL_TYPES[key].name+'零件',offer.parts,offer.ownedParts,'upgrade')}
  </div>`;
}

export function renderFleetPage({state,ui}) {
  const fleet=getFleet(state);
  const byId=new Map(fleet.map(entry=>[entry.ship.id,entry]));
  const deployed=[fleet[0],...state.fleet.wingIds.map(id=>byId.get(id)).filter(Boolean)];
  const standby=fleet.filter(entry=>!entry.flagship&&!entry.deployed);
  const selected=byId.get(ui.shipId)||fleet[0];
  const shop=typeof ui.fleetOffer==='string'&&Object.hasOwn(HULL_TYPES,ui.fleetOffer);
  const key=shop?ui.fleetOffer:selected.ship.hullType;
  const member=deployed.indexOf(selected),policy=getManualEscortPolicy(state);
  const waiting=member<0?{name:selected.ship.name,reason:getEscortInfo(state,selected.ship.id).reason}:null;
  const status=`<span class="fleet-count">出战 <b>${deployed.length} / ${1+MAX_ESCORTS}</b>待命 <b>${standby.length}</b></span>`;
  return `${renderPageHeading('FORMATION','出战编队',status+serviceReturn(ui)+contextHelp('hulls'))}
    <div class="fleet-body ${shop?'fleet-shop':'fleet-manage'}">
      <section class="panel fleet-select" aria-label="舰船选择">
        <div class="fleet-tabs">
          <button type="button" data-action="fleet" ${shipId(selected.ship)} aria-pressed="${!shop}">我的舰船 · ${fleet.length}</button>
          <button type="button" data-action="fleet-offer" data-hull-type="${key}" aria-pressed="${shop}">${icon('plus',15)}购入新舰</button>
        </div>
        <div class="fleet-roster" role="group" aria-label="${shop?'舰型目录':'舰船名册'}">${shop?shipyard(state,key):roster(state,[...deployed,...standby],selected.ship.id)}</div>
      </section>
      ${shop?'':renderFleetDeployment(deployed.map(entry=>entry.ship),getBattleFormation(state),member,policy,waiting)}
      ${shop?'':manualPolicy(policy)}
      <section class="panel fleet-detail${shop?' fleet-purchase':''}" aria-live="polite" aria-label="${shop?'采购详情':'舰船详情'}">
        ${shop?purchaseDetails(state,key):ownedDetails(state,selected)}
      </section>
    </div>`;
}
