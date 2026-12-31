import { FLEET_CARGO } from './ship-config.js';
import { resolveItem } from './equipment.js';
import { cargoShape as getShape } from './cargo.js';
import { affixText, itemDisplayName as itemName, itemRarity as rarity, itemRarityStyle, itemStorageLabel, shortQuantity } from './item-presentation.js';
import { icon, moduleArt } from './art.js';
import { renderSlotGrid, renderSlotItem } from './slot-grid.js';
import { renderAffixSummary } from './ui/views/equipment-stats.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rarityStyle=item=>itemRarityStyle(item,{includeItemColor:true});
const bounds=shape=>({width:Math.max(...shape.map(c=>c[0]))+1,height:Math.max(...shape.map(c=>c[1]))+1});
const upperRight=shape=>[...shape].sort((a,b)=>a[1]-b[1]||b[0]-a[0])[0];
const lowerRight=shape=>[...shape].sort((a,b)=>b[1]-a[1]||b[0]-a[0])[0];
const priceFor=(prices,item)=>prices instanceof Map?prices.get(item.id)??item.price:prices[item.id]??item.price;

/** Render persisted cargo coordinates. In select mode, supplying selectableIds
 * enables multiple selection and keeps ineligible items in their slots. */
export function renderCargoGrid({
  id='cargo-grid',items=[],width=FLEET_CARGO.width,height=FLEET_CARGO.height,
  selectedId=null,interaction='cargo',selectAction='refit-select',selectedIds=[],selectableIds=null,
  side='sell',selectedTradeIds=[],prices={},label='货仓',rotate=true,
}={}) {
  const trade=interaction==='trade',selection=interaction==='select',hidden=new Set(selectedTradeIds);
  const selectable=selection&&selectableIds!=null?new Set(selectableIds):null;
  const picked=selectable?new Set(selectedIds):null;
  const columns=Number.isInteger(width)&&width>0?width:FLEET_CARGO.width,rows=Number.isInteger(height)&&height>0?height:FLEET_CARGO.height;
  const visible=items.filter(item=>!hidden.has(item.id)&&Number.isInteger(item.cargoX)&&Number.isInteger(item.cargoY))
    .map(item=>({item,def:resolveItem(item)})).filter(row=>row.def);
  const modules=visible.map(({item,def})=>{
    const disabled=selectable!==null&&!selectable.has(item.id);
    const pressed=picked ? !disabled&&picked.has(item.id) : selectedId===item.id;
    const unsellable=trade&&side==='sell'&&(def.untradeable||def.hullPart);
    const affixes=affixText(def),name=itemName(item.shipment?item:def),grade=rarity(def).label;
    const shape=getShape(item.type,item.rotation),storage=trade&&side==='buy'&&(def.hullPart||def.material)?'存入专用收纳，不占货仓':shape.length+' 格';
    const shapeBounds=bounds(shape),solidSelection=selection&&shape.length===shapeBounds.width*shapeBounds.height;
    const amount=trade?priceFor(prices,item):null,price=Number.isFinite(amount)?Math.round(amount).toLocaleString('zh-CN'):null;
    const [px,py]=lowerRight(shape);
    const [cornerX,cornerY]=upperRight(shape);
    const cornerStyle=`grid-column:${cornerX+1};grid-row:${cornerY+1}`;
    const seal=item.shipment?`<small class="shipment-seal" style="${cornerStyle}" aria-hidden="true">${icon('cargo',12)}</small>`:'';
    const check=picked&&pressed?`<span class="cargo-batch-check" style="${cornerStyle}" aria-hidden="true">${icon('check',12)}</span>`:'';
    const quantity=item.quantity>1?`<small class="cargo-quantity${item.quantity>=1000?' compact-count':''}" aria-hidden="true">${item.quantity<1000?'×':''}${esc(shortQuantity(item.quantity))}</small>`:'';
    const tilePrice=def.storageGroup&&price!==null&&amount>=10000?shortQuantity(amount):price;
    const priceLabel=unsellable?(def.hullPart?'禁售':'禁止出售'):tilePrice;
    const action=selection ? {'data-action':selectAction,'data-module-id':item.id,'aria-pressed':pressed}
      : trade ? {'data-trade-id':item.id,'data-side':side==='buy'?'buy':'sell'}
      : {'data-item':item.id,'data-inventory':'cargo'};
    return renderSlotItem({item:def,rotation:item.rotation,x:item.cargoX,y:item.cargoY,shape,className:`cargo-grid-item ${trade?'exchange-item':'grid-item'} ${unsellable?'untradeable':''} ${solidSelection?'cargo-selection-solid':''} rarity-surface`,tag:trade||selection?'button':'div',selected:pressed,
      attributes:{...action,'data-grid-id':id,...(disabled?{disabled:'',tabindex:-1}:{}),...(unsellable||disabled?{'aria-disabled':'true'}:{})},
      label:`${name}，${grade}，${unsellable?'不可出售':trade?(side==='buy'?'购入':def.material?'出售单价':'出售'):'货仓'}${price!==null&&!unsellable?'，'+price+' 信用点':''}，${storage}${affixes?'，词条加成，'+affixes:''}`,
      before:seal+quantity+check,after:priceLabel!==null?`<small class="cargo-price${unsellable?' unsellable':tilePrice!==price?' compact-count':''}" style="grid-column:${px+1};grid-row:${py+1}">${priceLabel}</small>`:''});
  }).join('');
  const selected=rotate&&!trade&&!selection?visible.find(row=>row.item.id===selectedId)?.item:null;
  const corner=selected&&!resolveItem(selected).storageGroup?upperRight(getShape(selected.type,selected.rotation)):null;
  const control=corner?`<button type="button" class="component-rotate cargo-rotate" data-action="rotate" data-module-id="${esc(selected.id)}" data-grid-id="${esc(id)}" style="grid-column:${selected.cargoX+corner[0]+1};grid-row:${selected.cargoY+corner[1]+1}" aria-label="旋转${esc(itemName(selected))}" data-hint="旋转 90°">${icon('rotate',17)}</button>`:'';
  return renderSlotGrid({id,columns,rows,label,className:`cargo-grid${trade?' cargo-trade-grid':selectable?' cargo-batch-grid':''}`,kind:trade?'trade':selection?'selection':'cargo',cellClass:'cargo-cell',cellTag:trade||selection?'span':'button',cellLabel:label,attributes:trade?{'data-side':side==='buy'?'buy':'sell'}:{},items:modules,overlays:control});
}

function footprint(shape){
  const {width,height}=bounds(shape);
  return `<span class="loot-shape-dimensions" aria-label="外接尺寸 ${width} × ${height} 格">${width} × ${height}</span>`;
}

/** Selection is separate from claiming: no item moves just by opening this view. */
export function renderLootChoices(items=[],selectedId=null){
  return `<div class="loot-choices" aria-label="待收取物品">${items.map(item=>{
    const d=resolveItem(item);if(!d)return '';
    const shape=getShape(item.type,item.rotation),r=rarity(d);
    return `<button type="button" class="loot-choice rarity-surface ${item.id===selectedId?'selected':''}" data-action="loot-select" data-module-id="${esc(item.id)}" data-loot-item="${esc(item.id)}" draggable="false" aria-pressed="${item.id===selectedId}" style="${rarityStyle(item)}"><span class="loot-choice-art">${moduleArt(item.type)}</span><span class="loot-choice-copy"><strong>${esc(itemName(item))}</strong><small>${r.label} · ${shape.length} 格${d.cargoOnly?' · '+itemStorageLabel(d):d.untradeable?' · 特殊物品':''}</small>${renderAffixSummary(d)}</span>${footprint(shape)}</button>`;
  }).join('')||'<p class="loot-empty">可把货仓物品拖回这里暂存，或点击「完成整理」。</p>'}</div>`;
}
