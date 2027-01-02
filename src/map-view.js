import { createMapAnnotations } from './map-labels.js';
import { MAP_VIEW_STORAGE_KEY, MAP_ZOOM_LIMITS, MAP_DISPLAY_PRESETS, MAP_KINDS, validMapKind, matchesMapPreset, clampMapZoom, normalizeMapPreferences } from './ui/map-display.js';
export { MAP_VIEW_STORAGE_KEY, MAP_ZOOM_LIMITS, MAP_DISPLAY_PRESETS, DEFAULT_MAP_PREFERENCES, DEFAULT_SECTOR_PREFERENCES, clampMapZoom, normalizeMapPreferences, renderMapControls } from './ui/map-display.js';

function browserStorage(){try{return globalThis.localStorage;}catch{return null;}}

/** Viewer preferences are independent of a voyage save and never change its contents. */
export function createMapPreferences(storage=browserStorage()) {
  if(storage&&Object.hasOwn(storage,'storage'))storage=storage.storage;
  let saved;
  try{saved=JSON.parse(storage?.getItem(MAP_VIEW_STORAGE_KEY)||'null');}catch{}
  // Permanent charts share settings across modes. Old invasion preferences
  // auto-saved the previous "focus" default even on a simple camera resize.
  if(saved?.local?.names==='focus' && saved.local.ports===undefined)saved.local.names='all';
  const settings=Object.fromEntries([...MAP_KINDS,'instance'].map(kind=>[kind,normalizeMapPreferences(saved?.[kind],kind)]));
  const key=kind=>kind==='instance'?'instance':validMapKind(kind);
  return {
    get(kind){return {...settings[key(kind)]};},
    update(kind,patch={}){
      kind=key(kind);settings[kind]=normalizeMapPreferences({...settings[kind],...patch},kind);
      try{storage?.setItem(MAP_VIEW_STORAGE_KEY,JSON.stringify(settings));}catch{}
      return {...settings[kind]};
    },
  };
}

export function updateMapControls(root,kind,preferences) {
  const prefs=normalizeMapPreferences(preferences,kind),toolbar=root?.matches?.(`[data-map-controls="${validMapKind(kind)}"]`)?root:root?.querySelector?.(`[data-map-controls="${validMapKind(kind)}"]`);
  if(!toolbar)return;
  const output=toolbar.querySelector('[data-map-zoom-value]');if(output)output.textContent=`${Math.round(prefs.zoom*100)}%`;
  const minus=toolbar.querySelector('[data-map-action="zoom-out"]'),plus=toolbar.querySelector('[data-map-action="zoom-in"]');
  if(minus)minus.disabled=prefs.zoom<=MAP_ZOOM_LIMITS.min;if(plus)plus.disabled=prefs.zoom>=MAP_ZOOM_LIMITS.max;
  toolbar.querySelector('[data-map-action="fit"]')?.setAttribute('aria-pressed',String(prefs.autoFit));
  toolbar.querySelectorAll('[data-map-option]').forEach(input=>{const key=input.dataset.mapOption;if(key==='names')input.value=prefs.names;else input.checked=prefs[key];});
  toolbar.querySelectorAll('[data-map-preset]').forEach(button=>button.setAttribute('aria-pressed',String(matchesMapPreset(prefs,MAP_DISPLAY_PRESETS[button.dataset.mapPreset]||{}))));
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
export function setupMapViewport(view,{zoom=1,autoFit=false,onZoom=()=>{},onSelectNode,onSelectSpace}={}) {
  const surface=view?.querySelector('[data-map-surface]'),stage=surface?.querySelector('[data-map-stage]');
  if(!view||!surface||!stage)return {setZoom:()=>{},fit:()=>{},destroy:()=>{},getZoom:()=>1,getAutoFit:()=>false,refreshAnnotations:()=>{}};
  const annotations=createMapAnnotations(stage,{kind:view.dataset?.mapViewport||'local'});
  const chartWidth=Number(stage.dataset.mapWidth)||1000,chartHeight=Number(stage.dataset.mapHeight)||700;
  let width=chartWidth,height=chartHeight;
  // Distribute local coordinates across the available aspect ratio. Only the
  // spacing changes. Stellar art, hit areas and the galaxy texture keep their shape.
  function projectChart() {
    if(view.dataset?.mapViewport!=='local'||!view.clientHeight)return;
    const aspect=Math.max(.86,Math.min(2.35,view.clientWidth/view.clientHeight));
    width=Math.round(Math.sqrt(chartWidth*chartHeight*aspect));
    height=Math.round(width/aspect);
  }
  projectChart();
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
    if(destroyed)return;
    // A restored or centered chart may resize before its first scroll event.
    if(view.clientWidth===previousWidth&&view.clientHeight===previousHeight)rememberScroll();
    annotations.refresh({zoom:scale});annotationsDirty=false;lastAnnotationView=annotationView();
  };
  const layout=()=>{
    stage.style.width=`${width}px`;stage.style.height=`${height}px`;stage.style.transform=`scale(${scale})`;
    surface.style.width=`${width*scale}px`;surface.style.height=`${height*scale}px`;
    view.style.setProperty('--chart-width',surface.style.width);
    view.style.setProperty('--chart-height',surface.style.height);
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
    const touch=event.pointerType==='touch',interactive=event.target.closest?.('button,a,input,select,summary');
    // A new primary finger means any tracked touches from an interrupted gesture are stale.
    if(touch&&event.isPrimary&&pointers.size){
      pointers.clear();drag=null;pinch=null;view.classList.remove('is-panning');
    }
    if(!pointers.size)suppressClick=false;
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
    suppressClick=true;event.preventDefault();
    const left=drag.left-dx,top=drag.top-dy;
    view.scrollLeft=left;view.scrollTop=top;rememberScroll();annotationsDirty=true;
    // Discard overshoot at an edge so reversing follows the finger immediately.
    // Keep subpixel movement accumulated when the browser rounds scroll offsets.
    if(Math.abs(lastLeft-left)>=1)drag.left=lastLeft+dx;
    if(Math.abs(lastTop-top)>=1)drag.top=lastTop+dy;
  });
  const release=event=>{
    // Taking implicit touch capture from a chart child bubbles its loss through
    // the viewport, which already owns the pointer and must keep tracking it.
    if(event.type==='lostpointercapture'&&view.hasPointerCapture?.(event.pointerId))return;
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
    else onSelectSpace?.();
  },true);
  if(fitting)scale=clampMapZoom(fitScale());
  layout();
  previousWidth=view.clientWidth;previousHeight=view.clientHeight;
  refreshAnnotations();
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(()=>{
    if(destroyed)return;
    const nextWidth=view.clientWidth,nextHeight=view.clientHeight;
    if(nextWidth===previousWidth&&nextHeight===previousHeight){rememberScroll();return;}
    // Preserve the same world location even across a change in aspect ratio.
    const cx=(lastLeft+Math.min(previousWidth,width*scale)/2)/width;
    const cy=(lastTop+Math.min(previousHeight,height*scale)/2)/height;
    projectChart();
    layout();
    if(fitting){fit();previousWidth=nextWidth;previousHeight=nextHeight;return;}
    view.scrollLeft=cx*width-nextWidth/2;
    view.scrollTop=cy*height-nextHeight/2;
    previousWidth=nextWidth;previousHeight=nextHeight;
    rememberScroll();
    refreshAnnotations();
  }):null;
  observer?.observe(view);
  return {setZoom,fit,getZoom:()=>scale,getAutoFit:()=>fitting,refreshAnnotations,destroy(){destroyed=true;cancelAnnotationTimer();annotations.destroy();observer?.disconnect();for(const [type,handler,options]of listeners)view.removeEventListener(type,handler,options);pointers.clear();view.classList.remove('is-panning');}};
}
