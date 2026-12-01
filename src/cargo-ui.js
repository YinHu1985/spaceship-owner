import { getShape, resolveItem, RARITIES } from './game.js';
import { icon, moduleArt } from './art.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rarity=item=>RARITIES[resolveItem(item)?.rarity||'white'];
const rarityStyle=item=>{const r=rarity(item);return `--item-color:${r.color};--rarity-color:${r.color};--rarity-bg:${r.bg}`;};
const itemName=item=>`${resolveItem(item)?.name||'未知物品'}${item.upgradeLevel>0?' +'+item.upgradeLevel:''}`;
const bounds=shape=>({width:Math.max(...shape.map(c=>c[0]))+1,height:Math.max(...shape.map(c=>c[1]))+1});
const upperRight=shape=>[...shape].sort((a,b)=>a[1]-b[1]||b[0]-a[0])[0];
const lowerRight=shape=>[...shape].sort((a,b)=>b[1]-a[1]||b[0]-a[0])[0];
const priceFor=(prices,item)=>prices instanceof Map?prices.get(item.id)??item.price:prices[item.id]??item.price;

/** Render real, persisted cargo coordinates; hiding offered goods never repacks them. */
export function renderCargoGrid({id='cargo-grid',items=[],width=8,height=6,selectedId=null,interaction='cargo',side='sell',selectedTradeIds=[],prices={},label='货仓',rotate=true}={}) {
  const trade=interaction==='trade',hidden=new Set(selectedTradeIds);
  const columns=Number.isInteger(width)&&width>0?width:8,rows=Number.isInteger(height)&&height>0?height:6;
  const cells=Array.from({length:columns*rows},(_,i)=>{
    const x=i%columns,y=Math.floor(i/columns),tag=trade?'span':'button';
    return `<${tag} class="cargo-cell" ${trade?'aria-hidden="true"':`type="button" aria-label="${esc(label)}格 ${x+1}, ${y+1}"`} data-x="${x}" data-y="${y}" data-cargo-x="${x}" data-cargo-y="${y}" style="grid-column:${x+1};grid-row:${y+1}"></${tag}>`;
  }).join('');
  const visible=items.filter(item=>!hidden.has(item.id)&&resolveItem(item)&&Number.isInteger(item.cargoX)&&Number.isInteger(item.cargoY));
  const modules=visible.map(item=>{
    const shape=getShape(item.type,item.rotation),{width:w,height:h}=bounds(shape),rotation=item.rotation||0,selected=selectedId===item.id;
    const attrs=trade?`data-trade-id="${esc(item.id)}" data-side="${side==='buy'?'buy':'sell'}"`:`data-item="${esc(item.id)}" data-inventory="cargo"`;
    const title=`${itemName(item)} · ${rarity(item).label} · ${shape.length} 格`;
    const amount=trade?priceFor(prices,item):null,price=Number.isFinite(amount)?Math.round(amount).toLocaleString('zh-CN'):null;
    const [px,py]=lowerRight(shape),tag=trade?'button':'div';
    return `<${tag} ${trade?'type="button"':''} class="cargo-grid-item ${trade?'exchange-item':'grid-item'} rarity-surface ${selected?'selected':''}" role="button" tabindex="0" draggable="false" ${attrs} data-grid-id="${esc(id)}" aria-label="${esc(itemName(item))}，${rarity(item).label}，${trade?(side==='buy'?'购入':'出售'):'货仓'}${price!==null?'，'+price+' 信用点':''}" title="${esc(title)}${price!==null?' · '+price+' 信用点':''}" style="${rarityStyle(item)};grid-column:${item.cargoX+1}/span ${w};grid-row:${item.cargoY+1}/span ${h};--iw:${w};--ih:${h}">${shape.map(([x,y])=>`<span class="item-tile" style="grid-column:${x+1};grid-row:${y+1}"></span>`).join('')}<span class="item-art" style="left:50%;top:50%;width:calc(100% * ${(rotation%2?h:w)/w} - 12px);height:calc(100% * ${(rotation%2?w:h)/h} - 12px);transform:translate(-50%,-50%) rotate(${rotation*90}deg)">${moduleArt(item.type)}</span>${price!==null?`<small class="cargo-price" style="grid-column:${px+1};grid-row:${py+1}">${price}</small>`:''}</${tag}>`;
  }).join('');
  const selected=rotate&&!trade?visible.find(item=>item.id===selectedId):null;
  const corner=selected?upperRight(getShape(selected.type,selected.rotation)):null;
  const control=selected?`<button type="button" class="component-rotate cargo-rotate" data-action="rotate" data-module-id="${esc(selected.id)}" data-grid-id="${esc(id)}" style="grid-column:${selected.cargoX+corner[0]+1};grid-row:${selected.cargoY+corner[1]+1}" aria-label="旋转${esc(itemName(selected))}" title="旋转 90°">${icon('rotate',17)}</button>`:'';
  return `<div id="${esc(id)}" class="cargo-grid ${trade?'cargo-trade-grid':''}" role="group" aria-label="${esc(label)}" data-grid="${trade?'trade':'cargo'}" data-cols="${columns}" data-rows="${rows}" ${trade?`data-side="${side==='buy'?'buy':'sell'}"`:''} style="--cols:${columns};--rows:${rows}">${cells}${modules}${control}</div>`;
}

function footprint(shape){
  const {width,height}=bounds(shape);
  return `<span class="loot-footprint" aria-hidden="true" style="--shape-w:${width};--shape-h:${height}">${shape.map(([x,y])=>`<i style="grid-column:${x+1};grid-row:${y+1}"></i>`).join('')}</span>`;
}

/** Selection is separate from claiming: no item moves just by opening this view. */
export function renderLootChoices(items=[],selectedId=null){
  return `<div class="loot-choices" aria-label="待收取物品">${items.map(item=>{
    const d=resolveItem(item);if(!d)return '';
    const shape=getShape(item.type,item.rotation),r=rarity(item);
    return `<button type="button" class="loot-choice rarity-surface ${item.id===selectedId?'selected':''}" data-action="loot-select" data-module-id="${esc(item.id)}" data-loot-item="${esc(item.id)}" draggable="false" aria-pressed="${item.id===selectedId}" style="${rarityStyle(item)}"><span class="loot-choice-art">${moduleArt(item.type)}</span><span class="loot-choice-copy"><strong>${esc(itemName(item))}</strong><small>${r.label} · ${shape.length} 格${d.cargoOnly?' · 贸易货物':''}</small></span>${footprint(shape)}</button>`;
  }).join('')||'<p class="loot-empty">所有物品已处理</p>'}</div>`;
}
