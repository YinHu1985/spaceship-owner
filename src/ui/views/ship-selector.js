import { icon } from '../../art.js';
import { HULL_TYPES } from '../../hull-types.js';
import { esc } from '../view-helpers.js';
import { serviceShips } from '../ship-context.js';

export function renderShipSelector(campaign,current,groupLabel='整备舰船',optionNote) {
  const ships=serviceShips(campaign);
  const index=ships.findIndex(ship=>ship.id===current.id);
  const role=ship=>{
    if(ship.id===campaign.ship.id)return '旗舰';
    const slot=campaign.fleet.wingIds.indexOf(ship.id);
    return slot<0?'待命':'僚舰 '+(slot+1);
  };
  const label=ship=>esc(ship.name)+'号 · '+HULL_TYPES[ship.hullType].name+' · '+role(ship);
  const step=(delta,title)=>{
    const target=ships[(index+delta+ships.length)%ships.length];
    return `<button type="button" data-action="select-ship" data-ship-id="${esc(target.id)}" aria-label="${title}" data-hint="${title} · ${esc(target.name)}号">${icon('chevron',16)}</button>`;
  };
  const multiple=ships.length>1;
  return `<div class="ship-picker${multiple?'':' single'}" role="group" aria-label="${esc(groupLabel)}">
    ${multiple?step(-1,'上一艘'):''}
    <div class="ship-picker-current" data-hint="${label(current)}">
      <span class="ship-picker-role${index===0?' command':''}">${role(current)}</span>
      <b>${esc(current.name)}号</b><small>${HULL_TYPES[current.hullType].name}</small>
      ${multiple?`${icon('chevron',14)}<select aria-label="选择舰船" data-ship-picker>
        ${ships.map(ship=>`<option value="${esc(ship.id)}"${ship.id===current.id?' selected':''}>${label(ship)}${optionNote?' · '+esc(optionNote(ship)):''}</option>`).join('')}
      </select>`:''}
    </div>
    ${multiple?step(1,'下一艘'):''}
  </div>`;
}
