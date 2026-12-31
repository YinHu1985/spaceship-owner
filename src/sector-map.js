import { hasSectorDifficulty, sectorSummary } from './ui/chart-mode.js';
import { invasionWarning } from './ui/views/chart-signals.js';
import { getSectorOccupationForecast, getOccupationInfo } from './campaign-pressure.js';
import { isFogEnabled, isLiveLocation } from './intel.js';
import { chartDistances } from './routes.js';
import { icon } from './art.js';
import { getCampaignConfig, getSectorInfo } from './campaign.js';
import { sectorNetwork, sectorTopology } from './world-links.js';
import { GALAXY_CORE, galaxyArmPoint, galaxyArmPath, galaxyRingPoint } from './galaxy-layout.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
const COLORS = ['#8ac9bf','#90c7bb','#a6c4a6','#b8c095','#c9bb82','#d4ad75','#d99c70','#db8b6b','#d97a70','#d57078'];

function randomSource(seed) {
  let value=73561;
  for(const char of String(seed))value=(Math.imul(value,31)+char.charCodeAt(0))>>>0;
  return()=>{value=(Math.imul(value,1664525)+1013904223)>>>0;return value/4294967296;};
}
function labelSide(position,inward=false){
  const direction=inward?-1:1;
  const dx=(position.x-GALAXY_CORE.x)*direction,dy=(position.y-GALAXY_CORE.y)*.7*direction;
  if(Math.hypot(dx,dy)<5)return 'bottom';
  return Math.abs(dx)>Math.abs(dy)?(dx<0?'left':'right'):(dy<0?'top':'bottom');
}
function routeArrows(p,before,after) {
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

// Full cartography unlocks places, not blockade forecasts. Only the fog
// setting decides whether reports from outside the current scan arrive.
export function getVisibleSectorForecast(state,id) {
  if(!isFogEnabled(state))return getSectorOccupationForecast(state,id);
  const map=state.map;
  if(!map||map.instanceId||id!==state.sector)return {status:'safe',remainingSteps:null};
  const distances=chartDistances(map,map.currentId);
  let fallen=0,remainingSteps=null;
  for(const node of map.nodes){
    if(!isLiveLocation(state,node,map,distances))continue;
    const info=getOccupationInfo(state,node,id);
    if(info.occupied)fallen++;
    else if(info.remainingSteps>0)remainingSteps=Math.min(remainingSteps??Infinity,info.remainingSteps);
  }
  return {status:fallen===map.nodes.length?'occupied':fallen?'partial':'safe',remainingSteps};
}

/** Shared geography for the selectable region and its dossier preview; no save mutation. */
export function renderSectorRegion(state,id,{detail=false,instance='',occupation=getVisibleSectorForecast(state,id).status}={}) {
  const sector=getSectorInfo(id,state),{shape,starField}=sectorShape(state,sector.id);
  return `<svg class="sector-region-art${detail?' detail':''}" viewBox="0 0 120 90" style="--sector-color:${COLORS[sector.difficulty-1]}" data-sector-region="${sector.id}"${instance?` data-region-instance="${escape(instance)}"`:''} aria-hidden="true"><polygon class="sector-region-shadow" points="${shape}" transform="translate(0 4)"/><polygon class="sector-region-surface" points="${shape}"/>${occupation!=='safe'?`<polygon class="sector-occupation ${occupation}" points="${shape}"/>`:''}<path class="sector-region-ridge" d="M27 52 47 30 70 43 91 29M47 30 54 59 77 63"/><g class="sector-region-stars">${starField}</g><polygon class="sector-region-outline" points="${shape}"/></svg>`;
}
function mapOptions(options={}) {
  return{names:['none','focus','all'].includes(options.names)?options.names:'focus',markers:options.markers!==false,difficulty:options.difficulty===true,routes:options.routes!==false,regions:options.regions===true};
}

/** Selectable overview only: crossing sectors is still performed at a local gate. */
export function renderSectorMap(state,selectedSector=state.sector,options={}) {
  const config=getCampaignConfig(state),ring=sectorTopology(config)==='ring';
  const fog=isFogEnabled(state),graded=hasSectorDifficulty(state);
  const network=sectorNetwork(config);
  const sectors=network.nodes.map(({id})=>getSectorInfo(id,state)),settings=mapOptions(options);
  const steps=Math.max(1,sectors.length-1),width=sectors.length>20?1440:sectors.length>12?1200:1000,height=width*.7;
  const points=sectors.map((_,i)=>ring?galaxyRingPoint(i/sectors.length):galaxyArmPoint(i/steps));
  const selected=sectors.some(sector=>sector.id===Number(selectedSector))?Number(selectedSector):state.sector;
  const visited=sector=>sector===state.sector||Boolean(state.sectorMaps?.[sector]);
  const current=getSectorInfo(state.sector,state);
  const nodes=sectors.map((sector,index)=>{
    const position=points[index],isCurrent=sector.id===state.sector,isSelected=sector.id===selected;
    const {status:occupation,remainingSteps}=getVisibleSectorForecast(state,sector.id);
    const imminent=remainingSteps===1;
    const invasion = occupation === 'occupied' ? ' · 全区沦陷' : occupation === 'partial' ? (fog?' · 视野内有沦陷地点':' · 部分沦陷') : '';
    const status = (isCurrent?'当前位置':visited(sector.id)?'已抵达':'未抵达') + invasion + (imminent?' · 下周有地点失守':'');
    const role=config.smallSectorSize?(sector.id===1?'主星区':'小星区'):'';
    const size=graded?'':sectorSummary(state,sector);
    const detail=!graded?[role,size].filter(Boolean).join('，'):`敌方强度 ${Number(sector.enemyScale).toFixed(2)} 倍`;
    return `<button type="button" class="sector-map-node${isCurrent?' current':''}${isSelected?' selected':''}${visited(sector.id)?' visited':''}${role&&sector.id===1?' primary-sector':''}" style="left:${position.x.toFixed(3)}%;top:${position.y.toFixed(3)}%;--sector-color:${COLORS[sector.difficulty-1]}" data-sector-select="${sector.id}" data-label="${labelSide(position,!!role)}" aria-pressed="${isSelected}"${isCurrent?' aria-current="location"':''} aria-label="第 ${sector.id} 星区，${escape(sector.name)}，${status}，${detail}">
      ${renderSectorRegion(state,sector.id,{instance:`map-${sector.id}`,occupation})}
      <span class="map-node-hud"><span class="sector-map-node-code">${String(sector.id).padStart(2,'0')}${role?' · '+role:''}${size?`<small class="sector-map-size">${size}</small>`:''}</span>
      ${imminent?`<span class="starmap-occupation imminent" aria-hidden="true">${invasionWarning(true)}</span>`:''}
      <span class="sector-map-node-label"><strong>${escape(sector.name)}</strong><small class="sector-map-node-status">${status}</small></span>
      ${graded?`<span class="sector-map-difficulty">${sector.difficulty}</span>`:''}
      ${isCurrent?'<i class="sector-map-position" aria-hidden="true"></i>':''}</span>
    </button>`;
  }).join('');
  const routes=network.edges.map(([id,to])=>{
    const {difficulty}=sectors[id-1];
    const travelled=visited(id)&&visited(to),adjacent=id===state.sector||to===state.sector;
    const a=points[id-1],b=points[to-1],t=((id+to)/2-1)/steps;
    const path=ring?`M${a.x*10},${a.y*7} L${b.x*10},${b.y*7}`:galaxyArmPath((id-1)/steps,(to-1)/steps);
    const arrows=ring?routeArrows({x:(a.x+b.x)/2,y:(a.y+b.y)/2},a,b)
      :routeArrows(galaxyArmPoint(t),galaxyArmPoint(t-.001),galaxyArmPoint(t+.001));
    return `<g class="sector-map-link${travelled?' travelled':''}${adjacent?' adjacent':''}" style="--route-color:${COLORS[difficulty-1]}"><path d="${path}"/>${arrows}</g>`;
  }).join('');
  const description=ring?'星区环线总览':'星区悬臂总览，从边境向核心逐渐增强';
  return `<div class="sector-map-viewport" data-map-viewport="sectors"><div class="map-surface" data-map-surface><div class="sector-map-stage${sectors.length>12?' dense-sectors':''}${sectors.length>20?' crowded-sectors':''}" data-map-stage data-map-width="${width}" data-map-height="${height}" data-map-names="${settings.names}" data-map-markers="${settings.markers}" data-map-difficulty="${settings.difficulty}" data-map-routes="${settings.routes}" data-map-regions="${settings.regions}" style="width:${width}px;height:${height}px" role="group" aria-label="${sectors.length} ${description}，星门双向通行">
    <div class="sector-map-chart">
      <svg class="sector-map-art" viewBox="0 0 1000 700" preserveAspectRatio="none" aria-hidden="true">
        <g class="sector-map-grid"><ellipse cx="520" cy="350" rx="420" ry="288"/><ellipse cx="520" cy="350" rx="280" ry="192"/><ellipse cx="520" cy="350" rx="140" ry="96"/></g>
        <g class="sector-map-links">${routes}</g>
      </svg>
      <div class="sector-map-topline"><span>${ring?'星区环线':'悬臂航线'} <b>${String(sectors.length).padStart(2,'0')}</b></span><button type="button" class="context-help" data-action="context-help" data-topic="sectors" aria-label="星区总览说明">${icon('help',15)}</button></div>
      ${ring?'':'<span class="sector-map-core-label">银河核心</span>'}
      ${nodes}
      ${ring?'':'<div class="sector-map-gradient" aria-label="敌方强度由边境向核心递增"><span>边境</span><i></i><span>核心</span></div>'}
      <span class="sector-map-coordinate">当前星区 ${String(current.id).padStart(2,'0')} / ${String(sectors.length).padStart(2,'0')}</span>
    </div>
  </div></div></div>`;
}
