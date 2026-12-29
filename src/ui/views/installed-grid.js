import { icon } from '../../art.js';
import { gearPreviewData } from './equipment-stats.js';
import { cargoShape } from '../../cargo.js';
import { resolveItem } from '../../equipment.js';
import { itemDisplayName, itemRarity } from '../../item-presentation.js';
import { isCellAvailable } from '../../ship-layout.js';
import { computeStats } from '../../ship-stats.js';
import { renderSlotGrid, renderSlotItem } from '../../slot-grid.js';
import { createSynergyView, synergyItemDecoration, renderSynergyConnections } from '../../synergy-view.js';
import { esc, installed, MODE_NAMES } from '../view-helpers.js';

function rotationControl(item) {
  const [x,y] = cargoShape(item.type,item.rotation).sort((a,b)=>a[1]-b[1]||b[0]-a[0])[0];
  return `<button class="component-rotate grid-rotate" data-action="rotate" data-module-id="${esc(item.id)}" style="grid-column:${item.x+x+1};grid-row:${item.y+y+1}" aria-label="旋转${esc(itemDisplayName(item))}" data-hint="旋转 90°">${icon('rotate',17)}</button>`;
}

/** The trade view shares the ship geometry but exposes only inspection buttons.
 * Inventory drag, placement and rotation handlers must never see those buttons. */
export function renderInstalledGrid({state,stats=computeStats(state),selectedId,matchId,inspection=false,preview=null}) {
  const {gridWidth:columns,gridHeight:rows}=state.ship;
  const synergy=createSynergyView(state,stats,selectedId);
  const modules=state.items.filter(installed);
  const items=modules.map(item=>{
    const def=resolveItem(item),decoration=synergyItemDecoration(synergy,item);
    const selected=selectedId===item.id;
    const controls=preview
      ? {role:'img',tabindex:undefined,'data-gear-preview':gearPreviewData(item)}
      : inspection
      ? {'data-action':'trade-inspect','data-gear-preview':gearPreviewData(item),'data-module-id':item.id,'aria-pressed':selected,'data-match':item.id===matchId?true:undefined}
      : {'data-item':item.id,'data-inventory':'ship'};
    return renderSlotItem({
      item,x:item.x,y:item.y,selected,tag:inspection?'button':'div',
      className:`${preview?'scanned-module':inspection?'trade-installed-item':'grid-item'} ${def.mode==='off'?'module-off':''}`,
      attributes:{...controls,...decoration.attributes},
      label:`${itemDisplayName(item)}，${itemRarity(item).label}，已安装，${MODE_NAMES[def.mode]}${decoration.label?'，'+decoration.label:''}`,
      after:`${decoration.marker}<span class="item-indicator mode-${def.mode}"></span>${def.mode==='off'||def.mode==='manual'?`<span class="hangar-mode-badge">${def.mode==='off'?'关':'手动'}</span>`:''}`,
    });
  }).join('');
  const selected=!preview&&!inspection&&modules.find(item=>item.id===selectedId);
  return renderSlotGrid({
    id:preview?undefined:inspection?'trade-installed-grid':'ship-grid',columns,rows,
    label:preview?preview:inspection?'已装备 · 选择模块查看或卸下':'主格仓',className:'ship-grid',kind:preview?'scan':inspection?'inspection':'ship',
    cellClass:'grid-cell',cellTag:preview||inspection?'span':'button',cellLabel:'装配格',
    unavailable:(x,y)=>!isCellAvailable(state,x,y),items,
    overlays:renderSynergyConnections(synergy,columns,rows)+(selected?rotationControl(selected):''),
  });
}
