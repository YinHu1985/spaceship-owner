import { inspectShip } from './hull-inspection.js';
import { shipArt } from '../../art.js';
import { HULL_TYPES, normalizeHullType } from '../../hull-types.js';
import { abilityProfile } from '../../hull-abilities.js';
import { HULL_BAYS, shipBayRows } from '../../ship-config.js';
import { starterLayout } from '../../starter-layout.js';
import { starterWeapons } from '../../item-presentation.js';
import { cargoShape } from '../../cargo.js';
import { esc } from '../view-helpers.js';
import { officerBadge } from './officer.js';
import { getOfficer } from '../../officers.js';

/** A noninteractive schematic. Its footprint comes from the same rule as placement. */
export function renderBayOutline(ship,items=[]) {
  const key = normalizeHullType(ship.hullType);
  const rows = shipBayRows({...ship,hullType:key});
  const paths = { '#': '', '.': '', fitted: '' };
  const occupied=new Set();
  for(const {type,x,y,rotation} of items) {
    if(x===null||y===null)continue;
    for(const [dx,dy] of cargoShape(type,rotation||0)) occupied.add((y<0?rows.length+y:y)+dy+':'+(x+dx));
  }
  for (const [y,row] of rows.entries()) {
    for (let x=0; x<row.length; x++) {
      const label=occupied.has(y+':'+x)?'fitted':row[x];
      paths[label] += `M${10*x},${10*y}h8v8h-8z`;
    }
  }
  return `<svg class="hull-bay-outline" role="img" aria-label="${esc(HULL_BAYS[key].name)}主仓轮廓"
    viewBox="0 0 ${rows[0].length*10-2} ${rows.length*10-2}">
    <path fill="currentColor" opacity=".10" d="${paths['.']}"/>
    <path fill="currentColor" d="${paths['#']}"/>
    <path fill="#e6c483" d="${paths.fitted}"/></svg>`;
}

/** One capability readout for registration, fleet management and the shipyard. */
export function renderHullPreview(ship,installed=null) {
  const hull=HULL_TYPES[normalizeHullType(ship.hullType)];
  const ability=abilityProfile(hull.key,ship.upgrades?.ability);
  const bay=HULL_BAYS[hull.key];
  const layout=installed || starterLayout(hull.key).map(([type,x,y,rotation])=>({type,x,y,rotation}));
  const caption=installed?'已装配 '+installed.length+' 件':'初始武装 · '+starterWeapons(hull.key);
  return `<div class="hull-preview-art">${shipArt(ship)}${inspectShip(ship)}</div>
    <div class="hull-profile">
      <strong>${hull.name}</strong>
      <div class="hull-trait"><b>${hull.abilityName}${installed?' Lv.'+ability.level:''}</b><small>${ability.cooldown?'冷却 '+ability.cooldown+' 秒':'自由切换'}</small></div>
      <span>${ability.description}</span>
      ${officerBadge(hull.key,true,ability.level)}
    </div>
    <div class="hull-bay-diagram">${renderBayOutline(ship,layout)}
      <div><b>${esc(bay.name)}</b><span>${esc(caption)}</span></div>
    </div>`;
}

export function renderHullChoices(ship) {
  const current=normalizeHullType(ship.hullType);
  return `<div class="hull-choices" role="group" aria-label="选择舰型">
    ${Object.values(HULL_TYPES).map(({key,name})=>`
      <button type="button" data-action="new-ship-hull" data-hull-type="${key}" aria-pressed="${key===current}">
        <span class="officer-face" aria-hidden="true"><img src="${getOfficer(key).thumbnail}" alt="" draggable="false"></span>
        ${name}</button>`).join('')}
  </div>`;
}
