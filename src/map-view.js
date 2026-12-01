import { createMapAnnotations } from './map-labels.js';

export const MAP_VIEW_STORAGE_KEY='frontier-map-preferences';
export const MAP_ZOOM_LIMITS=Object.freeze({min:.15,max:2.4,step:.2});
export const MAP_DISPLAY_PRESETS=Object.freeze({
  clean:Object.freeze({names:'none',markers:false,difficulty:false,routes:false,regions:false}),
  simple:Object.freeze({names:'focus',markers:true,difficulty:false,routes:true,regions:false}),
  full:Object.freeze({names:'all',markers:true,difficulty:true,routes:true,regions:true}),
});
export const DEFAULT_MAP_PREFERENCES=Object.freeze({zoom:1,autoFit:true,...MAP_DISPLAY_PRESETS.simple});
const KINDS=['local','sectors'],OPTIONS=['markers','difficulty','routes','regions'];
const validKind=kind=>KINDS.includes(kind)?kind:'local';
const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

export function clampMapZoom(value) {
  const number=Number(value);
  return Number.isFinite(number)?Math.round(Math.max(MAP_ZOOM_LIMITS.min,Math.min(MAP_ZOOM_LIMITS.max,number))*1000)/1000:1;
}
export function normalizeMapPreferences(value={}) {
  const result={...DEFAULT_MAP_PREFERENCES};
  if(!value||typeof value!=='object'||Array.isArray(value))return result;
  if(typeof value.zoom==='number'&&Number.isFinite(value.zoom))result.zoom=clampMapZoom(value.zoom);
  if(typeof value.autoFit==='boolean')result.autoFit=value.autoFit;
  if(['none','focus','all'].includes(value.names))result.names=value.names;
  for(const key of OPTIONS)if(typeof value[key]==='boolean')result[key]=value[key];
  return result;
}
function browserStorage(){try{return globalThis.localStorage;}catch{return null;}}

/** Viewer preferences are independent of a voyage save and never change its contents. */
export function createMapPreferences(storage=browserStorage()) {
  if(storage&&Object.hasOwn(storage,'storage'))storage=storage.storage;
  let saved;
  try{saved=JSON.parse(storage?.getItem(MAP_VIEW_STORAGE_KEY)||'null');}catch{}
  const settings=Object.fromEntries(KINDS.map(kind=>[kind,normalizeMapPreferences(saved?.[kind])]));
  return {
    get(kind){return {...settings[validKind(kind)]};},
    update(kind,patch={}){
      kind=validKind(kind);settings[kind]=normalizeMapPreferences({...settings[kind],...patch});
      try{storage?.setItem(MAP_VIEW_STORAGE_KEY,JSON.stringify(settings));}catch{}
      return {...settings[kind]};
    },
  };
}

function matchesPreset(settings,preset){return Object.entries(preset).every(([key,value])=>settings[key]===value);}

/** Menus use separate data-map-* actions so normal game actions remain untouched. */
export function renderMapControls(kind,preferences) {
  kind=validKind(kind);const prefs=normalizeMapPreferences(preferences),kindLabel=kind==='sectors'?'星区总览':'本区星图';
  const attributes=`data-map-kind="${kind}"`;
  return `<div class="map-toolbar" data-map-controls="${kind}" role="group" aria-label="${kindLabel}显示控制">
    <div class="map-zoom-controls" role="group" aria-label="地图缩放">
      <button type="button" data-map-action="zoom-out" ${attributes} aria-label="缩小地图" title="缩小地图"${prefs.zoom<=MAP_ZOOM_LIMITS.min?' disabled':''}>−</button>
      <button type="button" class="map-zoom-value" data-map-action="zoom-reset" ${attributes} aria-label="恢复地图原始比例" title="恢复 100%"><output data-map-zoom-value>${Math.round(prefs.zoom*100)}%</output></button>
      <button type="button" data-map-action="zoom-in" ${attributes} aria-label="放大地图" title="放大地图"${prefs.zoom>=MAP_ZOOM_LIMITS.max?' disabled':''}>＋</button>
      <button type="button" class="map-fit-control" data-map-action="fit" ${attributes}>适应</button>
    </div>
    <details class="map-display-menu"><summary aria-label="地图显示设置"><svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14M7 3v4m6 1v4m-6 1v4" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>显示</summary>
      <div class="map-display-popover">
        <div class="map-display-presets" role="group" aria-label="地图信息预设">${[['clean','纯净'],['simple','简洁'],['full','详细']].map(([key,label])=>`<button type="button" data-map-action="preset" data-map-preset="${key}" ${attributes} aria-pressed="${matchesPreset(prefs,MAP_DISPLAY_PRESETS[key])}">${label}</button>`).join('')}</div>
        <label class="map-name-option"><span>名称</span><select data-map-option="names" ${attributes} aria-label="地图名称显示">${[['none','隐藏'],['focus','选中 / 悬停'],['all','全部']].map(([value,label])=>`<option value="${value}"${prefs.names===value?' selected':''}>${label}</option>`).join('')}</select></label>
        ${[['markers',kind==='sectors'?'编号与位置':'功能标记'],['difficulty','难度'],['routes',kind==='sectors'?'星门连线':'航路'],['regions',kind==='sectors'?'区域注记':'区域名称']].map(([key,label])=>`<label class="map-display-option"><span>${escape(label)}</span><input type="checkbox" data-map-option="${key}" ${attributes}${prefs[key]?' checked':''}></label>`).join('')}
      </div>
    </details>
  </div>`;
}

export function updateMapControls(root,kind,preferences) {
  const prefs=normalizeMapPreferences(preferences),toolbar=root?.matches?.(`[data-map-controls="${validKind(kind)}"]`)?root:root?.querySelector?.(`[data-map-controls="${validKind(kind)}"]`);
  if(!toolbar)return;
  const output=toolbar.querySelector('[data-map-zoom-value]');if(output)output.textContent=`${Math.round(prefs.zoom*100)}%`;
  const minus=toolbar.querySelector('[data-map-action="zoom-out"]'),plus=toolbar.querySelector('[data-map-action="zoom-in"]');
  if(minus)minus.disabled=prefs.zoom<=MAP_ZOOM_LIMITS.min;if(plus)plus.disabled=prefs.zoom>=MAP_ZOOM_LIMITS.max;
  toolbar.querySelectorAll('[data-map-option]').forEach(input=>{const key=input.dataset.mapOption;if(key==='names')input.value=prefs.names;else input.checked=prefs[key];});
  toolbar.querySelectorAll('[data-map-preset]').forEach(button=>button.setAttribute('aria-pressed',String(matchesPreset(prefs,MAP_DISPLAY_PRESETS[button.dataset.mapPreset]||{}))));
}

const MAP_NODE_SELECTOR='[data-node],[data-sector-select]';
const isMapNode=node=>node?.matches?.(MAP_NODE_SELECTOR)===true;

/** Resolve overlapping screen-space hit boxes by distance, never by DOM paint order. */
export function nearestMapNode(nodes,{x,y}={}) {
  if(!Number.isFinite(x)||!Number.isFinite(y))return null;
  const hits=[];
  for(const [index,node]of Array.from(nodes||[]).entries()){
    if(node.disabled||node.getAttribute?.('aria-disabled')==='true')continue;
    const rect=node.getBoundingClientRect();
    if(!(rect.width>0&&rect.height>0)||x<rect.left||x>rect.left+rect.width||y<rect.top||y>rect.top+rect.height)continue;
    const distance=(x-rect.left-rect.width/2)**2+(y-rect.top-rect.height/2)**2;
    const key=String(node.dataset?.node??node.dataset?.sectorSelect??index);
    hits.push({node,distance,key,index});
  }
  hits.sort((a,b)=>a.distance-b.distance||(a.key<b.key?-1:a.key>b.key?1:a.index-b.index));
  return hits[0]?.node||null;
}

/** A scrollable scaled surface keeps both nodes and travel animation in one coordinate system. */
export function setupMapViewport(view,{zoom=1,autoFit=false,onZoom=()=>{},onSelectNode}={}) {
  const surface=view?.querySelector('[data-map-surface]'),stage=surface?.querySelector('[data-map-stage]');
  if(!view||!surface||!stage)return {setZoom:()=>{},fit:()=>{},destroy:()=>{},getZoom:()=>1,getAutoFit:()=>false,refreshAnnotations:()=>{}};
  const annotations=createMapAnnotations(stage,{kind:view.dataset?.mapViewport||'local'});
  const width=Number(stage.dataset.mapWidth)||1000,height=Number(stage.dataset.mapHeight)||700;
  let scale=clampMapZoom(zoom),fitting=autoFit===true,destroyed=false,drag=null,pinch=null,suppressClick=false,annotationsDirty=false;
  let previousWidth=view.clientWidth,previousHeight=view.clientHeight,lastLeft=view.scrollLeft,lastTop=view.scrollTop;
  let annotationTimer=null,lastAnnotationView=null;
  const pointers=new Map(),listeners=[];
  const on=(type,handler,options)=>{view.addEventListener(type,handler,options);listeners.push([type,handler,options]);};
  const center=()=>{const rect=view.getBoundingClientRect();return{x:rect.left+view.clientLeft+view.clientWidth/2,y:rect.top+view.clientTop+view.clientHeight/2};};
  const rememberScroll=()=>{lastLeft=view.scrollLeft;lastTop=view.scrollTop;};
  const annotationView=()=>[view.scrollLeft,view.scrollTop,view.clientWidth,view.clientHeight,scale];
  const annotationsMoved=()=>!lastAnnotationView||annotationView().some((value,index)=>value!==lastAnnotationView[index]);
  const cancelAnnotationTimer=()=>{if(annotationTimer!==null){clearTimeout(annotationTimer);annotationTimer=null;}};
  const refreshAnnotations=()=>{
    cancelAnnotationTimer();
    if(!destroyed){annotations.refresh({zoom:scale});annotationsDirty=false;lastAnnotationView=annotationView();}
  };
  const layout=()=>{
    stage.style.width=`${width}px`;stage.style.height=`${height}px`;stage.style.transform=`scale(${scale})`;
    surface.style.width=`${width*scale}px`;surface.style.height=`${height*scale}px`;
    view.style.setProperty('--map-zoom',String(scale));
    view.style.setProperty('--map-inverse-zoom',String(1/scale));
  };
  const fitScale=()=>Math.min((view.clientWidth-24)/width,(view.clientHeight-24)/height);
  const setZoom=(value,{anchor=center(),autoFit:fitMode=false,deferAnnotations=false}={})=>{
    if(destroyed)return scale;
    const wasFitting=fitting;fitting=fitMode===true;
    annotationsDirty=true;
    const next=clampMapZoom(value);if(next===scale){rememberScroll();if(!deferAnnotations)refreshAnnotations();if(wasFitting!==fitting)onZoom(scale,{autoFit:fitting});return scale;}
    const before=surface.getBoundingClientRect(),worldX=(anchor.x-before.left)/scale,worldY=(anchor.y-before.top)/scale;
    scale=next;layout();
    const after=surface.getBoundingClientRect();
    view.scrollLeft+=after.left+worldX*scale-anchor.x;view.scrollTop+=after.top+worldY*scale-anchor.y;
    rememberScroll();
    if(!deferAnnotations)refreshAnnotations();
    onZoom(scale,{autoFit:fitting});return scale;
  };
  const fit=()=>setZoom(fitScale(),{autoFit:true});
  const pointerDistance=()=>{const [a,b]=[...pointers.values()];return Math.hypot(a.x-b.x,a.y-b.y);};
  const pointerCenter=()=>{const [a,b]=[...pointers.values()];return{x:(a.x+b.x)/2,y:(a.y+b.y)/2};};
  const capture=id=>{try{view.setPointerCapture(id);}catch{}};
  on('scroll',()=>{
    // A resize can clamp native scroll before ResizeObserver runs. Preserve the old center until then.
    if(view.clientWidth===previousWidth&&view.clientHeight===previousHeight)rememberScroll();
    cancelAnnotationTimer();
    if(!annotationsMoved())return;
    annotationsDirty=true;
    if(pointers.size)return;
    annotationTimer=setTimeout(()=>{
      annotationTimer=null;
      if(!destroyed&&!pointers.size&&annotationsMoved())refreshAnnotations();
    },80);
  },{passive:true});
  on('wheel',event=>{
    if(destroyed)return;
    event.preventDefault();
    const pixels=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?view.clientHeight:1);
    setZoom(scale*Math.exp(-Math.max(-160,Math.min(160,pixels))*.0025),{anchor:{x:event.clientX,y:event.clientY}});
  },{passive:false});
  on('pointerdown',event=>{
    if(event.button!==0&&event.pointerType!=='touch')return;
    if(!pointers.size)suppressClick=false;
    const touch=event.pointerType==='touch',interactive=event.target.closest?.('button,a,input,select,summary');
    if(interactive&&!isMapNode(interactive))return;
    pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    if(pointers.size===2){pinch={distance:Math.max(1,pointerDistance()),zoom:scale,center:pointerCenter()};drag=null;suppressClick=true;for(const id of pointers.keys())capture(id);}
    else if(pointers.size===1){drag={id:event.pointerId,x:event.clientX,y:event.clientY,left:view.scrollLeft,top:view.scrollTop,active:false};if(!touch&&!interactive)capture(event.pointerId);}
  });
  on('pointermove',event=>{
    if(!pointers.has(event.pointerId))return;
    // A node press is uncaptured until it becomes a drag. Its mouseup can happen
    // outside the viewport; a later hover must not resume that abandoned gesture.
    if(event.pointerType==='mouse'&&event.buttons===0){release(event);return;}
    pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    if(pinch&&pointers.size>=2){
      event.preventDefault();const anchor=pointerCenter();
      // Follow the moving pinch midpoint as well as its changing separation.
      view.scrollLeft-=anchor.x-pinch.center.x;view.scrollTop-=anchor.y-pinch.center.y;
      setZoom(pinch.zoom*pointerDistance()/pinch.distance,{anchor,deferAnnotations:true});pinch.center=anchor;return;
    }
    if(!drag||drag.id!==event.pointerId)return;
    const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
    if(!drag.active&&Math.hypot(dx,dy)<7)return;
    if(!drag.active){drag.active=true;capture(event.pointerId);view.classList.add('is-panning');}
    suppressClick=true;event.preventDefault();view.scrollLeft=drag.left-dx;view.scrollTop=drag.top-dy;rememberScroll();annotationsDirty=true;
  });
  const release=event=>{
    if(!pointers.delete(event.pointerId))return;
    if(event.type==='pointercancel')suppressClick=true;
    pinch=null;
    if(drag?.id===event.pointerId)drag=null;
    if(pointers.size>=2){pinch={distance:Math.max(1,pointerDistance()),zoom:scale,center:pointerCenter()};drag=null;}
    else if(pointers.size===1){const [id,point]=[...pointers.entries()][0];drag={id,...point,left:view.scrollLeft,top:view.scrollTop,active:false};}
    if(!pointers.size){view.classList.remove('is-panning');if(annotationsDirty)refreshAnnotations();}
  };
  on('pointerup',release);on('pointercancel',release);on('lostpointercapture',release);
  on('click',event=>{
    if(!(event.detail>0))return; // Keyboard/assistive activation keeps the focused button's own handler.
    if(suppressClick){event.preventDefault();event.stopImmediatePropagation();suppressClick=false;return;}
    if(typeof onSelectNode!=='function')return;
    const interactive=event.target.closest?.('button,a,input,select,summary');
    if(interactive&&!isMapNode(interactive))return;
    const node=nearestMapNode(stage.querySelectorAll(MAP_NODE_SELECTOR),{x:event.clientX,y:event.clientY});
    if(node||isMapNode(interactive)){event.preventDefault();event.stopImmediatePropagation();if(node)onSelectNode(node,event);}
  },true);
  if(fitting)scale=clampMapZoom(fitScale());
  layout();
  rememberScroll();
  refreshAnnotations();
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(()=>{
    if(destroyed)return;
    const nextWidth=view.clientWidth,nextHeight=view.clientHeight;
    if(nextWidth===previousWidth&&nextHeight===previousHeight){rememberScroll();return;}
    if(fitting){fit();previousWidth=nextWidth;previousHeight=nextHeight;return;}
    // Auto margins collapse into scroll space when a formerly fitted chart becomes oversized.
    view.scrollLeft=lastLeft+(Math.min(previousWidth,width*scale)-Math.min(nextWidth,width*scale))/2;
    view.scrollTop=lastTop+(Math.min(previousHeight,height*scale)-Math.min(nextHeight,height*scale))/2;
    previousWidth=nextWidth;previousHeight=nextHeight;
    rememberScroll();
    refreshAnnotations();
  }):null;
  observer?.observe(view);
  return {setZoom,fit,getZoom:()=>scale,getAutoFit:()=>fitting,refreshAnnotations,destroy(){destroyed=true;cancelAnnotationTimer();annotations.destroy();observer?.disconnect();for(const [type,handler,options]of listeners)view.removeEventListener(type,handler,options);pointers.clear();view.classList.remove('is-panning');}};
}
