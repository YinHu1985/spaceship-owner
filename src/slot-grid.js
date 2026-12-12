import { cargoShape as getShape } from './cargo.js';
import { itemRarityStyle } from './item-presentation.js';
import { moduleArt } from './art.js';

export const SLOT_CELL_SIZE=36;
export const SLOT_GAP=3;
export const SLOT_FRAME=3;
export const SLOT_PADDING=6;
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const attrs=values=>Object.entries(values).filter(([,value])=>value!==null&&value!==undefined).map(([key,value])=>`${key}="${esc(value===true?'true':value)}"`).join(' ');
const bounds=shape=>({width:Math.max(...shape.map(([x])=>x))+1,height:Math.max(...shape.map(([,y])=>y))+1});
export const slotGridExtent=count=>count*SLOT_CELL_SIZE+(count-1)*SLOT_GAP+2*(SLOT_FRAME+SLOT_PADDING);

/** Every physical grid shares fixed CSS-pixel tracks, a frame, and accessible cells. */
export function renderSlotGrid({id,columns,rows,label='',className='',kind='ship',cellClass='grid-cell',cellTag='button',cellLabel='装配格',unavailable=()=>false,attributes={},items='',overlays=''}={}) {
  if(!Number.isInteger(columns)||!Number.isInteger(rows)||columns<1||rows<1)return '';
  const interactive=cellTag==='button',tag=interactive?'button':'span',cells=[];
  for(let y=0;y<rows;y++)for(let x=0;x<columns;x++){
    const blocked=!!unavailable(x,y),cargo=kind==='cargo';
    cells.push(`<${tag} class="${esc(cellClass)} slot-cell${blocked?' unavailable':''}" ${interactive?'type="button"':''} ${attrs({'data-x':x,'data-y':y,...(cargo?{'data-cargo-x':x,'data-cargo-y':y}:{}),'aria-label':interactive?`${cellLabel} ${x+1}, ${y+1}${blocked?'，不可用':''}`:undefined,'aria-hidden':interactive?undefined:true,'aria-disabled':blocked?true:undefined})}${blocked&&interactive?' disabled':''} style="grid-column:${x+1};grid-row:${y+1}"></${tag}>`);
  }
  return `<div class="slot-grid-scroll"><div ${attrs({id,class:`${className} slot-grid`.trim(),role:'group','aria-label':label,'data-grid':kind,'data-cols':columns,'data-rows':rows,...attributes})} style="--cols:${columns};--rows:${rows};--slot-size:${SLOT_CELL_SIZE}px;--slot-gap:${SLOT_GAP}px;--slot-grid-width:${slotGridExtent(columns)}px;--slot-grid-height:${slotGridExtent(rows)}px">${cells.join('')}${items}${overlays}</div></div>`;
}

/** Shared tiles and rotated art, also used by the live drag preview. */
export function renderSlotItemContents(item,{rotation=item.rotation||0,shape=getShape(item.type,rotation),tileClass='item-tile',artClass='item-art',selector=null,label=''}={}) {
  if(!shape.length)return '';
  const {width:w,height:h}=bounds(shape);
  const occupied = new Set(shape.map(([x, y]) => `${x},${y}`));
  const tiles = shape.map(([x, y]) => {
    const joins = [];
    if (occupied.has(`${x+1},${y}`)) joins.push('right');
    if (occupied.has(`${x},${y+1}`)) joins.push('below');
    const connections = joins.length ? ` data-join="${joins.join(' ')}"` : '';
    // For nonrectangular modules, extend the hit area only toward occupied
    // neighbours. Two perpendicular joins also cover the tiny central junction.
    let seam = '';
    if (shape.length !== w*h) {
      const inset = [[0,-1],[1,0],[0,1],[-1,0]].map(([dx,dy]) =>
        occupied.has(`${x+dx},${y+dy}`) ? -(SLOT_GAP + 1) + 'px' : '-1px');
      seam = `<i class="slot-seam" aria-hidden="true" style="inset:${inset.join(' ')}"></i>`;
    }
    return `<span class="${esc(tileClass)} slot-item-cell" style="grid-column:${x+1};grid-row:${y+1}"${connections}>${seam}</span>`;
  }).join('');
  const selection=selector?`<button type="button" class="${esc(selector.className||'')} slot-item-select" ${attrs({...selector.attributes,'aria-label':selector.label||label})}>${tiles}${selector.content||''}</button>`:tiles;
  const art=`<span class="${esc(artClass)} slot-item-art" style="left:50%;top:50%;width:calc(100% * ${(rotation%2?h:w)/w} - 12px);height:calc(100% * ${(rotation%2?w:h)/h} - 12px);transform:translate(-50%,-50%) rotate(${rotation*90}deg)">${moduleArt(item.type)}</span>`;
  return selection+art;
}

/** Shape tiles, art scale, rarity, and rotation are identical in all inventory views. */
export function renderSlotItem({item,x,y,rotation=item.rotation||0,shape=getShape(item.type,rotation),className='',tag='div',attributes={},label='',title='',selected=false,before='',after='',selector=null,tileClass='item-tile',artClass='item-art',style=''}={}) {
  if(!shape.length)return '';
  const {width:w,height:h}=bounds(shape);
  const contents=renderSlotItemContents(item,{rotation,shape,tileClass,artClass,selector,label});
  const itemTag=tag==='button'?'button':'div';
  return `<${itemTag} ${itemTag==='button'?'type="button" ':''}${attrs({class:`${className}${selected?' selected':''} slot-item${shape.length===w*h?' slot-item-solid':''}`.trim(),...(selector?{}:{role:'button',tabindex:0}),'aria-label':label||undefined,title:title||undefined,draggable:'false',...attributes})} style="${itemRarityStyle(item,{includeItemColor:true})};grid-column:${x+1}/span ${w};grid-row:${y+1}/span ${h};--iw:${w};--ih:${h};${style}">${before}${contents}${after}</${itemTag}>`;
}

/** Footprint diagrams use the same physical cell size; there is no miniature scale. */
export function renderSlotFootprint(shape,{label='',className=''}={}) {
  if(!shape?.length)return '';
  const {width:columns,height:rows}=bounds(shape);
  const items=shape.map(([x,y])=>`<span class="slot-footprint-fill" style="grid-column:${x+1};grid-row:${y+1}" aria-hidden="true"></span>`).join('');
  return renderSlotGrid({columns,rows,label:label||`${shape.length} 格占用形状`,className:`slot-footprint ${className}`,kind:'footprint',cellClass:'footprint-cell',cellTag:'span',items});
}
