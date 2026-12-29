import { icon } from '../../art.js';
import { getCargoSize } from '../../cargo.js';
import { dockRestriction } from '../../fleet.js';
import { isCellAvailable } from '../../ship-layout.js';
import { canExpandCell, hullRows, MAX_GRID_LEVEL, shipBaySize } from '../../ship-config.js';
import { getUpgradeInfo, quoteExpansion } from '../../shipyard.js';
import { renderSlotGrid, renderSlotItem } from '../../slot-grid.js';
import { button, esc, fmt, installed } from '../view-helpers.js';

const bayName=key=>key==='grid'?'主格仓':'舰队货仓';

export function expansionButton(state,key) {
  const {credits,maxed}=getUpgradeInfo(state,key);
  const main=key==='grid',reason=dockRestriction(state,'扩容');
  const hint=reason||(maxed?'已达上限':`${main?'多选扩容 · 下一格':'加一排'} ${fmt(credits)} 信用点`);
  return button('upgrade',maxed?'已满':'扩容','expand','subtle deck-expand',
    `data-key="${key}" aria-label="${bayName(key)}扩容" data-hint="${esc(hint)}" ${reason||maxed?'disabled':''}`);
}

export function renderCapacityCard(state) {
  const rows=['grid','cargo'].map(key=>{
    const info=getUpgradeInfo(state,key);
    const size=key==='grid'?shipBaySize(state.ship):getCargoSize(state);
    const total=key==='grid'?size.usable:size.width*size.height;
    const unit=key==='grid'?'格':'排';
    const price=info.maxed?'已达上限':`下一${unit} ${icon('credits',14)} ${fmt(info.credits)}`;
    return `<div class="bay-price">
      <div><strong>${bayName(key)} · ${total} 格</strong><small>${price}</small></div>
      ${expansionButton(state,key)}
    </div>`;
  });
  return `<section class="panel upgrade-card capacity-card">
    <div class="upgrade-icon">${icon('expand',28)}</div><h2>仓位扩容</h2>${rows.join('')}
  </section>`;
}

function renderCellPicker(state,selected) {
  const outline=hullRows(state.ship.hullType,MAX_GRID_LEVEL);
  const items=state.items.filter(installed).map(item=>renderSlotItem({
    item,x:item.x,y:item.y,attributes:{role:'presentation',tabindex:undefined,'aria-hidden':true},
  })).join('');
  const choices=[];
  for(const [y,row] of outline.entries())for(let x=0;x<row.length;x++){
    const index=y*8+x;
    if(!canExpandCell(state.ship,index))continue;
    const active=selected.includes(index);
    choices.push(`<button class="bay-cell" type="button" style="grid-column:${x+1};grid-row:${y+1}"
      data-action="select-expansion" data-index="${index}" aria-pressed="${active}" aria-label="第 ${y+1} 行第 ${x+1} 列">
      ${icon(active?'check':'plus',19)}
    </button>`);
  }
  return renderSlotGrid({columns:8,rows:outline.length,label:'选择要开启的主仓格',kind:'expansion',cellTag:'span',
    unavailable:(x,y)=>!isCellAvailable(state,x,y),items,overlays:choices.join('')});
}

export function renderExpansion(state,key,selected) {
  const main=key==='grid';
  const size=main?shipBaySize(state.ship):getCargoSize(state);
  const info=quoteExpansion(state,key,main?selected:size.height);
  const current=main?size.usable:size.width*size.height;
  const quantity=main?info.cells.length:size.width;
  const short=state.credits<info.total;
  const buyable=!dockRestriction(state,'扩容')&&!info.maxed&&!short&&info.valid;
  const label=info.maxed?'已达上限':short?'信用点不足':main?'确认开格':'确认加一排';
  const target=main
    ? `已选 ${quantity} 格 · ${quantity?'单价':'下一格'} ${fmt(info.credits)}${quantity>1?' → '+fmt(info.last):''}`
    : `增加第 ${size.height+1} 排 · 共 ${quantity} 格`;
  const index=main?info.cells.join(','):size.height;
  const controls=`data-key="${key}" data-ship-id="${esc(state.ship.id)}" data-index="${esc(index)}" data-level="${info.level}"`;
  return `<div class="expansion-layout">
    ${main?`<div class="expansion-map">${renderCellPicker(state,info.cells)}</div>`:''}
    <div class="expansion-info">
      <div class="eyebrow">${main?esc(state.ship.name)+'号':'全舰队共享'}</div>
      <h2>${bayName(key)}扩容</h2>
      <div class="expansion-total">${current} 格 ${info.valid&&!info.maxed?`${icon('chevron',16)} <strong>${current+quantity} 格</strong>`:''}</div>
      <p>${info.description}</p>
      <div class="expansion-quote" aria-live="polite">
        <strong>${info.maxed?'全部仓位已开放':target}</strong>
        ${info.maxed?'':`<span>本次费用 <b>${icon('credits',15)} ${fmt(info.total)}</b></span>`}
        <span>持有信用点 <b class="${short&&!info.maxed?'coral':''}">${fmt(state.credits)}</b></span>
      </div>
      ${button('buy-upgrade',label,'plus','primary wide',controls+(buyable?'':' disabled'))}
      ${button('close-modal','完成','','subtle wide')}
    </div>
  </div>`;
}
