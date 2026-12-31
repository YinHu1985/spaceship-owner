import { CATALOG } from '../../catalog.js';
import { getTradePrice } from '../../commerce.js';
import { moduleArt } from '../../art.js';
import { canVisit, contactsAt } from '../locations.js';
import { renderFacility, renderPortHeading, renderPortOverview } from '../../docking-ui.js';
import { getStationProfile, stationDemandGoods } from '../../location-profiles.js';
import { sectorSummary } from '../chart-mode.js';
import { getSectorInfo, getGateAccess } from '../../campaign.js';
import { getFleetRepairInfo } from '../../fleet.js';
import { canVisitInn } from '../../inn.js';
import { renderShipSelector } from './ship-selector.js';
import { isLocationServiceAvailable } from '../../campaign-pressure.js';
import { renderOccupationIntel } from './campaign-intel.js';
import { gateExitAlert } from './contact-intel.js';
import { renderDockDispatch, renderGateBountyAction } from './contracts.js';
import { marketButton } from './market-report.js';
import { renderArena } from './arena.js';
import { esc, fmt, precise, currentNode, sceneTools, button, rarityStyle } from '../view-helpers.js';

function yardPanel(state, ui) {
  const fleet=getFleetRepairInfo(state);
  const byId=new Map(fleet.ships.map(entry=>[entry.ship.id,entry]));
  const {ship,hull,maxHull,cost}=byId.get(ui.shipId)||fleet.ships[0];
  const optionNote=ship=>{
    const entry=byId.get(ship.id);
    return entry.cost?`舰体 ${precise(entry.hull)} / ${precise(entry.maxHull)}`:'完好';
  };
  const repairButton=(all,price)=>{
    const action=all?'repair-all':'repair',label=all?'一键全修':'维修本舰';
    const short=price>state.credits;
    const desc=price?`${fmt(price)} 信用点`:all?'全舰完好':'船体完好';
    const target=all?`维修全队 ${fleet.count} 艘受损舰船，含待命舰`:`维修${ship.name}号`;
    const hint=fleet.blocked||`${target}，${desc}${short?'，信用点不足':''}`;
    const attrs=all?'':`data-ship-id="${esc(ship.id)}" `;
    return button(action,`${label}<small>${desc}</small>`,'',`subtle${short?' cost-short':''}`,
      `${attrs}data-hint="${esc(hint)}" ${!price||short||fleet.blocked?'disabled':''}`);
  };
  return `<aside class="panel yard-services" aria-label="船坞服务">
    ${renderShipSelector(state,ship,'选择维修舰船',optionNote)}
    <div class="yard-integrity"><span>舰体 <b>${precise(hull)} / ${precise(maxHull)}</b></span><span>全队待修 ${fleet.count} 艘</span></div>
    <div class="progress-track"><i style="width:${Math.min(100,hull/maxHull*100)}%"></i></div>
    <div class="yard-repairs">${repairButton(false,cost)}${repairButton(true,fleet.cost)}</div>
    <div class="yard-links">
      ${button('nav','编队与购舰','fleet','primary','data-page="fleet"')}
      ${button('nav','舰体升级','ship','subtle','data-page="upgrade"')}
      ${button('nav','装备改造','upgrade','subtle','data-page="refit"')}
      ${button('nav','整理舱室','cargo','subtle','data-page="hangar"')}
    </div>
  </aside>`;
}

function gatePanel(state,node) {
  const gate=getGateAccess(state,node),destination=getSectorInfo(gate.targetSector,state);
  return `<div class="gate-terminal panel">
    <div><small>星区 ${String(destination.id).padStart(2,'0')} · ${sectorSummary(state,destination)}</small><h3>${esc(destination.name)}</h3>
    ${gate.open?gateExitAlert(state,node):`<p>${esc(gate.reason)}</p>`}</div>
    ${renderGateBountyAction(state)}
    ${button('sector',gate.open?'跃迁至目标星区':'星门未解锁','engine','primary',gate.open?'':'disabled')}
  </div>`;
}

export function renderCommercialPage({state,ui,stats}) {
  const node=currentNode(state), available=isLocationServiceAvailable(state);
  const gate=node.type==='gate', place=gate?'gate':ui.facility;
  const facility=!!place && canVisit(state,place);
  const market=available && getStationProfile(node) && !['yard','arena'].includes(place) ? marketButton() : '';
  const inn=!facility && canVisitInn(state) ? button('inn','旅店','home','subtle','aria-label="进入星港旅店"') : '';
  const tools=sceneTools(place==='arena'?'arena':'trade',inn+market);
  if (facility) {
    const back=gate ? button('return-flight','返回航行地图','back','port-return') :
      button('nav','返回星港','back','port-return','data-page="commercial"');
    const heading=renderPortHeading({node,facility:place,tools});
    if(place==='arena')return heading+renderArena({state,ui,stats,back});
    const yard=place==='yard';
    return heading+renderFacility({
      node,facility:place,back,npcs:contactsAt(state,place),
      body:gate?gatePanel(state,node):yard?'':renderSpecialtyPanel({state}),
      side:yard?yardPanel(state,ui):'',
    });
  }
  const blockedReason=available?'':state.campaign.emergencyShelter?'应急避难 · 港口服务未开放':'AI 占领 · 港口服务封锁';
  return renderPortOverview({
    node,tools,blockedReason,dispatchHtml:available?renderDockDispatch(state):'',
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
