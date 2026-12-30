import { invasionWarning } from './ui/views/chart-signals.js';
import { getSectorOccupationForecast } from './campaign-pressure.js';
import { icon } from './art.js';
import { getSectorCount, getSectorInfo } from './campaign.js';
import { GALAXY_CORE, galaxyArmPoint, galaxyArmPath } from './galaxy-layout.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
const COLORS = ['#8ac9bf','#90c7bb','#a6c4a6','#b8c095','#c9bb82','#d4ad75','#d99c70','#db8b6b','#d97a70','#d57078'];

function randomSource(seed) {
  let value=73561;
  for(const char of String(seed))value=(Math.imul(value,31)+char.charCodeAt(0))>>>0;
  return()=>{value=(Math.imul(value,1664525)+1013904223)>>>0;return value/4294967296;};
}
function labelSide(position){
  const dx=position.x-GALAXY_CORE.x,dy=(position.y-GALAXY_CORE.y)*.7;
  if(Math.hypot(dx,dy)<5)return 'bottom';
  return Math.abs(dx)>Math.abs(dy)?(dx<0?'left':'right'):(dy<0?'top':'bottom');
}
function routeArrows(t) {
  const p=galaxyArmPoint(t),before=galaxyArmPoint(t-.001),after=galaxyArmPoint(t+.001);
  const angle=Math.atan2((after.y-before.y)*7,(after.x-before.x)*10)*180/Math.PI;
  return `<g transform="translate(${(p.x*10).toFixed(2)} ${(p.y*7).toFixed(2)}) rotate(${angle.toFixed(2)})"><path d="M-9 -4l-5 4 5 4M9 -4l5 4-5 4"/></g>`;
}
function sectorShape(state,id) {
  const random=randomSource(`${state.seed}:sector-region:${id}`),rotation=random()*Math.PI*2;
  const points=Array.from({length:8},(_,i)=>{
    const angle=rotation+i*Math.PI/4,r=.75+random()*.25;
    return{x:60+Math.cos(angle)*52*r,y:45+Math.sin(angle)*36*r};
  });
  const shape=points.map(p=>`${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const starField=Array.from({length:15},(_,i)=>{
    const angle=random()*Math.PI*2,r=Math.sqrt(random())*.65;
    return `<circle cx="${(60+Math.cos(angle)*52*r).toFixed(1)}" cy="${(45+Math.sin(angle)*36*r).toFixed(1)}" r="${i===0?2.3:(.65+random()*.8).toFixed(2)}" opacity="${(.3+random()*.55).toFixed(2)}"/>`;
  }).join('');
  return{shape,starField};
}

/** Shared geography for the selectable region and its dossier preview; no save mutation. */
export function renderSectorRegion(state,id,{detail=false,instance='',occupation=getSectorOccupationForecast(state,id).status}={}) {
  const sector=getSectorInfo(id,state),{shape,starField}=sectorShape(state,sector.id);
  return `<svg class="sector-region-art${detail?' detail':''}" viewBox="0 0 120 90" style="--sector-color:${COLORS[sector.difficulty-1]}" data-sector-region="${sector.id}"${instance?` data-region-instance="${escape(instance)}"`:''} aria-hidden="true"><polygon class="sector-region-shadow" points="${shape}" transform="translate(0 4)"/><polygon class="sector-region-surface" points="${shape}"/>${occupation!=='safe'?`<polygon class="sector-occupation ${occupation}" points="${shape}"/>`:''}<path class="sector-region-ridge" d="M27 52 47 30 70 43 91 29M47 30 54 59 77 63"/><g class="sector-region-stars">${starField}</g><polygon class="sector-region-outline" points="${shape}"/></svg>`;
}
function mapOptions(options={}) {
  return{names:['none','focus','all'].includes(options.names)?options.names:'focus',markers:options.markers!==false,difficulty:options.difficulty===true,routes:options.routes!==false,regions:options.regions===true};
}

/** Selectable overview only: crossing sectors is still performed at a local gate. */
export function renderSectorMap(state,selectedSector=state.sector,options={}) {
  const sectors=Array.from({length:getSectorCount(state)},(_,i)=>getSectorInfo(i+1,state)),settings=mapOptions(options);
  const steps=Math.max(1,sectors.length-1),width=sectors.length>20?1440:sectors.length>12?1200:1000,height=width*.7;
  const selected=sectors.some(sector=>sector.id===Number(selectedSector))?Number(selectedSector):state.sector;
  const visited=sector=>sector===state.sector||Boolean(state.sectorMaps?.[sector]);
  const current=getSectorInfo(state.sector,state);
  const forecasts = sectors.map(sector => getSectorOccupationForecast(state, sector.id));
  const nodes=sectors.map((sector,index)=>{
    const position=galaxyArmPoint(index/steps),isCurrent=sector.id===state.sector,isSelected=sector.id===selected;
    const {status:occupation,remainingSteps}=forecasts[index];
    const imminent=remainingSteps===1;
    const invasion = occupation === 'occupied' ? ' · 全区沦陷' : occupation === 'partial' ? ' · 部分沦陷' : '';
    const status = (isCurrent?'当前位置':visited(sector.id)?'已探索':'未探索') + invasion + (imminent?' · 下周有地点失守':'');
    return `<button type="button" class="sector-map-node${isCurrent?' current':''}${isSelected?' selected':''}${visited(sector.id)?' visited':''}" style="left:${position.x.toFixed(3)}%;top:${position.y.toFixed(3)}%;--sector-color:${COLORS[sector.difficulty-1]}" data-sector-select="${sector.id}" data-label="${labelSide(position)}" aria-pressed="${isSelected}"${isCurrent?' aria-current="location"':''} aria-label="第 ${sector.id} 星区，${escape(sector.name)}，${status}，敌方强度 ${Number(sector.enemyScale).toFixed(2)} 倍">
      ${renderSectorRegion(state,sector.id,{instance:`map-${sector.id}`,occupation})}
      <span class="map-node-hud"><span class="sector-map-node-code">${String(sector.id).padStart(2,'0')}</span>
      ${imminent?`<span class="starmap-occupation imminent" aria-hidden="true">${invasionWarning(true)}</span>`:''}
      <span class="sector-map-node-label"><strong>${escape(sector.name)}</strong><small class="sector-map-node-status">${status}</small></span>
      <span class="sector-map-difficulty">${sector.difficulty}</span>
      ${isCurrent?'<i class="sector-map-position" aria-hidden="true"></i>':''}</span>
    </button>`;
  }).join('');
  const routes=sectors.slice(0,-1).map((sector,index)=>{
    const travelled=visited(sector.id)&&visited(sectors[index+1].id),adjacent=sector.id===state.sector||sectors[index+1].id===state.sector;
    return `<g class="sector-map-link${travelled?' travelled':''}${adjacent?' adjacent':''}" style="--route-color:${COLORS[sector.difficulty-1]}"><path d="${galaxyArmPath(index/steps,(index+1)/steps)}"/>${routeArrows((index+.5)/steps)}</g>`;
  }).join('');
  return `<div class="sector-map-viewport" data-map-viewport="sectors"><div class="map-surface" data-map-surface><div class="sector-map-stage${sectors.length>12?' dense-sectors':''}${sectors.length>20?' crowded-sectors':''}" data-map-stage data-map-width="${width}" data-map-height="${height}" data-map-names="${settings.names}" data-map-markers="${settings.markers}" data-map-difficulty="${settings.difficulty}" data-map-routes="${settings.routes}" data-map-regions="${settings.regions}" style="width:${width}px;height:${height}px" role="group" aria-label="${sectors.length} 星区悬臂总览，从边境向核心逐渐增强，星门双向通行">
    <div class="sector-map-chart">
      <svg class="sector-map-art" viewBox="0 0 1000 700" preserveAspectRatio="none" aria-hidden="true">
        <g class="sector-map-grid"><ellipse cx="520" cy="350" rx="420" ry="288"/><ellipse cx="520" cy="350" rx="280" ry="192"/><ellipse cx="520" cy="350" rx="140" ry="96"/></g>
        <g class="sector-map-links">${routes}</g>
      </svg>
      <div class="sector-map-topline"><span>悬臂航线 <b>${String(sectors.length).padStart(2,'0')}</b></span><button type="button" class="context-help" data-action="context-help" data-topic="sectors" aria-label="星区总览说明">${icon('help',15)}</button></div>
      <span class="sector-map-core-label">银河核心</span>
      ${nodes}
      <div class="sector-map-gradient" aria-label="敌方强度由边境向核心递增"><span>边境</span><i></i><span>核心</span></div>
      <span class="sector-map-coordinate">当前星区 ${String(current.id).padStart(2,'0')} / ${String(sectors.length).padStart(2,'0')}</span>
    </div>
  </div></div></div><div class="sector-map-legend"><span><i class="current"></i>当前位置</span><span><i class="visited"></i>已探索</span><span><i></i>未探索</span>${forecasts.some(f=>f.status!=='safe')?'<span><i class="occupied"></i>沦陷区域</span>':''}${forecasts.some(f=>f.remainingSteps===1)?`<span class="legend-imminent">${invasionWarning(true)}下周有地点失守</span>`:''}<span class="sector-route-key"><b>↔</b>双向星门</span></div>`;
}
