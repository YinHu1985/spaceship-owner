/** Read-only projection of the exact relationships reported by computeStats.
 * Geometry here only draws those relationships; it never decides a bonus. */
import { cargoShape } from './cargo.js';
import { itemDisplayName } from './item-presentation.js';
import { renderAffixSummary } from './ui/views/equipment-stats.js';
import { SLOT_CELL_SIZE, SLOT_GAP } from './slot-grid.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const stride=SLOT_CELL_SIZE+SLOT_GAP;
const installed=item=>Number.isInteger(item.x)&&Number.isInteger(item.y);
const cells=item=>cargoShape(item.type,item.rotation).map(([x,y])=>[x+item.x,y+item.y]);

export function createSynergyView(state,stats,selectedId=null) {
  const items=new Map(state.items.filter(installed).map(item=>[item.id,item]));
  const links=(stats.synergies||[]).map(link=>({...link,sourceId:link.sourceId??link.ids?.[1],targetId:link.targetId??link.ids?.[0]}))
    .filter(link=>items.has(link.sourceId)&&items.has(link.targetId));
  const modules=new Map();
  for(const link of links)for(const id of [link.sourceId,link.targetId]){
    if(!modules.has(id))modules.set(id,{incoming:[],outgoing:[],focus:''});
    modules.get(id)[id===link.sourceId?'outgoing':'incoming'].push(link);
  }
  const focused=links.filter(link=>link.sourceId===selectedId||link.targetId===selectedId);
  for(const link of focused){
    const id=link.sourceId===selectedId?link.targetId:link.sourceId,role=link.sourceId===selectedId?'target':'source',module=modules.get(id);
    module.focus=module.focus&&module.focus!==role?'both':role;
  }
  if(modules.has(selectedId))modules.get(selectedId).focus='selected';
  return {items,links,modules,focused};
}

/** Small markers live inside an occupied tile, never inside an irregular hole. */
export function synergyItemDecoration(view,item) {
  const module=view.modules.get(item.id);
  if(!module)return {attributes:{},marker:'',label:''};
  const [x,y]=[...cargoShape(item.type,item.rotation)].sort((a,b)=>a[1]-b[1]||a[0]-b[0])[0];
  const label=`邻接协同 ${module.incoming.length+module.outgoing.length} 项${module.incoming.length?`，接受 ${module.incoming.length} 项支援`:''}${module.outgoing.length?`，提供 ${module.outgoing.length} 项支援`:''}`;
  return {
    attributes:{'data-synergy-active':'true',...(module.focus?{'data-synergy-focus':module.focus}:{})},
    marker:`<span class="slot-synergy-marker" aria-hidden="true" style="left:${x*stride+3}px;top:${y*stride+3}px"></span>`,label,
  };
}

/** Actual common edges, including rotated concave footprints. */
export function synergyContactEdges(source,target) {
  const edges=[];
  for(const [sx,sy]of cells(source))for(const [tx,ty]of cells(target)){
    if(Math.abs(sx-tx)+Math.abs(sy-ty)!==1)continue;
    edges.push({x:(sx+tx)*stride/2+SLOT_CELL_SIZE/2,y:(sy+ty)*stride/2+SLOT_CELL_SIZE/2,dx:tx-sx,dy:ty-sy});
  }
  return edges;
}

export function renderSynergyConnections(view,columns,rows) {
  if(!view.focused.length)return '';
  const seen=new Set(),width=columns*stride-SLOT_GAP,height=rows*stride-SLOT_GAP;
  const segments=view.focused.flatMap(link=>{
    const pair=`${link.sourceId}\0${link.targetId}`;
    if(seen.has(pair))return [];seen.add(pair);
    return synergyContactEdges(view.items.get(link.sourceId),view.items.get(link.targetId)).map(({x,y,dx,dy})=>{
      const role=view.modules.get(link.sourceId).focus==='selected'?'target':'source';
      return `<g class="synergy-connection ${role}" data-synergy-source="${esc(link.sourceId)}" data-synergy-target="${esc(link.targetId)}"><path class="synergy-edge" d="M${x-dy*9},${y-dx*9} L${x+dy*9},${y+dx*9}"/><path class="synergy-arrow" d="M${x-dx*5},${y-dy*5} L${x+dx*5},${y+dy*5} M${x+dx*2-dy*3},${y+dy*2+dx*3} L${x+dx*5},${y+dy*5} L${x+dx*2+dy*3},${y+dy*2-dx*3}"/></g>`;
    });
  }).join('');
  return segments?`<svg class="slot-synergy-connections" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true" focusable="false">${segments}</svg>`:'';
}

function renderEffect(link,source){
  // Keep the rule's own effect text: raw stat deltas precede weapon modifiers
  // and AI multipliers, so displaying them as final damage would be misleading.
  if(link.kind!=='modifier')return esc(`${link.name} · ${link.description}`);
  return esc(link.description.split('；')[0])+(source?renderAffixSummary(source):'');
}

export function renderSynergyDetails(view,itemId) {
  const module=view.modules.get(itemId);
  if(!module)return '';
  return `<section class="active-synergy-details" aria-label="当前生效的邻接协同"><h3>邻接协同 <b>${module.incoming.length+module.outgoing.length}</b></h3><ul>${[
    ...module.incoming.map(link=>({link,other:link.sourceId,label:'来自',role:'source'})),
    ...module.outgoing.map(link=>({link,other:link.targetId,label:'支援',role:'target'})),
  ].map(({link,other,label,role})=>{
    const item=view.items.get(other);
    const effect=renderEffect(link,role==='source'?item:null);
    return `<li class="${role}" data-synergy-source="${esc(link.sourceId)}" data-synergy-target="${esc(link.targetId)}"><div><span>${label}</span><b>${esc(itemDisplayName(item))}</b><small>${item.x+1},${item.y+1}</small></div><p>${effect}</p></li>`;
  }).join('')}</ul></section>`;
}
