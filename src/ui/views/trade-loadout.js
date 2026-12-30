import { CATALOG } from '../../catalog.js';
import { icon } from '../../art.js';
import { itemDisplayName } from '../../item-presentation.js';
import { shipBaySize } from '../../ship-config.js';
import { getShipLoadout } from '../../ship-management.js';
import { esc, installed } from '../view-helpers.js';
import { renderInstalledGrid } from './installed-grid.js';
import { renderShipSelector } from './ship-selector.js';

/** Only installed gear on the inspected ship can accompany a trade tooltip. */
export function tradeComparison(state,inspection,stock) {
  const template=CATALOG[stock?.type];
  if(!template||template.cargoOnly)return null;
  const loadout=getShipLoadout(state,inspection?.shipId)||state;
  const matches=loadout.items.filter(item=>{
    if(!installed(item))return false;
    const def=CATALOG[item.type];
    return def.family===template.family || (def.category==='ai'&&template.category==='ai');
  });
  return matches.find(item=>item.id===inspection?.pinned)
    ||matches.find(item=>item.type===stock.type)||matches[0]||null;
}

export function renderTradeLoadout({state,stats,ui}){
  const inspection=ui.tradeInspection||{};
  const loadout=getShipLoadout(state,inspection.shipId)||state;
  const {ship}=loadout;
  const pinned=loadout.items.find(item=>item.id===inspection.pinned&&installed(item));
  const capacity=shipBaySize(ship).usable;
  const grid=renderInstalledGrid({state:loadout,stats:loadout===state?stats:undefined,inspection:true,selectedId:inspection.pinned});
  return `<section class="trade-loadout">
    <header class="panel-heading trade-bay-heading">
      <h2>${icon('ship',16)}主格仓 · ${capacity} 格</h2><span>点选可卸下</span>
    </header>
    ${renderShipSelector(state,ship,'查看舰船主仓')}
    ${grid}
    ${pinned?`<div class="unload-bar"><span>${esc(itemDisplayName(pinned))}</span>
      <button type="button" class="btn subtle" data-action="unload-equipped" data-ship-id="${esc(ship.id)}" data-module-id="${esc(pinned.id)}">${icon('cargo',15)}卸入货仓</button></div>`:''}
  </section>`;
}
