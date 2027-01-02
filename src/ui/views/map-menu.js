import { entrancesAt, renderEntrances, renderRiftEntry } from './instances.js';
import { getCurrentInstance } from '../../instances.js';
import { icon } from '../../art.js';
import { getGateAccess, getLocationInfo, getSectorInfo } from '../../campaign.js';
import { getSectorLinks, gateToward, sectorGateTargets, sectorTopology } from '../../world-links.js';
import { isLocationServiceAvailable } from '../../campaign-pressure.js';
import { getArrivalInfo } from '../../contacts.js';
import { getIntelSource, getRumors, isKnownLocation, isLiveLocation, isFogEnabled, publicLandmark } from '../../intel.js';
import { getDifficultyInfo } from '../../difficulty.js';
import { isServiceOpen } from '../../factions.js';
import { CATALOG } from '../../catalog.js';
import { getActiveContract, getGateBounty } from '../../contracts.js';
import { getCelestialBody, renderCelestialBody } from '../../celestial-art.js';
import { getChartActivity, getInvestigationInfo, isResourceActivity } from '../../investigation.js';
import { COMMODITY_CATEGORIES, getLootProfile, getStationProfile, stationDemandGoods } from '../../location-profiles.js';
import { findRoute } from '../../navigation.js';
import { renderSectorRegion } from '../../sector-map.js';
import { locationAtShip } from '../../location-access.js';
import { gateLocatorLabel, hasAreaDifficulty, hasSectorDifficulty, isReadonlyChart, sectorSummary } from '../chart-mode.js';
import { renderChartRoute, routeActions, travelButton } from './navigation-status.js';
import { button, contextHelp, currentNode, esc, precise, typeNames } from '../view-helpers.js';
import { renderLocationEconomy, renderOccupationIntel, renderRouteRisk, renderSectorOccupationIntel } from './campaign-intel.js';
import { renderContractShortcut, renderGateBountyAction } from './contracts.js';
import { gateExitAlert, renderDetectedTroops, renderTroopIntel, enemyMarkerText } from './contact-intel.js';

const number = id => String(id).padStart(2,'0');
const close = `<button type="button" class="chart-menu-close" data-action="map-dismiss" aria-label="收起地点菜单">${icon('close',18)}</button>`;
const row = (label,value) => `<div class="chart-fact"><span>${esc(label)}</span><b>${esc(value)}</b></div>`;
const services = {trade:'贸易',yard:'船坞',contracts:'委托',repair:'维修',gate:'星门'};
const restrictions = node => node.closedServices?.length ?
  row('暂停服务',node.closedServices.map(id=>services[id]).join('、')) : '';
// Collapse complete product families while keeping individual exceptions visible.
function marketSummary(types) {
  return Object.values(COMMODITY_CATEGORIES).flatMap(category => {
    const matches = category.types.filter(type => types.includes(type));
    return matches.length === category.types.length ? [category.name] : matches.map(type => CATALOG[type].name);
  }).join('、');
}

function menu({name,art,subtitle,body,actions,kind}) {
  return `<section class="chart-menu ${kind}" data-chart-menu aria-label="${esc(name)}操作" role="group">
    <header><div class="chart-emblem">${art}</div>
      <div class="chart-heading"><h2>${esc(name)}</h2><span>${esc(subtitle)}</span></div>${close}
    </header>
    ${body ? `<div class="chart-intel">${body}</div>` : ''}
    <div class="destination-actions">${actions}</div>
  </section>`;
}

function locationKind(node,known,station,threat) {
  const landmark=publicLandmark(node);
  if (!known) return [landmark,'未探明'].filter(Boolean).join(' · ');
  if (landmark) return [landmark,station?.name].filter(Boolean).join(' · ');
  if (node.finalBoss) return '最终目标';
  return node.type==='combat'&&!threat ? '巡逻区' : station?.name || typeNames[node.type];
}

function locationInfo(state,node) {
  const local = node.id === state.map.currentId;
  const route = findRoute(state.map,node.id);
  const hops = Math.max(0,(route?.length || 1)-1);
  const sector = getLocationInfo(state,node);
  const now = getArrivalInfo(state,node);
  const arrival = hops ? getArrivalInfo(state,node,{day:state.day+hops}) : now;
  const {occupation} = now;
  const site = getInvestigationInfo(state,node);
  const gate = node.type === 'gate' ? getGateAccess(state,node) : null;
  const destination = gate && getSectorInfo(gate.targetSector,state);
  const station = getStationProfile(node);
  const salvage = ['salvage','anomaly'].includes(node.type);
  const loot = salvage && !site.eligible ? null : getLootProfile(node);
  const body = getCelestialBody(state,node);
  const kind = locationKind(node,true,station,arrival.threat);
  const risk = renderRouteRisk(state,route);
  return {local,route,hops,sector,occupation,site,now,arrival,gate,destination,station,salvage,loot,body,kind,risk};
}

function investigationRow(state,{site,hops}) {
  if (!site.eligible) return '';
  if (isResourceActivity(state,site)) {
    const status=site.blocked?'封锁中':site.ready?'可采集 · 每 3 周':
      site.remainingDays<=hops?'抵达时可采集':`${site.remainingDays} 周后可采集`;
    return row('采集',status);
  }
  const status = site.exhausted ? '已完成' : site.blocked ? '封锁中 · 单次' : '可调查 · 单次';
  return row('调查',status);
}

function gateAction(state,{gate,occupation,destination}) {
  const enabled = gate.open && isLocationServiceAvailable(state);
  const label = !isServiceOpen(currentNode(state),'gate') ? '星门已关闭' :
    !gate.open ? '星门未解锁' : occupation.occupied && !enabled ? '星门封锁'
    : `跃迁至 ${number(destination.id)} 星区`;
  return button('sector',label,'map','primary',enabled?'':'disabled');
}

function garrison(occupation) {
  return row('当前守军',occupation.clearedVisit?'本次已突破':`${occupation.difficulty} 级占领军`);
}

// Advertise the board, but reveal its target on the chart only after acceptance.
function bountyIntel(state,node) {
  const gate=node.type==='gate'?node:node.troops?.some(t=>t.id==='warden'&&(t.alwaysVisible||isLiveLocation(state,node))) &&
    state.map.nodes.find(n=>n.wardenId===node.id);
  const bounty=gate&&getGateBounty(state,gate);
  if (!bounty) return '';
  const accepted=state.contracts?.active.some(job=>job.id===bounty.id);
  if (!accepted) return gate===node?row('星门悬赏','可接取'):row('未接悬赏','先去'+gate.name+'接单才可领赏');
  if (gate!==node) return row(bounty.defeated?'领赏星门':'悬赏发布',gate.name);
  const clue=bounty.defeated?'已击破 · 可领赏':bounty.site.name;
  return row('星门悬赏',`${bounty.targetName} · ${bounty.difficulty} 级 · ${clue}`);
}

function targetAction(job) {
  if (job.needsEntry) return job.kind==='hunt'?'进入清剿区域':'进入勘探基地';
  if (job.hunting) return '剿灭'+job.targetName;
  if (job.kind==='bounty') return '领取赏金';
  return job.surveying?'现场勘测':job.sourcing?'采购货物':'交付委托';
}

function localAction(state,node,info,secondary) {
  if (state.encounter) return button('encounter-open','返回战斗准备','target','primary');
  const place = locationAtShip(state);
  const style = secondary ? 'subtle' : 'primary';
  if (place === 'port') return button('nav','进入星港','home',style,'data-page="commercial"');
  if (place === 'gate' && isServiceOpen(node,'gate')) return button('visit-facility','进入跃迁站','home','subtle','data-facility="gate"');
  const {site} = info;
  if (!site.eligible || site.blocked || site.exhausted) return '';
  const resource=isResourceActivity(state,site), action=resource?'采集':'调查', glyph=resource?'scrap':'scan';
  return site.ready ? button('investigate',action,glyph,style,`data-site="${esc(node.id)}"`)
    : button('investigate',`${site.remainingDays} 周后可${action}`,glyph,'subtle','disabled');
}

function locationSummary(state,node,info) {
  const {station,gate,destination,salvage,site,loot,occupation,sector,hops,risk} = info;
  const parts = [];
  if (occupation.warning || (info.arrival.occupation.occupied && !occupation.clearedVisit)) {
    parts.push(renderOccupationIntel(state,node,{hops}));
  }
  parts.push(renderTroopIntel(info),bountyIntel(state,node),restrictions(node),renderEntrances(state,node));
  if (node.finalBoss) parts.push(row('归零者',state.campaign.finalBossDefeated?'已击败':'最终 Boss'));
  if (gate) {
    const label = sectorTopology(state.campaign.config)==='ring' ? '连接星区' : gate.direction==='backward'?'返回外缘':'深入内圈';
    parts.push(row(label,`${number(destination.id)} · ${destination.name}`));
    parts.push(gateExitAlert(state,node,hops));
  }
  if (occupation.occupied) {
    if (hasAreaDifficulty(state)) parts.push(row('基础区域难度',`${sector.difficulty} / 10`));
    parts.push(garrison(occupation));
  } else if (station) {
    parts.push(row('特产供应',marketSummary(station.specialties)),row('高价收购',marketSummary(stationDemandGoods(node))));
  } else {
    if (salvage && !site.eligible) parts.push(row('调查','无调查目标'));
    if (loot) parts.push(row('产出倾向',loot.summary));
  }
  parts.push(investigationRow(state,info));
  if (risk && hops>1) parts.push(risk);
  return parts.join('');
}

// One-time signals are remembered even without a visit. A known resource
// outside sensor range can be estimated from the last collection week alone.
function limitedActivity(state,node,known,live) {
  const activity=getChartActivity(state,node,{known,live});
  if (activity?.kind==='survey') {
    return known ? row('调查',activity.label+' · 单次') :
      `<div class="chart-fact">发现${esc(activity.label)}。</div>`;
  }
  if (!known) return '';
  if (activity?.kind==='resource') return row('采集',activity.label);
  if (!node.lastInvestigationDay || node.investigationMode==='once') return '';
  const site=getInvestigationInfo(state,node);
  return isResourceActivity(state,site)&&site.remainingDays ?
    row('采集',`预计 ${site.remainingDays} 周后可采集`) : '';
}

function limitedLocation(state,node) {
  const known=isKnownLocation(state,node);
  const live=isLiveLocation(state,node);
  if (known && live) return null;
  const route=findRoute(state.map,node.id);
  const station=known && getStationProfile(node);
  const loot=known && getLootProfile(node);
  const kind=locationKind(node,known,station);
  const source=intelSource(state,node);
  const destination=node.type==='gate' && getSectorInfo(node.targetSector,state);
  const connection=destination?row('连接星区',`${number(destination.id)} · ${destination.name}`):'';
  let signals='<div class="route-risk-summary warning">视野外 · 敌情未知</div>';
  if (live) {
    const hops=route?.length?route.length-1:0;
    const now=getArrivalInfo(state,node);
    const arrival=getArrivalInfo(state,node,{day:state.day+hops});
    const troops=arrival.troops.filter(t=>t.present);
    signals=renderOccupationIntel(state,node,{hops}) +
      renderDetectedTroops({now,arrival:{...arrival,troops},hops}) || row('敌情','未发现活动部队');
  } else {
    const marked=enemyMarkerText(state,node);
    if (marked) signals=row('标记敌军',marked)+'<div class="route-risk-summary warning">视野外 · 其他敌情未知</div>';
  }
  signals+=bountyIntel(state,node)+limitedActivity(state,node,known,live)+renderEntrances(state,node);
  return {route,known,kind,station,loot,source,connection,signals};
}

function limitedMenu(state,ui,node,info) {
  const {route,known,kind,station,loot,source,connection,signals}=info;
  const readOnly=isReadonlyChart(state,ui);
  const actions=[button('map-info','详情','','subtle')];
  if(!readOnly&&!state.encounter) {
    if(route?.length>2) actions.push(button('route-detail','航线','','subtle'));
    actions.push(travelButton(route));
  }
  const facts=!known?row('地点资料','抵达后可探明'):
    station?row('特产供应',marketSummary(station.specialties))+row('高价收购',marketSummary(stationDemandGoods(node))):
    loot?row('产出倾向',loot.summary):'';
  return menu({name:node.name,kind:'node-menu',subtitle:`${kind} · ${source}`,
    art:renderCelestialBody(state,node,{detail:true,instance:'selection'}),
    body:signals+connection+facts+(readOnly?renderChartRoute(state,route):'')+renderRouteRisk(state,route),
    actions:actions.join('')});
}

function limitedIntel(state,ui,node,info) {
  const {route,known,kind,station,loot,source,connection,signals}=info;
  const body=getCelestialBody(state,node);
  const detail=known?[node.region,source].filter(Boolean).join(' · '):`${source} · 抵达后可探明地点资料。`;
  return `<div class="eyebrow">地点情报</div>
    <div class="chart-profile">${renderCelestialBody(state,node,{detail:true,instance:'intel'})}
      <div><h2>${esc(node.name)}</h2><span>${esc(kind)} · ${esc(body.name)}</span><small>${esc(detail)}</small></div>
    </div>
    ${signals}${connection}
    ${station||loot?renderLocationEconomy(state,node):''}
    ${renderChartRoute(state,route)}${routeActions(state,route,ui)}`;
}

function intelSource(state,node) {
  const source=getIntelSource(state,node);
  if(source==='rumor') {
    const news=getRumors(state).find(r=>r.mapId===state.map.mapId&&r.nodeId===node.id);
    return `航路传闻 · 余 ${news.expiresDay-state.day} 周`;
  }
  return source==='scan'?'舰载扫描':node.visited?'已到访':isKnownLocation(state,node)?'已探明':'坐标已知';
}

export function renderNodeMenu(state,ui,node,job=getActiveContract(state)) {
  if (ui.mapMenu === 'hidden') return '';
  const limited=limitedLocation(state,node);
  if (limited) return limitedMenu(state,ui,node,limited);
  const info = locationInfo(state,node);
  const {local,route,hops,sector,kind,gate,occupation} = info;
  const readOnly = isReadonlyChart(state,ui);
  const task = !readOnly && local && !state.encounter ?
    (gate && renderGateBountyAction(state)) || renderContractShortcut(state,job) : '';
  const entry = !readOnly && (local || state.encounter) ? localAction(state,node,info,!!task) : '';
  const portal = !readOnly && local && !state.encounter && occupation.servicesAvailable && entrancesAt(state,node).length
    ? renderRiftEntry() : '';
  // Keep arrival actions compact and dismissible even when the chart is crowded.
  if (local && ui.mapMenu !== 'expanded' && !gate) {
    if (!entry && !task && !portal) return '';
    return `<section class="chart-menu chart-shortcut" data-chart-menu aria-label="${esc(node.name)}操作" role="group">
      <div class="chart-shortcut-actions">${task}${entry}${portal}</div>
      ${close}
    </section>`;
  }
  const actions = [button('map-info',readOnly?'地点详情':'详情','','subtle')];
  if (entry) actions.push(entry);
  if (task) actions.push(task);
  if (portal) actions.push(portal);
  if (!readOnly && !state.encounter) {
    if (local && gate) actions.push(gateAction(state,info));
    else if (!local && !getCurrentInstance(state)?.closed) {
      if (hops>1) {
        actions.push(button('route-detail','航线','','subtle','aria-label="查看航线详情" data-hint="查看航线详情"'));
      }
      actions.push(travelButton(route));
    }
  }
  const status = local ? '当前位置' : isFogEnabled(state) ? intelSource(state,node) : node.visited ? '已到访' : '';
  return menu({
    name:node.name,kind:'node-menu',
    subtitle:[kind, !occupation.occupied && hasAreaDifficulty(state) && `难度 ${sector.difficulty}`,status].filter(Boolean).join(' · '),
    art:renderCelestialBody(state,node,{detail:true,instance:'selection'}),
    body:(readOnly && !local ? renderChartRoute(state,route) : '') +
      (job?.targetMapId===state.map.mapId && job.target.id===node.id ?
      row('委托目标',targetAction(job)) : '') + locationSummary(state,node,info), actions:actions.join(''),
  });
}

/** Detailed prices, risks and stellar data remain available without covering the chart during route planning. */
export function renderNodeIntel({state,ui}) {
  const node = state.map.nodes.find(n=>n.id===ui.node) || currentNode(state);
  const limited=limitedLocation(state,node);
  if (limited) return limitedIntel(state,ui,node,limited);
  const info=locationInfo(state,node);
  const {local,route,hops,sector,occupation,gate,destination,loot,station,kind,body,risk} = info;
  const contact = local && state.encounter?.nodeId===node.id ? state.encounter : info.arrival.threat;
  const danger = contact ? Math.max(1,contact.danger || node.danger || 0) : 0;
  const enemy = contact ? getDifficultyInfo(contact.difficulty) : sector;
  return `<div class="eyebrow">地点情报</div>
    <div class="chart-profile">${renderCelestialBody(state,node,{detail:true,instance:'intel'})}
      <div><h2>${esc(node.name)}</h2><span>${esc(kind)} · ${esc(body.name)}</span>
        <small>${esc(node.region||sector.region)} · ${intelSource(state,node)}</small></div>
    </div>
    <div class="chart-readings">
      ${hasAreaDifficulty(state)?row(occupation.occupied?'基础区域难度':'区域难度',`${sector.difficulty} / 10`):''}
      ${row('敌舰强度',contact?`×${precise(enemy.enemyScale)}`:'无拦截')}
      ${occupation.occupied?garrison(occupation):row('当地威胁',['无驻守敌舰','低','中','高'][Math.min(3,danger)])}
      ${row('规划航程',local?'已抵达':route?`${hops} 跳 · ${hops} 周`:'无可用航路')}
      ${investigationRow(state,info)}
    </div>
    ${renderTroopIntel(info,true)}${bountyIntel(state,node)}${restrictions(node)}${renderEntrances(state,node)}
    ${renderOccupationIntel(state,node,{hops})}${risk}
    ${gate?`${row('连接星区',`${number(destination.id)} · ${destination.name}`)}${hasSectorDifficulty(state)?row('目标敌舰强度',`×${precise(destination.enemyScale)}`):''}
      ${gate.open?gateExitAlert(state,node,hops):`<p class="gate-lock-reason">${esc(gate.reason)}</p>`}`:''}
    ${station||loot?renderLocationEconomy(state,node):''}
    ${node.finalBoss?`<div class="final-objective">${icon('target',19)}<strong>${state.campaign.finalBossDefeated?'归零者已击败':'最终 Boss · 归零者'}</strong>${contextHelp('campaign','目标说明')}</div>`:''}
    ${routeActions(state,route,ui)}`;
}

export function renderSectorMenu(state,ui,selected) {
  const current = selected.id === state.sector;
  if (ui.mapMenu === 'hidden'||(current && ui.mapMenu !== 'expanded')) return '';
  const map = current ? state.map : state.sectorMaps?.[selected.id];
  const fog = isFogEnabled(state);
  // Direction is public even when the gate's current lock is unknown.
  const gate = gateToward(state, selected.id);
  const access = gate && isKnownLocation(state,gate) && isLiveLocation(state,gate) && getGateAccess(state,gate);
  const links = getSectorLinks(state.campaign.config, selected.id);
  const {previous,next} = sectorGateTargets(state.campaign.config, selected.id);
  const label = gateLocatorLabel(state,gate);
  const actions = links.map(id=>`<button type="button" class="chart-neighbor" data-sector-select="${id}" data-hint="${esc(getSectorInfo(id,state).name)}" aria-label="选择第 ${id} 星区">${id===previous?'‹ ':''}${number(id)}${id===next?' ›':''}</button>`);
  actions.push(current?button('map-view','查看本区星图','map','primary','data-view="local"'):
    button('locate-gate',label,'scan','primary',gate?`data-node-id="${esc(gate.id)}"`:'disabled'));
  const scale = sectorSummary(state,selected);
  const stats = !hasSectorDifficulty(state) ? '' : row('敌舰强度',`×${precise(selected.enemyScale)}`) +
    row('收益',`信用点 ×${precise(selected.rewardScale)} · 运行日志 ×${precise(Math.sqrt(selected.rewardScale))}`);
  return menu({
    name:`${number(selected.id)} · ${selected.name}`,kind:'sector-menu',
    art:renderSectorRegion(state,selected.id,{detail:true,instance:'selection'}),
    subtitle:`${selected.region} · ${scale} · ${current?'所在星区':map?'已抵达':'未抵达'}`,
    body:`${stats}
      ${map?row('已到访',`${map.nodes.filter(n=>n.visited).length} / ${map.nodes.length}`):''}
      ${gate?row('本区星门',`${gate.name} → 第 ${gate.targetSector} 星区`):''}
      ${fog&&!current?row('视野外','敌情未知'):''}
      ${renderSectorOccupationIntel(state,selected.id,map)}
      ${access&&!access.open?`<p class="gate-lock-reason">${esc(access.reason)}</p>`:''}`,
    actions:actions.join(''),
  });
}
