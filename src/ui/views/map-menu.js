import { icon } from '../../art.js';
import { getGateAccess, getLocationInfo, getSectorCount, getSectorInfo } from '../../campaign.js';
import { getOccupationInfo, isLocationServiceAvailable } from '../../campaign-pressure.js';
import { CATALOG } from '../../catalog.js';
import { getActiveContract } from '../../contracts.js';
import { getCelestialBody, renderCelestialBody } from '../../celestial-art.js';
import { getInvestigationInfo, getPatrolInfo } from '../../investigation.js';
import { COMMODITY_CATEGORIES, getLootProfile, getStationProfile, stationDemandGoods } from '../../location-profiles.js';
import { findRoute } from '../../navigation.js';
import { renderSectorRegion } from '../../sector-map.js';
import { locationAtShip } from '../../location-access.js';
import { isReadonlyChart } from '../chart-mode.js';
import { renderChartRoute, routeActions, travelButton } from './navigation-status.js';
import { button, contextHelp, currentNode, esc, precise, typeNames } from '../view-helpers.js';
import { renderLocationEconomy, renderOccupationIntel, renderRouteRisk, renderSectorOccupationIntel } from './campaign-intel.js';
import { renderContractShortcut } from './contracts.js';

const number = id => String(id).padStart(2,'0');
const close = `<button type="button" class="chart-menu-close" data-action="map-dismiss" aria-label="收起地点菜单">${icon('close',18)}</button>`;
const row = (label,value) => `<div class="chart-fact"><span>${esc(label)}</span><b>${esc(value)}</b></div>`;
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

function locationInfo(state,node) {
  const local = node.id === state.map.currentId;
  const route = findRoute(state.map,node.id);
  const hops = Math.max(0,(route?.length || 1)-1);
  const sector = getLocationInfo(state,node);
  const occupation = getOccupationInfo(state,node);
  const site = getInvestigationInfo(state,node);
  const patrol = getPatrolInfo(state,node);
  const gate = node.type === 'gate' ? getGateAccess(state,node) : null;
  const destination = gate && getSectorInfo(gate.targetSector,state);
  const station = getStationProfile(node);
  const salvage = ['salvage','anomaly'].includes(node.type);
  const loot = salvage && !site.eligible ? null : getLootProfile(node);
  const body = getCelestialBody(state,node);
  const kind = node.finalBoss ? '最终目标' : node.type==='combat'&&(!patrol.ready||occupation.clearedVisit||occupation.protectedPassage) ? '巡逻区' : station?.name || typeNames[node.type];
  const risk = renderRouteRisk(state,route);
  return {local,route,hops,sector,occupation,site,patrol,gate,destination,station,salvage,loot,body,kind,risk};
}

function activityRows({site,patrol,hops,occupation}) {
  const describe=(info,ready,done)=>{
    if(info.exhausted)return done;
    const frequency=info.mode==='once'?'单次':'每 3 周';
    if(info.blocked)return '封锁中 · '+frequency;
    if(info.ready)return ready+' · '+frequency;
    return info.remainingDays<=hops?'抵达时已恢复':info.remainingDays+' 周后恢复';
  };
  const enemies=patrol.eligible&&!occupation.occupied?row('巡逻',describe(patrol,'有敌舰','已清除')):'';
  return enemies+(site.eligible?row('调查',describe(site,'可调查','已收集')):'');
}

function gateAction(state,{gate,occupation,destination}) {
  const enabled = gate.open && isLocationServiceAvailable(state);
  const label = !gate.open ? '星门未解锁' : occupation.occupied && !enabled ? '星门封锁'
    : `跃迁至 ${number(destination.id)} 星区`;
  return button('sector',label,'map','primary',enabled?'':'disabled');
}

function garrison(occupation) {
  return row('当前守军',occupation.clearedVisit?'本次已突破':`${occupation.difficulty} 级占领军`);
}

function localAction(state,node,info,secondary) {
  if (state.encounter) return button('encounter-open','返回战斗准备','target','primary');
  const place = locationAtShip(state);
  const style = secondary ? 'subtle' : 'primary';
  if (place === 'port') return button('nav','进入星港','home',style,'data-page="commercial"');
  if (place === 'gate') return button('visit-facility','进入跃迁站','home','subtle','data-facility="gate"');
  const {site} = info;
  if (!site.eligible || site.blocked || site.exhausted) return '';
  return site.ready ? button('investigate','调查','scan',style,`data-site="${esc(node.id)}"`)
    : button('investigate',`${site.remainingDays} 周后可调查`,'scan','subtle','disabled');
}

function locationSummary(state,node,info) {
  const {station,gate,destination,salvage,site,loot,occupation,sector,hops,risk} = info;
  const parts = [];
  if (occupation.warning || (occupation.occupied && !occupation.clearedVisit)) {
    parts.push(renderOccupationIntel(state,node,{hops}));
  }
  if (node.finalBoss) parts.push(row('归零者',state.campaign.finalBossDefeated?'已击败':'最终 Boss'));
  if (gate) parts.push(row(gate.direction==='backward'?'返回外缘':'深入内圈',`${number(destination.id)} · ${destination.name}`));
  if (occupation.occupied) {
    parts.push(row('基础区域难度',`${sector.difficulty} / 10`),garrison(occupation));
  } else if (station) {
    parts.push(row('特产供应',marketSummary(station.specialties)),row('高价收购',marketSummary(stationDemandGoods(node))));
  } else {
    if (salvage && !site.eligible) parts.push(row('调查','无调查目标'));
    if (loot) parts.push(row('产出倾向',loot.summary));
  }
  parts.push(activityRows(info));
  if (risk && hops>1) parts.push(risk);
  return parts.join('');
}

export function renderNodeMenu(state,ui,node,job=getActiveContract(state)) {
  if (ui.mapMenu === 'hidden') return '';
  const info = locationInfo(state,node);
  const {local,route,hops,sector,kind,gate,occupation} = info;
  const readOnly = isReadonlyChart(state,ui);
  const task = !readOnly && local && !state.encounter ? renderContractShortcut(state,job) : '';
  const entry = !readOnly && (local || state.encounter) ? localAction(state,node,info,!!task) : '';
  // Leave only the arrival action in the field until a location is inspected.
  if (local && ui.mapMenu !== 'expanded' && !gate) {
    return entry || task ? `<section class="chart-menu chart-shortcut" data-chart-menu aria-label="${esc(node.name)}操作">${task}${entry}</section>` : '';
  }
  const actions = [button('map-info',readOnly?'地点详情':'详情','','subtle')];
  if (entry) actions.push(entry);
  if (task) actions.push(task);
  if (!readOnly && !state.encounter) {
    if (local && gate) actions.push(gateAction(state,info));
    else if (!local) {
      if (hops>1) {
        actions.push(button('route-detail','航线','','subtle','aria-label="查看航线详情" data-hint="查看航线详情"'));
      }
      actions.push(travelButton(route));
    }
  }
  const status = local ? '当前位置' : node.visited ? '已到访' : '';
  return menu({
    name:node.name,kind:'node-menu',
    subtitle:[kind, !occupation.occupied && `难度 ${sector.difficulty}`,status].filter(Boolean).join(' · '),
    art:renderCelestialBody(state,node,{detail:true,instance:'selection'}),
    body:(readOnly && !local ? renderChartRoute(state,route) : '') +
      (job?.sector===state.sector && job.target.id===node.id ?
      row('委托目标',job.surveying?'现场勘测':job.sourcing?'采购货物':'交付委托') : '') + locationSummary(state,node,info), actions:actions.join(''),
  });
}

/** Detailed prices, risks and stellar data remain available without covering the chart during route planning. */
export function renderNodeIntel({state,ui}) {
  const node = state.map.nodes.find(n=>n.id===ui.node) || currentNode(state);
  const info=locationInfo(state,node);
  const {local,route,hops,sector,occupation,gate,destination,loot,station,kind,body,risk} = info;
  const guarded = (local && state.encounter?.nodeId===node.id) ||
    getPatrolInfo(state,node,state.day+hops).ready || (node.finalBoss && !state.campaign.finalBossDefeated);
  const danger = guarded ? Math.max(1,node.danger||0) : 0;
  return `<div class="eyebrow">地点情报</div>
    <div class="chart-profile">${renderCelestialBody(state,node,{detail:true,instance:'intel'})}
      <div><h2>${esc(node.name)}</h2><span>${esc(kind)} · ${esc(body.name)}</span>
        <small>${esc(node.region||sector.region)} · ${node.visited?'已到访':'坐标已知'}</small></div>
    </div>
    <div class="chart-readings">
      ${row(occupation.occupied?'基础区域难度':'区域难度',`${sector.difficulty} / 10`)}
      ${row('敌舰强度',`×${precise(sector.enemyScale)}`)}
      ${occupation.occupied?garrison(occupation):row('当地威胁',['无驻守敌舰','低','中','高'][Math.min(3,danger)])}
      ${row('规划航程',local?'已抵达':route?`${hops} 跳 · ${hops} 周`:'无可用航路')}
      ${activityRows(info)}
    </div>
    ${renderOccupationIntel(state,node,{hops})}${risk}
    ${gate?`${row('连接星区',`${number(destination.id)} · ${destination.name}`)}${row('目标敌舰强度',`×${precise(destination.enemyScale)}`)}
      ${gate.open?'':`<p class="gate-lock-reason">${esc(gate.reason)}</p>`}`:''}
    ${station||loot?renderLocationEconomy(state,node):''}
    ${node.finalBoss?`<div class="final-objective">${icon('target',19)}<strong>${state.campaign.finalBossDefeated?'归零者已击败':'最终 Boss · 归零者'}</strong>${contextHelp('campaign','目标说明')}</div>`:''}
    ${routeActions(state,route,ui)}`;
}

export function renderSectorMenu(state,ui,selected) {
  const current = selected.id === state.sector;
  if (ui.mapMenu === 'hidden'||(current && ui.mapMenu !== 'expanded')) return '';
  const map = current ? state.map : state.sectorMaps?.[selected.id];
  const target = state.sector + Math.sign(selected.id-state.sector);
  const gate = state.map.nodes.find(n=>n.type==='gate'&&n.targetSector===target);
  const access = gate && getGateAccess(state,gate);
  const links = [selected.id-1,selected.id+1].filter(id=>id>=1&&id<=getSectorCount(state));
  const actions = links.map(id=>`<button type="button" class="chart-neighbor" data-sector-select="${id}" data-hint="${esc(getSectorInfo(id,state).name)}" aria-label="选择第 ${id} 星区">${id<selected.id?'‹ ':''}${number(id)}${id>selected.id?' ›':''}</button>`);
  actions.push(current?button('map-view','查看本区星图','map','primary','data-view="local"'):
    button('locate-gate',selected.id>state.sector?'定位内圈星门':'定位返程星门','scan','primary',gate?`data-node-id="${esc(gate.id)}"`:'disabled'));
  return menu({
    name:`${number(selected.id)} · ${selected.name}`,kind:'sector-menu',
    art:renderSectorRegion(state,selected.id,{detail:true,instance:'selection'}),
    subtitle:`${selected.region} · 难度 ${selected.difficulty} · ${current?'所在星区':map?'已抵达':'未探索'}`,
    body:`${row('敌舰强度',`×${precise(selected.enemyScale)}`)}
      ${row('收益',`信用点 ×${precise(selected.rewardScale)} · 运行日志 ×${precise(Math.sqrt(selected.rewardScale))}`)}
      ${map?row('已到访',`${map.nodes.filter(n=>n.visited).length} / ${map.nodes.length}`):''}
      ${renderSectorOccupationIntel(state,selected.id,map)}
      ${access&&!access.open?`<p class="gate-lock-reason">${esc(access.reason)}</p>`:''}`,
    actions:actions.join(''),
  });
}
