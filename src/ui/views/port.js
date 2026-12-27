import { CATALOG } from '../../catalog.js';
import { getTradePrice } from '../../commerce.js';
import { moduleArt } from '../../art.js';
import { canVisit, contactsAt, PORT_FACILITIES } from '../locations.js';
import { renderFacility, renderPortOverview } from '../../docking-ui.js';
import { getStationProfile, stationDemandGoods } from '../../location-profiles.js';
import { getSectorInfo, getGateAccess } from '../../campaign.js';
import { computeStats } from '../../ship-stats.js';
import { isLocationServiceAvailable } from '../../campaign-pressure.js';
import { renderOccupationIntel } from './campaign-intel.js';
import { renderDockDispatch } from './contracts.js';
import { marketButton } from './market-report.js';
import { renderArena } from './arena.js';
import { esc, fmt, currentNode, pageHead, button, rarityStyle } from '../view-helpers.js';

function yardPanel(state, stats) {
  const cost = Math.ceil(Math.max(0, stats.maxHull-state.hull)*1.3);
  return `<aside class="panel yard-services">
    <span class="eyebrow">SHIPYARD</span><h2>${esc(state.ship.name)}号</h2>
    <div class="hull-label"><span>舰体</span><b>${fmt(state.hull)} / ${fmt(stats.maxHull)}</b></div>
    <div class="progress-track"><i style="width:${Math.min(100,state.hull/stats.maxHull*100)}%"></i></div>
    ${button('repair',cost?'维修 · '+fmt(cost)+' 信用点':'船体完好','shield','subtle wide',cost&&state.credits>=cost?'':'disabled')}
    ${button('nav','编队与购舰','fleet','primary wide','data-page="fleet"')}
    ${button('nav','舰体升级','ship','subtle wide','data-page="upgrade"')}
    ${button('nav','装备改造','upgrade','subtle wide','data-page="refit"')}
    ${button('nav','整理舱室','cargo','subtle wide','data-page="hangar"')}
  </aside>`;
}

function gatePanel(state,node) {
  const gate=getGateAccess(state,node),destination=getSectorInfo(gate.targetSector,state);
  return `<div class="gate-terminal panel">
    <div><small>星区 ${String(destination.id).padStart(2,'0')} · 难度 ${destination.difficulty}</small><h3>${esc(destination.name)}</h3>
    ${gate.open?'':`<p>${esc(gate.reason)}</p>`}</div>
    ${button('sector',gate.open?'跃迁至目标星区':'星门未解锁','engine','primary',gate.open?'':'disabled')}
  </div>`;
}

export function renderCommercialPage({state,ui,stats}) {
  const node=currentNode(state), available=isLocationServiceAvailable(state);
  const gate=node.type==='gate', place=gate?'gate':ui.facility;
  const facility=!!place && canVisit(state,place);
  const back=gate ? button('nav','返回星图','map','subtle','data-page="map"') :
    facility ? button('nav','返回星港','home','subtle','data-page="commercial"') :
    button('depart-port','出港','engine','primary');
  if (facility && place==='arena') {
    return pageHead(ui,'ARENA / 1 VS 1',PORT_FACILITIES.arena.name,'',back)+renderArena({state,ui,stats});
  }
  const market=available && getStationProfile(node) && place!=='yard' ? marketButton() : '';
  const heading=pageHead(ui,gate?'JUMP RELAY':'LOCAL / DOCKING',node.name,'',market+back);
  if (facility) {
    const shop=place==='shop',yard=place==='yard';
    return heading+renderFacility({
      node,facility:place,npcs:contactsAt(state,place),
      body:gate?gatePanel(state,node):yard?'':renderSpecialtyPanel({state}),
      side:yard?yardPanel(state,stats||computeStats(state)):'',
      caption:shop?'<span>常规舰装 · 特产批发</span>':'',
    });
  }
  const blockedReason=available?'':state.campaign.emergencyShelter?'应急避难 · 港口服务未开放':'AI 占领 · 港口服务封锁';
  return heading+renderPortOverview({
    node,blockedReason,dispatchHtml:available?renderDockDispatch(state):'',
    intelHtml:renderOccupationIntel(state,node),economy:renderSpecialtyPanel({state,compact:true}),
  });
}

export function renderSpecialtyPanel({state,compact=false}) {
  const node=currentNode(state),profile=getStationProfile(node);
  if(!profile)return '';
  const groups=[
    {title:'特产供应',types:profile.specialties,side:'buy',label:'购入'},
    {title:'高价收购',types:stationDemandGoods(node),side:'sell',label:'回收'},
  ];
  const quote=(type,group)=>`<div class="port-price" style="${rarityStyle(type)}">
    ${moduleArt(type)}<div><strong>${esc(CATALOG[type].name)}</strong>
    <span>${group.label} <b>${fmt(getTradePrice(state,type,group.side))}</b></span>
    ${compact?'':`<small>${CATALOG[type].shape.length} 格 · ${group.side==='buy'?'回收':'购入'} ${fmt(getTradePrice(state,type,group.side==='buy'?'sell':'buy'))}</small>`}</div>
  </div>`;
  return `<section class="port-prices${compact?' compact':''}" aria-label="当地行情">
    ${groups.map(g=>`<div class="price-group"><h3>${g.title}</h3>
      <div>${g.types.map(type=>quote(type,g)).join('')}</div></div>`).join('')}
  </section>`;
}
