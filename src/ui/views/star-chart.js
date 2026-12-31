import { hasAreaDifficulty } from '../chart-mode.js';
import { legendLayers } from '../map-display.js';
import { getInstances } from '../../instances.js';
/** Stellar chart markup. Browser centering and animation live in star-map.js. */
import { chartSignals, invasionWarning } from './chart-signals.js';
export { renderMapLegend } from './chart-signals.js';
import { getLocationInfo } from '../../campaign.js';
import { getCelestialBody, renderCelestialBody } from '../../celestial-art.js';
import { getStationProfile, getLootProfile } from '../../location-profiles.js';
import { getArrivalInfo } from '../../contacts.js';
import { chartDistances } from '../../routes.js';
import { getIntelSource, isLiveSource, isKnownLocation, isFogEnabled, publicLandmark } from '../../intel.js';
import { getChartActivity } from '../../investigation.js';
import { renderOccupationFront, renderScanRange, renderTerritories } from './occupation-front.js';
import { factionName, interceptionAlert, enemyMarkerText, markedWardenLevel } from './contact-intel.js';

const LABELS={station:'贸易空间站',combat:'巡逻区',salvage:'残骸打捞',anomaly:'异常信号'};
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function stars(seed) {
  let value=0;for(const c of String(seed))value=(value*31+c.charCodeAt(0))>>>0;
  const rand=()=>{value=(Math.imul(value,1664525)+1013904223)>>>0;return value/4294967296;};
  // Most background stars trace a distant stellar band; they never rival selectable suns.
  return Array.from({length:460},(_,i)=>{
    const x=rand()*1100-50,band=540-x*.46+Math.sin(x/150)*38;
    const y=i<180?rand()*700:band+(rand()+rand()+rand()-1.5)*150;
    const bright=i%47===0,r=bright?.9+rand()*.3:.3+rand()*.5;
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${rand()>.7?'#b2bfce':'#dddcd4'}" opacity="${(bright?.45:.1+rand()*.24).toFixed(2)}"/>`;
  }).join('');
}
let backgroundSequence=0;
function interstellarBackground(seed){
  const id=`starfield-${++backgroundSequence}`;
  return `<svg class="starmap-stars" viewBox="0 0 1000 700" preserveAspectRatio="none" aria-hidden="true"><defs>
    <radialGradient id="${id}-haze"><stop stop-color="#a1a9b5" stop-opacity=".11"/><stop offset=".45" stop-color="#748a9e" stop-opacity=".055"/><stop offset="1" stop-color="#536577" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}-warm"><stop stop-color="#a49d8e" stop-opacity=".09"/><stop offset=".4" stop-color="#9696a0" stop-opacity=".045"/><stop offset="1" stop-color="#61748b" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}-dust"><stop stop-color="#02050a" stop-opacity=".62"/><stop offset=".4" stop-color="#02050a" stop-opacity=".38"/><stop offset=".72" stop-color="#02050a" stop-opacity=".14"/><stop offset="1" stop-color="#02050a" stop-opacity="0"/></radialGradient>
    </defs>
    <g transform="rotate(-25 500 350)"><ellipse cx="475" cy="350" rx="730" ry="165" fill="url(#${id}-haze)"/><ellipse cx="250" cy="340" rx="270" ry="100" fill="url(#${id}-warm)"/><ellipse cx="610" cy="360" rx="265" ry="105" fill="url(#${id}-haze)"/><ellipse cx="825" cy="320" rx="230" ry="90" fill="url(#${id}-warm)"/></g>
    ${stars(seed)}
    <g fill="url(#${id}-dust)"><ellipse cx="180" cy="493" rx="210" ry="32" transform="rotate(-29 180 493)"/><ellipse cx="390" cy="425" rx="168" ry="29" transform="rotate(-12 390 425)"/><ellipse cx="588" cy="327" rx="197" ry="40" transform="rotate(-31 588 327)"/><ellipse cx="795" cy="231" rx="178" ry="28" transform="rotate(-36 795 231)"/><ellipse cx="289" cy="536" rx="165" ry="40" transform="rotate(-57 289 536)" opacity=".55"/></g>
  </svg>`;
}
export function renderStarBackdrop(state) {
  return `<div class="starmap-backdrop" aria-hidden="true"><div class="starmap-nebula nebula-teal"></div><div class="starmap-nebula nebula-violet"></div><div class="starmap-dust"></div>${interstellarBackground(`${state.seed}:${state.sector}`)}</div>`;
}

/** Functional overlays are independent of the astronomical appearance and remain optional. */
export function renderStarMap(state,selectedId=state.map.currentId,options={}) {
  const {routeIds=[],travel=null,names='all',markers=true,difficulty=false,routes:showRoutes=true,regions=false}=options;
  const layers=legendLayers(state.map.instanceId).map(key=>`data-map-${key}="${options[key]!==false}"`).join(' ');
  const map=state.map,currentId=map.currentId,selected=map.nodes.some(n=>n.id===selectedId)?selectedId:currentId;
  const expanded=map.nodes.length>16,chartWidth=Math.max(950,Math.ceil(Math.sqrt(map.nodes.length)*135)),chartHeight=Math.round(chartWidth*.72);
  const chartLabel=options.readOnly?'只读星图，可查看航线和地点情报，无法航行':'自由航行星图，所有航道均可双向往返';
  const neighbors=new Set(map.edges.flatMap(([a,b])=>a===currentId?[b]:b===currentId?[a]:[]));
  const distances=chartDistances(map,currentId);
  const sources=new Map(map.nodes.map(n=>[n.id,getIntelSource(state,n,map,distances)]));
  const byId=new Map(map.nodes.map(n=>[n.id,n]));
  const visible=map.nodes.filter(node=>isLiveSource(sources.get(node.id)));
  const regionLabels=(map.regions||[]).filter(r=>r.id!=='inner');
  const locations = new Map(visible.map(n => [n.id, getArrivalInfo(state, n)]));
  // Backgrounds show today's control. Signals forecast the shortest arrival,
  // including a pass expiring or a patrol returning before the fleet arrives.
  const occupied = new Set(visible.filter(n => locations.get(n.id).occupation.occupied).map(n => n.id));
  const planned=new Set(routeIds.slice(1).map((id,index)=>[routeIds[index],id].sort().join('\0')));
  const entrances=new Set(getInstances(state).filter(r=>r.entry.mapId===map.mapId).map(r=>r.entry.nodeId));
  const areaLevels=hasAreaDifficulty(state);
  const routes=map.edges.map(([a,b])=>{
    const start=byId.get(a),end=byId.get(b);if(!start||!end)return '';
    const active=a===currentId||b===currentId,chosen=planned.size?planned.has([a,b].sort().join('\0')):active&&(a===selected||b===selected)&&selected!==currentId,visited=start.visited&&end.visited;
    return `<line class="starmap-route ${active?'reachable':''} ${chosen?'chosen':''} ${visited?'travelled':''}" x1="${start.x}" y1="${start.y}" x2="${end.x}" y2="${end.y}"/>`;
  }).join('');
  return `<div class="starmap-frame">
    ${options.contactsHtml||''}
    <div class="starmap-viewport${expanded?' expanded-map':''}${map.nodes.length>120?' large-chart':''}" data-map-viewport="local" aria-label="星系地图视窗">
    ${isFogEnabled(state)?renderScanRange(map.nodes,new Set(visible.map(n=>n.id)),map.chartShape):''}
    ${renderTerritories(map.nodes,new Map([...locations].filter(([id])=>isKnownLocation(state,byId.get(id)))),map.chartShape)}
    ${renderOccupationFront(map.nodes,occupied,map.chartShape)}
    <div class="map-surface" data-map-surface><div class="star-map-stage${expanded?' dense-map':''}${travel?' is-traveling':''}" id="galaxy" data-map-stage data-map-width="${chartWidth}" data-map-height="${chartHeight}" data-map-names="${['focus','all','none'].includes(names)?names:'all'}" data-map-markers="${!!markers}" ${layers} data-map-difficulty="${!!difficulty}" data-map-routes="${!!showRoutes}" data-map-regions="${!!regions}" style="width:${chartWidth}px;height:${chartHeight}px" role="group" aria-label="${chartLabel}">
    ${regionLabels.map(r=>`<span class="starmap-region" style="left:${r.x}%;top:${r.y}%">${escape(r.name)}</span>`).join('')}
    <svg class="starmap-routes" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${routes}</svg>
    ${map.nodes.map(n=>{
      const intel=sources.get(n.id);
      const known=isKnownLocation(state,n),live=isLiveSource(intel);
      const current=n.id===currentId,reachable=neighbors.has(n.id),active=n.id===selected;
      const objective=options.contractTarget===n.id;
      const marked=enemyMarkerText(state,n);
      const body=getCelestialBody(state,n);
      const station=known&&getStationProfile(n),loot=known&&getLootProfile(n);
      const site=getChartActivity(state,n,{known,live});
      const hops=distances.get(n.id),now=locations.get(n.id);
      const arrival=live&&hops?getArrivalInfo(state,n,{day:(state.day??1)+hops}):now;
      const threat=current&&state.encounter?.nodeId===n.id ? state.encounter : arrival?.threat;
      const level=threat?.difficulty??(marked?markedWardenLevel(n):null)??(known&&live&&areaLevels?getLocationInfo(state,n).difficulty:null);
      const occupation=now?.occupation;
      const passage=occupation?.occupied&&arrival.occupation.protectedPassage;
      const hostile=!!threat;
      const fleet=threat || arrival?.troops.find(t=>t.present);
      const controller=known&&now?.territory.controllerId;
      const control=controller?`，${factionName(controller)}控制`:'';
      const alert=live?interceptionAlert(arrival):'';
      const contact=alert?`，${alert}`:fleet?`，${factionName(fleet.factionId)}${fleet.name||''}`:'';
      const signal=marked?`${contact}，标记敌军 · ${marked}`:contact;
      const landmark=publicLandmark(n);
      const beacon=n.type==='gate'?`星门 · 通往第 ${n.targetSector} 星区`:landmark;
      const kind=!known?(beacon?beacon+'，':'')+'未探明星系':n.type==='gate'?beacon:n.finalBoss?'最终目标':n.type==='combat'&&hostile?'敌对巡逻':LABELS[n.type];
      const warning=passage?'，已沦陷，可安全通行':occupation?.occupied?`，已沦陷，守军难度 ${occupation.difficulty}`:
        occupation?.imminent?'，下周失守':occupation?.warning?`，${occupation.remainingSteps} 周后失守`:'';
      const rift=known && entrances.has(n.id);
      const risk=!live ? (known?'，扫描范围外，敌情未知':'，风险未知') :
        !known ? (intel==='scan'?'，扫描范围内':'') : level===null?'':`，难度 ${level}`;
      const label=`${n.name}，${rift?'临时航路，':''}${objective?'委托目标，':''}${body.name}，${kind}${risk}${current?'，当前位置':reachable?'，可直接抵达':''}${station?`，${station.name}`:loot?`，${loot.name}`:''}${hostile?'，有敌舰':''}${site?'，'+site.label:''}${warning}${control}${signal}`;
      const status=live?`data-occupation="${occupation.status}" data-hostile="${hostile}"`:'';
      const subtitle=known&&n.type!=='gate'?station?.name||loot?.name||body.name:beacon||'未探索';
      const nodeClass=known?n.type:landmark?'uncharted '+n.type:'uncharted';
      return `<button class="starmap-node ${nodeClass}${known&&n.finalBoss?' final-boss':''}${site?.kind==='survey'?' investigation-site':''}${current?' current':''}${active?' selected':''}${reachable?' reachable':''}${n.visited?' visited':''}" style="left:${n.x}%;top:${n.y}%;${level!==null?'--node-difficulty:'+level+';':''}--body-color:${body.color}" data-node="${escape(n.id)}" data-intel="${intel}" data-explored="${known}" ${status} data-celestial-type="${body.type}" data-label="bottom" data-mobile-label="bottom" aria-pressed="${active}" aria-label="${escape(label)}">
        <span class="starmap-body">${renderCelestialBody(state,n,{instance:`map-${n.id}`})}</span><span class="map-node-hud">${SELECTION_FRAME}
        ${chartSignals(n,{known,rift,hostile,site,marked,current:current&&!travel,factionId:fleet?.factionId,recovering:arrival?.recovering})}
        ${objective?'<span class="contract-pin" aria-hidden="true"></span>':''}
        ${warning?`<span class="starmap-occupation ${occupation.status}${occupation.imminent?' imminent':passage?' passage':''}" aria-hidden="true">${passage?'✓':occupation.occupied?occupation.difficulty:invasionWarning(occupation.imminent)}</span>`:''}
        <span class="starmap-label"><strong>${escape(n.name)}</strong><small>${escape(subtitle)}</small></span>
        ${level!==null?`<span class="starmap-level" aria-hidden="true">${level}</span>`:''}</span>
      </button>`;
    }).join('')}
    ${travel?travelerMarkup(map,travel):''}
    <span class="starmap-coordinate">NAV / ${String(state.sector||1).padStart(2,'0')} · ${String(state.seed>>>0).slice(-6).padStart(6,'0')}</span>
  </div></div></div></div>`;
}

const SELECTION_FRAME=`<svg class="starmap-selection" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor">
  <path vector-effect="non-scaling-stroke" d="M2 8V5L5 2H8 M16 2H19L22 5V8 M22 16V19L19 22H16 M8 22H5L2 19V16"/>
</svg>`;

const TRAVELER_ART='<svg viewBox="0 0 32 40" aria-hidden="true"><path class="map-ship-exhaust" d="M12 28h8l-4 12z"/><path class="map-ship-hull" d="M16 2 23 20l7 10-10-3-4 5-4-5-10 3 7-10z"/><path class="map-ship-cockpit" d="m16 9 3 11h-6z"/></svg>';

export function travelerMarkup(map,{fromId,toId,progress=0}){
  const from=map.nodes.find(n=>n.id===fromId),to=map.nodes.find(n=>n.id===toId);
  if(!from||!to)return '';
  const p=Math.max(0,Math.min(1,Number(progress)||0));
  return `<span class="starmap-traveler" aria-hidden="true" data-from="${escape(fromId)}" data-to="${escape(toId)}" style="left:${from.x+(to.x-from.x)*p}%;top:${from.y+(to.y-from.y)*p}%">${TRAVELER_ART}</span>`;
}
