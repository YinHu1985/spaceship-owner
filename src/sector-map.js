import { icon } from './art.js';
import { getSectorCount, getSectorInfo } from './campaign.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
const LABEL_SIDES = ['bottom','bottom','top','top','right','right','right','bottom','bottom','left'];
const COLORS = ['#8ac9bf','#90c7bb','#a6c4a6','#b8c095','#c9bb82','#d4ad75','#d99c70','#db8b6b','#d97a70','#d57078'];

function spiral(t, opposite = false) {
  const angle = 2.75 + t * 6 + (opposite ? Math.PI : 0), radius = 43 - t * 29;
  return { x:52 + Math.cos(angle) * radius, y:50 + Math.sin(angle) * radius * .98 };
}

function path(from, to, opposite = false) {
  const steps = Math.max(8, Math.ceil(Math.abs(to - from) * 140));
  return Array.from({ length:steps + 1 }, (_, index) => {
    const p = spiral(from + (to - from) * index / steps, opposite);
    return `${index ? 'L' : 'M'}${(p.x * 10).toFixed(2)},${(p.y * 7).toFixed(2)}`;
  }).join(' ');
}

function routeArrows(t) {
  const p = spiral(t), before = spiral(t - .001), after = spiral(t + .001);
  const angle = Math.atan2((after.y - before.y) * 7, (after.x - before.x) * 10) * 180 / Math.PI;
  return `<g transform="translate(${(p.x * 10).toFixed(2)} ${(p.y * 7).toFixed(2)}) rotate(${angle.toFixed(2)})"><path d="M-9 -4l-5 4 5 4M9 -4l5 4-5 4"/></g>`;
}

function stars(seed) {
  let value = 73561;
  for (const char of String(seed)) value = (Math.imul(value, 31) + char.charCodeAt(0)) >>> 0;
  const random = () => { value = (Math.imul(value, 1664525) + 1013904223) >>> 0;return value / 4294967296; };
  return Array.from({ length:100 }, () => `<circle cx="${(random()*1000).toFixed(1)}" cy="${(random()*700).toFixed(1)}" r="${(.5+random()).toFixed(1)}" opacity="${(.15+random()*.38).toFixed(2)}"/>`).join('');
}

/** Selectable overview only: crossing sectors is still performed at a local gate. */
export function renderSectorMap(state, selectedSector = state.sector) {
  const sectors=Array.from({length:getSectorCount(state)},(_,i)=>getSectorInfo(i+1,state));
  const steps=Math.max(1,sectors.length-1);
  const selected = sectors.some(sector => sector.id === Number(selectedSector)) ? Number(selectedSector) : state.sector;
  const visited = sector => sector === state.sector || Boolean(state.sectorMaps?.[sector]);
  const current = getSectorInfo(state.sector,state);
  const nodes = sectors.map((sector, index) => {
    const position = spiral(index / (steps)), isCurrent = sector.id === state.sector, isSelected = sector.id === selected;
    const status = isCurrent ? '当前位置' : visited(sector.id) ? '已探索' : '未探索';
    return `<button type="button" class="sector-map-node${isCurrent?' current':''}${isSelected?' selected':''}${visited(sector.id)?' visited':''}" style="left:${position.x.toFixed(3)}%;top:${position.y.toFixed(3)}%;--sector-color:${COLORS[sector.difficulty-1]}" data-sector-select="${sector.id}" data-label="${sectors.length===10?LABEL_SIDES[index]:(position.x<52?'left':'right')}" aria-pressed="${isSelected}"${isCurrent?' aria-current="location"':''} aria-label="第 ${sector.id} 星区，${escape(sector.name)}，${status}，敌方强度 ${Number(sector.enemyScale).toFixed(2)} 倍">
      <span class="sector-map-node-ring"><b>${String(sector.id).padStart(2,'0')}</b></span>
      <span class="sector-map-node-label"><strong>${escape(sector.name)}</strong><small>${status} · 难度 ${sector.difficulty}</small></span>
      ${isCurrent?'<i class="sector-map-position" aria-hidden="true"></i>':''}
    </button>`;
  }).join('');
  const routes = sectors.slice(0,-1).map((sector,index) => {
    const travelled = visited(sector.id) && visited(sectors[index+1].id), adjacent = sector.id === state.sector || sectors[index+1].id === state.sector;
    return `<g class="sector-map-link${travelled?' travelled':''}${adjacent?' adjacent':''}" style="--route-color:${COLORS[sector.difficulty-1]}"><path d="${path(index/(steps),(index+1)/(steps))}"/>${routeArrows((index+.5)/(steps))}</g>`;
  }).join('');
  return `<div class="sector-map-viewport"><div class="sector-map-stage${sectors.length>12?' dense-sectors':''}" role="group" aria-label="${sectors.length} 星区悬臂总览，从边境向核心逐渐增强，星门双向通行">
    <div class="sector-map-chart">
      <svg class="sector-map-art" viewBox="0 0 1000 700" preserveAspectRatio="none" aria-hidden="true">
        <defs><radialGradient id="sector-core-glow"><stop stop-color="#f3ca85" stop-opacity=".24"/><stop offset=".32" stop-color="#b47b68" stop-opacity=".1"/><stop offset="1" stop-color="#ab6676" stop-opacity="0"/></radialGradient></defs>
        <g class="sector-map-stars">${stars(state.seed)}</g>
        <g class="sector-map-grid"><ellipse cx="520" cy="350" rx="420" ry="288"/><ellipse cx="520" cy="350" rx="280" ry="192"/><ellipse cx="520" cy="350" rx="140" ry="96"/><path d="M520 38v624M55 350h890"/></g>
        <g class="sector-map-arm secondary"><path d="${path(-.08,1.45,true)}"/></g>
        <g class="sector-map-arm"><path class="arm-dust" d="${path(-.08,1.45)}"/><path class="arm-body" d="${path(-.08,1.45)}"/><path class="arm-spine" d="${path(-.08,1.45)}"/></g>
        <ellipse cx="520" cy="350" rx="195" ry="137" fill="url(#sector-core-glow)"/>
        <g class="sector-map-core"><ellipse cx="520" cy="350" rx="32" ry="21"/><ellipse cx="520" cy="350" rx="16" ry="10"/><path d="M514 350h12M520 344v12"/></g>
        <g class="sector-map-links">${routes}</g>
        <path class="sector-map-brackets" d="M19 47V19h28M953 19h28v28M19 653v28h28M953 681h28v-28"/>
      </svg>
      <div class="sector-map-topline"><span>悬臂航线 <b>${String(sectors.length).padStart(2,'0')}</b></span><button type="button" class="context-help" data-action="context-help" data-topic="sectors" aria-label="星区总览说明">${icon('help',15)}</button></div>
      <span class="sector-map-core-label">银河核心</span>
      ${nodes}
      <div class="sector-map-gradient" aria-label="敌方强度由边境向核心递增"><span>边境</span><i></i><span>核心</span></div>
      <span class="sector-map-coordinate">当前星区 ${String(current.id).padStart(2,'0')} / ${String(sectors.length).padStart(2,'0')}</span>
    </div>
    <div class="sector-map-legend"><span><i class="current"></i>当前位置</span><span><i class="visited"></i>已探索</span><span><i></i>未探索</span><span><b>↔</b>双向星门</span></div>
  </div></div>`;
}
